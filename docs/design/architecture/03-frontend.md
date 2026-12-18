# 03 前端架构

> 本文件是《辰光 Agent 平台架构设计》第 3 章。依据：`docs/design/plans/架构设计-plan.md`（Task 3）、`docs/prd/PROJECT_SPEC_V2.md` §5、`AGENTS.md`。
> 状态：待评审 · 日期：2026-12-17 · 版本：v1.0

## 1. 应用结构与路由

### 1.1 技术栈（决策 A3，PC Web 唯一形态，决策 A2）

| 项 | 选型 |
|----|------|
| 框架 | React 19 + TypeScript（`tsconfig.app.json` 严格模式：`strict`、`noUnusedLocals`、`noUnusedParameters` 均为 true） |
| 构建 | Vite（dev server 端口 5173；`npm run build` / `npm run lint`） |
| UI | shadcn / Radix 组件（`src/components/ui/`） |
| 路由 | react-router（`BrowserRouter`） |
| 路径别名 | `@/*` → `./src/*` |
| Lint | ESLint 扁平配置（js.recommended + tseslint.recommended + react-hooks + react-refresh） |

### 1.2 目录职责

| 目录 | 职责 |
|------|------|
| `app/src/pages/` | 模块页面（agent / model / prompt / knowledge / tool / system / analytics / conversation 分组）+ 登录、工作台等 |
| `app/src/services/` | API 层：`api/`（真实模式）、`mock/`（Mock 模式）、`types/`（镜像后端 Pydantic Schema）、`config.ts`（`USE_MOCK` 开关：仅当 `VITE_USE_MOCK` 显式为 `'false'` 时走真实模式）、各服务文件按单例导出，内部按开关在 `api/*` 与 `mock/*` 间切换 |
| `app/src/components/` | 通用组件：`ui/`（shadcn/Radix）、`AuthGuard.tsx`（路由守卫：未登录跳 `/login`）、`Pagination.tsx` |
| `app/src/layouts/` | `DashboardLayout.tsx`：侧边栏菜单 + 主区 Outlet，菜单按权限码显隐（§2.3） |
| `app/src/hooks/` | 自定义 hooks（含 V2 新增的权限 hook，§2.2） |

### 1.3 路由结构（`App.tsx`）

- 布局外：`/login`（登录页）。
- 布局内：`<AuthGuard><DashboardLayout/></AuthGuard>` 包裹全部业务路由，模块子路由分组：
  - 工作台 / 个人：index（Dashboard）、`profile`、`settings`
  - Agent：`agents`、`agents/create`、`agents/:id`（详情/编辑/测试/版本/监控子路由）
  - 模型：`models`、`models/create`、`models/:id/edit`、`models/:id/test`、`models/providers`
  - Prompt：`prompts`、`prompts/create`、`prompts/:id/edit`、`prompts/:id/versions`
  - 知识库：`knowledge`、`knowledge/create`、`knowledge/:id`（详情/文档/分段/测试）
  - 工具：`tools`、`tools/create`、`tools/:id`
  - 对话日志：`conversations`、`conversations/:id`（V2 仍走 Mock，菜单仅要求登录）
  - 数据统计：`analytics`（usage/costs/evaluation，V2 仍走 Mock，菜单仅要求登录）
  - 系统管理：`system/users`、`system/roles`、`system/permissions`（API Key / 审计 / 告警页面不在 V2 范围，决策 A5）
  - 兜底：`*` → "页面开发中..."

## 2. 数据服务层与权限数据流（PRD V2 §5）

### 2.1 权限数据流（闭环）

```mermaid
flowchart LR
    LOGIN["登录成功<br/>（services/auth.ts 返回 token + permissions[]）"] --> ME["GET /auth/me<br/>（真实模式，拉取 { user, permissions[] }）"]
    ME --> CTX["存入 PermissionContext<br/>（React Context，App.tsx 根部提供）"]
    CTX --> USE["usePermission() hook<br/>（返回权限码集合 + has(code)）"]
    USE --> MENU["DashboardLayout 侧边栏菜单显隐"]
    USE --> BTN["各业务页面操作按钮显隐"]
```

- `services/auth.ts`：登录返回 `permissions[]`。真实模式来自 `GET /auth/me`；**Mock 模式固定 `["*"]`**（Mock 即 admin 体验，现有演示行为不变）。权限列表**在登录时获取一次，不做轮询/长连接**（PRD V2 §八 用例 5 实现层约定）；权限变更对前端菜单的生效时机为重新登录或手动刷新。
- `PermissionContext` + `usePermission()`：在 `App.tsx` 根部提供，菜单与按钮统一经 `has("agent:*")` / `has("user:create")` 判定。

### 2.2 `api/client.ts` 对 401/403 的处理（PRD V2 §2.3）

| 状态 | 前端行为 |
|------|---------|
| **401**（未登录 / token 无效 / 过期） | 清除本地 token（`tokenStorage.remove()`）→ 跳转 `/login`（既有逻辑，V2 复核保持） |
| **403**（已登录但无权限） | **不再当作普通失败吞掉**：抛出带 `code: 403` 的 `Error`，由页面 / 全局 toast 层消费（全局红色提示「无权限执行该操作」） |
| 其余 HTTP 200 + 业务错误码 | 抛 `Error(message)`，按常规业务错误提示 |

（注：当前实现仅处理 401；403 拦截为 V2 交付项，本节描述的是 V2 目标行为。）

### 2.3 菜单 / 按钮显隐规则（PRD V2 §5.2 / §5.3）

**菜单（`DashboardLayout` 侧边栏）：**

| 菜单 | 显示条件 |
|------|---------|
| 工作台、对话日志、数据统计 | 仅登录（V2 不新增 conversation/analytics 后端路由，页面仍走 Mock） |
| Agent 管理 | `agent:*` |
| 模型管理（模型 + 供应商） | `model:*` |
| Prompt 管理 | `prompt:*` |
| 知识库 | `knowledge:*` |
| 工具管理 | `tool:*` |
| 系统管理-用户 / 角色 / 权限 | 分别要求 `user:list`、`role:list`、`permission:list`（无码则隐藏对应子菜单项） |

**页面内操作按钮（列表页"新建/编辑/删除/发布/启停/测试"等）：**

- 无对应权限码时**隐藏**（非置灰，避免诱导点击后 403）；判定统一用 `usePermission()` 的 codes 数组 `has(code)`。

### 2.4 全局 403 兜底（PRD V2 §5.4）

`apiClient` 拦截 403 → 弹全局 toast「无权限执行该操作」，覆盖"菜单已显示但接口 403"的竞态（如权限刚被收回、前端列表未刷新）。

### 2.5 体验层声明（PRD V2 §5.5，决策 A4）

**前端菜单/按钮显隐仅为体验层，不构成安全边界。** 权限的最终判定永远在后端（`get_current_user` + `require_permission`，见 02-backend §3）；任何绕过 UI 直接调 API 的请求都会被 401/403 拒绝，全局 403 toast 兜底覆盖竞态。"已登录但无任何业务权限码"时 Dashboard 仍可见（工作台走 Mock），无权限菜单自然不显示。

## 3. 验收标准自查（Task 3）

- [x] 仅 PC Web 端形态，未出现移动端/小程序路由或适配设计（§1.1 明示 PC Web 唯一形态；全文无移动端节点、无响应式断点适配设计）
- [x] 权限数据流闭环：登录 → `/auth/me` → Context → 菜单/按钮（§2.1 流程图 + §2.1 要点）
- [x] 401 与 403 的前端行为分别描述且与 PRD V2 §2.3 一致（§2.2 表格：401 清 token 跳 `/login`；403 抛带 `code:403` 的 Error 供 toast 消费）
