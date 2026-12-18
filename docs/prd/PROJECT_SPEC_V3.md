# 辰光Agent平台 — 项目说明书 V3（全量版）

> **本文档是全量版 PRD**：由 `docs/PROJECT_SPEC.md`（V1 基线）与 `docs/prd/PROJECT_SPEC_V2.md`（V2 RBAC 增量）整合而成，作为后续开发、测试、验收的**唯一完整依据**。
>
> - 版本：V3（2026-12）
> - 状态：待评审
> - 整合规则：V1 主体内容全部纳入并按"当前开发状态"更新（V1 §5.2 前端类型速查与 §八 关键依赖清单不重复抄录，以 V1 原文及 `docs/design/database/03-table-spec.md` 为准）；V2 的 RBAC 需求（权限模型、认证兜底、授权、权限驱动 UI、种子数据、验收用例）作为独立章节并入；两者冲突处以 V2 为准（V2 为增量修订，优先级更高）。
> - 非目标沿用 V2 声明：**智能助手**（V2 未展开需求，留待后续版本，本文档不包含其需求说明）、模块级"查看/操作"权限拆分、**多租户/数据行级隔离**。

---

## 一、项目概述

辰光Agent平台是一个**企业级 AI Agent 管理平台**，提供 Agent 全生命周期管理、知识库(RAG)管理、Prompt 工程、模型管理、工具编排、对话日志分析等能力。

项目采用**前后端分离**架构：

- **前端**：React 19 + TypeScript + Vite，位于 `app/` 目录（仅 PC Web 端，不设计移动端/小程序）
- **后端**：Python 3.13 + FastAPI（异步），位于 `src/`
- **数据库**：开发态 SQLite + aiosqlite（免 Docker）；可选 MySQL（`docker/docker-compose.yaml`），ORM 为 SQLAlchemy 2.0 异步
- **缓存**：开发态 fakeredis（内存实现，接口与 Redis 一致）；可选真实 Redis
- **对象存储**：可选 MinIO（`docker/`）
- **数据库迁移**：Alembic

### 当前开发状态（V3 整合后更新）

| 层 | 状态 |
|---|---|
| 后端 — RBAC 骨架（用户/角色/权限 CRUD、登录、验证码、JWT） | ✅ 已实现 |
| 后端 — RBAC 认证兜底 + 接口授权（`require_permission`、401/403 语义、`/auth/me`） | ⏳ 待实现（本文档 §六/§七，V2 核心需求） |
| 后端 — Agent/模型/Prompt/知识库/工具 业务模块 | ✅ 已实现（agent：CRUD/启停/发布/版本/回滚；prompt：CRUD/发布/版本/回滚；知识库：CRUD/重试/检索测试；工具：CRUD/启停/测试；模型/供应商：CRUD/连接测试） |
| 后端 — 对话日志、数据统计 | ❌ 待实现（前端仍走 Mock，见 §十一） |
| 后端 — 系统管理扩展（API Key、审计日志、告警规则、系统配置） | ❌ 待实现（非 V2 范围，见 §十一） |
| 前端 — 全部页面 UI + Mock 数据 | ✅ 已实现 |
| 前端 — 系统管理页（用户/角色/权限）对接真实后端 | ✅ 已实现 |
| 前端 — 权限驱动 UI（PermissionContext、菜单/按钮显隐、403 全局兜底） | ⏳ 待实现（本文档 §五.5，V2 核心需求） |

---

## 二、目录结构

```
chenguang-agent-platform/
├── .env / .env.example          # 后端环境变量
├── start.bat                    # 一键启动（GBK + CRLF，勿改编码）
├── bootstrap_db.py              # 建库/迁移/损坏时备份重建
├── init_data.py                 # 演示数据与种子（幂等；V2 需补齐 6 条权限码，见 §6.4）
├── alembic.ini                  # Alembic 配置
├── alembic/                     # 数据库迁移脚本
├── docker/                      # 可选基础设施（MySQL / Redis / MinIO）
├── src/                         # ===== 后端源码 =====
│   ├── main.py                  # FastAPI 应用工厂（lifespan、CORS、路由注册、异常处理器）
│   ├── core/                    # 配置、基类（Model/Repository/Schema）、依赖注入（deps.py）、异常、日志
│   ├── infra/                   # 数据库（SQLAlchemy async）、缓存、MinIO 客户端
│   ├── middlewares/             # LoggingMiddleware
│   ├── modules/                 # 11 个功能模块五件套（model/schema/repository/service/api）
│   │   └── user / auth / captcha / permission / role / provider / model / prompt / knowledge / tool / agent
│   └── utils/                   # jwt_utils、password_utils
├── app/                         # ===== 前端源码 =====
│   ├── .env.local               # VITE_API_BASE、VITE_USE_MOCK
│   └── src/
│       ├── App.tsx              # 路由定义（AuthGuard 包裹受保护路由）
│       ├── layouts/             # DashboardLayout（侧边栏 + 面包屑 + 内容区）
│       ├── pages/               # 页面组件（按模块分目录）
│       ├── components/ui/       # Shadcn UI 组件
│       ├── services/            # 数据服务层（Mock/API 无缝切换）
│       └── hooks/               # 自定义 Hooks
└── docs/                        # PRD / 设计文档 / 原型
```

---

## 三、后端架构详解

### 3.1 启动入口 (`src/main.py`)

启动命令：`uvicorn src.main:app --port 8080 --reload`

`create_app()`：1) 创建 FastAPI 实例；2) 注册 `LoggingMiddleware`；3) 注册全局异常处理器（`BizException` → HTTP 200 + 业务错误码；**例外：认证/授权类错误返回 HTTP 401/403，见 §5.3**）；4) 注册路由（统一 `/api/v1` 前缀）；5) `lifespan` 管理资源启停。CORS 白名单：`http://localhost:3000`、`http://localhost:5173`。

### 3.2 API 路由总览

| 前缀 | 模块 | 关键接口 |
|------|------|---------|
| `/api/v1/auth` | 认证 | `POST /login`；**V2 新增 `GET /me`（当前用户 + 权限码列表，见 §6.3）** |
| `/api/v1/captcha` | 验证码 | `GET /`、`POST /`（匿名白名单） |
| `/api/v1/users` | 用户 | CRUD、`GET /me`、`GET /search`、`PUT /{id}/roles` |
| `/api/v1/roles` | 角色 | CRUD、`GET /search`、`PUT /{id}/permissions` |
| `/api/v1/permissions` | 权限 | CRUD、`GET /search` |
| `/api/v1/agents` | Agent | CRUD、启动/停止、发布、版本、回滚（测试/监控当前仅前端 Mock，后端端点待实现，见 §十一） |
| `/api/v1/models` / `/api/v1/providers` | 模型/供应商 | CRUD、连接测试 |
| `/api/v1/prompts` | Prompt | CRUD、发布、版本、回滚 |
| `/api/v1/knowledge-bases` | 知识库 | 知识库/文档/分段 CRUD、重试、检索测试 |
| `/api/v1/tools` | 工具 | CRUD、启用/禁用、测试 |
| `GET /health` | 健康检查 | 匿名 |

### 3.3 分层架构（模块五件套）

```
modules/<module_name>/
├── api.py          # 路由层：接收请求 → 调用 Service → 封装 ResponseSchema 返回
├── service.py      # 业务层：业务逻辑 + 校验 → 调用 Repository
├── repository.py   # 数据层：继承 BaseRepository，特定查询
├── model.py        # ORM：继承 BaseModel（id/created_at/updated_at）
└── schema.py       # Pydantic：Create/Update/Read
```

### 3.4 核心基类

- **BaseModel**：`id`(BigInteger 自增)、`created_at`、`updated_at`
- **BaseRepository[T]**：`get_by_id`、`get_all`、`create`、`update`、`delete` + `get_page(offset, limit, keyword, search_fields)`
- **ResponseSchema[T] / PageResult[T]**：`{code, message, data}` / `{items, total, page, page_size}`

### 3.5 认证机制

1. **登录**：`POST /api/v1/auth/login`，提交 `{username, password, captcha_key, captcha_code}`；验证码 5 分钟过期，密码 bcrypt，JWT 有效期 30 分钟（HS256）
2. **接口鉴权（V2 强化）**：除 §6.4 白名单外，**所有 `/api/v1` 端点必须挂 `Depends(get_current_user)`**；`Authorization: Bearer <token>`，解码后按 `lazy="selectin"` 即时加载 User→Role→Permission 链（**不做缓存**，权限变更即时生效）
3. **授权（V2 新增）**：`src/core/deps.py` 新增依赖工厂 `require_permission(code)`：
   ```python
   def require_permission(code: str):
       """返回 FastAPI 依赖：要求当前用户持有权限码 code，否则 403"""
   ```
   端点声明方式：`Depends(require_permission("agent:*"))`；`is_superuser` 直接放行；失败抛 `BizException(code=403)`，由全局异常处理器映射为 HTTP 403

### 3.6 数据库模型关系

```
Users ──M:N──> Roles ──M:N──> Permissions
       (user_roles)     (role_permissions)
```

完整 15 张表的实体关系、级联策略与字段明细见 `docs/design/database/`（01 概念类图 / 02 ER 模型 / 03 表结构明细），此处不重复。

### 3.7 配置管理与迁移

- 配置：`.env` → `pydantic-settings`，`core/config.py:get_settings()` 为 `lru_cache` 单例
- 迁移：`alembic revision --autogenerate -m "msg"` → `alembic upgrade head`；`env.py` 复用 `settings.DATABASE_URL`；`bootstrap_db.py` 负责建库/迁移/损坏备份重建

---

## 四、前端架构详解

### 4.1 技术栈

React 19 + TypeScript 5.9（严格模式）+ Vite 7 + React Router v7 + Shadcn UI (Radix) + Tailwind v4 + 原生 fetch 封装；状态管理用 useState（无全局库，V2 权限数据用 React Context，见 §5.5）。

### 4.2 数据服务层（Mock/API 无缝切换）

`services/<module>.ts` 统一导出 `USE_MOCK ? mockService : apiService`；`USE_MOCK` 仅在 `VITE_USE_MOCK` 显式为 `'false'` 时关闭；类型定义集中于 `services/types/`（API 类型镜像后端 Pydantic Schema）。

### 4.3 路由结构

登录页独立（`/login`），其余由 `DashboardLayout` + `AuthGuard` 包裹；模块路由：dashboard / agents / models(+providers) / prompts / knowledge / tools / conversations / analytics / system(users/roles/permissions)。完整路由表见 V1 §4.3（`app/docs/00-架构总览.md` 同步维护）。

### 4.4 API 客户端 (`services/api/client.ts`)

- 自动注入 `Authorization: Bearer <token>`（localStorage）
- **401**：清 token → 跳 `/login`（已实现）
- **403（V2 新增）**：抛带 `code: 403` 的 Error，全局拦截弹红色 toast「无权限执行该操作」，停留原页面（覆盖"菜单可见但权限被收回"的竞态）
- 业务错误（HTTP 200 + 非 200 业务码）：抛 Error 由页面消费

---

## 五、权限模型（V2 核心，全量纳入）

### 5.1 权限码规范

采用种子数据（`init_data.py` PERM_DEFS）已定的**混合粒度**：

| 层级 | 权限码 | 说明 |
|------|--------|------|
| 业务模块（通配） | `agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*` | 持有即拥有该模块全部操作；`model:*` 同时覆盖供应商接口 |
| 系统模块（细粒度） | `user:list/create/update/delete`、`role:list/create/update/delete`、`role:assign`、`permission:list/create/update/delete` | 按操作拆分 |
| 超级用户 | `*`（通配） | 仅 `is_superuser=true` 隐式持有，跳过所有权限码检查，不入库 |

> 变更说明：现有种子缺 `role:create/update/delete` 与 `permission:create/update/delete` 共 6 条，需在 `PERM_DEFS` 中幂等补齐（§6.4）。

### 5.2 判定链

```
请求 → 已登录？（JWT 有效）
      否 → 401，前端清 token 跳 /login
      是 → user.is_superuser？
            是 → 放行
            否 → 加载 user → roles → permissions（每请求实时 selectin，不缓存）
                  端点所需权限码 ∈ 集合（"模块:*" 通配匹配 "模块:操作"）？
                    否 → 403
                    是 → 放行
```

### 5.3 错误返回约定（唯一允许的 HTTP 非 200 例外）

| 情形 | HTTP | 响应体 | 前端行为 |
|------|------|--------|---------|
| 未登录 / token 无效 / 过期 | **401** | `{"code": 401, "message": "未认证", "data": null}` | 清 token → 跳 `/login` |
| 已登录但无权限 | **403** | `{"code": 403, "message": "无权限执行该操作", "data": null}` | 全局 toast，停留原页面 |

其余业务错误维持 V1 约定：HTTP 200 + 业务错误码。

### 5.4 端点 ↔ 权限码映射（全量清单）

**用户模块**（`/api/v1/users`）：

| 端点 | 权限码 |
|------|--------|
| `POST ""` | `user:create` |
| `GET /search`、`GET /`、`GET /{user_id}`、`GET /{user_id}/roles` | `user:list` |
| `PUT /{user_id}/roles` | `role:assign` |
| `DELETE /{user_id}` | `user:delete` |
| `GET /me` | 仅登录（无权限码） |

**角色模块**（`/api/v1/roles`）：

| 端点 | 权限码 |
|------|--------|
| `GET /search`、`GET /`、`GET /{role_id}` | `role:list` |
| `POST ""` / `PUT /{role_id}` / `DELETE /{role_id}` | `role:create` / `role:update` / `role:delete` |
| `PUT /{role_id}/permissions` | `role:assign` |

**权限模块**（`/api/v1/permissions`）：

| 端点 | 权限码 |
|------|--------|
| `GET /search`、`GET /`、`GET /{id}` | `permission:list` |
| `POST ""` / `PUT /{id}` / `DELETE /{id}` | `permission:create` / `permission:update` / `permission:delete` |

**业务模块**（各模块全部端点共用同一通配码，"能看就全能做"——模块级查看/操作拆分为非目标）：

| 模块 | 路由前缀 | 权限码 | 覆盖端点 |
|------|---------|--------|---------|
| Agent | `/api/v1/agents` | `agent:*` | CRUD、启停、发布、版本、回滚、测试、监控 |
| 模型 | `/api/v1/models` | `model:*` | 模型 CRUD |
| 供应商 | `/api/v1/providers` | `model:*` | 供应商 CRUD、连接测试 |
| Prompt | `/api/v1/prompts` | `prompt:*` | CRUD、发布、版本、回滚 |
| 知识库 | `/api/v1/knowledge-bases` | `knowledge:*` | 知识库/文档/分段 CRUD、重试、检索测试 |
| 工具 | `/api/v1/tools` | `tool:*` | CRUD、启用/禁用、测试 |

> 注："覆盖端点"为该权限码的目标覆盖范围；Agent 的测试/监控、Prompt 的测试端点当前仅前端 Mock，后端端点待实现（§十一）。

### 5.5 前端权限驱动 UI

**数据流**：登录成功 → `GET /auth/me`（真实模式，返回 `{user, permissions[]}`；superuser 固定返回 `["*"]`）→ 存入 `PermissionContext`（React Context，`App.tsx` 根部提供）→ 侧边栏菜单/页面按钮经 `usePermission()` 读取。**Mock 模式**：`mock/auth.ts` 登录返回 `permissions: ["*"]`（admin 体验），现有演示行为不变。

**菜单显隐规则**：

| 菜单 | 显示条件 |
|------|---------|
| 工作台、对话日志、数据统计 | 仅登录（不挂权限码） |
| Agent 管理 | `agent:*` |
| 模型管理（模型+供应商） | `model:*` |
| Prompt 管理 | `prompt:*` |
| 知识库 | `knowledge:*` |
| 工具管理 | `tool:*` |
| 系统管理-用户/角色/权限 | `user:list` / `role:list` / `permission:list`（无码则隐藏对应子菜单项） |

**按钮规则**：无对应权限码的"新建/编辑/删除/发布/启停/测试"按钮**隐藏（非置灰）**，判断统一走 `usePermission()` 的 `has(code)`。

**实现层约定**：权限列表**在登录时拉取一次，页面不轮询/不长连接**；后端 403 判定每请求实时生效，前端菜单刷新时机为重新登录或手动 F5。

**边界声明**：前端显隐**不是安全边界**，只是体验层；权限最终判定永远在后端。全局 403 兜底 toast 覆盖竞态。

---

## 六、认证白名单与种子数据

### 6.1 认证用例（认证兜底）

V2 要求：除白名单外，所有 `/api/v1` 端点必须经过 `get_current_user`。现状：`user/me`、`knowledge` 模块已挂，`model`/`prompt`/`agent`/`tool`/`provider`/`role`/`permission` 未挂（未登录可调用）——本次全部补齐。

### 6.2 匿名白名单（不要求登录）

| 端点 | 说明 |
|------|------|
| `POST /api/v1/auth/login` | 登录 |
| `GET /api/v1/captcha` | 获取验证码 |
| `POST /api/v1/captcha` | 验证验证码（登录流程内部使用） |
| `GET /health` | 健康检查 |

其余全部端点均需登录。

### 6.3 新增端点：当前用户权限查询

```
GET /api/v1/auth/me
→ { "code": 200,
    "data": {
      "user": { id, username, name, email, is_active, is_superuser },
      "permissions": ["agent:*", "model:*", ...]   // 跨角色去重；is_superuser 固定 ["*"]
    } }
```

实现位置：`auth/api.py` + `auth/service.py`，供前端登录后一次性拉取。
> 注：现 `UserRead` 仅含 `id/username/email/is_active`，实现时需扩展补 `name`、`is_superuser` 两字段。

### 6.4 种子数据与演示账号

1. `init_data.py` PERM_DEFS **幂等补齐 6 条**（`role:create/update/delete`、`permission:create/update/delete`），不破坏已有开发库
2. 演示账号维持：`admin / 123456`（is_superuser，全权限）
3. 新增演示角色 `viewer`（只读）：挂 `user:list`、`role:list`、`permission:list`（**不挂**业务通配码，演示"能看用户、不能建用户"；详见 `docs/design/database/04-rbac-and-seed.md` 挂法表）
4. 现有 `operator` 角色：挂全部业务通配码 + 系统细粒度码中**除 delete 类**外的码（演示"能操作业务、不能删用户"）

---

## 七、验收用例（端到端）

| # | 前置 | 操作 | 期望 |
|---|------|------|------|
| 1 | 未登录 | 浏览器直调 `GET /api/v1/agents`（无 token） | 401；前端任何业务请求触发跳登录 |
| 2 | admin 登录 | 各模块页面操作 | 全部菜单可见、按钮可用、请求 200 |
| 3 | viewer（挂 `user:list`）登录 | 打开系统管理-用户 | 菜单可见、列表可查；"新建用户"按钮**不显示**；直调 `POST /users` 得 403 + toast |
| 4 | viewer 登录 | 打开侧边栏 | Agent 管理等未授权模块菜单**不显示** |
| 5 | 管理员在页面给 viewer 角色加 `agent:*` | viewer 刷新/重登 | Agent 菜单出现（按 §5.5 实现层约定：前端权限列表登录时拉取，不轮询；后端判定即时生效） |
| 6 | 管理员删除某权限码 | 该码持有者再次操作 | 403 立即生效（后端每请求实时加载） |

**认证专项**：不带 token 调 `GET /api/v1/models` → 401；过期/篡改 token → 401；登录成功后各端点 200。

**测试要求**：后端 pytest 覆盖 401 场景、403 场景、superuser 放行、权限实时生效；前端验证 `apiClient` 401/403 行为。

---

## 八、开发约定与规范

### 8.1 后端新增模块标准步骤

1. `src/modules/` 建模块目录 → 2. `model.py`（继承 BaseModel）→ 3. `schema.py`（Create/Update/Read）→ 4. `repository.py`（继承 BaseRepository，定义 SEARCH_FIELDS）→ 5. `service.py` → 6. `api.py`（**挂 `get_current_user` + `require_permission`，权限码按 §5.4 表**）→ 7. `main.py` 注册路由 → 8. `alembic/env.py` 导入模型 → 9. `alembic revision --autogenerate` + `upgrade head`

### 8.2 前后端响应格式

- 常规：HTTP 200 + `{"code": 200, "message": "success", "data": {...}}`；分页 data 为 `{items, total, page, page_size}`
- 业务错误：HTTP 200 + `{"code": 1xxxx, "message": "...", "data": null}`
- **例外（V2）**：认证/授权错误用 HTTP 401/403（§5.3），`apiClient` 不再将其当普通 fetch 失败吞掉

### 8.3 前端新增页面/服务步骤

页面：`pages/<module>/` 建组件 → `index.ts` 导出 → `App.tsx` 加路由 → `DashboardLayout.tsx` 加菜单（**按 §5.5 显隐规则挂权限码**）。服务：`types/` 定义类型 → `mock/` 与 `api/` 双实现 → 模块入口按 `USE_MOCK` 切换导出。命名：组件 PascalCase、服务/类型文件 camelCase；路径别名 `@/` → `app/src/`。

---

## 九、环境搭建

**开发态（默认免 Docker）**：`start.bat` 一键启动（Python 环境 → 后端依赖 → 数据库（SQLite `chenguang.db` + 种子）→ 前端依赖 → 双服务 + 就绪探测）；后端 `uvicorn src.main:app --port 8080 --reload`，前端 `cd app && npm run dev`（5173）。

**可选基础设施态**：`docker compose -f docker/docker-compose.yaml up -d`（MySQL / Redis / MinIO），切换需调整 `.env`（`DATABASE_URL`、缓存实现、MinIO 端点）。详见 `docs/design/architecture/05-deployment.md`。

**健康检查**：`GET http://localhost:8080/health`（匿名）；前端 `http://localhost:5173`。

---

## 十、前端 API 接口规范

完整接口列表见 `app/docs/10-API接口规范.md`。通用响应格式与 §8.2 一致；`apiClient` 自动提取 `response.data`，后端返回 `{"code": 200, "data": {...}}` 即可。

---

## 十一、待实现功能清单（V3 整合后）

### 待实现（有明确需求定义）

| # | 项 | 需求位置 |
|---|----|---------|
| 1 | RBAC 认证兜底 + 接口授权 + `/auth/me` + 前端权限驱动 UI | 本文档 §五~§七（**当前版本核心交付**） |
| 2 | 种子数据 6 条权限码 + viewer 角色 | §6.4 |
| 3 | 对话日志后端（列表/详情/标注/导出），前端暂走 Mock | V1 原"待实现" |
| 4 | 数据统计后端（用量/费用/评估），前端暂走 Mock | V1 原"待实现" |
| 5 | 系统管理扩展：API Key、审计日志、告警规则、系统配置 | V1 原"待实现"（非 V2 范围） |
| 6 | 前端表单校验（React Hook Form + Zod）、Recharts 图表 | V1 原"前端待完善" |

### 明确不做（非目标）

- 智能助手：留待后续版本（V2 未展开需求，本 PRD 不包含）
- 模块级"查看/操作"权限拆分（将来"只读用户"再细拆，§5.1 通配码设计已留扩展位）
- 多租户、数据行级隔离

---

## 十二、设计文档索引

| 文档 | 内容 |
|------|------|
| `docs/design/architecture/01~05 + README` | 架构设计（总体/后端/前端/接口数据流/部署，V2 权限链路含入） |
| `docs/design/database/01~05 + README` | 数据库设计（概念类图/ER/表结构/RBAC 种子/迁移） |
| `docs/design/ui/prototype/` | UI 静态原型（14 页 + 三套角色权限演示） |
| `docs/design/plans/*-plan.md` | 三份设计计划书 |
| `app/docs/00~10-*.md` | 前端各模块详细设计（V1 索引沿用） |

---

## 十三、变更记录

| 日期 | 变更 |
|------|------|
| 2026-03-19 | V1：前端对接真实后端（认证 + 系统管理） |
| 2026-03-20 | V1：业务模块页面对接新 API 类型；知识库完整功能（MinIO + 分段预览） |
| 2026-12 | V2：RBAC 认证兜底 + 接口授权 + 前端权限驱动 UI；智能助手列为后续版本 |
| 2026-12 | **V3：整合 V1 基线与 V2 增量，形成全量 PRD；更新开发状态表（业务模块已实现）；待实现清单重排；智能助手维持非目标** |
