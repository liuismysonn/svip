# 02 后端架构

> 本文件是《辰光 Agent 平台架构设计》第 2 章。依据：`docs/design/plans/架构设计-plan.md`（Task 2）、`docs/prd/PROJECT_SPEC_V2.md`、`AGENTS.md`；结构已对照 `src/` 实际目录核实（只读）。
> 状态：待评审 · 日期：2026-12-17 · 版本：v1.0

## 1. 分层架构与依赖方向

后端位于 `src/`，按"基础设施 → 领域模块"分层，**依赖方向单向、自上而下，禁止下层反向依赖上层，模块之间不互相 import（只经 `core/` 共享契约协作）**：

```mermaid
flowchart TB
    subgraph main["src/main.py（应用工厂）"]
        F["create_app()：lifespan · 中间件 · 异常处理器 · 路由注册 · /health"]
    end

    subgraph modules["modules/（11 个功能模块，业务层）"]
        direction LR
        M1["user · auth · captcha"]
        M2["role · permission"]
        M3["provider · model · prompt"]
        M4["knowledge · tool · agent"]
    end

    subgraph core["core/（共享基础设施层）"]
        C1["config.py：pydantic-settings，get_settings() lru_cache 单例"]
        C2["deps.py：get_db · get_current_user · require_permission · PageParams"]
        C3["exceptions.py：BizException + register_exception_handlers"]
        C4["logger.py · base_model.py · base_repository.py · base_schema.py"]
    end

    subgraph infra["infra/（技术基础设施层）"]
        I1["database.py：SQLAlchemy 2.0 async engine / session / get_db"]
        I2["redis_cache.py：fakeredis（内存）/ 可选 Redis"]
        I3["minio_client.py：可选对象存储（软依赖）"]
    end

    subgraph aux["辅助层"]
        U1["middlewares/logging.py：LoggingMiddleware"]
        U2["utils/jwt_utils.py · utils/password_utils.py"]
    end

    F --> modules
    F --> core
    F --> infra
    modules --> core
    modules --> infra
    core --> infra
    core --> aux
```

### 1.1 各层职责

| 层 | 目录 | 职责 |
|----|------|------|
| 应用工厂 | `src/main.py` | 创建 `FastAPI` 应用：注册 `lifespan`（启动时 `setup_logger` + MinIO 桶探测；关闭时 `engine.dispose()`）、`LoggingMiddleware` 与 CORS 中间件、全局异常处理器、11 个模块路由（统一 `/api/v1` 前缀）与 `/health` |
| 业务模块层 | `src/modules/` | 11 个模块：user、auth、captcha、permission、role、provider、model、prompt、knowledge、tool、agent。标准模块为五件套：`model.py`（SQLAlchemy ORM）、`schema.py`（Pydantic v2）、`repository.py`（数据访问）、`service.py`（业务与 ORM→Schema 转换）、`api.py`（路由 + 依赖注入）。**轻量变体**：`auth`（api/schema/service，登录与 `/auth/me`，无独立 ORM 模型）与 `captcha`（api/schema/service，验证码走缓存存储，无 ORM 模型/仓库） |
| 共享基础设施层 | `src/core/` | 配置（`config.py`，`get_settings()` 为 `lru_cache` 单例）、依赖注入（`deps.py`：`get_db`、`get_current_user`、`require_permission`、`PageParams`）、异常（`BizException` + 全局处理器）、日志、基类（`base_model.py` / `base_repository.py` / `base_schema.py`） |
| 技术基础设施层 | `src/infra/` | `database.py`（async engine/session）、`redis_cache.py`（fakeredis，接口与 Redis 一致；可选切真实 Redis）、`minio_client.py`（软依赖，见 §2.4） |
| 辅助层 | `src/middlewares/`、`src/utils/` | `LoggingMiddleware`；`jwt_utils.py`（签发/校验 JWT + `oauth2_scheme` 从 `Authorization: Bearer` 头提取 token）、`password_utils.py`（密码哈希/校验） |

**无循环依赖**：`modules/` 只依赖 `core/` 与 `infra/`；`core/` 只依赖 `infra/`；`main.py` 组装一切，不被任何模块反向引用。

## 2. 关键横切设计

### 2.1 Repository 模式

`core/base_repository.py` 提供泛型基类 `BaseRepository[T]`：通用 CRUD + 分页 `get_page(offset, limit, keyword, search_fields)`。各模块 `repository.py` 继承并追加模块特有查询（如按外键过滤、版本快照查询）。分页入参统一由 `core/deps.py` 的 `PageParams`（`page` 从 1 开始、`page_size` ≤ 100、可选 `keyword`）经 `Depends` 注入，`offset` 由其动态计算。

### 2.2 Service 模式

Service 是 Repository 之上的薄层：编排 Repository 调用，负责 **ORM 对象 → Pydantic Schema** 的转换，并承载业务规则与 `BizException` 抛出点。API 层（`api.py`）只做路由声明、参数绑定与依赖挂载，不含业务逻辑。

### 2.3 统一响应约定与 401/403 例外（PRD V2 §2.3）

- **常规约定**：业务接口一律返回 **HTTP 200**，响应体为 `{"code": <业务码>, "message": ..., "data": ...}`；业务错误也维持 HTTP 200 + 非 0 业务码（V1 约定）。
- **例外（唯一允许 HTTP 非 200 的场景）**：认证/授权失败——
  | 情形 | HTTP | 响应体 |
  |------|------|--------|
  | 未登录 / token 无效 / 过期 / 用户不存在 / 已禁用 | **401** | `{"code": 401, "message": "未认证…", "data": null}` |
  | 已登录但无权限 | **403** | `{"code": 403, "message": "无权限执行该操作", "data": null}` |

  401/403 是浏览器/客户端识别认证语义的标准做法，由全局异常处理器把 `BizException(code=401/403)` 映射为对应 HTTP 状态码；其余业务错误仍走 HTTP 200 + 业务码。

### 2.4 MinIO 软依赖

`infra/minio_client.py` 在 minio SDK **未安装**时不会导致应用启动失败：`lifespan` 启动阶段对 `ensure_bucket_exists()` 的调用被 try/except 包裹，失败仅记录 error 日志；文件上传/下载类接口在运行时降级报错。应用其余功能不受影响（与本轮已修复实现保持一致）。

## 3. 认证授权链路（PRD V2 §2.2 / §4.1，核心）

### 3.1 认证（用例 1）

- 所有白名单外的 `/api/v1` 端点经 `Depends(get_current_user)` 保护：从 `Authorization: Bearer <token>` 头提取 JWT → `verify_jwt` 校验 → 按 `sub` 查用户 → 校验存在且 `is_active`；任一环节失败抛 `BizException(code=401)`。
- 匿名白名单（PRD V2 §3.1）：`POST /api/v1/auth/login`、`GET /api/v1/captcha`、`POST /api/v1/captcha`、`GET /health`；其余全部端点均需登录。

### 3.2 授权（用例 2）

- `core/deps.py` 提供依赖工厂 `require_permission(code)`：端点以 `Depends(require_permission("agent:*"))` 声明所需权限码。
- 判定失败抛 `BizException(code=403)`，由全局异常处理器映射为 HTTP 403。

### 3.3 判定链（与 PRD V2 §2.2 逐字一致）

```mermaid
flowchart TB
    REQ["请求到达（端点已挂 get_current_user + require_permission）"] --> AUTH{"已登录？（JWT 有效）"}
    AUTH -- "否：token 缺失/无效/过期" --> E401["401 → 前端清 token 跳 /login"]
    AUTH -- 是 --> SU{"user.is_superuser？"}
    SU -- "是 → 放行（通配码 "*"，跳过所有权限码检查）" --> OK["200 进入业务"]
    SU -- 否 --> LOAD["随请求一次性加载 user → roles → permissions<br/>（lazy='selectin' 实时加载，不做缓存）"]
    LOAD --> MATCH{"端点所需权限码 ∈ 权限码集合？<br/>或 集合含 '*' 匹配一切<br/>或 持有 '模块:*' 匹配 '模块:操作'"}
    MATCH -- 否 --> E403["403 无权限执行该操作"]
    MATCH -- 是 --> OK
```

要点：

- **通配码匹配规则**：端点声明 `agent:list` 时，持有 `agent:*` 即匹配；业务模块端点直接声明 `agent:*` 通配码，细粒度匹配规则留作将来扩展位。`*` 仅 `is_superuser=true` 用户隐式持有，直接放行。
- **权限加载方式**：`get_current_user` 随请求 `lazy="selectin"` 一次性加载 User→Role→Permission 链，**不做 Redis 缓存**——数据量小、角色-权限变更即时生效、不引入缓存一致性问题（PRD V2 §4.4：删除权限码/角色后，持有者下一次请求即 403，无需重新登录）。

### 3.4 当前用户权限查询端点（PRD V2 §4.3）

`GET /api/v1/auth/me`（实现于 `auth` 模块）→ 返回 `{ user: UserRead 字段, permissions[] }`：跨角色去重后的权限码列表；`is_superuser` 时固定返回 `["*"]`。供前端登录后一次性拉取（§5 前端权限数据流，见 03-frontend）。

## 4. 端点-权限码映射

全量映射清单见 **PRD V2 §4.2**（用户/角色/权限模块细粒度码 + 业务模块通配码 `agent:*`、`model:*`（覆盖 providers）、`prompt:*`、`knowledge:*`、`tool:*`；`GET /users/me` 仅登录）。本文档不重复抄写该表，实现时以其为唯一基线。

## 5. 验收标准自查（Task 2）

- [x] 依赖方向单向、无循环依赖：§1 分层图与"无循环依赖"段（modules → core/infra，core → infra，main 仅组装）
- [x] 401/403 例外约定与其余业务错误约定区分清楚：§2.3（常规 HTTP 200 + 业务码；401/403 为唯一非 200 例外，含响应体格式）
- [x] 认证判定链与 PRD V2 §2.2 一致（含通配码匹配规则）：§3.3 流程图与要点（JWT→superuser 放行→selectin 实时加载→`*`/`模块:*` 通配匹配，无缓存）
