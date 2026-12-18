# 02 物理模型 — 全局 ER 图

> 数据库设计文档 02 / 05。
> 事实源：`src/modules/*/model.py`、`src/core/base_model.py`（`BaseModel` 公共列）。
> 实体名一律使用 `__tablename__` 表名；基数与 `ondelete` 策略与代码逐一对齐。

---

## 1. 公共列约定（来自 `BaseModel`）

除两张纯关联表（`user_roles`、`role_permissions`，为 SQLAlchemy `Table` 对象，**不含**下列公共列）外，13 张实体表均含：

| 列 | SQLAlchemy 声明 | 说明 |
|----|----------------|------|
| `id` | `BigInteger().with_variant(Integer, "sqlite")`，主键，自增 | SQLite 落为 `INTEGER`（仅 `INTEGER PRIMARY KEY` 支持自增），MySQL 落为 `BIGINT` |
| `created_at` | `DateTime`，`server_default=func.now()` | 创建时间，数据库维护 |
| `updated_at` | `DateTime`，`server_default=func.now()`，`onupdate=func.now()` | 更新时间，数据库维护 |

---

## 2. 全局 ER 图（15 张表）

```mermaid
erDiagram
    users {
        bigint id PK
    }
    roles {
        bigint id PK
    }
    permissions {
        bigint id PK
    }
    user_roles {
        bigint user_id PK "FK users.id, ON DELETE CASCADE"
        bigint role_id PK "FK roles.id, ON DELETE CASCADE"
    }
    role_permissions {
        bigint role_id PK "FK roles.id, ON DELETE CASCADE"
        bigint permission_id PK "FK permissions.id, ON DELETE CASCADE"
    }
    model_providers {
        bigint id PK
    }
    models {
        bigint id PK
        bigint provider_id FK "ON DELETE CASCADE"
    }
    agents {
        bigint id PK
        bigint model_id FK "ON DELETE SET NULL, nullable"
    }
    agent_versions {
        bigint id PK
        bigint agent_id FK "ON DELETE CASCADE"
    }
    prompts {
        bigint id PK
    }
    prompt_versions {
        bigint id PK
        bigint prompt_id FK "ON DELETE CASCADE"
    }
    knowledge_bases {
        bigint id PK
    }
    documents {
        bigint id PK
        bigint knowledge_base_id FK "ON DELETE CASCADE"
    }
    segments {
        bigint id PK
        bigint knowledge_base_id FK "ON DELETE CASCADE"
        bigint document_id FK "ON DELETE CASCADE"
    }
    tools {
        bigint id PK
    }

    users ||--o{ user_roles : "删用户连带解除挂接 (CASCADE)"
    roles ||--o{ user_roles : "删角色连带解除挂接 (CASCADE)"
    roles ||--o{ role_permissions : "删角色连带解除授权 (CASCADE)"
    permissions ||--o{ role_permissions : "删权限连带解除授权 (CASCADE)"
    model_providers ||--o{ models : "删供应商连带删模型 (CASCADE)"
    models ||--o{ agents : "删模型仅解绑引用 (SET NULL)"
    agents ||--o{ agent_versions : "删 Agent 连带删版本 (CASCADE)"
    prompts ||--o{ prompt_versions : "删 Prompt 连带删版本 (CASCADE)"
    knowledge_bases ||--o{ documents : "删库连带删文档 (CASCADE)"
    knowledge_bases ||--o{ segments : "删库连带删分段 (CASCADE)"
    documents ||--o{ segments : "删文档连带删分段 (CASCADE)"
```

### 关系说明（与代码对照）

| 关系 | 代码位置 | 基数 | `ondelete` | 说明 |
|------|----------|------|-----------|------|
| `user_roles.user_id → users.id` | `role.model.user_roles` | N—1 | `CASCADE` | 用户删除时其全部挂接解除 |
| `user_roles.role_id → roles.id` | `role.model.user_roles` | N—1 | `CASCADE` | 角色删除时其全部挂接解除 |
| `role_permissions.role_id → roles.id` | `role.model.role_permissions` | N—1 | `CASCADE` | 角色删除时授权关系消失 |
| `role_permissions.permission_id → permissions.id` | `role.model.role_permissions` | N—1 | `CASCADE` | 权限码删除时授权关系消失（PRD V2 验收用例 6 的数据基础） |
| `models.provider_id → model_providers.id` | `model.model.LLMModel` | N—1 | `CASCADE` | 供应商删除 → 其模型全部删除 |
| `agents.model_id → models.id` | `agent.model.Agent` | N—1（可空） | `SET NULL` | 模型删除 → Agent 保留，`model_id` 置 NULL |
| `agent_versions.agent_id → agents.id` | `agent.model.AgentVersion` | N—1 | `CASCADE` | Agent 删除 → 版本快照全部删除 |
| `prompt_versions.prompt_id → prompts.id` | `prompt.model.PromptVersion` | N—1 | `CASCADE` | Prompt 删除 → 版本快照全部删除 |
| `documents.knowledge_base_id → knowledge_bases.id` | `knowledge.model.Document` | N—1 | `CASCADE` | 知识库删除 → 文档全部删除 |
| `segments.knowledge_base_id → knowledge_bases.id` | `knowledge.model.Segment` | N—1 | `CASCADE` | 知识库删除 → 分段全部删除 |
| `segments.document_id → documents.id` | `knowledge.model.Segment` | N—1 | `CASCADE` | 文档删除 → 分段全部删除 |

- `tools` 无外键，为独立资源表（与其他表无物理引用）。
- 关联表 `user_roles` / `role_permissions` 均为**双列复合主键**（`(user_id, role_id)` / `(role_id, permission_id)`），无自增 `id`、无 `created_at`/`updated_at`，与 `model.py` 一致。
- ORM 侧 `relationship(cascade="all, delete-orphan")`（`Agent.versions`、`KnowledgeBase.documents`、`Document.segments`）是**会话级 ORM 级联**，与数据库 `ondelete` 共同保证删父即删子；二者语义一致，无冲突。

---

## 3. 级联行为表（ondelete 策略 + 业务理由）

| FK | 策略 | 业务理由 |
|----|------|----------|
| `user_roles.user_id` | CASCADE | 用户注销即失去全部角色，不留悬挂挂接 |
| `user_roles.role_id` | CASCADE | 角色废弃时自动从所有用户处摘除 |
| `role_permissions.role_id` | CASCADE | 角色删除后授权无从谈起 |
| `role_permissions.permission_id` | CASCADE | 权限码删除后授权关系即刻消失——支撑 PRD V2 验收用例 6"删除权限码后持有者立即 403" |
| `models.provider_id` | CASCADE | 模型依附于供应商的端点/密钥，供应商移除则模型不可用，随删 |
| `agents.model_id` | **SET NULL** | Agent 是业务资产，模型下线/删除不应连带销毁 Agent；解除引用后 Agent 需重新选模型才能运行（`agents` 表 `model_id` 可空，与代码 `Mapped[int | None]` 一致） |
| `agent_versions.agent_id` | CASCADE | 版本快照依附 Agent 主体，主体删除则快照失去意义 |
| `prompt_versions.prompt_id` | CASCADE | 同上，版本随模板主体删除 |
| `documents.knowledge_base_id` | CASCADE | 三级级联第一级：删库删文档 |
| `segments.knowledge_base_id` | CASCADE | 分段双外键之一，删库直达分段 |
| `segments.document_id` | CASCADE | 三级级联第二级：删文档删分段 |

**SQLite 特别说明**：SQLite 默认**不启用外键约束**（需 `PRAGMA foreign_keys=ON`，且逐连接设置）；`ondelete` 声明在 SQLite 开发态实际不生效。开发态的删父删子行为依赖 ORM `cascade="all, delete-orphan"`（会话内统一 flush）。可选 MySQL（`docker/docker-compose.yaml`）默认启用外键，上述 `ondelete` 策略在 MySQL 上真实生效。该差异属既定双轨设计，**非不一致项**。

---

## 4. 验收自检（对照计划 Task 2 Step 3）

- [x] ER 图实体与 `model.py` 的 `__tablename__` 一一对应，15 张表无遗漏：users、roles、permissions、user_roles、role_permissions、model_providers、models、agents、agent_versions、prompts、prompt_versions、knowledge_bases、documents、segments、tools
- [x] 所有 FK 基数与 `ondelete` 与代码一致；未发现与 `model.py` 不一致处，**无需标注"变更建议"**（唯一约束/列级细节在 03 逐表核对）
- [x] 两张关联表复合主键在图中以"双 PK 列"标注，清晰可辨
