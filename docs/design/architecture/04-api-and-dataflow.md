# 04 接口规范与数据流

> 本文件是《辰光 Agent 平台架构设计》第 4 章。依据：`docs/design/plans/架构设计-plan.md`（Task 4）、`docs/prd/PROJECT_SPEC_V2.md` §2.3 / §3.1 / §4.2 / §4.3。
> 状态：待评审 · 日期：2026-12-17 · 版本：v1.0

## 1. 统一接口约定

### 1.1 基础约定

| 项 | 约定 |
|----|------|
| 路由前缀 | 全部业务端点挂载 `/api/v1`（各模块 `router` 经 `main.py` 注册）；健康检查 `GET /health`（无前缀） |
| 传输格式 | 请求/响应均为 JSON（文件上传为 `multipart/form-data`，`Content-Type` 由浏览器自动设置） |
| 认证请求头 | `Authorization: Bearer <JWT>`（FastAPI `oauth2_scheme` 提取；白名单端点除外） |
| 分页 | 入参 `PageParams`（query：`page` 从 1 开始、`page_size` ≤ 100、可选 `keyword`）→ 出参 `PageResult<T>`：`{ items, total, page, page_size }` |

### 1.2 响应包装与错误码约定

| 场景 | HTTP 状态 | 响应体 | 说明 |
|------|----------|--------|------|
| 成功 | **200** | `{"code": 200, "message": "ok", "data": ...}` | 常规成功 |
| 业务错误 | **200** | `{"code": <业务码≠200/0>, "message": "...", "data": null}` | 维持 V1 约定，错误语义在 body 业务码中 |
| 未登录 / token 无效 / 过期 / 用户不存在 / 已禁用 | **401**（例外） | `{"code": 401, "message": "未认证…", "data": null}` | 唯一允许 HTTP 非 200 的认证场景（PRD V2 §2.3） |
| 已登录但无权限 | **403**（例外） | `{"code": 403, "message": "无权限执行该操作", "data": null}` | 同上，授权失败场景 |

即：**除 401/403 外不使用 HTTP 非 200 状态码传递业务错误**；401/403 是浏览器/客户端识别认证语义的标准做法，为唯一例外。

### 1.3 匿名白名单端点（PRD V2 §3.1，与之一致）

| 端点 | 说明 |
|------|------|
| `POST /api/v1/auth/login` | 登录 |
| `GET /api/v1/captcha` | 获取验证码 |
| `POST /api/v1/captcha` | 验证验证码（登录流程内部使用） |
| `GET /health` | 健康检查 |

**其余全部 `/api/v1` 端点均需登录**（未登录 → 401）。

### 1.4 端点 ↔ 权限码映射（全量清单）

端点-权限码的**全量映射表引用 PRD V2 §4.2**，不重复抄写。要点复述：

- 用户 / 角色 / 权限模块：细粒度码（`user:list/create/update/delete`、`role:list/create/update/delete/assign`、`permission:list/create/update/delete`）；`GET /users/me` 仅登录、无权限码。
- 业务模块：各模块全部端点统一一个通配码——`agent:*`、`model:*`（同时覆盖 `/providers`）、`prompt:*`、`knowledge:*`（`/knowledge-bases`）、`tool:*`；读/写共用同一通配码（"能看就全能做"，PRD 已确认的取舍）。
- 持有对应码或 `is_superuser` 即可调用；通配码匹配规则见 02-backend §3.3。

新增端点 `GET /api/v1/auth/me`（PRD V2 §4.3）：仅登录，返回 `{ user: UserRead, permissions[] }`（跨角色去重；`is_superuser` 时固定 `["*"]`），供前端登录后一次性拉取。

## 2. 三条核心端到端数据流（时序图）

### 2.1 登录流（验证码 → JWT → 权限入 Context → 工作台）

```mermaid
sequenceDiagram
    participant B as PC 浏览器 (React SPA)
    participant A as 前端 apiClient / auth 服务
    participant S as FastAPI 后端 (:8080)
    participant DB as 数据库 / 缓存

    B->>A: 填写用户名/密码，请求验证码
    A->>S: GET /api/v1/captcha（白名单，匿名）
    S-->>A: { code:200, data: {key, image} }
    A->>S: POST /api/v1/auth/login {username, password, captcha...}
    S->>DB: 校验验证码（缓存）+ 校验用户/密码
    alt 凭据或验证码错误（业务错误）
        S-->>A: HTTP 200 { code: 业务错误码, message }（前端提示重试）
    else 成功
        S-->>A: HTTP 200 { code:200, data: { access_token, user } }
    end
    A->>S: GET /api/v1/auth/me（Bearer token）
    S-->>A: { user, permissions[] }（superuser 固定 ["*"]）
    A->>B: 存 token + 权限码入 PermissionContext
    B->>B: 跳转 /（工作台，AuthGuard 通过）
```

失败分支：登录凭据错误走 HTTP 200 + 业务错误码；若 token 过期后调用 `/auth/me` → **401** → 清 token 跳 `/login`。

### 2.2 授权业务调用流（成功路径）

```mermaid
sequenceDiagram
    participant B as PC 浏览器
    participant A as 前端 apiClient
    participant G as get_current_user（依赖）
    participant P as require_permission(code)
    participant SVC as 模块 Service / Repository
    participant DB as 数据库

    B->>A: 点击操作（按钮已按权限码显示）
    A->>G: 请求 /api/v1/{...}（Authorization: Bearer <JWT>）
    G->>DB: 校验 JWT + 查用户（selectin 加载 User→Role→Permission）
    alt token 无效/过期/用户禁用
        G-->>A: **401** { code:401, "未认证" }
        A->>B: 清 token → 跳 /login（流程终止）
    else 已登录
        G->>P: 传递当前用户
        P->>P: is_superuser？是→放行；否→端点码 ∈ 权限码集合（含 "模块:*" 通配匹配）？
        alt 无权限
            P-->>A: **403** { code:403, "无权限执行该操作" }
            A->>B: 全局 toast（红色），停留原页面（流程终止）
        else 有权
            P->>SVC: 放行
            SVC->>DB: ORM 查询/写入（Repository）
            DB-->>SVC: 结果
            SVC-->>A: ORM → Pydantic Schema
            A-->>B: HTTP 200 { code:200, data } → 渲染
        end
    end
```

### 2.3 无权限 / 未登录失败流（401 与 403 对照）

```mermaid
sequenceDiagram
    participant B as PC 浏览器
    participant A as 前端 apiClient
    participant S as FastAPI 后端

    Note over B,A: 场景 1：token 缺失 / 过期 / 篡改
    A->>S: 任意业务请求（Bearer 无效或缺失）
    S-->>A: **401** { code:401, message:"未认证", data:null }
    A->>B: 清 localStorage token → 跳 /login（重新走 2.1 登录流）

    Note over B,A: 场景 2：已登录但权限码缺失（含权限刚被收回的竞态）
    A->>S: 业务请求（Bearer 有效，权限码不在集合中）
    S-->>A: **403** { code:403, message:"无权限执行该操作", data:null }
    A->>B: 抛带 code:403 的 Error → 全局 toast「无权限执行该操作」，**停留原页面**
```

两场景对照：401 = 认证层失败，**离开当前应用去登录**；403 = 授权层失败，**原地停留 + toast**。后端权限判定每请求实时（selectin 无缓存），前端权限列表仅登录时拉取一次（PRD V2 §八 用例 5 约定）。

## 3. 验收标准自查（Task 4）

- [x] 每条时序图均标注了失败分支：2.1 登录流（业务错误分支 + 401 复核）、2.2 业务调用流（alt 分支 401 / 403）、2.3 专述 401/403 失败流
- [x] 端点-权限码映射引用 PRD V2 §4.2 全量清单（§1.4，指向 PRD 未重复抄写全表，仅复述模块要点与新增 `/auth/me`）
