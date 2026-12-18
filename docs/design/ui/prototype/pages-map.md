# 页面清单 ↔ 权限码 ↔ PRD 验收用例映射表

> 依据：`docs/design/plans/UI设计-plan.md` Task 6 Step 2；
> 权限规则对齐 `docs/prd/PROJECT_SPEC_V2.md` §5（菜单/按钮显隐）与 §八 验收用例；
> 路由分组对齐 `docs/design/plans/架构设计-plan.md` Task 3（agent/model/prompt/knowledge/tool/system/analytics/conversation）。

## 1. 菜单显隐规则（PRD V2 §5.2）

| 菜单 | 页面文件 | 显示权限码 | 说明 |
|------|---------|-----------|------|
| 工作台 | `pages/dashboard.html` | 仅登录（无权限码） | §5.2 第一行 |
| 对话日志 | `pages/conversation.html` | 仅登录（无权限码） | §5.2/§5.4，V2 仍走 Mock |
| 数据统计 | `pages/analytics.html` | 仅登录（无权限码） | §5.2/§5.4，V2 仍走 Mock |
| Agent 管理 | `pages/agent.html` | `agent:*` | 业务模块通配码 |
| 模型管理（模型+供应商） | `pages/model.html` | `model:*` | `model:*` 同时覆盖 provider 接口（§2.1） |
| Prompt 管理 | `pages/prompt.html` | `prompt:*` | 业务模块通配码 |
| 知识库 | `pages/knowledge.html` | `knowledge:*` | 业务模块通配码 |
| 工具管理 | `pages/tool.html` | `tool:*` | 业务模块通配码 |
| 系统管理-用户 | `pages/system-users.html` | `user:list` | 无码隐藏对应子菜单项（§5.2 末行） |
| 系统管理-角色 | `pages/system-roles.html` | `role:list` | 同上 |
| 系统管理-权限 | `pages/system-permissions.html` | `permission:list` | 同上 |
| 系统设置 | `pages/settings.html` | 仅登录（无权限码） | 全局参数页 |
| 个人中心 | `pages/profile.html` | 仅登录（无权限码） | `GET /users/me` 仅登录（§4.2） |
| 登录 | `pages/login.html` | 无（匿名白名单：`/auth/login`、`/captcha`，§3.1） | 独立入口，无侧栏骨架 |

## 2. 页面关键操作按钮 ↔ 权限码（PRD V2 §5.3/§4.2，无码则隐藏）

| 页面文件 | 按钮 | 权限码 |
|---------|------|--------|
| `agent.html` | 新建 / 编辑 / 发布 / 启停 / 测试 / 删除 / 版本发布 / 回滚 | `agent:*` |
| `model.html` | 新建 / 编辑 / 测试 / 删除（模型）；新建 / 连接测试 / 编辑 / 删除（供应商） | `model:*` |
| `prompt.html` | 新建 / 编辑 / 发布 / 删除；版本发布 / 回滚 | `prompt:*` |
| `knowledge.html` | 新建知识库 / 上传文档 / 重试 / 检索 / 删除 | `knowledge:*` |
| `tool.html` | 新建 / 编辑 / 启停（开关）/ 测试 / 删除 | `tool:*` |
| `system-users.html` | 新建用户 | `user:create`；编辑 | `user:update`；删除 | `user:delete`；分配角色 | `role:assign`（读列表需 `user:list`） |
| `system-roles.html` | 新建角色 | `role:create`；编辑 | `role:update`；分配权限 | `role:assign`；删除 | `role:delete`（读列表需 `role:list`） |
| `system-permissions.html` | 新建权限码 | `permission:create`；编辑 | `permission:update`；删除 | `permission:delete`（读列表需 `permission:list`） |

## 3. 三套演示角色 ↔ 权限码集合（`assets/perm-data.js`）

| 角色 | 权限码 | 对齐 |
|------|--------|------|
| `admin` | `["*"]`（is_superuser 全显示） | PRD V2 §六.2、验收用例 2 |
| `operator` | 业务通配码 `agent:*/model:*/prompt:*/knowledge:*/tool:*` + 系统细粒度码（**除** `user:delete/role:delete/permission:delete` 等 delete 码） | PRD V2 §六.4"能操作业务、不能删用户" |
| `viewer` | 仅 `user:list` / `role:list` / `permission:list` | PRD V2 §六.3、验收用例 3/4"能看用户、不能建用户" |

## 4. 页面 ↔ PRD 验收用例（§八）映射

| 用例 | 场景 | 原型体现位置 |
|------|------|-------------|
| 1（未登录 401 跳登录） | 纯后端/`apiClient` 行为，静态原型不模拟 401 流程；`login.html` 为登录入口，`README.md` 已注明该用例由前端 `apiClient` 401 拦截承担（清 token 跳 `/login`，§2.3） | `login.html` + `README.md` §6 |
| 2（admin 全可见） | 默认角色 admin：全部菜单、全部按钮可见，请求 200 | 所有页面默认态 |
| 3（viewer 看用户、不能建） | 切 viewer → 用户管理菜单可见、列表可查、"＋ 新建用户"按钮**隐藏**；页内"模拟 403 请求"按钮演示 `POST /users` 403 + 红色 toast | `system-users.html`（含用例 3 演示区） |
| 4（viewer 业务菜单不显示） | 切 viewer → Agent/模型/Prompt/知识库/工具五个菜单整组消失（"系统管理"组仍显示三个子项） | `app-shell.js` 菜单过滤（`renderSidebar`），任意页可验证 |
| 5（加 `agent:*` 后刷新出现） | 约定：权限列表登录时拉取一次、不轮询；菜单刷新时机为重新登录或 F5。原型以角色切换演示"菜单随权限码集合变化"（切换即重渲染） | `README.md` §3 步骤 5；`app-shell.js` `setRole` |
| 6（删权限码立即 403） | 权限管理页"删除"确认弹窗文案明示"持有者下次请求即 403"；各页 403 toast 演示全局兜底（§5.4 竞态覆盖） | `system-permissions.html` + `CG.cg403Toast()` |

## 5. 视图清单（每页 Tab）

| 页面 | 视图 Tab |
|------|---------|
| `agent.html` | 列表 / 新建·编辑（AgentConfig 分组：模型/Prompt/RAG/工具/高级，V1 `types/agent.ts`）/ 详情·监控 / 测试 / 版本·回滚（时间线） |
| `model.html` | 模型列表 / 新建模型 / 模型测试 / 供应商管理 |
| `prompt.html` | 列表 / 编辑（content + PromptVariable）/ 版本·回滚（时间线） |
| `knowledge.html` | 知识库列表 / 文档·分段 / 检索测试 |
| `tool.html` | 工具列表（启停开关）/ 新建·编辑（HttpApiConfig）/ 测试 |
| `system-users.html` | 用户列表 / 新建用户 / 分配角色 |
| `system-roles.html` | 角色列表 / 新建·编辑 / 分配权限 |
| `system-permissions.html` | 权限码列表 / 新建权限码 |
| `conversation.html` | 日志列表 / 对话详情（轮次时间线） |
| `analytics.html` | 单页：统计卡 + 趋势占位图 + 按 Agent 表 + 质量评估 |
| 其余（login/dashboard/profile/settings） | 单视图 |
