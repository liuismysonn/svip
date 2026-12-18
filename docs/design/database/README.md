# 数据库设计文档索引（辰光 Agent 平台）

> 版本：V1（2026-12-17）· 状态：**待评审**
> 事实源：`src/modules/*/model.py`（ORM，15 张表）、`docs/prd/PROJECT_SPEC_V2.md`（RBAC 数据需求）、`AGENTS.md`（迁移/引导脚本约定）。
> 本轮仅产出设计文档（概念类图 + 物理 ER + 表明细 + RBAC 种子 + 一致性/迁移），**未修改任何 ORM 代码、未生成迁移、未写实现代码**。

---

## 1. 章节索引

| 文档 | 内容 | 对应计划 Task |
|------|------|---------------|
| `01-conceptual-model.md` | 概念模型：三个子域（身份与权限 / AI 资源 / 知识库）Mermaid 类图 + 15 实体语义说明 | Task 1 |
| `02-er-model.md` | 物理模型：15 张表全局 Mermaid ER 图、11 条外键关系表、级联行为（ondelete）表 | Task 2 |
| `03-table-spec.md` | 逐表字段明细（与代码逐字一致）、约束/索引设计、枚举取值表、SQLite↔MySQL 类型映射 | Task 3 |
| `04-rbac-and-seed.md` | 权限码字典（18 条 + `*`）、init_data.py 补齐 6 条清单、演示角色（admin/viewer/operator）挂法 | Task 4 |
| `05-consistency-and-migration.md` | 完整性/版本不可变/即时生效约定、Alembic 迁移策略、bootstrap_db.py / init_data.py 说明 | Task 5 |

---

## 2. 对照表

### 2.1 PRD 章节 ↔ 设计章节

| PRD V2（`docs/prd/PROJECT_SPEC_V2.md`） | 设计文档落点 |
|----------------------------------------|--------------|
| §2.1 权限码规范（混合粒度） | `04` §1 权限码字典（18 条入库码 + 隐式 `*`） |
| §2.2 判定链（selectin 加载、不缓存） | `05` §1.3；`01` §4 |
| §4.2 端点 ↔ 权限码映射 | `04` §1.1/§1.2（端点覆盖列） |
| §4.4 验收用例 3/4/6（viewer 语义、即时生效） | `04` §2.3 挂法 + §3；`05` §1.3 |
| §6 种子数据与演示账号变更（补 6 条 + viewer/operator） | `04` §2 全节 |

### 2.2 实体 ↔ 代码文件

| 实体（表名） | ORM 文件 |
|--------------|----------|
| users | `src/modules/user/model.py` |
| roles / user_roles / role_permissions | `src/modules/role/model.py` |
| permissions | `src/modules/permission/model.py` |
| model_providers | `src/modules/provider/model.py` |
| models | `src/modules/model/model.py` |
| prompts / prompt_versions | `src/modules/prompt/model.py` |
| agents / agent_versions | `src/modules/agent/model.py` |
| knowledge_bases / documents / segments | `src/modules/knowledge/model.py` |
| tools | `src/modules/tool/model.py` |
| 公共列 id/created_at/updated_at | `src/core/base_model.py`（`BaseModel`） |

> auth/captcha 模块无独立表（auth 复用 `users`，captcha 走内存/会话），与计划 §0 一致。

---

## 3. 15 张表核对结果（计划"15 张表/类"清单 vs 实际 `model.py`）

| # | 表 | 核对结论 |
|---|----|----------|
| 1 | users | ✅ 一致 |
| 2 | roles | ✅ 一致 |
| 3 | user_roles（复合主键 user_id+role_id，CASCADE×2） | ✅ 一致 |
| 4 | role_permissions（复合主键 role_id+permission_id，CASCADE×2） | ✅ 一致 |
| 5 | permissions | ✅ 一致 |
| 6 | model_providers | ✅ 一致 |
| 7 | models | ✅ 一致 |
| 8 | prompts | ✅ 一致 |
| 9 | prompt_versions | ✅ 一致 |
| 10 | agents | ✅ 一致 |
| 11 | agent_versions | ✅ 一致 |
| 12 | knowledge_bases | ✅ 一致 |
| 13 | documents | ✅ 一致 |
| 14 | segments | ✅ 一致 |
| 15 | tools | ✅ 一致 |

**结论**：计划 §0 的"15 张表/类"清单（含 auth/captcha 无独立表的说明）与实际 `model.py` **完全一致**，无遗漏、无多余；表名、字段、外键、级联、唯一约束均逐项核对通过。

### 变更建议（非代码现状，显式标注，详见 03/04）

1. **外键普通索引未建**（03 §2.2）：`models.provider_id`、`agents.model_id`、`agent_versions.agent_id`、`prompt_versions.prompt_id`、`documents.knowledge_base_id`、`segments.*` 等 FK 列代码未声明 `index=True`；MySQL 生产态建议补建。
2. **前端 `keywords` 等字段未落库**（03 §1.14 注）：`app/src/services/types/knowledge.ts` 中 `Segment.keywords`、`KnowledgeBase.vectorCount/storageSize/linkedAgentCount` 后端无对应列；如需落库须新增列（如 `segments.keywords JSON`）。
3. **`model_providers.api_key` 明文落库**（03 §1.6）：注释标注"加密存储"但无实现；建议落地加密或限权读取。
4. **种子数据补齐 6 条权限码 + 新增 viewer 角色**（04 §2）：`init_data.py` 幂等数据变更，非结构变更。

---

## 4. 全量一致性自检（对照计划 Task 6 Step 2）

- [x] 概念类图与 ER 图的实体集合完全一致（15 个）——01 §1 表与 02 §2 图中 15 实体逐项相同
- [x] ER 图与表结构明细的字段/外键/基数与 `model.py` 一致，差异均标"变更建议"（§3 核对结论 + 4 项变更建议，无未标注差异）
- [x] 权限码字典与 PRD V2 §2.1 完全一致（04 §1：5 通配 + 13 细粒度 = 18 条入库码，`*` 隐式不入种子，无多无少）
- [x] 未修改任何 ORM 代码、未生成迁移、未写实现代码（本目录仅新增 6 个 md 文件；`src/`、`init_data.py`、`alembic/` 均无改动）
- [x] 概念层（类图，无列类型/主外键）与物理层（ER + 表结构，落到 DDL 细节）职责分离清晰（01 §5 自检 + 02/03 开头声明）

### 各 Task 验收标准总览

| Task | 验收项 | 结果 |
|------|--------|------|
| 1 | 15 实体覆盖 / 三域多重度准确 / 概念层纯净 / 与 PRD 权限语义一致 | 全部通过（01 §5） |
| 2 | 实体与 `__tablename__` 一一对应 / FK 基数与 ondelete 一致 / 关联表复合主键可辨 | 全部通过（02 §4，无"变更建议"触发项） |
| 3 | 15 表字段明细齐全 / 主外键可空默认值齐全 / 类型映射覆盖全部列类型 | 全部通过（03 §4） |
| 4 | 权限码字典逐条一致 / 种子变更幂等标注 / 演示角色与用例 3/4 对齐 | 全部通过（04 §4） |
| 5 | 级联与不可变一致 / 迁移命令与 AGENTS.md 一致 / 即时生效理由明确 | 全部通过（05 §3） |
| 6 | 5 项自检全勾选（§4） | 全部通过 |

---

## 5. 交付与修订记录

- 交付物：本目录 01~05 + 本索引（Task 6），交 `rongchuang-review-commit-push` 流程审核（双智能体并行审查 → 本地提交 → 推送 `github` 远程）。
- 修订记录：

| 日期 | 版本 | 变更 |
|------|------|------|
| 2026-12-17 | V1 | 首版：概念/物理双模型 + RBAC 种子设计 + 一致性/迁移约定，状态"待评审" |
