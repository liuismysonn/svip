# 05 部署与配置

> 本文件是《辰光 Agent 平台架构设计》第 5 章。依据：`docs/design/plans/架构设计-plan.md`（Task 5）、`AGENTS.md`、`.env.example`、`src/core/config.py`、`app/.env.local`。
> 状态：待评审 · 日期：2026-12-17 · 版本：v1.0

## 1. 两种运行形态

```mermaid
flowchart LR
    subgraph dev["形态 1：开发态（默认，免 Docker）"]
        B1["uvicorn :8080"] --> D1["SQLite 文件库 chenguang.db<br/>(aiosqlite)"]
        B1 --> D2["fakeredis（进程内内存）"]
        B1 -. "MinIO 未安装 → 上传降级" .-> X1["文件上传不可用（其余功能正常）"]
    end

    subgraph prod["形态 2：可选基础设施态（docker compose）"]
        B2["uvicorn :8080"] --> D3["MySQL 8.4 :3306<br/>(chenguang, utf8mb4)"]
        B2 --> D4["Redis :6379（密码认证）"]
        B2 --> D5["MinIO :9000 / 控制台 :9001<br/>(桶 knowledge-docs)"]
    end

    START["start.bat 一键启动（开发态默认路径）<br/>5 阶段 + wait_ready.py 就绪探测"] -. 用于 .-> dev
    COMPOSE["docker compose -f docker/docker-compose.yaml up -d"] -. 用于 .-> prod
```

### 1.1 开发态（默认，无需 Docker）

- 数据库：SQLite 文件库 `./chenguang.db`，驱动 `aiosqlite`，**`config.py` 的 `DATABASE_URL` 属性当前硬编码返回 `sqlite+aiosqlite:///./chenguang.db`**（`.env` 中 MySQL 相关变量暂未参与该属性，见 §2 说明）。
- 缓存：fakeredis（内存实现，接口与 Redis 一致，重启即失——开发期可接受）。
- 对象存储：MinIO 未安装时应用仍可启动，仅文件上传/下载功能降级（02-backend §2.4）。
- 启动：`start.bat` 五阶段一键编排（Python 环境 → 数据库 bootstrap/init → 前端依赖 → 双进程启动 → `wait_ready.py` 就绪探测后打开浏览器）。

### 1.2 可选基础设施态

`docker/docker-compose.yaml` 提供三个可选真实服务：

| 服务 | 镜像 | 端口 | 要点 |
|------|------|------|------|
| MySQL | mysql:8.4 | 3306 | 库 `chenguang`、utf8mb4；数据卷挂载 |
| Redis | redis:latest | 6379 | `requirepass 123456`、appendonly |
| MinIO | elestio/minio | 9000 / 9001（控制台） | 桶 `knowledge-docs` |

启动方式：`docker compose -f docker/docker-compose.yaml up -d`。

**切换到该形态所需的配置变更**：

| 关注点 | 开发态默认值 | 切换后取值 |
|--------|------------|-----------|
| 数据库 | `DATABASE_URL` 硬编码 SQLite | 改为 `mysql+asyncmy://root:123456@127.0.0.1:3306/chenguang`（由 `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME` 环境变量拼装；注意当前 `config.py` 的 `DATABASE_URL` 属性未使用该拼装，属待实现位点，此处描述为切换目标而非现状） |
| 缓存 | fakeredis 内存 | 使用 `.env` 中 `REDIS_*` 连接真实 Redis（`localhost:6379`，密码 `123456`） |
| MinIO | 软依赖降级 | 安装 minio SDK 并按 `.env` 的 `MINIO_*` 连接 `localhost:9000` |

> 一致性备注：`docker-compose.yaml` 中 MinIO 密码为 `minioadmin123`，而 `.env.example` 的 `MINIO_SECRET_KEY` 为 `minioadmin`；启用真实 MinIO 时须以 `.env` 实际值对齐一侧（建议同步更新 `.env.example` 或 compose 文件，留待实现阶段处理）。

## 2. 配置项清单

### 2.1 加载机制

- 后端：`.env`（由 `.env.example` 复制而来）经 pydantic-settings `BaseSettings` 加载；`core/config.py` 的 `get_settings()` 以 **`lru_cache` 单例**缓存，进程内只实例化一次。
- 前端：`app/.env.local`（Vite 环境变量，构建/运行时注入 `import.meta.env`）。

### 2.2 关键配置项（来自 `.env.example` / `config.py`）

| 组 | 键 | 说明 / 默认 |
|----|----|------------|
| 应用 | `APP_NAME` / `APP_ENV` / `APP_DEBUG` | 应用名（辰光Agent）、环境（dev）、调试开关 |
| 数据库 | `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | MySQL 连接（`127.0.0.1:3306`，库 `chenguang`）；开发态 SQLite 硬编码不走此组 |
| 缓存 | `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_DB` | Redis（`localhost:6379`，密码 `123456`，db 0）；开发态 fakeredis 不使用 |
| MinIO | `MINIO_ENDPOINT` / `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` / `MINIO_BUCKET` / `MINIO_SECURE` | `localhost:9000`、桶 `knowledge-docs`、非 TLS；软依赖 |
| 日志 | `LOG_LEVEL` / `LOG_DIR` | `DEBUG` / `logs` |

### 2.3 前端配置（`app/.env.local` 现状）

| 键 | 当前值 | 语义 |
|----|--------|------|
| `VITE_API_BASE` | `http://localhost:8080/api/v1` | API 基址；代码缺省值为 `http://localhost:8080/api` |
| `VITE_USE_MOCK` | `false` | **仅当显式为字符串 `'false'` 时关闭 Mock**；缺省/其他值均走 Mock |

## 3. 验收标准自查（Task 5）

- [x] 明确默认开发态无需 Docker（§1 流程图"开发态（默认，免 Docker）" + §1.1，含 SQLite + fakeredis + start.bat 路径）
- [x] 配置来源与加载方式（lru_cache 单例）说明准确（§2.1：`.env` → BaseSettings → `get_settings()` `lru_cache`；前端 `import.meta.env`）
