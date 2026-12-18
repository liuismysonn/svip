/* ============================================================
 * app-shell.js — 共享导航骨架 + 权限显隐（Task 2）
 *
 * 职责：
 * 1. 依据页面 <html data-page="agent"> 与当前角色，渲染侧栏菜单（按权限码过滤）
 * 2. 暴露 window.CG.has(code)：页面按钮用 data-perm 属性声明所需权限码，
 *    无码则【隐藏】（非置灰，PRD V2 §5.3）
 * 3. 角色切换控件：切换即重渲染，演示"权限变更后菜单变化"
 * 4. cg403Toast()：403 竞态演示（菜单可见但接口无权限，PRD V2 §5.4）
 *
 * 声明（U5 / PRD V2 §5.5 / 架构设计-plan Task 3 Step 3）：
 * 前端显隐仅为体验层演示，**不是安全边界**；权限最终判定永远在后端
 * （require_permission）。角色与权限码数据来自 perm-data.js 的模拟数据。
 * ============================================================ */
(function () {
  "use strict";

  /* ---------- 权限匹配：支持 "*" 与 "模块:*" 通配（PRD V2 §2.2 匹配规则） ---------- */
  var CG = {
    _roleKey: "admin",
    _permCache: null,

    _role() {
      return window.CG_PERM_DATA[this._roleKey];
    },

    _perms() {
      if (!this._permCache) {
        var r = this._role();
        this._permCache = r.isSuperuser ? ["*"] : r.permissions.slice();
      }
      return this._permCache;
    },

    /* has("agent:*") / has("user:create")；"*" 通配全放行 */
    has: function (code) {
      var perms = this._perms();
      for (var i = 0; i < perms.length; i++) {
        if (perms[i] === "*") return true;
        if (perms[i] === code) return true;
        /* "模块:*" 匹配 "模块:操作" */
        if (code && code.indexOf("*") === -1 && perms[i].indexOf(":*") !== -1) {
          var mod = perms[i].slice(0, -2);
          if (code.indexOf(mod + ":") === 0) return true;
        }
      }
      return false;
    },

    get roleKey() { return this._roleKey; },
    get roleLabel() { return this._role().label; },

    /* ---------- 角色切换：重新拉取权限（原型中直接重读模拟数据）并整体重渲染 ---------- */
    setRole: function (key) {
      if (!window.CG_PERM_DATA[key]) return;
      this._roleKey = key;
      this._permCache = null;
      this.renderAll();
    },

    /* ---------- 菜单定义（规则表对齐 PRD V2 §5.2） ----------
     * 仅登录可见（不挂权限码）：工作台 / 对话日志 / 数据统计
     * 业务模块：各自 模块:* 通配码
     * 系统管理：三子菜单按 user:list / role:list / permission:list 显隐
     * ---------- */
    _MENU: [
      {
        group: "概览",
        items: [
          { key: "dashboard", page: "dashboard.html", text: "工作台", icon: "▦", perm: null },
          { key: "conversation", page: "conversation.html", text: "对话日志", icon: "✉", perm: null },
          { key: "analytics", page: "analytics.html", text: "数据统计", icon: "◔", perm: null }
        ]
      },
      {
        group: "业务模块",
        items: [
          { key: "agent", page: "agent.html", text: "Agent 管理", icon: "◈", perm: "agent:*" },
          { key: "model", page: "model.html", text: "模型管理", icon: "⚙", perm: "model:*" },
          { key: "prompt", page: "prompt.html", text: "Prompt 管理", icon: "¶", perm: "prompt:*" },
          { key: "knowledge", page: "knowledge.html", text: "知识库", icon: "▤", perm: "knowledge:*" },
          { key: "tool", page: "tool.html", text: "工具管理", icon: "⚒", perm: "tool:*" }
        ]
      },
      {
        group: "系统管理",
        items: [
          { key: "system-users", page: "system-users.html", text: "用户管理", icon: "☰", perm: "user:list" },
          { key: "system-roles", page: "system-roles.html", text: "角色管理", icon: "☰", perm: "role:list" },
          { key: "system-permissions", page: "system-permissions.html", text: "权限管理", icon: "☰", perm: "permission:list" }
        ]
      },
      {
        group: "其他",
        items: [
          { key: "settings", page: "settings.html", text: "系统设置", icon: "⚙", perm: null },
          { key: "profile", page: "profile.html", text: "个人中心", icon: "◉", perm: null }
        ]
      }
    ],

    _findPageItem(key) {
      for (var g = 0; g < this._MENU.length; g++) {
        var items = this._MENU[g].items;
        for (var i = 0; i < items.length; i++) {
          if (items[i].key === key) return items[i];
        }
      }
      return null;
    },

    /* ---------- 渲染侧栏菜单（无码则隐藏；整组全隐藏时组标题也隐藏） ---------- */
    renderSidebar: function () {
      var nav = document.querySelector(".sidebar nav.menu-root");
      if (!nav) return;
      var current = document.documentElement.getAttribute("data-page") || "dashboard";
      var html = "";

      for (var g = 0; g < this._MENU.length; g++) {
        var group = this._MENU[g];
        var visibleItems = group.items.filter(function (it) {
          return !it.perm || CG.has(it.perm);
        });
        if (visibleItems.length === 0) continue;

        html += '<div class="menu-group-title" aria-hidden="true">' + group.group + "</div>";
        for (var i = 0; i < visibleItems.length; i++) {
          var it = visibleItems[i];
          var isSub = it.key.indexOf("system-") === 0;
          var cls = isSub ? "menu-subitem" : "menu-item";
          var active = it.page === current ? " active" : "";
          html +=
            '<a class="' + cls + active + '" href="' + it.page + '" data-menu="' + it.key + '">' +
            '<span class="mi-icon" aria-hidden="true">' + it.icon + "</span>" +
            '<span class="menu-label">' + it.text + "</span></a>";
        }
      }
      nav.innerHTML = html;

      /* 顶栏面包屑（> 分隔） */
      var crumb = document.querySelector(".breadcrumb");
      if (crumb) {
        var pageItem = this._findPageItem(current);
        var pageText = pageItem ? pageItem.text : "未命名页面";
        crumb.innerHTML =
          '<a href="dashboard.html">辰光 Agent 平台</a>' +
          '<span class="bc-sep" aria-hidden="true">&gt;</span>' +
          '<a href="dashboard.html">工作台</a>' +
          '<span class="bc-sep" aria-hidden="true">&gt;</span>' +
          '<a aria-current="page">' + pageText + "</a>";
      }
    },

    /* ---------- 页面内操作按钮显隐：[data-perm] 无码则隐藏（非置灰，§5.3） ---------- */
    applyPermGates: function () {
      var nodes = document.querySelectorAll("[data-perm]");
      for (var i = 0; i < nodes.length; i++) {
        var code = nodes[i].getAttribute("data-perm");
        nodes[i].style.display = this.has(code) ? "" : "none";
      }
    },

    /* ---------- 角色切换控件 + 侧栏折叠 ---------- */
    _wireControls: function () {
      var sel = document.querySelector(".role-switcher select");
      if (sel) {
        sel.value = this._roleKey;
        var tip = document.querySelector(".role-switcher .rs-tip");
        if (tip) tip.textContent = "演示：" + this._role().label;
        sel.addEventListener("change", function () { CG.setRole(sel.value); });
      }
      var toggle = document.querySelector(".sidebar-toggle");
      if (toggle) {
        toggle.addEventListener("click", function () {
          document.body.classList.toggle("sidebar-collapsed");
        });
      }
      /* 行整行选中（设计文档 §4：点击整行跳转详情，原型中仅演示选中态） */
      var rows = document.querySelectorAll(".data-table tbody tr[data-selectable]");
      for (var r = 0; r < rows.length; r++) {
        rows[r].addEventListener("click", function (e) {
          if (e.target.closest("button, a, input, label")) return;
          var prev = document.querySelector(".data-table tr.row-selected");
          if (prev) prev.classList.remove("row-selected");
          this.classList.add("row-selected");
        });
      }
    },

    /* ---------- 确认弹窗（删除二次确认，设计文档 §4） ---------- */
    confirmDialog: function (opts) {
      /* opts: { title, message, onConfirm } */
      var b = document.getElementById("cg-modal-confirm");
      if (!b) {
        b = document.createElement("div");
        b.id = "cg-modal-confirm";
        b.className = "modal-backdrop";
        b.setAttribute("role", "dialog");
        b.setAttribute("aria-modal", "true");
        b.innerHTML =
          '<div class="modal">' +
          '<h3 class="m-title"></h3>' +
          '<div class="form-error-center m-msg" style="text-align:center;color:var(--text-body);font-size:var(--fs-base)"></div>' +
          '<div class="modal-actions">' +
          '<button type="button" class="btn btn-secondary m-cancel">取消</button>' +
          '<button type="button" class="btn btn-danger m-ok">确认删除</button>' +
          "</div></div>";
        document.body.appendChild(b);
      }
      b.querySelector(".m-title").textContent = opts.title || "请确认";
      b.querySelector(".m-msg").textContent = opts.message || "";
      b.classList.add("open");
      b.querySelector(".m-cancel").onclick = function () { b.classList.remove("open"); };
      b.querySelector(".m-ok").onclick = function () {
        b.classList.remove("open");
        if (opts.onConfirm) opts.onConfirm();
      };
    },

    /* ---------- Toast ---------- */
    toast: function (message, kind) {
      var stack = document.querySelector(".toast-stack");
      if (!stack) {
        stack = document.createElement("div");
        stack.className = "toast-stack";
        document.body.appendChild(stack);
      }
      var t = document.createElement("div");
      t.className = "toast " + (kind === "error" ? "toast-error" : "toast-success");
      t.setAttribute("role", "alert");
      t.innerHTML = '<span class="toast-icon">' + (kind === "error" ? "✕" : "✓") + "</span><span></span>";
      t.querySelector("span:last-child").textContent = message;
      stack.appendChild(t);
      setTimeout(function () {
        t.remove();
      }, 4200);
    },

    /* 403 toast 演示（模拟竞态：菜单可见但接口无权限，PRD V2 §5.4） */
    cg403Toast: function () {
      this.toast("无权限执行该操作（模拟 403 竞态：菜单可见但接口已被收回权限）", "error");
    },

    /* ---------- 搜索 500ms 延迟占位（设计文档 §4） ---------- */
    wireSearch: function (input, onSearch) {
      if (!input) return;
      var timer = null;
      input.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          if (onSearch) onSearch(input.value);
        }, 500);
      });
    },

    /* ---------- 表单 blur 校验（设计文档 §4；授权表单：校验图标+文字并列） ---------- */
    wireBlurValidate: function (root) {
      var fields = (root || document).querySelectorAll("[data-validate]");
      for (var i = 0; i < fields.length; i++) {
        (function (field) {
          field.addEventListener("blur", function () {
            CG._validateField(field);
          });
        })(fields[i]);
      }
    },

    _validateField: function (field) {
      var rule = field.getAttribute("data-validate");
      var value = (field.value || "").trim();
      var ok = rule === "email"
        ? value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
        : rule === "number"
          ? value === "" || !isNaN(value)
          : value.length > 0;

      /* 校验提示区固定在 .form-field 内（图标+文字并列，设计系统 §1） */
      var container = field.closest(".form-field") || field.parentElement;
      var box = container.querySelector(".field-check");
      if (!box) {
        box = document.createElement("div");
        box.className = "field-check";
        container.appendChild(box);
      }
      container.classList.toggle("error", !ok);
      box.classList.remove("error", "valid");
      box.classList.add(ok ? "valid" : "error");
      var label = rule === "email" ? "邮箱格式" : "该字段";
      box.innerHTML =
        '<span class="check-icon" aria-hidden="true">' + (ok ? "✓" : "✕") + "</span><span>" +
        (ok ? "校验通过" : label + (ok ? "" : (rule === "email" ? " 格式不正确" : " 为必填项"))) +
        "</span>";
      /* 可访问性：屏幕阅读器可感知 */
      field.setAttribute("aria-invalid", ok ? "false" : "true");
      return ok;
    },

    /* ---------- 整体渲染（角色切换后调用） ---------- */
    renderAll: function () {
      this.renderSidebar();
      this.applyPermGates();
      this._updateRoleLabel();
    },

    _updateRoleLabel: function () {
      var chip = document.querySelector(".user-chip .role-text");
      if (chip) chip.textContent = this._roleLabel();
      var sel = document.querySelector(".role-switcher select");
      if (sel) {
        sel.value = this._roleKey;
        var tip = document.querySelector(".role-switcher .rs-tip");
        if (tip) tip.textContent = "演示：" + this._role().label;
      }
    },

    _roleLabel: function () {
      var map = { admin: "超级用户", operator: "操作员", viewer: "只读" };
      return map[this._roleKey] || this._roleKey;
    },

    /* ---------- 初始化：所有带导航骨架的页面 onload 自动执行 ---------- */
    init: function (roleKey) {
      if (roleKey && window.CG_PERM_DATA[roleKey]) {
        this._roleKey = roleKey;
        this._permCache = null;
      }
      this.renderAll();
      this._wireControls();
      this.wireBlurValidate();
    }
  };

  window.CG = CG;

  /* 页面若未显式调用 CG.init()，DOMContentLoaded 自动初始化 */
  document.addEventListener("DOMContentLoaded", function () {
    if (!document.body.classList.contains("no-shell")) {
      CG.init();
    }
  });
})();
