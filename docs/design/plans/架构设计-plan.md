# 架构设计计划书（Architecture Design Plan）

> **For Claude:** 本计划书遵循 writing-plans 方法编写，用于指导后续"架构设计文档"的产出。
> **输入依据:** `docs/prd/PROJECT_SPEC_V2.md`（V2 RBAC 需求）、`docs/PROJECT_SPEC.md`（V1 基线）、`AGENTS.md`（工程约定）。
> **重要约束:** 本轮只产出**设计文档**，不编写任何产品代码。

**Goal:** 产出一套完整、可评审的辰光 Agent 平台架构设计文档，固化已确定的前后端分离技术选型与边界，作为 UI 设计、数据库设计及后续实现的共同基线。

**Architecture:** 项目采用前后端分离（非单体）。前端为 React 生态的 PC Web 单页应用；后端为 Python + FastAPI 应用，配合 SQLAlchemy 2.0（async）与 Pydantic v2。架构文档需清晰描述分层、模块边界、认证授权链路、数据流与部署形态。

**Tech Stack:**
- 前端：React 19 + TypeScript + Vite + shadcn/Radix（`app/`，路径别名 `@/*`）
- 后端：Python 3.13 + FastAPI + SQLAlchemy 2.0 async + Pydantic v2（`src/`）
- 存储：开发期 SQLite + aiosqlite、fakeredis（内存）；可选 MySQL / Redis / MinIO（`docker/`）
- 认证：JWT（Bearer Token）；授权：权限码 + 依赖注入（PRD V2 用例 1/2）

---

## 0. 范围与边界（已定决策，不可在计划中推翻）

| # | 决策 | 来源 |
|---|------|------|
| A1 | 前后端分离，非单体；前端与后端为两个独立可启动进程 | 用户指定 |
| A2 | 仅 PC Web 端；**不设计**鸿蒙 / Android / iOS / 微信小程序任何形态 | 用户指定 |
| A3 | 前端 React 生态；后端 Python + FastAPI + SQLAlchemy + Pydantic | 用户指定 |
| A4 | 权限最终判定在后端；前端显隐仅为体验层 | PRD V2 §5.5 |
| A5 | 智能助手、审计日志、API Key、告警、多租户不在本轮范围 | PRD V2 §一·非目标 |

非目标（本计划书不做）：不产出 UI 原型页面（见 `UI设计-plan.md`）、不产出 ER/类图（见 `数据库设计-plan.md`）、不写实现代码。

---

### Task 1: 编写《系统总体架构》章节

**Files:**
- Create: `docs/design/architecture/01-overview.md`

**Step 1: 绘制总体架构分层图（用 Mermaid `flowchart` 文本描述，不产出图片）**

内容须包含四层与箭头指向：
- 客户端层：PC 浏览器（React SPA）
- 接入层：Vite dev server（开发）/ 静态托管（生产）+ CORS 边界（前端来源 `localhost:5173` / `localhost:3000` 请求后端 `localhost:8080`；白名单见 `src/main.py` 的 `allow_origins`）
- 应用层：FastAPI（`src/main.py` 应用工厂：lifespan、中间件、异常处理器、路由注册）
- 数据层：SQLAlchemy async engine（SQLite/MySQL）、fakeredis/Redis、可选 MinIO

**Step 2: 写明进程与启动边界**

- 后端：`uvicorn src.main:app --port 8080`；前端：`cd app && npm run dev`（5173）
- 一键启动编排：`start.bat` 的 5 阶段（Python 环境 → 后端依赖 → 数据库 → 前端依赖 → 启动服务 + `wait_ready.py` 就绪探测）
- 明确两个进程独立、通过 HTTP/JSON 通信，无共享内存

**Step 3: 验收标准**

- [ ] 图中有且仅有 PC 浏览器一种客户端，无任何移动端/小程序节点
- [ ] 明确标注前后端为独立进程、通信协议为 HTTP + JSON
- [ ] 标注 CORS 白名单来源（`src/main.py` 的 `allow_origins`，含 `localhost:3000` 与 `localhost:5173`）

---

### Task 2: 编写《后端架构》章节

**Files:**
- Create: `docs/design/architecture/02-backend.md`

**Step 1: 描述分层架构与依赖方向**

按 `AGENTS.md` 的五件套展开，逐层说明职责与依赖方向（单向，上层依赖下层）：
- `core/`：配置（`config.py` lru_cache 单例）、依赖注入（`deps.py`）、异常（`BizException` + 全局处理器）、日志、基类（Model/Repository/Schema）
- `infra/`：database（async engine/session）、cache、minio_client（**软依赖**，见下）
- `modules/`：11 个功能模块（user/auth/captcha/permission/role/provider/model/prompt/knowledge/tool/agent），每模块 model/schema/repository/service/api 五件套
- `middlewares/`：LoggingMiddleware；`utils/`：jwt_utils、password_utils

**Step 2: 描述关键横切设计**

- Repository 模式：`BaseRepository[T]` 的 CRUD + 分页（`get_page`）
- Service 模式：ORM → Pydantic Schema 转换
- 统一响应约定：HTTP 200 + body `{code, message, data}`；**例外** 401/403 用 HTTP 状态码（PRD V2 §2.3）
- MinIO 软依赖：未安装 minio 包时应用仍可启动，仅文件上传功能降级（与本轮已修复实现保持一致）

**Step 3: 描述认证授权链路（PRD V2 核心）**

- 认证：`get_current_user` 校验 Bearer JWT；白名单外的 `/api/v1` 端点均需登录
- 授权：`require_permission(code)` 依赖工厂 → superuser 放行 / 否则校验角色权限码集合 → 失败 403
- 权限加载：随请求 `selectin` 实时加载 User→Role→Permission，不做缓存
- 新增 `GET /api/v1/auth/me` 返回 `{user, permissions[]}` 供前端消费

**Step 4: 验收标准**

- [ ] 依赖方向单向、无循环依赖描述
- [ ] 401/403 例外约定与其余业务错误约定区分清楚
- [ ] 认证判定链与 PRD V2 §2.2 一致（含通配码匹配规则）

---

### Task 3: 编写《前端架构》章节

**Files:**
- Create: `docs/design/architecture/03-frontend.md`

**Step 1: 描述应用结构与路由**

- 技术栈表（React 19 / TS 严格模式 / Vite / shadcn-Radix / 路径别名 `@/*`）
- 目录职责：`src/pages/`（模块页面）、`src/services/`（API 层，`VITE_USE_MOCK` 切换 mock/真实）、`src/components/ui/`、`src/layouts/DashboardLayout.tsx`
- 路由结构（`App.tsx`）：登录页 + 主布局 + 各模块子路由；列出模块页面分组（agent/model/prompt/knowledge/tool/system/analytics/conversation）

**Step 2: 描述数据服务层与权限数据流（PRD V2 §5）**

- `services/api/client.ts`：401 → 清 token 跳 `/login`；403 → 抛带 `code:403` 的 Error 供 toast 消费
- `services/auth.ts`：登录返回 `permissions[]`（真实模式来自 `/auth/me`，Mock 模式固定 `["*"]`）
- `PermissionContext` + `usePermission()`：App 根部提供，菜单与按钮读取权限码
- 菜单/按钮显隐规则表（对应 PRD V2 §5.2/§5.3）

**Step 3: 明确"体验层非安全边界"**

- 单列一段声明：前端显隐不构成安全边界，最终判定永远在后端；403 全局兜底 toast 覆盖竞态

**Step 4: 验收标准**

- [ ] 仅 PC Web 端形态，未出现移动端/小程序路由或适配设计
- [ ] 权限数据流闭环：登录 → `/auth/me` → Context → 菜单/按钮
- [ ] 401 与 403 的前端行为分别描述且与 PRD V2 §2.3 一致

---

### Task 4: 编写《接口规范与数据流》章节

**Files:**
- Create: `docs/design/architecture/04-api-and-dataflow.md`

**Step 1: 定义统一接口约定**

- 路由前缀 `/api/v1`；请求/响应 JSON；分页参数（`PageParams` → `PageResult<T>`：items/total/page/page_size）
- 响应包装与错误码约定表；JWT 请求头格式
- 白名单端点表（PRD V2 §3.1）：login / captcha(GET,POST) / health

**Step 2: 描述三条核心端到端数据流（时序图文本）**

1. 登录流：验证码 → login → JWT + `/auth/me` → 权限入 Context → 跳工作台
2. 授权业务调用流：前端带 token 请求 → `get_current_user` → `require_permission` → 业务 Service → ORM → 响应
3. 无权限/未登录失败流：分别落到 401 跳登录、403 toast 停留

**Step 3: 验收标准**

- [ ] 每条时序图均标注了失败分支（401/403）
- [ ] 端点-权限码映射引用 PRD V2 §4.2 全量清单（可指向 PRD，不重复抄写）

---

### Task 5: 编写《部署与配置》章节

**Files:**
- Create: `docs/design/architecture/05-deployment.md`

**Step 1: 描述两种运行形态**

- 开发态（默认免 Docker）：SQLite `chenguang.db` + fakeredis，`start.bat` 一键启动
- 可选基础设施态：`docker/docker-compose.yaml` 提供 MySQL / Redis / MinIO；说明切换所需配置变更（`.env` → `DATABASE_URL`、缓存实现、MinIO 端点）

**Step 2: 配置项清单**

- 来自 `.env.example` / `config.py` 的关键项；前端 `app/.env.local`（`VITE_API_BASE`、`VITE_USE_MOCK`）

**Step 3: 验收标准**

- [ ] 明确默认开发态无需 Docker
- [ ] 配置来源与加载方式（lru_cache 单例）说明准确

---

### Task 6: 汇总、交叉校验与交付

**Files:**
- Create: `docs/design/architecture/README.md`（架构设计文档索引 + 修订记录）

**Step 1: 编写索引文档**

- 列出 01~05 各章节路径与一句话摘要；标注版本、日期、状态（待评审）
- 增加"与 PRD V2 的对应关系"表：PRD 章节 → 架构章节

**Step 2: 一致性自检清单（逐项打勾）**

- [ ] 全文无移动端 / Android / iOS / 鸿蒙 / 小程序设计
- [ ] 技术栈与用户指定（React + Python/FastAPI/SQLAlchemy/Pydantic）完全一致
- [ ] 未出现任何产品实现代码块（Mermaid/表格/文字描述除外）
- [ ] 所有已定决策（A1~A5）在文档中得到体现

**Step 3: 交付**
- 汇总本轮架构设计文档清单，交 `rongchuang-review-commit-push` 流程审核

---

## 依赖与顺序

Task 1 → Task 2/3/4（可并行编写）→ Task 5 → Task 6（汇总校验）。
本计划书产出的架构文档，作为 `UI设计-plan.md` 与 `数据库设计-plan.md` 的上游基线；三份计划可并行推进，但 UI/数据库文档不得与本文已定决策冲突。
