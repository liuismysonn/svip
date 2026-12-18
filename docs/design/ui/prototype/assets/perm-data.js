/* ============================================================
 * perm-data.js — 模拟权限码数据（体验层演示数据）
 * 模拟 GET /api/v1/auth/me 返回的 { user, permissions[] } 中的
 * permissions 部分（PRD V2 §4.3），供 app-shell.js 渲染菜单/按钮显隐。
 *
 * 声明（U5 / PRD V2 §5.5）：
 * 前端权限显隐**不是安全边界**，只是体验层演示；
 * 权限的最终判定永远在后端（require_permission），此处数据不产生任何真实鉴权效果。
 * ============================================================ */
(function () {
  "use strict";

  /* 业务模块通配码（PRD V2 §2.1：持有即拥有该模块全部操作） */
  var BIZ_WILDCARDS = [
    "agent:*",
    "model:*",
    "prompt:*",
    "knowledge:*",
    "tool:*"
  ];

  /* 系统细粒度码（除 *:delete 外，PRD V2 §六 operator 角色定义） */
  var SYS_FINE_NO_DELETE = [
    "user:list", "user:create", "user:update",
    "role:list", "role:create", "role:update", "role:assign",
    "permission:list", "permission:create", "permission:update"
  ];

  var CG_PERM_DATA = {
    /* 验收用例 2：admin（is_superuser），持有 "*" 通配，全显示 */
    admin: {
      key: "admin",
      label: "admin（超级用户 · 全权限）",
      isSuperuser: true,
      permissions: ["*"]
    },

    /* PRD V2 §六.4：operator 挂全部业务模块通配码 + 系统细粒度码中除 *:delete 外的码
       （演示"能操作业务、不能删用户"） */
    operator: {
      key: "operator",
      label: "operator（业务操作员 · 无删除权）",
      isSuperuser: false,
      permissions: BIZ_WILDCARDS.concat(SYS_FINE_NO_DELETE)
    },

    /* 验收用例 3/4：viewer（只读）仅 user:list / role:list / permission:list，
       能看用户、不能新建用户；未挂 agent:* 等业务通配码，Agent 等菜单不显示 */
    viewer: {
      key: "viewer",
      label: "viewer（只读 · 仅系统三 list 码）",
      isSuperuser: false,
      permissions: ["user:list", "role:list", "permission:list"]
    }
  };

  window.CG_PERM_DATA = CG_PERM_DATA;
})();
