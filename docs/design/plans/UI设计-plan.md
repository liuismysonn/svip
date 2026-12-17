# UI 设计计划书（UI / Page Design Plan）

> **For Claude:** 本计划书遵循 writing-plans 方法编写，用于指导后续"静态页面原型"的产出。
> **输入依据:** `docs/prd/PROJECT_SPEC_V2.md`（权限驱动 UI）、`docs/design/ui/ChenguangAgentDesign.md`（设计系统）、`docs/design/plans/架构设计-plan.md`（前端架构基线）。
> **重要约束:** 本轮只产出**静态原型页面**（HTML + CSS + JavaScript）与设计说明文档，不编写 React 产品代码、不接后端。

**Goal:** 用原型设计工具产出一套覆盖辰光 Agent 平台全部页面、遵循既有设计系统、体现 PRD V2 权限驱动显隐规则的静态原型（HTML + CSS + JS），供评审与后续 React 实现参照。

**Architecture:** 原型为纯静态资源，独立存放于 `docs/design/ui/prototype/`，不依赖 Vite/React 构建。共享一份设计系统样式与交互脚本，页面通过统一的导航骨架串联；权限显隐通过一份模拟权限数据在 JS 层演示（体验层，非安全边界）。

**Tech Stack:** HTML5 + CSS3 + 原生 JavaScript（ES6+）；可选用 Mermaid/JSON 描述页面结构；无需框架、无需构建工具、无需后端。

---

## 0. 范围与已定约束

| # | 决策 | 来源 |
|---|------|------|
| U1 | 仅 PC Web 端静态页面；**不做**移动端/鸿蒙/Android/iOS/小程序适配 | 用户指定 |
| U2 | 页面技术形态为 HTML + CSS + JavaScript 静态原型 | 用户指定 |
| U3 | 视觉遵循既有设计系统（配色/字体/版式/组件） | `ChenguangAgentDesign.md` |
| U4 | 菜单与按钮按权限码显隐，提供"不同角色视图"演示 | PRD V2 §5 |
| U5 | 前端显隐为体验层，最终判定在后端；原型只需演示效果 | PRD V2 §5.5 |

设计系统基线（须沿用，不得另起炉灶）：
- 主色 `#2C3E50`、强调 `#EFA47F`、辅助 `#1ABC9C`、极浅灰 `#F5F5F5`、危险 `#D7393B`
- 字体 Inter（正文）+ Playfair Display（标题）；基础 16px、行高 1.5
- 侧边栏 240px、桌面 12 栅格；卡片圆角 4px / 内边距 16px；表格固定表头、隔行 `#F9F9F9`
- 交互细节：侧栏悬停折叠、行整行可点、搜索 500ms 延迟、删除二次确认、表单 blur 校验
- 可访问性：WCAG AA 对比度 ≥ 4.5:1、支持 `prefers-reduced-motion`、语义化标签

---

### Task 1: 搭建原型骨架与设计系统样式

**Files:**
- Create: `docs/design/ui/prototype/assets/tokens.css`（设计变量）
- Create: `docs/design/ui/prototype/assets/base.css`（重置 + 基础排版）
- Create: `docs/design/ui/prototype/assets/layout.css`（侧栏 + 顶栏 + 内容区骨架）
- Create: `docs/design/ui/prototype/assets/theme.css`（组件样式：卡片/表格/表单/按钮/弹窗/toast）

**Step 1: 编写 `tokens.css`**

将设计系统的颜色、字体、间距、圆角、阴影全部写成 CSS 自定义属性（如 `--color-primary: #2C3E50`），供所有页面引用，确保单一数据源。

**Step 2: 编写骨架样式**

- 240px 固定侧栏 + 自适应主区；顶栏含面包屑（分隔符用 `>`）；主区 12 栅格
- 侧栏折叠动画：`transform: translateX(0) / -240px` + `transition: .2s`

**Step 3: 编写组件样式**

卡片、表格（固定表头/隔行底色/选中蓝框/行尾隐藏式操作按钮）、表单（校验图标 + 文字并列、错误居中）、主/次/危险按钮、确认弹窗、红色 toast。

**Step 4: 验收标准**

- [ ] 所有颜色/字体来自 `tokens.css`，页面 CSS 中无硬编码主题色
- [ ] 桌面 12 栅格、侧栏 240px，无移动端断点（U1）
- [ ] 对比度满足 AA，`prefers-reduced-motion` 下有降级规则

---

### Task 2: 实现共享导航骨架与权限演示脚本

**Files:**
- Create: `docs/design/ui/prototype/assets/app-shell.js`（导航渲染 + 权限显隐）
- Create: `docs/design/ui/prototype/assets/perm-data.js`（模拟权限码数据）

**Step 1: 编写 `perm-data.js`**

定义三套演示角色及其权限码，对应 PRD V2 验收用例：
- `admin`：`["*"]`（superuser，全显示）
- `operator`：业务模块通配码 + 系统细粒度码（除 delete）
- `viewer`：仅 `user:list`/`role:list`/`permission:list`（能看用户、不能新建）

**Step 2: 编写 `app-shell.js`**

- 渲染侧栏菜单，按权限码过滤（规则表对齐 PRD V2 §5.2）：工作台/对话日志/数据统计仅登录可见；Agent/模型/Prompt/知识库/工具按各自 `模块:*` 显隐；系统管理三子菜单按 `user:list`/`role:list`/`permission:list` 显隐
- 页面内操作按钮按 `usePermission` 等价逻辑显隐（新建/编辑/删除/发布/启停/测试），无码则**隐藏**（非置灰）
- 提供角色切换控件，切换即重渲染，演示"权限变更后菜单变化"
- 403 toast 演示函数（模拟竞态：菜单可见但接口无权限）

**Step 3: 验收标准**

- [ ] 三套角色切换后菜单/按钮显隐符合 PRD V2 §5.2/§5.3
- [ ] 无对应权限码的按钮是隐藏而非置灰
- [ ] 脚本内有"前端显隐非安全边界"的注释声明（U5）

---

### Task 3: 产出认证与框架类页面

**Files:**
- Create: `docs/design/ui/prototype/pages/login.html`（登录：账号密码 + 验证码）
- Create: `docs/design/ui/prototype/pages/dashboard.html`（工作台：统计卡片 + 概览）
- Create: `docs/design/ui/prototype/pages/profile.html`（个人中心）
- Create: `docs/design/ui/prototype/pages/settings.html`（系统设置）

**Step 1~3: 逐页产静态页面**

每页统一 `link` 引入 `assets/*.css`、`script` 引入 `app-shell.js`；页面骨架语义化（`<header>/<nav>/<main>/<section>`）；内容用静态 mock 数据填充（与 `docs/ui/` 原型数据风格一致）。
- 登录页：表单 blur 校验 + 验证码输入区 + 错误提示居中
- 工作台：统计卡片（暖色点缀）+ 表格结合，固定表头
- 设置页：系统名称/默认模型/温度等表单项（对应 V1 `app/src/services/types/system.ts`）

**Step 4: 验收标准**

- [ ] 4 页均可直接双击用浏览器打开、样式正确、无外部依赖
- [ ] 登录页表单交互（校验/错误提示）符合设计系统

---

### Task 4: 产出业务模块页面

**Files（按模块分组，每组一个 HTML，含列表/新建/详情/版本等视图切换）:**
- Create: `docs/design/ui/prototype/pages/agent.html`（Agent 管理：列表/创建/详情/监控/测试/版本/回滚）
- Create: `docs/design/ui/prototype/pages/model.html`（模型管理：模型列表/创建/测试 + 供应商管理）
- Create: `docs/design/ui/prototype/pages/prompt.html`（Prompt 管理：列表/编辑/版本/回滚）
- Create: `docs/design/ui/prototype/pages/knowledge.html`（知识库：知识库列表/文档/分段/检索测试）
- Create: `docs/design/ui/prototype/pages/tool.html`（工具管理：列表/启停/测试）

**Step 1: 逐页产出列表视图**

固定表头表格 + 搜索框（500ms 延迟占位）+ 行尾操作按钮（hover 显示）+ 分页控件。

**Step 2: 逐页产出创建/编辑表单与详情视图**

表单字段参照 V1 `app/src/services/types/*` 定义（如 AgentConfig 分组：模型/Prompt/RAG/工具/高级）；详情/版本视图展示只读信息 + 时间线。

**Step 3: 应用权限显隐**

每页的"新建/编辑/删除/发布/启停/测试"按钮由 `app-shell.js` 按权限码控制隐藏。

**Step 4: 验收标准**

- [ ] 5 个业务模块页面覆盖 V1 前端对应页面的核心视图
- [ ] 操作按钮显隐受权限脚本控制，viewer 视图下写操作按钮不可见
- [ ] 页面结构与 `架构设计-plan.md` 的路由分组一致

---

### Task 5: 产出系统管理与辅助页面

**Files:**
- Create: `docs/design/ui/prototype/pages/system-users.html`（用户管理：列表/新建/分配角色）
- Create: `docs/design/ui/prototype/pages/system-roles.html`（角色管理：列表/编辑/分配权限）
- Create: `docs/design/ui/prototype/pages/system-permissions.html`（权限管理：权限码列表/新建）
- Create: `docs/design/ui/prototype/pages/conversation.html`（对话日志：列表/详情，走 Mock）
- Create: `docs/design/ui/prototype/pages/analytics.html`（数据统计：用量/成本/评估，走 Mock）

**Step 1: 产出三张系统管理页**

用户/角色/权限三页体现 PRD V2 的细粒度权限码（user:create、role:assign、permission:delete 等）；viewer 视图下"新建用户"按钮不显示（对齐验收用例 3）。

**Step 2: 产出两张辅助页**

对话日志与数据统计 V2 仍走 Mock、菜单仅登录可见（不挂权限码，PRD V2 §5.4/§5.2）；页面用图表占位 + 表格。

**Step 3: 验收标准**

- [ ] 系统管理三子菜单按 `user:list`/`role:list`/`permission:list` 显隐
- [ ] 对话日志/数据统计无权限码门槛（仅登录）

---

### Task 6: 编写 UI 设计说明与索引、交叉校验

**Files:**
- Create: `docs/design/ui/prototype/README.md`（原型说明：目录结构、打开方式、角色切换演示步骤）
- Create: `docs/design/ui/prototype/pages-map.md`（页面清单 ↔ 权限码 ↔ PRD 验收用例映射表）

**Step 1: 编写说明文档**

- 如何用浏览器打开、如何切换角色演示权限显隐、原型与最终 React 实现的对应关系

**Step 2: 编写页面映射表**

列：页面文件 | 所属菜单 | 显示权限码 | 关键操作按钮 | 对应 PRD 验收用例编号

**Step 3: 一致性自检清单（逐项打勾）**

- [ ] 全部页面为 HTML+CSS+JS 静态资源，无 React/Vite/后端依赖
- [ ] 无任何移动端/小程序页面或适配（U1）
- [ ] 配色/字体/版式全部来自 `tokens.css`，与 `ChenguangAgentDesign.md` 一致
- [ ] 权限显隐与 PRD V2 §5 及验收用例 1~6 一致
- [ ] 所有页面可直接浏览器打开验证

**Step 4: 交付**
- 汇总原型页面清单，交 `rongchuang-review-commit-push` 流程审核

---

## 依赖与顺序

Task 1 → Task 2 → Task 3/4/5（可并行）→ Task 6（汇总校验）。
本计划依据 `架构设计-plan.md` 的前端架构基线与既有设计系统；页面权限规则严格对齐 PRD V2 §5。
