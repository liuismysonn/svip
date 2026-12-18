# 04 RBAC 数据与权限码设计

> 数据库设计文档 04 / 05。
> 对齐 `docs/prd/PROJECT_SPEC_V2.md` §2.1（权限码规范）、§4.2（端点↔权限码映射）、§6（种子数据变更）与验收用例 3/4/6。
> 事实源：`init_data.py`（`ROLE_DEFS` / `PERM_DEFS` / `seed_auth`）。**本节全部为数据变更设计（种子/演示数据），不涉及表结构变更。**

---

## 1. 权限码字典（PRD V2 §2.1 全量，18 条）

### 1.1 业务模块通配码（5 条）

| 权限码 | 名称 | 说明 | 覆盖端点（PRD §4.2） |
|--------|------|------|----------------------|
| `agent:*` | Agent管理 | Agent 的增删改查、启动/停止/发布、版本、回滚 | `/api/v1/agents` 全部 |
| `model:*` | 模型管理 | 模型 CRUD；**同时覆盖供应商**（provider）CRUD 与连接测试 | `/api/v1/models` + `/api/v1/providers` |
| `prompt:*` | Prompt管理 | CRUD、发布、版本、回滚 | `/api/v1/prompts` 全部 |
| `knowledge:*` | 知识库管理 | 知识库/文档/分段 CRUD、重试、检索测试 | `/api/v1/knowledge-bases` 全部 |
| `tool:*` | 工具管理 | 工具 CRUD、启用/禁用、测试 | `/api/v1/tools` 全部 |

> 匹配规则：端点声明形如 `agent:list` 的细码时，持有 `agent:*` 即匹配（PRD §2.2）；V2 业务端点直接声明通配码。

### 1.2 系统模块细粒度码（13 条）

| 权限码 | 名称 | 端点（PRD §4.2） |
|--------|------|------------------|
| `user:list` | 查看用户 | `GET /users/search`、`GET /users`、`GET /users/{id}`、`GET /users/{id}/roles` |
| `user:create` | 创建用户 | `POST /users` |
| `user:update` | 修改用户 | 用户更新类操作 |
| `user:delete` | 删除用户 | `DELETE /users/{id}` |
| `role:list` | 查看角色 | `GET /roles/search`、`GET /roles`、`GET /roles/{id}` |
| `role:create` | 创建角色 | `POST /roles` |
| `role:update` | 修改角色 | `PUT /roles/{id}` |
| `role:delete` | 删除角色 | `DELETE /roles/{id}` |
| `role:assign` | 分配角色/权限 | `PUT /users/{id}/roles`、`PUT /roles/{id}/permissions` |
| `permission:list` | 查看权限 | `GET /permissions/search`、`GET /permissions`、`GET /permissions/{id}` |
| `permission:create` | 创建权限 | `POST /permissions` |
| `permission:update` | 修改权限 | `PUT /permissions/{id}` |
| `permission:delete` | 删除权限 | `DELETE /permissions/{id}` |

### 1.3 超级用户通配码

| 权限码 | 持有方式 | 说明 |
|--------|----------|------|
| `*` | `users.is_superuser=true` 隐式持有，**不入库、不入 permissions 表** | 判定链直接放行（PRD §2.2）；`GET /auth/me` 对 superuser 固定返回 `["*"]` |

**与 PRD §2.1 核对**：5 + 13 + 1 = 19 个码位，其中 `*` 不入种子；入库权限码 **18 条**，与 PRD §2.1 两行表格逐条一致，无多无少。

---

## 2. 种子数据补齐清单（相对 `init_data.py` 现状）

### 2.1 现状盘点（`init_data.py` 当前 `PERM_DEFS`，12 条）

已有：`user:list/create/update/delete`（4）、`role:list`、`role:assign`（2）、`permission:list`（1）、`agent:*`/`model:*`/`prompt:*`/`knowledge:*`/`tool:*`（5）。

### 2.2 补齐 6 条（PRD §6.1，**数据变更、幂等追加**）

在 `PERM_DEFS` 中新增（按 code 幂等：已存在则跳过，不破坏已有开发库）：

| # | code | name | description |
|---|------|------|-------------|
| 1 | `role:create` | 创建角色 | "" |
| 2 | `role:update` | 修改角色 | "" |
| 3 | `role:delete` | 删除角色 | "" |
| 4 | `permission:create` | 创建权限 | "" |
| 5 | `permission:update` | 修改权限 | "" |
| 6 | `permission:delete` | 删除权限 | "" |

补齐后 `permissions` 表共 18 条记录，与 §1 字典一致。幂等实现口径：以 `code` 唯一键 `INSERT ... ON CONFLICT DO NOTHING` / 先查后插；已存在的库只追加缺失码，**不回改、不删除**既有行。

### 2.3 演示角色挂法（PRD §6.2~6.4 + 验收用例 3/4）

| 角色 code | 角色名称 | 权限挂接（全量清单） | 演示语义 |
|-----------|----------|---------------------|----------|
| `admin` | 管理员 | `is_superuser=true`（admin 用户）；角色本身挂全部 18 码（现状即全挂，保留） | 用例 2：任意端点 200 |
| `viewer` | 只读用户（**新增角色**） | 仅 3 条 list 码：`user:list`、`role:list`、`permission:list`；**不挂任何业务通配码** | 用例 3："能看用户、不能建用户"——用户菜单可见、列表可查，"新建用户"按钮不显示，直调 `POST /users` → 403；用例 4：Agent 管理等未授权业务菜单不显示 |
| `operator` | 运营人员 | 全部 5 条业务通配码 + 系统细粒度码中**除 `user:delete`、`role:delete`、`permission:delete` 外**的 10 条 = 共 15 码（`user:list/create/update` 3 + `role:list/create/update/assign` 4 + `permission:list/create/update` 3 = 10 细粒度，+ 5 通配） | PRD §6.4"能操作业务、不能删用户" |

**与 `init_data.py` 现状的差异（变更点）**：

1. `ROLE_DEFS` 现只有 `admin`/`operator` 两个角色 → 需**新增 `viewer` 角色定义**（幂等：按 code 判重）。
2. 现 `seed_auth` 对 `operator` 只挂了 3 条 list 码（`viewer_perms` 集合）→ 需调整为上表 15 码；`viewer` 挂 3 码。
3. `admin` 维持 superuser 语义，其角色全码挂接保留（superuser 判定不依赖挂接，无害且便于角色查看）。

### 2.4 演示账号

- `admin / 123456`（`admin@example.com`，`is_superuser=true`）维持不变（PRD §6.2）。
- viewer / operator 角色的挂接仅定义在 `role_permissions`；演示登录账号按需由管理员在页面上创建并分配角色（种子数据不额外造普通用户，保持幂等边界最小）。

---

## 3. 生效机制（数据层视角，与 05 联动）

- 权限码经 `User → UserRole → Role → RolePermission → Permission` 链随每请求 `selectin` 加载，**变更即时生效、无缓存**（PRD §2.2，验收用例 4"无需重新登录"、用例 6"删码立即 403"）。
- 数据基础：`role_permissions` 双 FK 均 `ON DELETE CASCADE`（02 §3）——删权限码即删授权行，下一请求判定 403；删角色同理。
- 种子脚本幂等原则：只增不改（新码追加、新角色追加、缺的挂接补插），对已有开发库**零破坏**（PRD §6 注意事项）。

---

## 4. 验收自检（对照计划 Task 4 Step 3）

- [x] 权限码字典与 PRD V2 §2.1 逐条一致（18 条入库码 + `*` 隐式码，§1 两表与 PRD §2.1 两行表格 1:1，无多无少）
- [x] 种子变更标注为**数据变更、幂等、不破坏已有开发库**（§2.2/§2.3/§3，幂等口径到"按 code 判重 + 只增不改"粒度）
- [x] 演示角色权限集与验收用例 3/4 一致：viewer 仅 3 list 码 → 用例 3"看用户不能建用户"（`user:create` 未挂 → 403）与用例 4"Agent 菜单不显示"（`agent:*` 未挂 → 菜单隐藏）均成立；admin superuser → 用例 2
