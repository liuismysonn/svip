# 01 系统总体架构

> 本文件是《辰光 Agent 平台架构设计》第 1 章。依据：`docs/design/plans/架构设计-plan.md`（Task 1）、`docs/prd/PROJECT_SPEC_V2.md`、`AGENTS.md`。
> 状态：待评审 · 日期：2026-12-17 · 版本：v1.0

## 1. 已定决策基线（不可推翻）

| # | 决策 | 说明 |
|---|------|------|
| A1 | 前后端分离，非单体 | 前端与后端是两个独立可启动进程，仅通过 HTTP/JSON 通信 |
| A2 | 仅 PC Web 端 | 不设计鸿蒙 / Android / iOS / 微信小程序任何形态；全文档无移动端节点 |
| A3 | 技术栈固定 | 前端 React 19 + TypeScript + Vite + shadcn/Radix；后端 Python 3.13 + FastAPI + SQLAlchemy 2.0 (async) + Pydantic v2 |
| A4 | 权限判定在后端 | 前端菜单/按钮显隐仅为体验层，最终防线在后端（PRD V2 §5.5） |
| A5 | 非目标 | 智能助手、审计日志、API Key、告警、多租户不在本轮范围（PRD V2 §一·非目标） |

## 2. 总体架构分层图

采用四层结构：客户端层 → 接入层 → 应用层 → 数据层。箭头自上而下表示请求流向；前后端两个独立进程（决策 A1）在图中分属"接入层宿主"与"应用层"。

```mermaid
flowchart TB
    subgraph client["客户端层（仅一种：PC 浏览器）"]
        BROWSER["PC 浏览器 · React 19 SPA<br/>TypeScript + Vite（dev server / 构建产物）"]
    end

    subgraph access["接入层"]
        VITE["前端宿主<br/>开发：Vite dev server :5173<br/>生产：静态托管 :3000"]
        CORS["CORS 边界（src/main.py）<br/>allow_origins:<br/>http://localhost:3000<br/>http://localhost:5173"]
    end

    subgraph app["应用层（后端进程：Python + FastAPI :8080）"]
        FACTORY["FastAPI 应用工厂 src/main.py:create_app()<br/>lifespan · 中间件 · 异常处理器 · 路由注册"]
        API["/api/v1 路由（11 个业务模块）+ /health"]
    end

    subgraph data["数据层"]
        DB["SQLAlchemy async engine<br/>开发：SQLite (aiosqlite, chenguang.db)<br/>可选：MySQL（docker）"]
        CACHE["缓存<br/>开发：fakeredis（内存）<br/>可选：Redis（docker）"]
        MINIO["对象存储：MinIO（docker，可选）<br/>软依赖，缺包时降级"]
    end

    BROWSER -- "HTTP + JSON（跨域）" --> VITE
    VITE -- "浏览器直连后端 / dev 代理" --> CORS
    CORS --> FACTORY
    FACTORY --> API
    API -- "SQL（async session）" --> DB
    API -- "缓存读写" --> CACHE
    API -- "文件上传/下载" --> MINIO
```

**要点：**

- 客户端层**有且仅有 PC 浏览器一种客户端**（决策 A2），无任何移动端 / 小程序节点。
- 接入层区分开发态（Vite dev server，端口 5173）与生产态（静态托管，典型端口 3000）；两者共用同一份后端 CORS 白名单：`http://localhost:3000` 与 `http://localhost:5173`（即 `src/main.py` 中 `CORSMiddleware` 的 `allow_origins`）。
- 应用层即 `src/main.py` 的应用工厂：注册 `lifespan`（启动时配置日志、探测 MinIO 桶；关闭时释放 DB 连接池）、中间件（`LoggingMiddleware`、CORS）、全局异常处理器，并挂载 11 个模块路由到 `/api/v1` 前缀。
- 数据层三类存储：关系库（默认 SQLite 文件库，免 Docker）、缓存（默认 fakeredis 内存实现，接口与 Redis 一致）、对象存储（MinIO，可选、软依赖）。

## 3. 进程与启动边界

| 项 | 命令 / 说明 |
|----|--------|
| 后端进程 | `uvicorn src.main:app --port 8080`（开发可加 `--reload`），Python 3.13，ASGI |
| 前端进程 | `cd app && npm run dev`（Vite，端口 5173）；本机执行策略禁 npm.ps1 时用 `npm.cmd run dev` |
| 一键启动 | 根目录 `start.bat`（GBK + CRLF） |

**两个进程相互独立，仅通过 HTTP + JSON 通信，无共享内存、无共享句柄**（决策 A1）。浏览器既可由 dev server 代理访问 API，也可直连 `http://localhost:8080`（受 CORS 白名单约束）。

### 3.1 `start.bat` 五阶段编排

1. **Python 环境**：定位解释器并校验核心依赖可导入（fastapi、uvicorn、aiosqlite、fakeredis、alembic、sqlalchemy），缺失时安装后端依赖。
2. **数据库**：运行 `bootstrap_db.py`（建库 / 迁移 / 损坏时备份重建），随后运行幂等演示数据脚本 `init_data.py`。
3. **前端依赖**：`npm.cmd install`（首次运行）。
4. **启动服务**：以独立窗口（`cmd /k`）分别启动后端（`python -m uvicorn src.main:app --host 127.0.0.1 --port 8080`）与前端（`npm.cmd run dev`）。
5. **就绪探测**：`wait_ready.py`（120 秒超时）轮询后端 `/health`，就绪后自动打开浏览器；不探测则后端崩溃时浏览器无法弹出。

## 4. 验收标准自查（Task 1）

- [x] 图中有且仅有 PC 浏览器一种客户端，无任何移动端/小程序节点（§2 分层图 + §1 决策 A2）
- [x] 明确标注前后端为独立进程（§3 表格）、通信协议为 HTTP + JSON（§2 箭头标注、§3 首段）
- [x] 标注 CORS 白名单来源：`src/main.py` 的 `allow_origins`，含 `http://localhost:3000` 与 `http://localhost:5173`（§2 接入层节点与要点第 2 条）
