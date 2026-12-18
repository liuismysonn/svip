# 01 概念模型（领域类图）

> 数据库设计文档 01 / 05。
> 事实源：`src/modules/*/model.py`（ORM）、`docs/prd/PROJECT_SPEC_V2.md`（RBAC 数据需求）、`AGENTS.md`。
> 本层为**概念层**：只描述业务实体、属性与关系语义，不含数据库列类型、主外键等技术细节（物理层见 02/03）。

---

## 1. 实体总览（15 个）

与 `src/modules/*/model.py` 的 ORM 类一一对应（13 个实体类 + 2 个关联类；auth/captcha 模块无独立表）：

| # | 实体 | 所属域 | ORM 类（`model.py`） |
|---|------|--------|----------------------|
| 1 | User（用户） | 身份与权限 | `user.model.User` |
| 2 | Role（角色） | 身份与权限 | `role.model.Role` |
| 3 | Permission（权限） | 身份与权限 | `permission.model.Permission` |
| 4 | UserRole（用户-角色关联） | 身份与权限 | `role.model.user_roles` |
| 5 | RolePermission（角色-权限关联） | 身份与权限 | `role.model.role_permissions` |
| 6 | ModelProvider（模型供应商） | AI 资源 | `provider.model.ModelProvider` |
| 7 | LLMModel（大语言模型） | AI 资源 | `model.model.LLMModel` |
| 8 | Prompt（Prompt 模板） | AI 资源 | `prompt.model.Prompt` |
| 9 | PromptVersion（Prompt 版本） | AI 资源 | `prompt.model.PromptVersion` |
| 10 | Agent（智能体） | AI 资源 | `agent.model.Agent` |
| 11 | AgentVersion（Agent 版本） | AI 资源 | `agent.model.AgentVersion` |
| 12 | KnowledgeBase（知识库） | 知识库 | `knowledge.model.KnowledgeBase` |
| 13 | Document（文档） | 知识库 | `knowledge.model.Document` |
| 14 | Segment（文档分段） | 知识库 | `knowledge.model.Segment` |
| 15 | Tool（工具） | AI 资源 | `tool.model.Tool` |

---

## 2. 领域类图

### 2.1 身份与权限域

```mermaid
classDiagram
    class User {
        +username
        +email
        +is_active
        +is_superuser
        +last_login
    }
    class Role {
        +code
        +name
        +description
    }
    class Permission {
        +code
        +name
        +description
    }
    class UserRole {
        +user
        +role
    }
    class RolePermission {
        +role
        +permission
    }
    User "0..*" -- "0..*" Role : 拥有(经 UserRole)
    Role "0..*" -- "0..*" Permission : 授权(经 RolePermission)
```

**语义**

- `User` 与 `Role` 多对多；`Role` 与 `Permission` 多对多。两个多对多关系各以一个关联实体承载（`UserRole`、`RolePermission`），关联实体自身"同一对端点组合不重复"。
- `User.is_superuser` 标记超级用户：隐式持有通配码 `*`，跳过所有权限码检查；`*` **只存在于标记语义中，不入库**（PRD V2 §2.1）。
- 权限码全局唯一（以 `code` 为业务身份）；业务模块用通配码（`agent:*` 等），系统模块（user/role/permission）用细粒度码（PRD V2 §2.1）。

### 2.2 AI 资源域

```mermaid
classDiagram
    class ModelProvider {
        +name
        +type
        +status
        +endpoint
        +api_key
        +description
    }
    class LLMModel {
        +name
        +model_id
        +context_length
        +status
        +is_default
    }
    class Prompt {
        +name
        +category
        +content
        +version
        +status
    }
    class PromptVersion {
        +version
        +content
        +changelog
        +is_current
    }
    class Agent {
        +name
        +type
        +status
        +version
    }
    class AgentVersion {
        +version
        +config
        +changelog
        +is_current
    }
    class Tool {
        +name
        +type
        +status
    }
    ModelProvider "1" -- "0..*" LLMModel : 提供
    Prompt "1" -- "0..*" PromptVersion : 版本化
    Agent "1" -- "0..*" AgentVersion : 版本化
    LLMModel "1" -- "0..*" Agent : 被引用(可解绑)
```

**语义**

- `ModelProvider` 1—N `LLMModel`：一个供应商提供多个模型；供应商被删除时其模型随之移除（连带关系，物理层见 02）。
- `Prompt` 1—N `PromptVersion`、`Agent` 1—N `AgentVersion`：**发布即生成不可变快照**——版本创建后不再原地更新；回滚 = 把当前版本指针改指旧版本（新建/翻转 `is_current`，不改旧快照内容）。
- `Agent` N—1 `LLMModel`（可空）：Agent 绑定一个模型；模型被删除时 Agent 保留、模型引用解除（置空），而非连带删除。
- `Tool` 为独立资源类：不与其他 AI 资源构成表间引用关系（Agent 在配置层通过名称引用工具，属应用层约定）。

### 2.3 知识库域

```mermaid
classDiagram
    class KnowledgeBase {
        +name
        +status
        +document_count
        +segment_count
    }
    class Document {
        +file_name
        +file_type
        +status
        +segment_count
    }
    class Segment {
        +position
        +content
        +token_count
        +hit_count
    }
    KnowledgeBase "1" -- "0..*" Document : 包含
    Document "1" -- "0..*" Segment : 切分
    KnowledgeBase "1" -- "0..*" Segment : 归属(便于检索)
```

**语义**

- 三级级联：`KnowledgeBase` 1—N `Document` 1—N `Segment`；删除知识库连带删除其文档与分段。
- `Segment` 同时直接归属 `KnowledgeBase`（双外键）：检索按知识库维度组织，无需经文档中转；文档被删除时分段随之级联移除。
- 各级维护统计字段（`document_count`、`segment_count`）保持与下级行数一致。

---

## 3. 各实体业务语义说明

| 实体 | 职责 / 不变量 | 在 PRD V2 中的角色 |
|------|--------------|--------------------|
| **User** | 平台登录身份；`username`/`email` 业务唯一；`is_active` 控制能否登录；`is_superuser` 隐式持有 `*` | 权限判定起点：登录 → 加载其角色 → 权限码集合 |
| **Role** | 权限的分组载体；`code` 全局唯一；删除角色不影响用户本身 | 权限码经角色授予用户；演示角色 admin/operator/viewer |
| **Permission** | 权限码字典条目；`code` 全局唯一（混合粒度：通配 + 细粒度） | V2 补齐 6 条系统细粒度码（数据变更，见 04） |
| **UserRole** | 用户-角色多对多关联；同一 user-role 组合不重复 | 给用户挂角色 |
| **RolePermission** | 角色-权限多对多关联；同一 role-permission 组合不重复 | 给角色挂权限码；变更后**即时生效**（每请求实时加载） |
| **ModelProvider** | 供应商接入信息（端点、密钥、连接状态） | `model:*` 通配码覆盖供应商接口（含连接测试） |
| **LLMModel** | 模型目录；`model_id` 标识符唯一；有默认模型标记 | 模型 CRUD 需 `model:*` |
| **Prompt** | 提示词模板；当前版本号 + 状态（draft/published） | Prompt CRUD/发布/回滚需 `prompt:*` |
| **PromptVersion** | 不可变内容快照；`is_current` 标记当前版本 | 回滚 = 翻转 `is_current` |
| **Agent** | 智能体；绑定模型（可解绑）、JSON 配置、运行统计 | Agent 全操作需 `agent:*` |
| **AgentVersion** | 不可变配置快照 + changelog；`is_current` 标记当前版本 | 发布/回滚需 `agent:*` |
| **KnowledgeBase** | 知识库；分段/检索策略参数；统计字段 | 知识库全操作需 `knowledge:*` |
| **Document** | 已上传文档；处理状态机 pending→processing→completed/failed | 文档 CRUD/重试需 `knowledge:*` |
| **Segment** | 文档分段；位置、内容、Token/命中统计；直属知识库 | 检索测试需 `knowledge:*` |
| **Tool** | 工具目录（内置/HTTP API/自定义函数）；Function Calling 定义 | 工具 CRUD/启停/测试需 `tool:*` |

---

## 4. 与 PRD V2 权限模型的一致性说明

- 通配 + 细粒度混合粒度、`*` 仅由 `is_superuser` 隐式持有、权限码经 `User → Role → Permission` 链加载——与本图关系一致（PRD V2 §2.1/§2.2）。
- 概念层不含列类型与主外键技术细节；"组合不重复"的不变量在物理层以复合主键实现（见 02/03）。
- `model:*` 同时覆盖 provider 接口的语义在图中以"供应商属于 AI 资源域"体现，权限码字典详见 04。

## 5. 验收自检（对照计划 Task 1 Step 3）

- [x] 类图覆盖 15 个实体/关联（13 实体类 + 2 关联类，见 §1 表，与 `model.py` 逐一对应）
- [x] 三个子域关系完整，多重度（1/N/M:N）标注：`ModelProvider 1—0..* LLMModel`、`Prompt 1—0..* PromptVersion`、`Agent 1—0..* AgentVersion`、`LLMModel 1—0..* Agent`、`KnowledgeBase 1—0..* Document/Segment`、`Document 1—0..* Segment`、`User 0..*—0..* Role`、`Role 0..*—0..* Permission`
- [x] 只描述业务语义：属性仅列名称，无列类型；无主键/外键声明（"不重复""级联"以业务不变量语言表述，未落到 DDL）
- [x] 与 PRD V2 权限模型语义一致（§4）
