# 辰光 Agent 平台 · UI 设计静态原型（Prototype）

> 本目录是 `docs/design/plans/UI设计-plan.md` 的产物：一套覆盖平台全部页面的**纯静态原型**
> （HTML + CSS + 原生 JS），遵循 `docs/design/ui/ChenguangAgentDesign.md` 设计系统，
> 并演示 `docs/prd/PROJECT_SPEC_V2.md` §5 的权限驱动显隐规则。
> 供评审与后续 React 实现参照，**不含** React / Vite / 构建工具 / 后端依赖（计划 U2），**无移动端适配**（U1）。

---

## 1. 目录结构

```
docs/design/ui/prototype/
├── README.md                  # 本说明
├── pages-map.md               # 页面 ↔ 菜单 ↔ 权限码 ↔ PRD 验收用例映射表
├── assets/
│   ├── tokens.css             # 设计变量（颜色/字体/间距/圆角，单一数据源）
│   ├── base.css               # 重置 + 基础排版
│   ├── layout.css             # 侧栏 + 顶栏 + 内容区骨架（240px 侧栏、12 栅格）
│   ├── theme.css              # 组件样式（卡片/表格/表单/按钮/弹窗/toast/徽标/时间线）
│   ├── perm-data.js           # 三套演示角色的模拟权限码数据（模拟 /auth/me）
│   └── app-shell.js           # 导航渲染 + 权限显隐 + 角色切换 + 403 toast 演示
└── pages/                     # 14 个静态页面（双击浏览器即可打开）
    ├── login.html             # 登录（账号密码 + 验证码，blur 校验）
    ├── dashboard.html         # 工作台（统计卡片 + 概览表格，固定表头）
    ├── profile.html           # 个人中心
    ├── settings.html          # 系统设置（SystemSettings 表单项）
    ├── agent.html             # Agent 管理（列表/新建/详情/测试/版本/回滚）
    ├── model.html            # 模型管理（列表/新建/测试 + 供应商）
    ├── prompt.html            # Prompt 管理（列表/编辑/版本/回滚）
    ├── knowledge.html         # 知识库（列表/文档/分段/检索测试）
    ├── tool.html              # 工具管理（列表/启停/测试）
    ├── system-users.html      # 用户管理（列表/新建/分配角色，细粒度码）
    ├── system-roles.html      # 角色管理（列表/编辑/分配权限）
    ├── system-permissions.html# 权限管理（权限码列表/新建）
    ├── conversation.html      # 对话日志（列表/详情，Mock，仅登录可见）
    └── analytics.html         # 数据统计（用量/成本/评估，Mock，仅登录可见）
```

## 2. 打开方式

- **直接双击** `pages/` 下任意 `.html` 文件用浏览器打开即可（Chrome / Edge 均可），
  无需服务器、无外部网络依赖（字体 Inter / Playfair Display 若本机未安装则按
  `tokens.css` 中声明的顺序回退到系统字体）。
- 建议从 `pages/dashboard.html` 进入，经侧栏菜单串联浏览全部页面；
  登录页 `pages/login.html` 为独立入口（无侧栏骨架）。
- 各页面之间通过侧栏菜单、面包屑与视图内链接互联。

## 3. 角色切换与权限显隐演示步骤

每个带导航骨架的页面，**侧栏底部**有"演示角色"切换控件（模拟
`GET /auth/me` 返回的 `permissions[]`，数据在 `perm-data.js`）：

1. **admin（超级用户，`["*"]`）**：全部菜单、全部操作按钮可见（对应验收用例 2）。
2. 切换到 **operator（操作员）**：五个业务模块菜单可见，行尾"删除"类按钮消失
   （operator 不含任何 `*:delete` 码，PRD V2 §六.4"能操作业务、不能删用户"）。
3. 切换到 **viewer（只读，`user:list/role:list/permission:list`）**：
   - 业务模块（Agent/模型/Prompt/知识库/工具）菜单**整组消失**（验收用例 4）；
   - 系统管理仅剩三个子菜单；打开"用户管理"，"＋ 新建用户"按钮**不显示**（验收用例 3）；
   - 对话日志、数据统计菜单仍可见（仅登录可见，不挂权限码，§5.2/§5.4）。
4. **403 竞态演示**：在 agent / model / system-users 等页点"测试 403 toast"
   （或系统用户页"模拟 403 请求"）→ 右上角红色 toast「无权限执行该操作」
   （PRD V2 §5.4 全局兜底）。
5. **权限变更即时性（验收用例 5/6 的说明）**：前端权限列表在登录时拉取一次、
   不轮询；后端 403 判定每请求实时。原型中"删除权限码后 403 立即生效"由
   权限管理页的删除确认弹窗文案与 403 toast 演示表达。

> **声明（U5 / PRD V2 §5.5）**：本原型的权限显隐只是**体验层演示**，不是安全边界；
> 最终判定永远在后端（`require_permission`，401/403 约定见 PRD V2 §2.3）。
> 该声明同时写在 `perm-data.js` 与 `app-shell.js` 头部注释中。

## 4. 与最终 React 实现的对应关系

| 原型 | 对应 React 实现（`app/`，见 `架构设计-plan.md` 前端基线） |
|------|-----------------------------------------------------------|
| `assets/tokens.css` | 设计系统变量，映射到 shadcn/CSS 变量与 `ChenguangAgentDesign.md` |
| `app-shell.js` 侧栏渲染 | `src/layouts/DashboardLayout.tsx` 的菜单显隐逻辑 |
| `perm-data.js` | 真实模式 `GET /auth/me` 返回的 `permissions[]`（Mock 模式固定 `["*"]`） |
| 按钮 `[data-perm]` 显隐 | `PermissionContext` + `usePermission().has(code)`（PRD V2 §5.1/§5.3） |
| 红色 toast | `apiClient` 403 全局拦截（PRD V2 §5.4） |
| 登录页 | `src/pages` 登录页 + 验证码（`/auth/login`、`/captcha`） |
| 各业务页 | `src/pages` 下 agent/model/prompt/knowledge/tool/system/analytics/conversation 路由分组（与 `架构设计-plan.md` Task 3 路由结构一致） |

## 5. 交互细节对照（设计系统 §4，已在原型中实现）

- 侧栏折叠：顶栏"≡ 折叠"按钮 → `body.sidebar-collapsed`，`transform: translateX` + `transition .2s`；
- 行整行可点：表格行 `data-selectable` 点击切换选中蓝框；
- 搜索 500ms 延迟：各列表页搜索框 `CG.wireSearch`（占位提示"500ms 延迟"）；
- 删除二次确认：红色"删除"→ 确认弹窗（确认按钮亮红）；
- 表单 blur 校验：校验图标 + 文字并列，错误态红框。

## 6. 验收自检（Task 6 Step 3，逐项打勾）

- [x] 全部页面为 HTML+CSS+JS 静态资源，无 React/Vite/后端依赖（无任何 `fetch`/`import`/构建产物）
- [x] 无任何移动端/小程序页面或适配（`tokens.css`/`layout.css` 中无 `@media (max-width…)` 移动端断点，仅 `prefers-reduced-motion` 降级）
- [x] 配色/字体/版式全部来自 `tokens.css`（`#2C3E50/#EFA47F/#1ABC9C/#F5F5F5/#D7393B`、Inter+Playfair Display、240px 侧栏、12 栅格、卡片 4px 圆角），与 `ChenguangAgentDesign.md` 一致
- [x] 权限显隐与 PRD V2 §5 及验收用例 1~6 一致（映射见 `pages-map.md`；用例 1 为纯后端 401 场景，原型不覆盖后端行为，仅在登录页注释中说明"无 token 直接调接口将 401 跳登录"由 `apiClient` 承担）
- [x] 所有页面可直接浏览器打开验证（纯文件协议可用，仅引用相对路径 `../assets/*`）
