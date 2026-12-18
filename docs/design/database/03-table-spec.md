# 03 表结构明细

> 数据库设计文档 03 / 05。
> 事实源：`src/modules/*/model.py`、`src/core/base_model.py`。字段名与代码**逐字一致**。
> 类型列格式：`SQLAlchemy 类型 → SQLite 落法 / MySQL 落法`；"可空"以代码中 `nullable`（未标注即 NOT NULL）为准；"默认值"含 Python 侧 `default` 与数据库侧 `server_default`。

---

## 1. 逐表字段明细

### 1.1 users（`user.model.User`）

| 字段 | 类型（SQLite / MySQL） | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|----------------------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | 主键 |
| username | String(50) | | 否 | | 唯一 + 普通索引（`unique=True, index=True`） | 用户名 |
| email | String(100) | | 否 | | 唯一 + 普通索引 | 邮箱 |
| hashed_password | String(255) | | 否 | | | 密码哈希（bcrypt） |
| is_active | Boolean | | 否 | true（Python `default`） | | 是否启用 |
| is_superuser | Boolean | | 否 | false | | 超级管理员（隐式持有 `*`，见 04） |
| last_login | DateTime | | **是** | | | 最后登录时间 |
| created_at / updated_at | DateTime | | 否 | `func.now()`（server_default） | | BaseModel 公共列 |

### 1.2 roles（`role.model.Role`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| code | String(100) | | 否 | | **唯一** | 角色编码（`admin`/`operator`/`viewer`） |
| name | String(100) | | 否 | | | 角色名称 |
| description | String(200) | | **是** | | | 角色描述 |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

### 1.3 permissions（`permission.model.Permission`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| code | String(100) | | 否 | | **唯一** | 权限编码（全局唯一，混合粒度，见 04） |
| name | String(100) | | 否 | | | 权限名称 |
| description | String(200) | | **是** | | | 权限描述 |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

### 1.4 user_roles（`role.model.user_roles`，纯关联表）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| user_id | BigInteger | **PK（复合）**，FK → users.id | 否 | | 复合主键(user_id, role_id) | `ondelete=CASCADE` |
| role_id | BigInteger | **PK（复合）**，FK → roles.id | 否 | | 同上 | `ondelete=CASCADE` |

无自增 id、无 created_at/updated_at（SQLAlchemy `Table` 对象，非 `BaseModel` 子类）。

### 1.5 role_permissions（`role.model.role_permissions`，纯关联表）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| role_id | BigInteger | **PK（复合）**，FK → roles.id | 否 | | 复合主键(role_id, permission_id) | `ondelete=CASCADE` |
| permission_id | BigInteger | **PK（复合）**，FK → permissions.id | 否 | | 同上 | `ondelete=CASCADE` |

### 1.6 model_providers（`provider.model.ModelProvider`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| name | String(100) | | 否 | | | 供应商名称 |
| type | String(50) | | 否 | | | 枚举：openai / anthropic / aliyun / azure / local / custom |
| status | String(50) | | 否 | `disconnected`（Python `default`） | | 枚举：connected / disconnected / error |
| endpoint | String(500) | | 否 | | | API 端点地址 |
| api_key | Text | | **是** | | | API 密钥（代码注释标注"加密存储"，当前为明文落库——**变更建议**：落地加密逻辑或至少限权读取） |
| description | String(500) | | **是** | | | 供应商描述 |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

### 1.7 models（`model.model.LLMModel`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| name | String(100) | | 否 | | | 模型显示名称 |
| model_id | String(100) | | 否 | | **唯一** | 模型标识符（如 `gpt-4o`） |
| provider_id | BigInteger，FK → model_providers.id | | 否 | | （外键，代码未建普通索引——见 §2 建议） | 所属供应商，`ondelete=CASCADE` |
| capabilities | String(500) | | **是** | | | 能力标签，逗号分隔（function_call,vision,streaming） |
| context_length | Integer | | 否 | 4096 | | 上下文窗口大小 |
| status | String(50) | | 否 | `available` | | 枚举：available / unavailable / rate_limited |
| input_price | Numeric(10,6) | | 否 | 0 | | 输入价格（每 1K tokens） |
| output_price | Numeric(10,6) | | 否 | 0 | | 输出价格（每 1K tokens） |
| currency | String(10) | | 否 | `USD` | | 货币单位 |
| is_default | Boolean | | 否 | false | | 是否为默认模型 |
| description | Text | | **是** | | | 模型描述 |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

### 1.8 prompts（`prompt.model.Prompt`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| name | String(200) | | 否 | | | Prompt 名称 |
| description | String(500) | **是** | | | | 描述 |
| category | String(50) | | 否 | `general` | | 分类 |
| tags | JSON | | **是** | | | 标签，JSON 数组 |
| content | Text | | 否 | | | 正文内容 |
| variables | JSON | | **是** | | | 变量定义，JSON 数组 |
| version | String(50) | | 否 | `v0.1` | | 当前版本号 |
| status | String(50) | | 否 | `draft` | | 枚举：draft / published |
| created_by | String(100) | | **是** | | | 创建者（用户名字符串，非外键） |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

### 1.9 prompt_versions（`prompt.model.PromptVersion`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| prompt_id | BigInteger，FK → prompts.id | | 否 | | （外键，代码未建普通索引——见 §2） | `ondelete=CASCADE` |
| version | String(50) | | 否 | | | 版本号（不可变快照） |
| content | Text | | 否 | | | 该版本内容快照 |
| changelog | String(500) | | **是** | | | 变更说明 |
| is_current | Boolean | | 否 | false | | 是否为当前版本 |
| published_by | String(100) | | **是** | | | 发布者 |
| published_at | DateTime | | **是** | | | 发布时间 |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

### 1.10 agents（`agent.model.Agent`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| name | String(200) | | 否 | | | Agent 名称 |
| description | Text | | **是** | | | 描述 |
| type | String(50) | | 否 | | | 枚举：conversation / tool / analysis / creative / workflow |
| status | String(50) | | 否 | `draft` | | 枚举：active / inactive / error / draft |
| model_id | BigInteger，FK → models.id | | **是** | | （外键，代码未建普通索引——见 §2） | 关联模型，`ondelete=SET NULL`（删模型解绑，见 02） |
| config | JSON | | **是** | | | Agent 完整配置（JSON） |
| success_rate | Numeric(5,2) | | 否 | 0 | | 成功率 % |
| call_count_7d | Integer | | 否 | 0 | | 近 7 天调用次数 |
| version | String(50) | | 否 | `v0.1` | | 当前版本号 |
| created_by | String(100) | | **是** | | | 创建者（字符串） |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

### 1.11 agent_versions（`agent.model.AgentVersion`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| agent_id | BigInteger，FK → agents.id | | 否 | | （外键，代码未建普通索引——见 §2） | `ondelete=CASCADE` |
| version | String(50) | | 否 | | | 版本号（不可变快照） |
| config | JSON | | **是** | | | 该版本配置快照 |
| changelog | String(500) | | **是** | | | 变更说明 |
| is_current | Boolean | | 否 | false | | 是否为当前版本 |
| published_by | String(100) | | **是** | | | 发布者 |
| published_at | DateTime | | **是** | | | 发布时间 |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

### 1.12 knowledge_bases（`knowledge.model.KnowledgeBase`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| name | String(200) | | 否 | | | 知识库名称 |
| description | String(500) | | **是** | | | 描述 |
| status | String(50) | | 否 | `empty` | | 枚举：ready / indexing / error / empty |
| document_count | Integer | | 否 | 0 | | 文档数量（统计） |
| segment_count | Integer | | 否 | 0 | | 分段数量（统计） |
| embedding_model | String(100) | | 否 | `text-embedding-ada-002` | | 向量化模型 |
| chunk_method | String(20) | | 否 | `fixed` | | 分段方式：fixed / sentence / paragraph |
| chunk_size | Integer | | 否 | 500 | | 分段大小（tokens） |
| chunk_overlap | Integer | | 否 | 50 | | 重叠大小（tokens） |
| retrieval_strategy | String(20) | | 否 | `hybrid` | | 检索策略：vector / fulltext / hybrid |
| top_k | Integer | | 否 | 5 | | 返回结果数 |
| similarity_threshold | Float | | 否 | 0.7 | | 相似度阈值 |
| created_by | String(100) | | **是** | | | 创建者（字符串） |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

### 1.13 documents（`knowledge.model.Document`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| knowledge_base_id | BigInteger，FK → knowledge_bases.id | | 否 | | （外键，代码未建普通索引——见 §2） | `ondelete=CASCADE` |
| file_name | String(500) | | 否 | | | 文件名 |
| file_type | String(50) | | 否 | | | 枚举：pdf / docx / md / txt / html / csv |
| file_size | String(50) | | **是** | | | 文件大小（字符串，如 "4.2 KB"） |
| minio_path | String(1000) | | **是** | | | MinIO 存储路径 |
| status | String(50) | | 否 | `pending` | | 处理状态：pending / processing / completed / failed |
| segment_count | Integer | | 否 | 0 | | 分段数量（统计） |
| word_count | Integer | | 否 | 0 | | 字数（统计） |
| error_message | Text | | **是** | | | 错误信息 |
| uploaded_by | String(100) | | **是** | | | 上传者（字符串） |
| processed_at | DateTime | | **是** | | | 处理完成时间 |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

### 1.14 segments（`knowledge.model.Segment`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| knowledge_base_id | BigInteger，FK → knowledge_bases.id | | 否 | | （外键，代码未建普通索引——见 §2） | `ondelete=CASCADE` |
| document_id | BigInteger，FK → documents.id | | 否 | | （外键，代码未建普通索引——见 §2） | `ondelete=CASCADE` |
| position | Integer | | 否 | | | 在文档中的位置序号 |
| content | Text | | 否 | | | 分段内容 |
| word_count | Integer | | 否 | 0 | | 字数 |
| token_count | Integer | | 否 | 0 | | Token 数 |
| hit_count | Integer | | 否 | 0 | | 检索命中次数 |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

> **变更建议（非代码现状）**：前端类型 `app/src/services/types/knowledge.ts` 中 `Segment.keywords: string[]` 与 `RetrievalResult.keywords` 在后端 `model.py` **无对应列**（检索结果按应用层返回）。若后续需要关键词落库/检索，建议新增 `segments.keywords`（JSON，可空）——属变更建议，当前 15 张表设计**不含**该列。同理，前端 `KnowledgeBase` 类型中的 `vectorCount`/`storageSize`/`linkedAgentCount` 亦无对应列，属前端展示口径，如需要可另立变更。

### 1.15 tools（`tool.model.Tool`）

| 字段 | 类型 | 主键/外键 | 可空 | 默认值 | 索引/唯一 | 说明 |
|------|------|-----------|------|--------|-----------|------|
| id | BigInteger(variant INTEGER) | PK 自增 | 否 | 自增 | PK | |
| name | String(200) | | 否 | | **唯一** | 工具名称 |
| description | Text | | **是** | | | 工具描述 |
| type | String(50) | | 否 | | | 枚举：builtin / http_api / custom_function |
| status | String(50) | | 否 | `disabled` | | 枚举：enabled / disabled / error |
| config | JSON | | **是** | | | 工具配置（因类型而异，JSON） |
| function_definition | JSON | | **是** | | | Function Calling 定义（OpenAI 格式） |
| call_count_7d | Integer | | 否 | 0 | | 近 7 天调用次数 |
| success_rate | Numeric(5,2) | | 否 | 0 | | 成功率 % |
| avg_latency | Integer | | 否 | 0 | | 平均延迟 ms |
| created_by | String(100) | | **是** | | | 创建者（字符串） |
| created_at / updated_at | DateTime | | 否 | `func.now()` | | 公共列 |

---

## 2. 索引与约束设计

### 2.1 现有约束（以代码为准，"可据以建表"的最低集）

| 约束 | 位置 | 说明 |
|------|------|------|
| 唯一 + 普通索引 | `users.username`、`users.email` | 代码中显式 `unique=True, index=True`（唯一约束在 SQLite/MySQL 中本身即建索引，`index=True` 额外生成普通索引） |
| 唯一约束 | `roles.code`、`permissions.code`、`models.model_id`、`tools.name` | `unique=True`，隐含唯一索引 |
| 复合主键 | `user_roles(user_id, role_id)`、`role_permissions(role_id, permission_id)` | 天然防重复 |
| 外键 | 见 02 §2 关系表（11 条 FK） | 声明即约束（MySQL 生效；SQLite 需 `PRAGMA foreign_keys=ON`，见 02 §3） |

### 2.2 查询索引建议（**变更建议**，代码现状未建）

列表/搜索为高频路径（`BaseRepository.get_page` 的 keyword 检索 + 状态过滤 + 排序），建议按需在迁移中补充：

| 建议索引 | 表 | 理由 |
|----------|----|------|
| `ix_models_provider_id` | models | 按供应商筛选模型 |
| `ix_agents_model_id` | agents | 按模型反查 Agent；`SET NULL` 后大量 NULL 值亦利于排查 |
| `ix_agent_versions_agent_id` | agent_versions | 版本列表按 Agent 查询（`order_by id desc`） |
| `ix_prompt_versions_prompt_id` | prompt_versions | 版本列表按 Prompt 查询 |
| `ix_documents_knowledge_base_id`、`ix_segments_knowledge_base_id`、`ix_segments_document_id` | documents / segments | 知识库三级级联查询与统计 |
| 各表 `created_at`（按需） | 全部 | 排序/时间窗过滤；当前默认按 `id` 排序即可，属可选优化 |

> 说明：SQLite 的 `get_page` 默认按 `id` 排序且数据量小，上述索引在开发态并非必需；若切 MySQL 生产态，建议随迁移一并建立。属"变更建议"，不改变 15 张表字段结构。

### 2.3 枚举字段取值表（代码注释口径，字符串落库，无 CHECK 约束）

| 表.列 | 取值 |
|-------|------|
| model_providers.type | openai / anthropic / aliyun / azure / local / custom |
| model_providers.status | connected / disconnected / error |
| models.status | available / unavailable / rate_limited |
| prompts.status | draft / published |
| agents.type | conversation / tool / analysis / creative / workflow |
| agents.status | active / inactive / error / draft |
| knowledge_bases.status | ready / indexing / error / empty |
| knowledge_bases.chunk_method | fixed / sentence / paragraph |
| knowledge_bases.retrieval_strategy | vector / fulltext / hybrid |
| documents.file_type | pdf / docx / md / txt / html / csv |
| documents.status | pending / processing / completed / failed |
| tools.type | builtin / http_api / custom_function |
| tools.status | enabled / disabled / error |

> 枚举为应用层校验（Pydantic 层）+ 字符串存储，数据库无 CHECK 约束；MySQL 生产态亦建议保持该口径（便于取值演进），如需强约束可另行评估。

---

## 3. SQLite ↔ MySQL 类型映射对照（对应计划 D4）

| SQLAlchemy 类型 | SQLite 落法 | MySQL 落法 | 说明 |
|-----------------|-------------|-----------|------|
| `BigInteger().with_variant(Integer, "sqlite")` | `INTEGER`（仅 `INTEGER PRIMARY KEY` 支持自增） | `BIGINT` 自增 | 双轨主键的唯一差异点，`with_variant` 已处理 |
| `BigInteger`（FK 列） | `BIGINT`（亲和 INTEGER） | `BIGINT` | 与主键宽度一致 |
| `Integer` | `INTEGER` | `INT` | 计数/阈值字段 |
| `String(n)` | `VARCHAR(n)` | `VARCHAR(n)` | 长度按代码声明；MySQL 行大小 65535 字节限制内无冲突 |
| `Text` | `TEXT` | `TEXT`（超大内容可 `LONGTEXT`） | 正文/错误信息 |
| `Boolean` | `INTEGER`（0/1，SQLite 无原生布尔） | `TINYINT(1)` | 语义一致，跨库迁移值域不变 |
| `DateTime` | `DATETIME`（按类型亲和以 ISO-8601 文本存储） | `DATETIME` | 均存本地时间（代码未用 timezone-aware 类型；跨时区部署时属已知口径） |
| `JSON` | `TEXT`（SQLAlchemy JSON 适配器序列化为字符串） | `JSON`（MySQL 8.4 原生）或 `LONGTEXT` | 读写经同一 Python 适配器，双轨透明；MySQL 8.4 可用原生 JSON 获得校验 |
| `Numeric(p, s)` | `NUMERIC`（SQLAlchemy 侧 Decimal 转换） | `DECIMAL(p,s)` | 价格/成功率精确值；SQLite 下实际经 Python `decimal` 模块 |
| `Float` | `REAL` | `DOUBLE` | 相似度阈值等浮点 |
| `server_default=func.now()` | `DEFAULT CURRENT_TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | created_at 双库等价 |

**兼容策略**：开发态 SQLite（`sqlite+aiosqlite:///./chenguang.db`，免 Docker）与可选 MySQL 8.4（`docker/docker-compose.yaml`）共用同一套 ORM 模型；除主键 `with_variant` 外无分支代码。迁移脚本（Alembic autogenerate）以当前 `DATABASE_URL` 方言生成，切库时建议按目标方言各留一套或人工复核 DDL。

---

## 4. 验收自检（对照计划 Task 3 Step 4）

- [x] 15 张表全部有字段明细（§1.1~§1.15），字段名与 `model.py` 逐字一致（含 `call_count_7d`、`hit_count`、`file_size` 等易错名）
- [x] 主外键、唯一、可空、默认值齐全（§1 各表 + §2.1），可据以建表
- [x] 类型映射表（§3）覆盖全部用到的列类型：BigInteger/Integer/String/Text/Boolean/DateTime/JSON/Numeric/Float
- [x] 差异项均已标注"变更建议"：外键普通索引未建（§2.2）、`model_providers.api_key` 明文（§1.6）、前端 `keywords` 等未落库（§1.14 注）
