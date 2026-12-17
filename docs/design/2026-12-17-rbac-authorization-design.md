# RBAC 接口级授权 — 设计文档

日期：2026-12-17 ｜ 状态：待用户审查 ｜ 产物：`docs/prd/PROJECT_SPEC_V2.md`

## 1. 意图与背景

- 项目（辰光Agent平台）中，认证（登录 + JWT + 验证码）与 RBAC 数据模型（user/role/permission 五模块，M:N 关联）已交付。
- 缺口：**所有业务接口只校验"已登录"甚至完全不校验**（现状仅 `/users/me` 和知识库文档上传挂了 `get_current_user`，其余 ~70 条路由匿名可访问）——这是 fail-open 安全漏洞。
- 本次目标：补齐"授权"半块——**接口级权限校验 + 前端按权限码过滤菜单/按钮**，并以 PRD V2 固化完整需求基线。
- 智能助手（Agent 对话运行时）：仅在 PRD V2 中列为"后续"章节，**本轮不实现**。

## 2. 已定决策（对话中用户拍板）

| # | 决策 | 内容 |
|---|------|------|
| D1 | 授权方案 | 权限码 + `require_permission(code)` 依赖注入（方案 1），非角色粗粒度、非第三方库 |
| D2 | 权限码语义 | **前缀通配匹配**：种子数据中的 `agent:*` 等通配码可命中 `agent:publish` 等动作码；种子数据不改 |
| D3 | 无角色用户 | UI 新建用户自动分配"访客"只读角色（`user:list`/`role:list`/`permission:list`），开箱可读不可写 |
| D4 | 403 约定 | 沿用现有体系：HTTP 200 + body `code=403`（与 BizException 处理器一致），前端按 body code 区分 |
| D5 | 文档位置 | `docs/prd/PROJECT_SPEC_V2.md`；推送远程为 Gitee（用户确认过 GitHub 说法，实际 remote 是 Gitee） |

## 3. 设计

### 3.1 后端

1. **`src/core/deps.py` 新增 `require_permission(code: str)` 工厂**：
   ```python
   def require_permission(code: str):
       async def checker(user: User = Depends(get_current_user), db=Depends(get_db)):
           if user.is_superuser:
               return
           owned = {p.code for r in user.roles for p in r.permissions}
           def hit(c):  # 前缀通配匹配（D2）
               return c in owned or any(w in owned for w in (c.rsplit(':', 1) + [c]) if w.endswith(':*'))
           if not any(hit(c) for c in [code]):
               raise BizException(code=403, message=f"无权限: {code}")
       return checker
   ```
   匹配规则精确表述：请求码 `mod:action` 命中当且仅当 `mod:action ∈ owned` **或** `mod:* ∈ owned`。
   （实现细节属实现者；superuser 直接放行；`user.roles`/`role.permissions` 为 selectin 即时加载，每请求约 +2 查询，演示规模可接受，缓存不在本轮。）

2. **登录兜底（堵 fail-open）**：各模块 router 定义处 `APIRouter(prefix=..., dependencies=[Depends(get_current_user)])`，业务端点再显式挂 `require_permission`（FastAPI 依赖去重）。
3. **公开接口白名单**（不挂任何依赖）：`GET /health`、`POST /api/v1/auth/login`、`GET /api/v1/captcha`、`POST /api/v1/captcha`（验证）、`GET /api/v1/users/me`（仅登录态）。
4. **新增 `GET /api/v1/auth/me`**（仅登录态）：返回 `{is_superuser: bool, permission_codes: [str]}`，作为前端菜单/按钮过滤的数据源（审查发现 H1：现有 `/users/me` 的 `UserRead` 不含权限信息）。
5. **新建用户自动分配访客角色**（D3）：`user/service.py` 的 `create_user` 中，用户无显式指定角色时自动绑定 code=`viewer` 角色；`init_data.py` 的 `ROLE_DEFS` 增加 `("viewer", "访客", "只读访问")` 角色（与现有 operator 的 3 条只读码同集）；存量库需补种说明（`init_data.py` 幂等设计：`User` 非空即整体跳过，需跑 `bootstrap_db.py` 重建或独立补种脚本——PRD 写明）。
6. **前端 `client.ts` 修复**（审查发现 H3）：解析 body 后，`code === 401` → 清 token 跳 `/login`；`code === 403` → 抛带标识的权限错误，页面可降级。

### 3.2 接口 → 权限码映射表（PRD 核心章节）

登录兜底全覆盖；以下端点挂权限码（通配码按 3.1 规则匹配）：

| 模块 | 端点 | 权限码 |
|------|------|--------|
| user | POST /users | `user:create` |
| user | GET /users/search、GET /users/、GET /users/{id}、GET /users/{id}/roles | `user:list` |
| user | PUT /users/{id}/roles | `role:assign` |
| user | DELETE /users/{id} | `user:delete` |
| role | GET /roles/search、GET /roles/、GET /roles/{id} | `role:list` |
| role | POST /roles、PUT /roles/{id}、DELETE /roles/{id} | `role:create`（写操作，需**新增**该码或并入 `role:*`，见 3.3） |
| role | PUT /roles/{id}/permissions | `role:assign` |
| permission | GET /permissions/search、/、/{id} | `permission:list` |
| provider/model/prompt/agent/knowledge/tool 全部 | 各 CRUD + 动作端点 | 对应通配码 `provider:*`/`model:*`/`prompt:*`/`agent:*`/`knowledge:*`/`tool:*`（读端点用 `xx:list`，写/动作用 `xx:*`） |

读/写分档规则：GET 端点映射 `{mod}:list`；POST/PUT/DELETE 及动作端点（start/stop/publish/rollback/enable/disable/test/重试/检索测试）映射 `{mod}:*`。

### 3.3 权限码种子补全（与 D2 的协调）

现有 `PERM_DEFS` 13 条中：`role:create/update/delete`、`permission:create/update/delete`、`provider:*`、`user:update`（无对应端点）缺失或悬空。
**决定（我的判断，用户审查时可推翻）**：`PERM_DEFS` 扩为：
- 新增 `role:create`、`role:update`、`role:delete`、`permission:create`、`permission:update`、`permission:delete`、`provider:*`（与 model 对齐通配）；
- 移除 `user:update`（无端点）或保留占位——**取移除**，避免悬空码；
- admin 角色绑定全部码；viewer/operator 仅 3 条只读码。
- 通配前缀集合固定为：`agent: model: prompt: knowledge: tool: provider:`。

### 3.4 前端

- 登录成功后调用 `GET /auth/me`，将 `{is_superuser, permission_codes}` 存入内存/localStorage；
- `DashboardLayout` 菜单按模块码过滤（如 `agent:*` 或 `agent:list` 命中才显示 Agent 管理；superuser 全显示）；
- 页面内按钮级：写操作按钮（新建/编辑/删除/发布/回滚/启停/测试）按上表码禁用；读操作仅按 `{mod}:list` 决定首屏是否调用（无权限则空态提示，不发请求）。

### 3.5 PRD V2 文档结构（`docs/prd/PROJECT_SPEC_V2.md`）

1. 修订说明（相对 V1 的 diff 摘要）
2. 项目基线：已交付能力清单（修正 V1 中"RBAC ❌ 待实现"等过时状态）
3. RBAC 完整形态：认证（现状）+ 授权（本设计 3.1–3.4 全部）
4. 接口-权限码映射表 + 白名单
5. 权限码字典（3.3 后的完整列表）
6. 错误码约定（401/403，HTTP 200 + body code）
7. 存量库迁移与补种步骤
8. 后续功能（不实现，仅登记）：智能助手、dashboard/analytics/conversations 三模块后端路由（现状前端有 service 而后端无路由，切真实 API 即 404，声明为后续）

## 4. 明确不做（non-goals）

- 权限缓存（fakeredis 进程内、失效钩子复杂，本轮不做，列为后续）
- 审计日志、API Key、告警规则（PRD 登记为后续）
- 智能助手运行时
- dashboard/analytics/conversations 后端实现

## 5. 留给实现者

- `require_permission` 的具体实现与单测（test/ 下补）
- 各 router 依赖挂载的代码组织（模块内 `PERMS` 常量表 vs 逐端点字面量，取逐端点字面量 + 模块常量表，二选一由实现者定）
- OpenAPI 快照 diff 检查漏挂（用已有 `docs/openapi.json` 对比）
