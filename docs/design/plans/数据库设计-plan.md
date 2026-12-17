# 数据库设计计划书（Database Design Plan）

> **For Claude:** 本计划书遵循 writing-plans 方法编写，用于指导后续"概念模型（类图）+ 物理模型（ER 模型）"的产出。
> **输入依据:** `docs/prd/PROJECT_SPEC_V2.md`（RBAC 数据需求）、`docs/PROJECT_SPEC.md` §3.6/§5（数据模型速查）、`src/modules/*/model.py`（现有 ORM 事实源）、`AGENTS.md`。
> **重要约束:** 本轮只产出**设计文档与图**（类图/ER 图的文本描述），不修改任何 ORM 代码、不生成迁移、不写实现代码。

**Goal:** 产出辰光 Agent 平台的完整数据库设计——先概念模型（UML 类图，描述实体、属性、关系与业务语义），再物理模型（ER 模型 + 表结构明细，落到 SQLAlchemy/SQLite 的可实现细节），作为评审与后续建表/迁移的唯一依据。

**Architecture:** 两阶段建模。概念层用类图抽象业务实体及其关联（不关心具体列类型）；物理层用 ER 图 + 表清单落到具体字段、类型、主外键、约束与索引。RBAC 的 M:N 关联、Agent/Prompt 的版本快照、知识库三级级联是本设计的重点。

**Tech Stack:** 建模记法用 Mermaid `classDiagram`（类图）与 `erDiagram`（ER 图）文本；ORM 基线为 SQLAlchemy 2.0 async + SQLite（开发）/ MySQL（可选）；迁移工具 Alembic。

---

## 0. 范围与事实源

| # | 决策 | 来源 |
|---|------|------|
| D1 | 概念模型与物理模型分两份文档产出，先概念后物理 | 用户指定（重要项） |
| D2 | 物理模型以现有 `model.py` 为事实源，设计须与之一致；如需变更须显式标注为"变更建议" | 现有代码 |
| D3 | RBAC 为 User M:N Role M:N Permission，关联表复合主键 | V1 §3.6 |
| D4 | 开发态 SQLite + aiosqlite；物理模型需兼顾可选 MySQL（类型映射说明） | AGENTS.md |
| D5 | PRD V2 要求补齐 6 条权限码种子（role/permission 的 create/update/delete），属数据变更非结构变更 | PRD V2 §2.1 |

现有实体清单（来自 `src/modules/*/model.py`，共 15 张表/类）：

| 模块 | 类 | 表名 |
|------|----|------|
| user | User | users |
| role | Role + 关联表 user_roles / role_permissions | roles / user_roles / role_permissions |
| permission | Permission | permissions |
| provider | ModelProvider | model_providers |
| model | LLMModel | models |
| prompt | Prompt / PromptVersion | prompts / prompt_versions |
| agent | Agent / AgentVersion | agents / agent_versions |
| knowledge | KnowledgeBase / Document / Segment | knowledge_bases / documents / segments |
| tool | Tool | tools |

（auth/captcha 模块无独立表：auth 复用 user，captcha 走内存/会话。）

---

### Task 1: 编写《概念模型（类图）》

**Files:**
- Create: `docs/design/database/01-conceptual-model.md`

**Step 1: 绘制领域类图（Mermaid `classDiagram`，分三个子域）**

1. **身份与权限域**：`User`、`Role`、`Permission` 三个类；`User` 与 `Role` 多对多、`Role` 与 `Permission` 多对多；`User.is_superuser` 标记超级用户（持有 `*` 通配）。类图中标明关键属性（不含数据库列类型）：User(username/email/is_active/is_superuser/last_login)、Role(code/name/description)、Permission(code/name/description)。
2. **AI 资源域**：`ModelProvider` 1—N `LLMModel`；`Prompt` 1—N `PromptVersion`；`Agent` 1—N `AgentVersion`；`Agent` N—1 `LLMModel`（模型被 Agent 引用）。标出版本类的语义（发布即生成不可变快照）。
3. **知识库域**：`KnowledgeBase` 1—N `Document` 1—N `Segment`；`Segment` 同时归属 `KnowledgeBase`（便于检索）。`Tool` 为独立资源类。

**Step 2: 书写类的业务语义说明**

每个类一段：职责、关键不变量（如"版本快照创建后不可变""权限码全局唯一"）、在 PRD V2 中的角色。

**Step 3: 验收标准**

- [ ] 类图覆盖上表全部 15 个实体/关联表对应的类
- [ ] 三个域关系完整，多重度（1/N/M:N）标注准确
- [ ] 只描述业务语义，无列类型、无主外键技术细节（概念层纯净）
- [ ] 与 PRD V2 权限模型（通配码 + superuser）语义一致

---

### Task 2: 编写《物理模型 — ER 图》

**Files:**
- Create: `docs/design/database/02-er-model.md`

**Step 1: 绘制全局 ER 图（Mermaid `erDiagram`）**

- 将 15 张表全部纳入，实体名用表名（`users`、`roles` 等）
- 关系线与基数对齐代码中的外键与 `relationship`：
  - `users }o--o{ roles`（经 user_roles）、`roles }o--o{ permissions`（经 role_permissions）
  - `model_providers ||--o{ models`（models.provider_id FK，ondelete=CASCADE）
  - `prompts ||--o{ prompt_versions`（prompt_id FK，CASCADE）
  - `agents ||--o{ agent_versions`（agent_id FK，CASCADE）；`models ||--o{ agents`（agents.model_id FK，SET NULL）
  - `knowledge_bases ||--o{ documents`（CASCADE）；`knowledge_bases ||--o{ segments`、`documents ||--o{ segments`（均 CASCADE）
- 关联表 user_roles / role_permissions 作为实体画出，标复合主键

**Step 2: 标注级联行为**

在 ER 图旁列表说明每处 `ondelete` 策略（CASCADE / SET NULL）及其业务理由（删除供应商连带模型、删除 Agent 保留但解绑模型引用等）。

**Step 3: 验收标准**

- [ ] ER 图实体与 `model.py` 的 `__tablename__` 一一对应，无遗漏
- [ ] 所有 FK 的基数与 ondelete 策略与代码一致；不一致处标注"变更建议"
- [ ] 两张关联表的复合主键清晰可辨

---

### Task 3: 编写《表结构明细》

**Files:**
- Create: `docs/design/database/03-table-spec.md`

**Step 1: 逐表产出字段明细表**

对每张表列出：字段名 | 类型（SQLAlchemy/Python 类型 + SQLite/MySQL 映射）| 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明。字段以现有 `model.py` 为准，重点覆盖：
- `users`：username/email/hashed_password/is_active/is_superuser/last_login
- `roles` / `permissions`：code（唯一）、name、description
- 关联表：复合主键 + 两个 FK
- `agents`：type/status/model_id/config(JSON)/version 等；`agent_versions`：快照字段 + changelog/is_current
- `prompts` / `prompt_versions`：content/variables/status/version
- `knowledge_bases` / `documents` / `segments`：status 枚举、统计字段、minio_path、position/content/token_count/hit_count（以 `model.py` 为准；前端类型中的 keywords 等字段后端未实现，若需落库须标为"变更建议"）
- `model_providers` / `models` / `tools`

**Step 2: 索引与约束设计**

- 唯一约束：users.username/email、roles.code、permissions.code
- 查询索引：列表/搜索高频字段（如各表 status、关联表外键、created_at）
- 枚举字段取值表（status/type 等）

**Step 3: SQLite ↔ MySQL 类型映射说明（对应 D4）**

一张对照表（BigInteger、String、Boolean、DateTime、JSON/Text 等在两种库的落法），说明开发态与可选生产态的兼容策略。

**Step 4: 验收标准**

- [ ] 15 张表全部有字段明细，字段名与代码完全一致
- [ ] 主外键、唯一、可空、默认值标注齐全且可据以建表
- [ ] 类型映射表覆盖全部用到的列类型

---

### Task 4: 编写《RBAC 数据与权限码设计》

**Files:**
- Create: `docs/design/database/04-rbac-and-seed.md`

**Step 1: 权限码字典（PRD V2 §2.1 全量）**

- 业务通配码：`agent:*`/`model:*`/`prompt:*`/`knowledge:*`/`tool:*`（model:* 覆盖 provider）
- 系统细粒度码：`user:list/create/update/delete`、`role:list/create/update/delete`、`role:assign`、`permission:list/create/update/delete`
- 超管 `*`：is_superuser 隐式持有，不入库

**Step 2: 种子数据变更清单**

- `init_data.py` 的 `PERM_DEFS` 补齐 6 条（role:create/update/delete、permission:create/update/delete），**幂等追加**，不破坏现有库
- 演示角色：`admin`（superuser）、`viewer`（仅 list 类 + 可选业务码）、`operator`（业务通配 + 非 delete 系统码），与 PRD V2 §6 及验收用例 4.4 对齐
- 明确"能看用户、不能建用户"的 viewer 挂法

**Step 3: 验收标准**

- [ ] 权限码字典与 PRD V2 §2.1 逐条一致，无多无少
- [ ] 种子变更标注为数据变更、幂等、不破坏已有开发库
- [ ] 演示角色权限集与验收用例 3/4 一致

---

### Task 5: 编写《数据一致性、迁移与演进》

**Files:**
- Create: `docs/design/database/05-consistency-and-migration.md`

**Step 1: 完整性与事务约定**

- 引用完整性：所有 FK 的 ondelete 策略汇总（引用 Task 2）
- 版本不可变：Agent/Prompt 版本快照创建后不更新，回滚=新建当前版本指针
- 角色-权限变更即时生效：权限随每请求实时加载（selectin），不做缓存（PRD V2 §2.2）

**Step 2: 迁移策略**

- Alembic：`alembic revision --autogenerate -m "msg"` → `alembic upgrade head`；`env.py` 复用 `settings.DATABASE_URL`
- `bootstrap_db.py`：建库/迁移/损坏时备份重建；种子 `init_data.py` 幂等
- 从现有库演进的注意点（SQLite 改表限制、需重建表的场景）

**Step 3: 验收标准**

- [ ] 级联与不可变策略描述与物理模型一致
- [ ] 迁移命令与 AGENTS.md 一致
- [ ] 明确"变更即时生效、不加缓存"的设计理由

---

### Task 6: 汇总索引与一致性自检

**Files:**
- Create: `docs/design/database/README.md`（数据库设计索引 + 修订记录 + 与 PRD/代码对照表）

**Step 1: 编写索引**

列出 01~05 章节路径与摘要；版本/日期/状态（待评审）；附"PRD 章节 ↔ 设计章节"与"实体 ↔ 代码文件"两张对照表。

**Step 2: 全量一致性自检（逐项打勾）**

- [ ] 概念类图与 ER 图的实体集合完全一致（15 个）
- [ ] ER 图与表结构明细的字段/外键/基数与 `model.py` 一致，差异均标"变更建议"
- [ ] 权限码字典与 PRD V2 §2.1 完全一致
- [ ] 未修改任何 ORM 代码、未生成迁移、未写实现代码
- [ ] 概念层（类图）与物理层（ER + 表结构）职责分离清晰

**Step 3: 交付**
- 汇总数据库设计文档清单，交 `rongchuang-review-commit-push` 流程审核

---

## 依赖与顺序

Task 1（概念模型）→ Task 2（ER 图）→ Task 3（表结构明细）→ Task 4（RBAC 种子）→ Task 5（一致性/迁移）→ Task 6（汇总校验）。
本计划是三份计划中的**重点**：概念模型与物理模型必须成体系、可据以建表；所有设计以现有 `model.py` 为事实源，任何偏离须显式标注。
