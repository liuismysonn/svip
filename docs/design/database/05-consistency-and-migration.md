# 05 数据一致性、迁移与演进

> 数据库设计文档 05 / 05。
> 事实源：`AGENTS.md`（迁移/引导脚本约定）、`bootstrap_db.py`、`init_data.py`、`alembic/env.py`；级联行为引自 02。

---

## 1. 完整性与事务约定

### 1.1 引用完整性（ondelete 策略汇总，引 02 §3）

| FK | 策略 | 一致性含义 |
|----|------|-----------|
| user_roles.user_id / role_id | CASCADE | 用户或角色删除后，不留悬挂挂接 |
| role_permissions.role_id / permission_id | CASCADE | 权限/角色删除后授权即刻消失 |
| models.provider_id | CASCADE | 供应商删除 → 模型随之删除 |
| agents.model_id | **SET NULL** | 模型删除 → Agent 保留并解绑（业务资产保护） |
| agent_versions.agent_id / prompt_versions.prompt_id | CASCADE | 版本快照随主体删除 |
| documents.knowledge_base_id / segments.knowledge_base_id / segments.document_id | CASCADE | 知识库三级级联 |

- **MySQL（可选生产态）**：外键约束 + `ondelete` 真实生效，引用完整性由数据库保证。
- **SQLite（开发态）**：默认不启用外键（`PRAGMA foreign_keys=ON` 需逐连接设置，当前工程未开启）；一致性由 ORM 层保证——`Agent.versions`、`KnowledgeBase.documents`、`Document.segments` 声明 `cascade="all, delete-orphan"`，删父对象在同一会话 flush 中连带删子。二者语义一致，双轨不冲突。

### 1.2 版本不可变约定

- `agent_versions` / `prompt_versions` 是**发布即冻结**的快照：`version`、`config`/`content`、`changelog` 创建后**不再原地 UPDATE**（应用层约束，数据库层无 CHECK，属可执行约定而非约束）。
- **回滚 = 移动当前版本指针**：把目标旧版本的 `is_current` 翻转为 true（同时旧当前版本置 false）、`agents.version` / `prompts.version` 指向该版本号；**不删除、不改写任何历史快照**。
- 不变量：同一主体（Agent/Prompt）至多一个 `is_current=true` 的版本行；主体 `version` 字段与 `is_current` 行的 `version` 保持一致。

### 1.3 角色-权限变更即时生效（不加缓存）

- 判定链（PRD V2 §2.2）：每请求经 `get_current_user` 以 `lazy="selectin"` 一次性加载 `User → Role → Permission` 权限码集合；`is_superuser` 直接放行。
- **明确不做 Redis/内存缓存权限码**的设计理由：
  1. 数据量小——权限码全局 18 条、角色-授权行为个位数量级，每请求 2~3 条 selectin 查询的开销可忽略；
  2. 即时生效是验收要求——用例 4"分配后无需重新登录下一次请求即生效"、用例 6"删码立即 403"；引入缓存会制造 TTL/失效时机与一致性窗口问题；
  3. 缓存基础设施（fakeredis/Redis）当前承担验证码与登录态语义，权限判定与其无耦合收益。
- 前端侧约定（PRD V2 用例 5 括注）：权限列表**登录时拉取一次**（`GET /auth/me`），不轮询；"即时生效"指**后端 403 判定**，前端菜单刷新靠重新登录或手动刷新。

---

## 2. 迁移策略（Alembic，与 AGENTS.md 一致）

### 2.1 命令约定

| 动作 | 命令 |
|------|------|
| 生成迁移（结构变更后） | `alembic revision --autogenerate -m "msg"` |
| 应用迁移 | `alembic upgrade head` |
| 标记已建库为最新（init_data.py 直接 create_all 的库） | `alembic stamp head` |

- `alembic/env.py` 复用 `src/core/config.py` 的 `settings.DATABASE_URL`（`config.set_main_option("sqlalchemy.url", ...)`），并对全部 9 个模块的 `model.py` 做了 import，autogenerate 元数据完整（`target_metadata = Base.metadata`）。
- 迁移脚本位于 `alembic/versions/`（现存 12 个 revision，覆盖 users/roles/permissions 及关联表、providers/models、prompts、knowledge 三级、tools、agents 的历次演进）。

### 2.2 `bootstrap_db.py` 引导流程（start.bat 调用）

四种情况的确定性处理（脚本注释即契约）：

| 情况 | 处理 |
|------|------|
| 1. `chenguang.db` 不存在 | `init_data.py` 建表（`Base.metadata.create_all`）+ 灌演示数据 → `alembic stamp head` |
| 2. 有库但缺 `alembic_version` 表 | 空库 → 走情况 1；有数据 → `alembic stamp head` |
| 3. 迁移版本落后 | `alembic upgrade head` |
| 4. 升级失败（脏状态） | 备份旧库为 `chenguang.db.bak_<时间戳>` → 重建（情况 1） |

### 2.3 `init_data.py` 幂等约定

- 每个 seed 函数先 `_count` 判重（`users`/`model_providers`/`prompts`/`knowledge_bases`/`tools`/`agents` 有记录即跳过），重复执行不产生重复数据。
- RBAC 种子（04 §2）的补齐须沿用同一幂等口径：**按 `code`/`role code` 判重、只增不改**，使既有开发库可直接重跑脚本完成 6 条权限码与 viewer 角色的补齐，不破坏已有行。

### 2.4 从现有库演进的注意点（SQLite）

- **SQLite 改表限制**：`ALTER TABLE` 仅支持 RENAME / 增删列（受限）/ 改列名等；**改列类型、改主键、改表结构**需走"建临时表 → 拷数 → 删旧表 → 改名"的重建流程。Alembic autogenerate 对这类变更生成的是 drop/recreate 或 manual 操作，需在迁移中显式处理。
- **需重建表的典型场景**：FK 策略变更、主键变更、类型不兼容变更。本项目 15 张表的既定结构（03）**不含**上述场景；未来若采纳 03 §2.2 的"加索引"建议，`CREATE INDEX` 在 SQLite 上为增量操作，无需重建表。
- **双轨（SQLite/MySQL）迁移**：autogenerate 以当前方言生成 DDL；切 MySQL 前建议 `alembic upgrade head` 在目标方言上 dry-run 并人工复核（如 `Numeric`→`DECIMAL`、`JSON` 原生类型），再正式应用。
- **数据变更不走迁移**：权限码补齐、演示角色挂接等属种子数据（`init_data.py` 幂等执行），与结构迁移（Alembic）分轨，互不侵入（PRD V2 §6"权限变更只改 init_data.py"）。

---

## 3. 验收自检（对照计划 Task 5 Step 3）

- [x] 级联与不可变策略描述与物理模型一致（§1.1 汇总 11 条 FK 策略与 02 §3 级联行为表逐项对应；§1.2 与 01/02 的快照语义一致）
- [x] 迁移命令与 AGENTS.md 一致（§2.1 三条命令逐字对齐"构建、测试与开发命令"表；`env.py` 复用 `settings.DATABASE_URL`）
- [x] 明确"变更即时生效、不加缓存"的设计理由（§1.3 三条理由 + 验收用例 4/6 映射 + 前后端生效时机区分）
