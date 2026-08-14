/* DHS API Usage — Client half (web bundle, built by hand to match the
 * client-modules bundle protocol: window.__ModuleLoader__.load registers a
 * factory that receives a CommonJS require). This file is the `./client`
 * exports subpath declared in package.json.
 *
 * The bundle runs in the REAL page (no sandbox), so it uses native browser
 * APIs: `fetch` for the host snapshot route, `document` for styles. React is
 * resolved through require("react") like every other web plugin bundle.
 *
 * Source of truth for dynamic-package use remains client/index.js; this file
 * is the static-install artifact and must be regenerated when that source
 * changes (build script: keep both in sync manually or via a bundler).
 */
window.__ModuleLoader__.load({
  id: "dsh-plugin-ds-api-usage",
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" })
    var React = require("react")

    var SNAPSHOT_URL = "/ds-api-usage/snapshot"
    var layoutService = null

    var CSS = [
      ".dsau-root { display:flex; flex-direction:column; gap:14px; padding:6px 2px; font-family: inherit; }",
      ".dsau-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }",
      ".dsau-title { font-size:15px; font-weight:600; margin:0; }",
      ".dsau-btn { border:1px solid var(--ds-border, #444); border-radius:6px; background:transparent; color:inherit; padding:4px 10px; font-size:12px; cursor:pointer; }",
      ".dsau-btn:disabled { opacity:.5; cursor:default; }",
      ".dsau-meta { font-size:11px; opacity:.6; }",
      ".dsau-balance { display:flex; align-items:center; justify-content:space-between; border:1px solid var(--ds-border, #444); border-radius:10px; padding:14px 16px; }",
      ".dsau-balance-num { font-size:26px; font-weight:700; line-height:1.1; }",
      ".dsau-balance-sub { font-size:11px; opacity:.65; margin-top:4px; }",
      ".dsau-badge { border-radius:999px; padding:2px 10px; font-size:11px; font-weight:600; }",
      ".dsau-badge-ok { background:rgba(34,197,94,.15); color:#22c55e; }",
      ".dsau-badge-bad { background:rgba(239,68,68,.15); color:#ef4444; }",
      ".dsau-metrics { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; }",
      ".dsau-metric { border:1px solid var(--ds-border, #444); border-radius:10px; padding:10px 12px; }",
      ".dsau-metric-label { font-size:11px; opacity:.6; }",
      ".dsau-metric-value { font-size:17px; font-weight:600; margin-top:2px; }",
      ".dsau-metric-sub { font-size:10px; opacity:.55; margin-top:2px; }",
      ".dsau-chart { display:flex; align-items:flex-end; gap:3px; height:150px; padding-top:8px; border-bottom:1px solid var(--ds-border, #444); }",
      ".dsau-col { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:flex-end; height:100%; min-width:0; }",
      ".dsau-bar { width:100%; max-width:22px; background:linear-gradient(180deg, var(--ds-accent, #4f8cff), rgba(79,140,255,.45)); border-radius:3px 3px 0 0; }",
      ".dsau-x { font-size:9px; opacity:.55; margin-top:4px; white-space:nowrap; }",
      ".dsau-err { border:1px solid rgba(239,68,68,.5); background:rgba(239,68,68,.08); border-radius:8px; padding:8px 12px; font-size:12px; color:#ef4444; }",
      ".dsau-note { font-size:10px; opacity:.5; }",
      ".dsau-quick { display:flex; flex-direction:column; border-bottom:1px solid var(--ds-border, #333); }",
      ".dsau-quick-btn { display:flex; align-items:center; gap:8px; width:100%; border:none; background:transparent; color:inherit; padding:7px 12px; font-size:12px; cursor:pointer; }",
      ".dsau-quick-btn:hover { background:rgba(127,127,127,.12); }",
      ".dsau-quick-title { font-weight:600; }",
      ".dsau-quick-bal { margin-left:auto; font-weight:700; }",
      ".dsau-quick-cost { opacity:.65; font-size:11px; }",
      ".dsau-quick-panel { display:grid; grid-template-rows:0fr; opacity:0; transition:grid-template-rows .3s cubic-bezier(.4,0,.2,1), opacity .22s ease; }",
      ".dsau-quick-panel.open { grid-template-rows:1fr; opacity:1; }",
      ".dsau-quick-panel-inner { overflow:hidden; min-height:0; }",
      ".dsau-quick-panel.open .dsau-quick-panel-inner { border-top:1px solid var(--ds-border, #333); }",
      ".dsau-quick-panel-inner > * { padding:8px 12px 12px; }",
      ".dsau-quick-btn { transition:background .15s ease; }",
      ".dsau-quick-btn.open { background:rgba(127,127,127,.08); }",
      ".dsau-quick.rail .dsau-quick-btn { justify-content:center; padding:7px 0; }",
      ".dsau-quick-rail { font-weight:700; font-size:11px; }",
      ".dsau-quick.narrow .dsau-quick-cost { display:none; }",
      ".dsau-compact { display:flex; flex-direction:column; gap:8px; font-family:inherit; }",
      ".dsau-c-balance { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }",
      ".dsau-c-num { font-size:18px; font-weight:700; }",
      ".dsau-c-sub { font-size:10px; opacity:.65; }",
      ".dsau-c-refresh { margin-left:auto; border:none; background:transparent; color:inherit; font-size:14px; cursor:pointer; opacity:.7; padding:2px 4px; }",
      ".dsau-c-refresh:hover { opacity:1; }",
      ".dsau-c-recharge { background:var(--ds-accent, #4f8cff); color:#fff; border:none; border-radius:999px; padding:1px 10px; font-size:10px; text-decoration:none; margin-left:4px; line-height:16px; cursor:pointer; transition:background .15s ease, opacity .15s ease; }",
      ".dsau-c-recharge:hover { background:#3b76d6; }",
      ".dsau-c-metrics { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }",
      ".dsau-c-metric { border:1px solid var(--ds-border, #333); border-radius:8px; padding:6px 8px; text-align:center; min-width:0; }",
      ".dsau-c-ml { font-size:10px; opacity:.6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }",
      ".dsau-c-mv { font-size:14px; font-weight:600; margin-top:2px; }",
      ".dsau-c-chart { display:flex; align-items:flex-end; gap:2px; height:46px; padding-top:4px; border-bottom:1px solid var(--ds-border, #333); }",
      ".dsau-c-col { flex:1; display:flex; align-items:flex-end; justify-content:center; height:100%; min-width:0; }",
      ".dsau-c-bar { width:100%; max-width:12px; background:linear-gradient(180deg, var(--ds-accent, #4f8cff), rgba(79,140,255,.45)); border-radius:2px 2px 0 0; }",
      ".dsau-c-err { font-size:11px; color:#ef4444; }",
      ".dsau-c-stale { font-size:10px; opacity:.55; }"
    ].join("\n")

    function fmtCny(v) {
      if (v === null || v === undefined || isNaN(v)) return "—"
      if (v > 0 && v < 0.01) return "¥" + v.toFixed(4)
      return "¥" + v.toFixed(2)
    }
    function fmtTokens(n) {
      if (n === null || n === undefined || isNaN(n)) return "—"
      if (n >= 1e6) return (n / 1e6).toFixed(2) + "M"
      if (n >= 1e3) return (n / 1e3).toFixed(1) + "K"
      return String(Math.round(n))
    }
    function fmtTime(ts) {
      var d = new Date(ts)
      var p = function (x) { return String(x).padStart(2, "0") }
      return p(d.getHours()) + ":" + p(d.getMinutes())
    }
    function fmtDay(ts) {
      var d = new Date(ts)
      return (d.getMonth() + 1) + "/" + d.getDate()
    }

    function SidebarPanel(props) {
      var snap = props && props.snap
      var load = props && props.load
      var error = props && props.error
      var balance = snap && snap.balance
      var totals = snap && snap.totals
      var buckets = snap ? snap.hourly : []
      var max = buckets.reduce(function (m, b) { return Math.max(m, b.costCny) }, 0) || 1
      return React.createElement("div", { className: "dsau-compact" },
        React.createElement("div", { className: "dsau-c-balance" },
          balance && ((balance.ok || (balance.total !== null && balance.total !== undefined && balance.total !== ""))
            ? React.createElement(React.Fragment, null,
                React.createElement("span", { className: "dsau-c-num" }, (balance.currency === "CNY" ? "¥" : "$") + balance.total),
                balance.ok
                  ? React.createElement("span", { className: balance.isAvailable ? "dsau-badge dsau-badge-ok" : "dsau-badge dsau-badge-bad" }, balance.isAvailable ? "可用" : "余额不足")
                  : React.createElement("span", { className: "dsau-c-stale" }, "缓存"),
                React.createElement("button", { className: "dsau-c-recharge", title: "前往 DeepSeek 平台充值", onClick: function () { window.open("https://platform.deepseek.com/top_up", "_blank", "noopener") } }, "充值")
              )
            : React.createElement("span", { className: "dsau-c-err" }, "余额：" + balance.error)),
          React.createElement("button", { className: "dsau-c-refresh", title: "刷新余额", onClick: function () { load(true) } }, "↻")
        ),
        totals && React.createElement("div", { className: "dsau-c-metrics" },
          React.createElement("div", { className: "dsau-c-metric" },
            React.createElement("div", { className: "dsau-c-ml" }, "今日消费"),
            React.createElement("div", { className: "dsau-c-mv" }, fmtCny(totals.costCny))),
          React.createElement("div", { className: "dsau-c-metric" },
            React.createElement("div", { className: "dsau-c-ml" }, "Tokens"),
            React.createElement("div", { className: "dsau-c-mv" }, fmtTokens(totals.inputTokens + totals.outputTokens))),
          React.createElement("div", { className: "dsau-c-metric" },
            React.createElement("div", { className: "dsau-c-ml" }, "请求"),
            React.createElement("div", { className: "dsau-c-mv" }, String(totals.requests)))
        ),
        buckets.length > 0 && React.createElement("div", { className: "dsau-c-chart" },
          buckets.map(function (b) {
            var h = Math.max(2, Math.round((b.costCny / max) * 36))
            return React.createElement("div", { key: String(b.ts), className: "dsau-c-col", title: fmtDay(b.ts) + " " + fmtTime(b.ts) + " · " + fmtCny(b.costCny) },
              React.createElement("div", { className: "dsau-c-bar", style: { height: h + "px" } }))
          })),
        error && React.createElement("div", { className: "dsau-c-err" }, error)
      )
    }
    function useNarrowWidth() {
      var state = React.useState(false)
      var narrow = state[0]
      var setNarrow = state[1]
      React.useEffect(function () {
        var isNarrow = function () { return typeof window !== "undefined" && window.innerWidth < 768 }
        setNarrow(isNarrow())
        var raf = null
        var onResize = function () {
          if (raf !== null) return
          raf = window.requestAnimationFrame(function () {
            raf = null
            setNarrow(isNarrow())
          })
        }
        window.addEventListener("resize", onResize)
        return function () {
          window.removeEventListener("resize", onResize)
          if (raf !== null) window.cancelAnimationFrame(raf)
        }
      }, [])
      return narrow
    }

    function QuickUsage(props) {
      var wide = !props || props.wide !== false
      var narrow = useNarrowWidth()
      var state = React.useState(null)
      var snap = state[0]
      var setSnap = state[1]
      var errState = React.useState(null)
      var error = errState[0]
      var setError = errState[1]
      var openState = React.useState(false)
      var open = openState[0]
      var setOpen = openState[1]
      var pendingState = React.useState(false)
      var pendingOpen = pendingState[0]
      var setPendingOpen = pendingState[1]
      var load = function (force) {
        fetch(SNAPSHOT_URL + (force ? "?force=1" : ""), { cache: "no-store" })
          .then(function (res) { if (!res.ok) throw new Error("HTTP " + res.status); return res.json() })
          .then(function (data) { setSnap(data); setError(null) })
          .catch(function (e) { setError(String((e && e.message) || e)) })
      }
      React.useEffect(function () {
        load(false)
        var id = setInterval(function () { load(false) }, 60000)
        return function () { clearInterval(id) }
      }, [])
      React.useEffect(function () {
        if (wide && pendingOpen) {
          setPendingOpen(false)
          setOpen(true)
        }
      }, [wide, pendingOpen])
      var balance = snap && snap.balance
      var totals = snap && snap.totals
      // stale-aware: keep showing the last known balance while a fetch fails
      var hasBal = balance && (balance.ok || (balance.total !== null && balance.total !== undefined && balance.total !== ""))
      var bal = hasBal ? (balance.currency === "CNY" ? "¥" : "$") + balance.total : "—"
      var railBal = hasBal ? "¥" + Math.round(Number(balance.total)) : "¥"
      var cost = totals ? fmtCny(totals.costCny) : "—"
      var onClick = function () {
        if (wide) {
          setOpen(!open)
        } else {
          setPendingOpen(true)
          if (layoutService) { try { layoutService.toggleSidebar() } catch (e) {} }
        }
      }
      return React.createElement("div", { className: "dsau-quick" + (wide ? "" : " rail") + (narrow ? " narrow" : "") },
        React.createElement("button", { className: "dsau-quick-btn" + (open ? " open" : ""), title: wide ? "API用量" : "API用量（点击展开侧边栏）", onClick: onClick },
          wide
            ? React.createElement(React.Fragment, null,
                React.createElement("span", { className: "dsau-quick-title" }, "API用量"),
                React.createElement("span", { className: "dsau-quick-cost" }, "今日 " + cost),
                React.createElement("span", { className: "dsau-quick-bal" }, bal),
                )
            : React.createElement("span", { className: "dsau-quick-rail" }, railBal)
        ),
        wide && React.createElement("div", { className: "dsau-quick-panel" + (open ? " open" : "") },
          React.createElement("div", { className: "dsau-quick-panel-inner" },
            React.createElement(SidebarPanel, { snap: snap, load: load, error: error })
          )
        )
      )
    }
    var inject = ["slots", "layout"]

    function apply(ctx) {
      // styles: bundle runs in the real page — inject a style element and
      // remove it when the plugin is disposed
      var style = document.createElement("style")
      style.setAttribute("data-plugin", "dsh-plugin-ds-api-usage")
      style.textContent = CSS
      document.head.append(style)
      ctx.effect(function () {
        return function () {
          if (style.parentNode) style.parentNode.removeChild(style)
        }
      })

      var slots = ctx.get("slots")
      layoutService = ctx.get("layout") ?? null
      if (slots === undefined) return
      slots.inject("sidebar.footer.action", function () {
        return slots.register(
          { name: "sidebar.footer.action", id: "ds-api-usage-quick", order: 0, label: "API用量" },
          function (props) { return React.createElement(QuickUsage, props) }
        )
      })

    }

    exports.inject = inject
    exports.apply = apply
    return module.exports
  }
})
