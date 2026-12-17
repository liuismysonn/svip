# 辰光Agent平台 — 项目说明书 V2（RBAC 需求文档）

> 本文档是 `docs/PROJECT_SPEC.md`（V1）的增量修订版。V1 内容（项目概述、目录结构、前后端架构、开发规范）继续有效，本文档只描述 **V2 新增/变更的需求**，作为开发、测试、验收的依据。
>
> 版本：V2（2026-12）
> 状态：待评审
> 前置条件：V1 已实现的功能（登录、验证码、JWT、用户/角色/权限 CRUD）均已测试通过

---

## 一、V2 目标

V1 中 RBAC 只完成了"骨架"：登录认证可用，用户/角色/权限三套 CRUD 可用，但——

1. **认证兜底缺失**：`model`、`prompt`、`agent`、`tool`、`provider`、`role`、`permission` 等模块的路由没有挂 `get_current_user`，**未登录用户也可以调用**这些接口。
2. **授权完全未实现**：权限码表（`permission`）和角色-权限关联（`role_permissions`）已建好并种子化，但**没有任何接口校验调用者是否持有某权限码**，不存在"判断某用户是否有权操作某资源"的逻辑。

V2 的目标就是补齐这两点：

- **用例 1【认证】**：所有业务接口必须登录才能调用；未登录/ token 过期 → 拒绝并引导重新登录。
- **用例 2【授权】**：每个接口绑定一个权限码；调用者的权限码来自其角色；无对应权限码 → 拒绝。前端同时按权限码控制菜单与按钮显隐（体验层，最终防线在后端）。

### 非目标（本次不做）

- **智能助手**：明确留到后续版本，本文档不涉及。
- **模块级"查看/操作"权限拆分**：业务模块（Agent/模型/Prompt/知识库/工具）沿用现有的通配权限码 `模块:*`，有码即可全模块操作。将来需要"只读用户"时再细拆，不影响本次设计。
- **审计日志、API Key、告警规则**：属于 V1 待实现清单中的"系统管理扩展"，不在本次范围。
- **多租户、数据行级隔离**：不做。

---

## 二、权限模型设计

### 2.1 权限码规范

采用现有种子数据（`init_data.py` PERM_DEFS）已定的 **混合粒度**：

| 层级 | 权限码 | 说明 |
|------|--------|------|
| 业务模块（通配） | `agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*` | 持有即拥有该模块全部操作（增删改查、版本、测试、启停等） |
| 系统模块（细粒度） | `user:list`、`user:create`、`user:update`、`user:delete`、`role:list`、`role:create`、`role:update`、`role:delete`、`role:assign`、`permission:list`、`permission:create`、`permission:update`、`permission:delete` | 按操作拆分 |
| 超级用户 | `*`（通配） | 仅 `is_superuser=true` 的用户隐式持有，跳过所有权限码检查 |

**变更说明**：现有种子数据缺少 `role:create/update/delete` 与 `permission:create/update/delete` 共 6 条权限码，需在 `init_data.py` 的 `PERM_DEFS` 中补齐并重新执行种子脚本（幂等追加）。`model:*` 同时覆盖供应商（provider）接口。

### 2.2 判定链

```
请求 → 已登录？（JWT 有效）
        否 → 401，前端清 token 跳 /login
        是 → user.is_superuser？
              是 → 放行
              否 → 加载 user → roles → permissions，得到权限码集合
                    端点所需权限码 ∈ 集合（或集合含 "*"/"模块:*" 匹配"模块:操作"）？
                      否 → 403
                      是 → 放行
```

- 权限码加载方式：随 `get_current_user` 一次性 `lazy="selectin"` 加载（User→Role→Permission 链），**不做 Redis 缓存**（数据量小，角色-权限变更即时生效，不引入缓存一致性问题）。
- 匹配规则：端点声明的权限码若形如 `agent:list`，持有 `agent:*` 即匹配；业务模块端点直接声明 `agent:*` 通配码，匹配规则留作将来细拆时的扩展位。

### 2.3 错误返回约定

| 情形 | HTTP 状态码 | 响应体 | 前端行为 |
|------|------------|--------|---------|
| 未登录 / token 无效 / 过期 | **401** | `{"code": 401, "message": "未认证", "data": null}` | `apiClient` 已实现：清 token → 跳 `/login` |
| 已登录但无权限 | **403** | `{"code": 403, "message": "无权限执行该操作", "data": null}` | 全局拦截弹 toast（红色提示），停留原页面 |

说明：这是唯一允许使用 HTTP 非 200 状态码的例外场景（401/403 是浏览器/客户端识别认证语义的标准做法），其余业务错误维持 V1 约定（HTTP 200 + 业务错误码）。`apiClient` 需相应调整：不再把 401/403 当作普通 fetch 失败吞掉，401 走既有跳转逻辑，403 抛带 `code: 403` 的 Error 由页面/toast 层消费。

---

## 三、用例 1：认证（认证兜底）

**现状**：`user/me`、`knowledge` 模块已挂 `get_current_user`。
**V2 要求**：除白名单外，所有 `/api/v1` 端点必须经过 `get_current_user`。

### 3.1 匿名白名单（不要求登录）

| 端点 | 说明 |
|------|------|
| `POST /api/v1/auth/login` | 登录 |
| `GET /api/v1/captcha` | 获取验证码 |
| `POST /api/v1/captcha` | 验证验证码（登录流程内部使用） |
| `GET /health` | 健康检查 |

其余全部端点均需登录。

### 3.2 验收标准

- 不带 token 调用 `GET /api/v1/models` → 401
- 用过期/篡改 token 调用任意业务端点 → 401
- 登录成功后各端点正常返回 200

---

## 四、用例 2：授权（接口权限校验）

### 4.1 实现方式

在 `src/core/deps.py` 新增依赖工厂：

```python
def require_permission(code: str):
    """返回一个 FastAPI 依赖：要求当前用户持有权限码 code，否则 403"""
```

- 每个端点通过 `Depends(require_permission("agent:*"))` 声明所需权限码
- `is_superuser` 直接放行；非 superuser 检查其角色挂接的权限码集合
- 检查失败抛 `BizException(code=403, ...)`，由全局异常处理器映射为 HTTP 403

### 4.2 端点 ↔ 权限码映射（全量清单）

> 下表"所需权限码"即 `require_permission` 的参数。持有该码（或 superuser）即可调用。

**用户模块**（`/api/v1/users`）：

| 端点 | 所需权限码 |
|------|-----------|
| `POST ""` 创建用户 | `user:create` |
| `GET /search`、`GET /`、`GET /{user_id}` | `user:list` |
| `PUT /{user_id}/roles` 分配角色 | `role:assign` |
| `GET /{user_id}/roles` | `user:list` |
| `DELETE /{user_id}` | `user:delete` |
| `GET /me` | 仅登录（无权限码） |

**角色模块**（`/api/v1/roles`）：

| 端点 | 所需权限码 |
|------|-----------|
| `GET /search`、`GET /`、`GET /{role_id}` | `role:list` |
| `POST ""` | `role:create` |
| `PUT /{role_id}` | `role:update` |
| `DELETE /{role_id}` | `role:delete` |
| `PUT /{role_id}/permissions` 分配权限 | `role:assign` |

**权限模块**（`/api/v1/permissions`）：

| 端点 | 所需权限码 |
|------|-----------|
| `GET /search`、`GET /`、`GET /{id}` | `permission:list` |
| `POST ""` | `permission:create` |
| `PUT /{id}` | `permission:update` |
| `DELETE /{id}` | `permission:delete` |

**业务模块**（各模块全部端点统一一个通配码）：

| 模块 | 路由前缀 | 所需权限码 | 覆盖端点 |
|------|---------|-----------|---------|
| Agent | `/api/v1/agents` | `agent:*` | CRUD、启动/停止/发布、版本列表、回滚 |
| 模型 | `/api/v1/models` | `model:*` | 模型 CRUD |
| 供应商 | `/api/v1/providers` | `model:*` | 供应商 CRUD、连接测试 |
| Prompt | `/api/v1/prompts` | `prompt:*` | CRUD、发布、版本、回滚 |
| 知识库 | `/api/v1/knowledge-bases` | `knowledge:*` | 知识库/文档/分段 CRUD、重试、检索测试 |
| 工具 | `/api/v1/tools` | `tool:*` | 工具 CRUD、启用/禁用、测试 |

> 注：业务模块的**读操作**（列表/详情）与写操作共用同一通配码——即"能看就全能做"。这是 1. 非目标中已确认的取舍。

### 4.3 新增端点：当前用户权限查询

```
GET /api/v1/auth/me
→ {
    "code": 200,
    "data": {
      "user": { ...UserRead 字段（id/username/name/email/is_active/is_superuser） },
      "permissions": ["agent:*", "model:*", ...]   // 跨角色去重后的权限码列表；is_superuser 时固定返回 ["*"]
    }
  }
```

实现位置：`auth` 模块（`auth/api.py` + `auth/service.py`），供前端登录后一次性拉取。

### 4.4 验收标准

- 普通用户（仅有 `user:list` 的角色）调 `POST /users` → 403；调 `GET /users/search` → 200
- 角色分配权限后**无需重新登录**，下一次请求即生效（权限码随每次请求实时加载）
- admin（is_superuser）调任意端点 → 200
- 删除某权限码/角色后，持有该码的用户下一次请求即被 403

---

## 五、前端需求（权限驱动 UI）

### 5.1 权限数据流

```
登录成功 → GET /auth/me（真实模式）→ 得到 { user, permissions[] }
        → 存入 PermissionContext（React Context，App.tsx 根部提供）
        → 侧边栏菜单 / 页面按钮 通过 usePermission() 读取
```

Mock 模式：`mock/auth.ts` 的登录返回 `permissions: ["*"]`（Mock 即 admin 体验），保证 Mock 下所有菜单按钮可见，现有演示行为不变。

### 5.2 菜单显隐规则

| 菜单 | 显示条件 |
|------|---------|
| 工作台、对话日志、数据统计 | 仅登录（V2 不新增 conversation/analytics 后端路由，页面仍走 Mock，见 5.4） |
| Agent 管理 | `agent:*` |
| 模型管理（模型+供应商） | `model:*` |
| Prompt 管理 | `prompt:*` |
| 知识库 | `knowledge:*` |
| 工具管理 | `tool:*` |
| 系统管理-用户/角色/权限 | 对应 `user:list`、`role:list`、`permission:list`（无码则隐藏对应子菜单项） |

### 5.3 页面内操作按钮

列表页的"新建/编辑/删除/发布/启停/测试"等按钮：无对应权限码时**隐藏**（非置灰，避免诱导点击后 403）。判断方式统一：`usePermission()` 返回的 codes 数组，`has("agent:*")` 或 `has("user:create")`。

### 5.4 全局 403 兜底

`apiClient` 拦截 403 → 弹全局 toast「无权限执行该操作」。覆盖：菜单已显示但接口 403 的竞态（如刚被收回权限）。

### 5.5 约束与说明

- 前端显隐**不是安全边界**，只是体验层；权限的最终判定永远在后端
- 对话日志、数据统计模块 V2 仍无后端 API，继续走 Mock；其菜单显示只要求登录（不挂权限码）
- 路由守卫（`AuthGuard`）维持现状：401 已自动跳登录；V2 增加"已登录但无任何业务权限码"时，Dashboard 仍可见（工作台走 Mock），无权限的菜单自然不显示

---

## 六、种子数据与演示账号变更

1. `init_data.py` 的 `PERM_DEFS` 补齐 6 条缺失权限码（`role:create/update/delete`、`permission:create/update/delete`）
2. 演示账号维持：`admin / 123456`（is_superuser，全权限）
3. 新增演示角色 `viewer`（只读）：挂 `user:list`、`role:list`、`permission:list` + 各业务模块通配码（可选挂，用于演示"能看 Agent 列表但不能操作"需不挂 `agent:*`）——**具体挂法以验收场景 4.4 为准：viewer 演示"能看用户、不能建用户"**
4. 现有 `operator` 角色：挂全部业务模块通配码 + 系统细粒度码中除 `*:delete` 外的码（演示"能操作业务、不能删用户"）

> 注意：权限变更只改 `init_data.py`，执行脚本幂等，不破坏已有开发库。

---

## 七、交付物清单（开发阶段参考）

| 层 | 交付物 |
|----|--------|
| 后端 | `deps.py` 新增 `require_permission`；`exceptions`/全局异常处理支持 401/403 HTTP 状态；全部端点按 4.2 表挂权限依赖；`auth/me` 端点；白名单收敛 |
| 后端 | `init_data.py` 权限码补齐 + 演示角色调整 |
| 前端 | `PermissionContext` + `usePermission()` hook；`apiClient` 403 拦截 + 401 跳转复核；`auth.ts`（真实/Mock）返回 permissions；`DashboardLayout` 菜单显隐；各业务页面按钮显隐 |
| 测试 | 后端 pytest：401 场景、403 场景、superuser 放行、权限实时生效；`apiClient` 的 401/403 行为 |
| 文档 | 本文档（PRD）；`PROJECT_SPEC.md` V1 的"当前开发状态"表由实现阶段更新 |

---

## 八、验收用例（端到端）

| # | 前置 | 操作 | 期望 |
|---|------|------|------|
| 1 | 未登录 | 浏览器直调 `GET /api/v1/agents`（无 token） | 401；前端任何业务请求触发跳登录 |
| 2 | admin 登录 | 各模块页面操作 | 全部菜单可见、按钮可用、请求 200 |
| 3 | viewer（挂 `user:list`）登录 | 打开系统管理-用户 | 菜单可见、列表可查；"新建用户"按钮**不显示**；直调 `POST /users` 得 403 + toast |
| 4 | viewer 登录 | 打开侧边栏 | Agent 管理等未授权的模块菜单**不显示** |
| 5 | 管理员在页面给 viewer 角色加 `agent:*` | viewer 刷新页面 | Agent 菜单出现（无需重登，重新拉取 `/auth/me` 时机：登录时；权限变更后当前会话的权限列表在下一次登录刷新——**实现层约定：权限列表在登录时拉取，页面不轮询；变更立即生效指后端 403 判定，前端菜单刷新时机是重新登录或手动 F5**） |
| 6 | 管理员删除某权限码 | 该码持有者再次操作 | 403 立即生效 |

> 用例 5 的括号内为实现层约定：**前端权限列表在登录时获取一次**，不做轮询/长连接；后端 403 判定每请求实时。此约定已确认（见变更记录）。

---

## 九、变更记录

| 日期 | 变更 |
|------|------|
| 2026-12 | V2 首版：RBAC 认证兜底 + 接口授权 + 前端权限驱动 UI；智能助手列为后续版本 |
