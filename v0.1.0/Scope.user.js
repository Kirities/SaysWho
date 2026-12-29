// ==UserScript==
// @name         Scope — Model Monitor for ChatGPT
// @namespace    scope.local
// @version      0.1.0
// @description  Compare model labels on the current page. No additional requests.
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @grant        none
// @run-at       document-start
// @noframes
// @inject-into  page
// @sandbox      raw
// @license      MIT
// ==/UserScript==
(() => {
  // src/model.js
  var phases = ["running", "handoff", "complete", "partial", "timeout", "failed", "cancelled", "label"];
  var modes = ["sse", "json", "ws", "page", "http"];
  var knownEfforts = ["none", "instant", "minimal", "light", "low", "standard", "medium", "high", "xhigh", "extra_high", "max", "pro", "ultra", "extended", "heavy", "thinking", "auto"];
  var LIMIT = 36;
  var autoNames = ["auto", "default", "router", "chatgpt", "dynamic", "auto-thinking", "automatic"];
  var unique = (array) => [...new Set(array.filter(Boolean))];
  var id = (v) => typeof v === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,159}$/.test(v) ? v : "";
  var model = (v) => typeof v === "string" && v.length <= 72 && /^(?:(?:chatgpt|gpt|o[1-9]\d*|codex)(?:[._-][a-z0-9]+){0,12}|auto(?:-thinking)?|default|router|dynamic|automatic)$/i.test(v) ? v : "";
  var effort = (v) => typeof v === "string" && knownEfforts.includes(v.toLowerCase()) ? v.toLowerCase() : "";
  var names = (values) => Array.isArray(values) ? unique(values.slice(0, 5).map(model)) : [];
  function clean(input) {
    if (!input || !id(input.key) || !phases.includes(input.phase) || !modes.includes(input.mode)) return null;
    return {
      key: id(input.key),
      phase: input.phase,
      mode: input.mode,
      requested: model(input.requested),
      resolved: names(input.resolved),
      server: names(input.server),
      header: names(input.header),
      label: model(input.label),
      task: input.task === true,
      effort: effort(input.effort),
      automatic: input.automatic === true,
      incomplete: input.incomplete === true,
      at: Number.isSafeInteger(input.at) && input.at > 0 && input.at <= Date.now() + 1e4 ? input.at : Date.now()
    };
  }
  function canonical(s) {
    return (s || "").toLowerCase().replace(/^gpt-(\d+)-([0-9])(?=-|$)/, "gpt-$1.$2");
  }
  var base = (s) => canonical(s).replace(/-wm$/, "");
  var automatic = (s) => autoNames.includes(canonical(s)) || /(?:^|-)auto(?:-|$)/.test(canonical(s));
  function display(s) {
    if (!s) return "—";
    const pretty = base(s).replace(/^gpt-(?=\d)/, "GPT‑").replace(/^chatgpt(?=-|$)/, "ChatGPT").replace(/-/g, " ").replace(
      /\b(astra|sol|luna|terra|pro|thinking|instant|auto|default|codex|chat|turbo|mini)\b/g,
      (word) => word === "mini" ? word : word[0].toUpperCase() + word.slice(1)
    );
    return pretty + (/-wm$/i.test(s) ? " · Work" : "");
  }
  function result(r) {
    if (!r) return { code: "waiting", tone: "idle", source: "none", value: "", alert: false };
    const explicit = unique(r.resolved.map(canonical));
    const other = unique(r.server.map(canonical));
    const hdr = unique((r.header || []).map(canonical));
    const source = explicit.length ? "resolved" : other.length ? "server" : hdr.length ? "header" : r.label ? "label" : "none";
    const value = (source === "resolved" ? r.resolved[0] : source === "server" ? r.server[0] : source === "header" ? r.header[0] : r.label) || "";
    const finished = r.phase === "complete";
    const state = (code, tone = "idle", alert = false) => ({ code, tone, source, value, alert });
    if (["failed", "cancelled", "timeout", "partial"].includes(r.phase)) return state(r.phase);
    if (r.task) return state("task", "live");
    if (explicit.length > 1 || !explicit.length && (other.length > 1 || hdr.length > 1)) return state("conflict", "caution");
    if (!finished && r.phase !== "label") {
      const provisional = !r.incomplete && r.requested && explicit.length === 1 && !r.automatic && !automatic(value) && !automatic(r.requested) && base(value) !== base(r.requested);
      return provisional ? state("liveDiff", "caution") : state(r.phase, "live");
    }
    if (r.incomplete) return state("partial");
    if (!r.requested) return state(r.phase === "label" ? "label" : "noRequest");
    if (!explicit.length && !other.length && !hdr.length) return state("unknown");
    if (automatic(r.requested) || automatic(value) || r.automatic) return state("auto", "live");
    if (!explicit.length && hdr.length && other.length && base(hdr[0]) !== base(other[0])) return state("conflict", "caution");
    if (source === "header") return base(value) === base(r.requested) ? state("headerOnly") : state("headerDiff", "caution");
    if (canonical(r.requested) === canonical(value)) {
      if (source === "server") return state("unconfirmed");
      if ([...other, ...hdr].some((otherName) => base(otherName) !== base(value))) return state("mixed", "caution");
      return state("same", "good");
    }
    if (base(r.requested) === base(value)) return state("variant");
    if (source === "server") return state("serverDiff", "caution");
    return state("different", "warn", true);
  }
  function receipt(row) {
    const r = clean(row);
    if (!r) return null;
    const { key, ...fields } = r;
    return {
      schema: "scope/1",
      time: new Date(fields.at).toISOString(),
      result: result(r).code,
      source: fields.mode,
      state: fields.phase,
      model: fields.requested || null,
      thinking_effort: fields.effort || null,
      resolved_model_slug: fields.resolved,
      server_ste_model_slug: fields.server,
      model_headers: fields.header,
      assistant_model_slug: fields.label || null,
      multi_stage_hint: fields.task,
      automatic_hint: fields.automatic,
      incomplete: fields.incomplete
    };
  }

  // src/i18n.js
  var dict = {
    task: ["多阶段任务", "Multi-stage task", "已识别到研究或图像任务。当前标识可能只属于规划阶段，无法代表最终使用的模型。", "A research or image task may involve several models. These labels could describe just its planning stage."],
    liveDiff: ["路由暂有差异", "Live IDs differ", "当前路由标识与请求不同，仍在接收本轮信息。", "The current resolved ID differs. This turn is still in progress."],
    waiting: ["等待新回复", "Waiting for a reply", "正常发送消息即可。Scope 会自动核对本页每轮可见的模型标识。", "Send a message as usual. Scope compares any model labels available for each new turn."],
    label: ["仅有页面标签", "Page label only", "页面标签无法说明这条回复的实际路由。发送新消息时会自动检测。", "A page label alone cannot establish routing. Live checks start with your next message."],
    running: ["正在观察", "Observing", "正在接收本轮信息，结束后再核对。", "Receiving this turn. The comparison will settle when it finishes."],
    handoff: ["正在等待后续信号", "Waiting for handoff", "响应已移交其他通道。只接收能与本轮配对的更新。", "The stream changed channels. Only updates linked to this turn are accepted."],
    same: ["模型标识一致", "Model IDs match", "本轮请求与回复中的路由标识一致。", "The requested and resolved model IDs match for this reply."],
    different: ["模型标识不同", "Model IDs differ", "本轮路由标识和请求不同，可以核对模型选择。", "The resolved ID differs from the request. Check the model picker if needed."],
    unknown: ["未见路由标识", "Route unavailable", "本轮未见明确路由。即使回复标签与选择相同，也无法确认。", "No explicit route was visible. A matching answer label cannot confirm which model ran."],
    noRequest: ["请求模型未知", "Request unavailable", "没有捕获请求模型，无法比较。下方仅展示可见字段。", "No requested ID was captured. Only the available response labels are shown."],
    unconfirmed: ["路由未确认", "Route unconfirmed", "服务端标签与请求同名，但没有明确路由字段。", "The server label matches the request, but no resolved ID was provided."],
    conflict: ["字段互相矛盾", "Conflicting IDs", "同一来源出现多个模型标识，无法给出唯一结果。", "One source reported multiple models. No single model can be determined."],
    mixed: ["字段存在差异", "Mixed signals", "明确路由与请求相同，另一个服务端字段不同。请展开查看。", "The resolved ID matches the request, but another server field differs. Inspect the fields below."],
    serverDiff: ["服务端标签不同", "Server label differs", "仅观察到服务端标签变化，缺少明确路由字段，无法确认改派。", "The server label differs. Without a resolved ID, a reroute cannot be confirmed."],
    variant: ["标识格式有别", "Label variant", "观察到 Work 后缀差异，未据此判断模型发生变化。", "The Work suffix differs. Scope does not treat this alone as a model change."],
    auto: ["自动选择", "Automatic selection", "检测到自动模式或自动推理信号。这里只展示本轮可见字段。", "An automatic selection or reasoning signal was present. These labels are shown for reference."],
    failed: ["请求未成功", "Request failed", "本轮请求失败，没有可核对的完整回复。", "The request failed. There is no completed reply to compare."],
    cancelled: ["请求已中止", "Request cancelled", "本轮已中止，未作判断。", "This turn stopped early. No conclusion was drawn."],
    timeout: ["观察超时", "Observation timed out", "十分钟内没有本轮进度。页面仍然可以正常使用。", "No matching update arrived for ten minutes. The page can continue normally."],
    partial: ["信息不完整", "Incomplete evidence", "响应中断、格式未识别或部分事件过大。本轮不作结论。", "The stream was interrupted, unrecognized, or over a safety limit. No conclusion was drawn."],
    header: ["响应头标识", "Model header"],
    headerOnly: ["仅有响应头标识", "Header only", "只观察到同名的模型响应头，不能独立确认路由。", "A matching response header alone cannot verify the route."],
    headerDiff: ["响应头标识不同", "Header ID differs", "模型响应头与请求不同，未见明确路由字段。", "The model header differs from the request. No resolved ID was visible."],
    requested: ["请求模型", "Requested"],
    resolved: ["路由标识", "Resolved"],
    server: ["服务端标签", "Server label"],
    answer: ["回复标签", "Reply label"],
    none: ["路由标识", "Resolved"],
    received: ["可见标识", "Visible ID"],
    monitor: ["模型观察窗", "Model monitor"],
    local: ["仅在本机处理", "On device only"],
    close: ["收起", "Collapse"],
    recent: ["最近记录", "Recent activity"],
    history: ["本次对话", "This chat"],
    clear: ["清空记录", "Clear history"],
    empty: ["本页还没有新记录", "No new activity on this page"],
    sources: ["检测依据", "Evidence"],
    raw: ["原始字段", "Reported fields"],
    copy: ["复制本轮报告", "Copy report"],
    copied: ["报告已复制", "Report copied"],
    copyFailed: ["无法复制，请在页面展开查看", "Copy unavailable. View the fields here."],
    expand: ["查看模型报告", "Show model report"],
    effort: ["请求推理级别", "Requested effort"],
    detached: ["桌面小窗", "Float on desktop"],
    pinFailed: ["浏览器暂不支持小窗", "Floating window unavailable"],
    back: ["返回", "Back"],
    latest: ["回到最新", "Latest"],
    newest: ["最新", "Latest"],
    settings: ["偏好设置", "Preferences"],
    light: ["浅色", "Light"],
    dark: ["深色", "Dark"],
    system: ["自动", "Auto"],
    language: ["语言", "Language"],
    theme: ["外观", "Appearance"],
    tab: ["当前页面", "This page"],
    quiet: ["静默提醒", "Quiet alerts"],
    quietInfo: ["只更新胶囊，不展开差异提示。", "Update the pill without expanding a change notice."],
    show: ["显示页面胶囊", "Show on page"],
    hide: ["隐藏页面胶囊", "Hide on page"],
    open: ["打开 ChatGPT", "Open ChatGPT"],
    website: ["请打开或刷新 ChatGPT 网页", "Open or reload ChatGPT"],
    webInfo: ["只在 ChatGPT 网页运行。安装后请刷新已打开的标签页。", "Runs on the ChatGPT website. Reload existing tabs after installation."],
    memory: ["仅保留此页面最近 36 轮，刷新或关闭后清空。", "Up to 36 turns on this page. Reloading or closing it clears history."],
    warning: ["模型标识不同 · 点按查看", "Model IDs differ · View report"],
    mini: ["精简显示", "Compact view"],
    dock: ["靠左显示", "Dock on the left"],
    reset: ["恢复默认位置", "Reset position"],
    product: ["模型标识观察工具", "Model label monitor"],
    privacy: ["不上传数据，不保存对话正文。检测结果仅代表客户端可见字段。", "No uploads or saved chat text. Reports reflect only fields visible to your client."],
    tryAgain: ["查看本轮信息", "Inspect this turn"],
    caught: ["已观察", "Observed"],
    page: ["网页标签", "Page label"],
    notify: ["系统通知", "Desktop notifications"],
    notifyNote: ["仅当明确路由与请求不同时提醒。", "Only for a differing resolved ID."],
    blocked: ["通知权限未开启", "Notifications are unavailable"],
    ready: ["正在等待下一轮", "Ready for your next turn"],
    noData: ["未提供", "Unavailable"],
    processing: ["观察中", "Observing"],
    demo: ["模拟数据", "Simulation"],
    scope: ["Scope 模型观察窗", "Scope model monitor"],
    multi: ["多个值", "Multiple IDs"],
    pipTip: ["把报告置顶到其他窗口上方", "Keep this report over other windows"],
    pipBack: ["返回原页面", "Return to page"],
    details: ["查看详情", "Details"],
    toastClose: ["关闭提醒", "Dismiss notice"],
    lab: ["行为自测", "Behavior test"],
    off: ["关闭", "Off"],
    on: ["开启", "On"],
    showBar: ["页面胶囊", "Page indicator"],
    prev: ["上一轮", "Previous"],
    next: ["下一轮", "Next"]
  };
  function translator(lang) {
    const zh = lang === "zh" || lang !== "en" && /^zh/i.test(globalThis.navigator?.language || "en");
    const t = (key, desc = false) => dict[key]?.[(zh ? 0 : 1) + (desc ? 2 : 0)] || key;
    t.lang = zh ? "zh-CN" : "en";
    return t;
  }

  // src/icons.js
  var lines = {
    clock: "M3 11a9 9 0 1 1 2.5 7.2 M3 5v6h5 M12 7v5l3 2",
    close: "M6 6l12 12 M18 6 6 18",
    pip: "M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3 M12 12h9v7h-9z M7 8l3 3",
    details: "M9 6l6 6-6 6",
    left: "M15 6l-6 6 6 6",
    down: "M6 9l6 6 6-6",
    back: "M19 12H5m6-6-6 6 6 6",
    settings: "M4 7h8m4 0h4M4 17h4m4 0h8 M12 7a2 2 0 1 1 4 0 2 2 0 1 1-4 0 M8 17a2 2 0 1 1 4 0 2 2 0 1 1-4 0",
    warn: "M4 6h4c6 0 5 12 11 12h1 m-4-4 4 4-4 4 M4 18h4c1.2 0 2.2-.7 3-2 m2.3-8c.8-1.4 1.7-2 3-2H20 m-4-4 4 4-4 4",
    good: "M4.5 12l5 5 10-10",
    caution: "M12 5v8m0 4v.5",
    idle: "M12 16v-5m0-4v-.2 M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0",
    live: "M3 12h4l3-7 4 14 3-7h4",
    shield: "M12 3c3 2 6 2.5 8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6c2-.5 5-1 8-3 M9 12l2 2 4-4",
    panel: "M8 7H6a2 2 0 0 0-2 2v10h12v-2 M8 5h12v10H8z",
    evidence: "M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
    copy: "M8 8h12v13H8z M4 16V4h12",
    arrow: "M4 12h15m-6-6 6 6-6 6",
    clear: "M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14m-8 4v6m4-6v6",
    drag: "M9 5h.1m5.9 0h.1M9 12h.1m5.9 0h.1M9 19h.1m5.9 0h.1"
  };
  var ns = "http://www.w3.org/2000/svg";
  function icon(name, size = 18, doc = document) {
    const svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("fill", "none");
    const path = doc.createElementNS(ns, "path");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("stroke-width", name === "drag" ? "3" : "1.8");
    path.setAttribute("d", lines[name] || lines.idle);
    svg.append(path);
    return svg;
  }
  function logo(doc = document) {
    const mark = doc.createElement("span");
    mark.className = "mark";
    mark.setAttribute("aria-hidden", "true");
    const svg = icon("good", 24, doc);
    svg.firstElementChild.setAttribute("d", "M20 11a8 8 0 1 1-5.5-6.6 M12 12l7-7 M12 9a3 3 0 1 0 3 3");
    svg.firstElementChild.setAttribute("stroke-width", "1.75");
    mark.append(svg);
    return mark;
  }

  // src/ui.css
  var ui_default = ':host{display:block}\n:host(#scope-route-indicator){all:initial!important;position:fixed!important;left:0!important;top:0!important;width:0!important;height:0!important;z-index:2147483646!important;pointer-events:none!important;isolation:isolate!important}\n.scope{\n  color-scheme:light;\n  --ink:#171a21;--dim:#606876;--faint:#687080;--quiet:#596678;--secondary:rgba(57,65,88,.055);\n  --paper:rgba(252,253,255,.91);--overlay:rgba(253,254,255,.93);--stroke:rgba(58,66,86,.115);\n  --line:rgba(56,68,90,.12);--highlight:#fff;--hover:rgba(47,56,78,.075);--blue:#0065cb;\n  --ambient:0 16px 52px -14px #23314c30,0 5px 16px -5px #1b253f15,0 0 0 1px #1e2d4916,inset 0 1px 1px #ffffffcf;\n  --soft:0 5px 25px -7px #18264532,0 2px 7px #19264409,0 0 0 1px #16204213,inset 0 1px 0 #ffffffcc;\n  --teal:#00765c;--orange:#ad4800;--amber:#875810;--sky:#0060c3;\n  --accent:var(--quiet);\n  font:400 13px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI Variable Text","Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif;\n  color:var(--ink);letter-spacing:normal;text-align:left;text-transform:none;word-spacing:normal;white-space:normal;-webkit-font-smoothing:antialiased;\n  pointer-events:auto;direction:ltr;scrollbar-color:var(--stroke) transparent;scrollbar-width:thin;\n}\n.scope[data-theme=dark]{\n  color-scheme:dark;--ink:#f5f6fc;--dim:#b0b5c0;--faint:#adb3be;--quiet:#b5c8e2;--secondary:rgba(220,225,255,.075);\n  --paper:rgba(31,33,40,.93);--overlay:rgba(38,40,46,.96);--stroke:#ffffff1e;--line:#ffffff21;\n  --highlight:#555963;--hover:#ffffff14;--blue:#76bcff;--teal:#5ce3bb;--orange:#ffac63;--amber:#ffd58b;--sky:#77c0ff;\n  --ambient:0 18px 46px #0305114d,0 4px 9px #03051133,0 0 0 1px #ffffff21,inset 0 1px 0 #ffffff1c;\n  --soft:0 6px 20px #03051130,0 0 0 1px #cbd3fc29,inset 0 1px 0 #ffffff1a;\n}\n@media(prefers-color-scheme:dark){.scope[data-theme=system]{\n  color-scheme:dark;--ink:#f5f6fc;--dim:#b0b5c0;--faint:#adb3be;--quiet:#b5c8e2;--secondary:rgba(220,225,255,.075);\n  --paper:rgba(31,33,40,.93);--overlay:rgba(38,40,46,.96);--stroke:#ffffff1e;--line:#ffffff21;\n  --highlight:#555963;--hover:#ffffff14;--blue:#76bcff;--teal:#5ce3bb;--orange:#ffac63;--amber:#ffd58b;--sky:#77c0ff;\n  --ambient:0 18px 46px #0305114d,0 4px 9px #03051133,0 0 0 1px #ffffff21,inset 0 1px 0 #ffffff1c;\n  --soft:0 6px 20px #03051130,0 0 0 1px #cbd3fc29,inset 0 1px 0 #ffffff1a;\n}}\n.scope [data-tone=good],.scope[data-tone=good]{--accent:var(--teal)}\n.scope [data-tone=warn],.scope[data-tone=warn]{--accent:var(--orange)}\n.scope [data-tone=caution],.scope[data-tone=caution]{--accent:var(--amber)}\n.scope [data-tone=live],.scope[data-tone=live]{--accent:var(--sky)}\n.scope [data-tone=idle],.scope[data-tone=idle]{--accent:var(--quiet)}\n.scope *{box-sizing:border-box}\n.scope svg{display:block;flex:none;pointer-events:none}\n.scope h1,.scope h2,.scope p,.scope dl,.scope dd,.scope dt{margin:0}\n.scope button{display:inline-flex;align-items:center;justify-content:center;gap:6px;appearance:none;-webkit-appearance:none;\nborder:0;margin:0;padding:0;background:none;color:inherit;font:inherit;line-height:inherit;letter-spacing:inherit;text-align:inherit;\ncursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:background-color .15s,opacity .15s,transform .17s}\n.scope button:disabled{cursor:default;opacity:.32}\n.scope button:focus-visible,.scope a:focus-visible{outline:2px solid var(--blue);outline-offset:1px}\n.scope button:not(:disabled):active{transform:scale(.976)}\n.scope .visually-hidden{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap;pointer-events:none}\n.scope .grow{flex:1;min-width:0}\n.scope .full{width:100%}\n.scope .time{font-variant-numeric:tabular-nums;font-size:11.5px;color:var(--faint);letter-spacing:.18px}\n.scope .screen{position:relative}\n.scope.page{position:fixed;top:72px;right:auto;left:auto;z-index:2147483646}\n.scope .card,.scope .pill,.scope .notice{\n  -webkit-backdrop-filter:saturate(165%) blur(30px);backdrop-filter:saturate(165%) blur(30px);background:var(--paper);\n  box-shadow:var(--ambient);border-radius:24px;\n}\n.scope .card{isolation:isolate;width:min(362px,100vw - 16px);max-height:calc(100dvh - 18px);padding:0 13px;\n  overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin;outline:0}\n.scope .bar{display:flex;align-items:center;gap:6px;padding:12px 1px 11px 4px;min-height:51px;user-select:none}\n.scope.page .bar{cursor:move;touch-action:none}\n.scope .mark{display:inline-grid;place-items:center;flex:none;width:25px;height:25px;color:#fff;border-radius:8px;\nbackground:linear-gradient(145deg,#68d8ff -6%,#2184f5 48%,#4156db 106%);box-shadow:inset 0 1px 1px #fff5,0 2px 5px -2px #396dce8c}\n.scope .mark svg{width:23px;height:23px}\n.scope h1{font-size:16px;font-weight:650;letter-spacing:-.42px;line-height:23px;margin-left:2px}\n.scope .tool{width:29px;height:29px;flex:none;border-radius:50%;color:var(--dim);line-height:1}\n.scope .tool[data-key=close],.scope .tool[data-key=toastClose]{background:var(--secondary)}\n.scope .tool:hover:not(:disabled),.scope .link:hover,.scope .evidence:hover,.scope .history-item:hover{background-color:var(--hover)}\n.scope .pill{display:flex;min-height:36px;padding:8px 12px 8px 14px;max-width:min(310px,100vw - 18px);gap:9px;\n  cursor:pointer;touch-action:none;border-radius:999px;font-size:12.5px;user-select:none;font-weight:560;line-height:1.5;\n  box-shadow:var(--soft);transition:transform .22s ease,box-shadow .25s;white-space:nowrap;color:var(--ink)}\n.scope .pill:hover{transform:translateY(-1px);box-shadow:var(--ambient)}\n.scope .pill .summary{overflow:hidden;text-overflow:ellipsis;min-width:0}\n.scope .dot{width:7px;height:7px;background:var(--accent);border-radius:50%;flex:none;box-shadow:0 0 0 3.5px color-mix(in srgb,var(--accent) 11%,transparent)}\n.scope [data-tone=warn].pill,.scope [data-tone=warn] .pill{color:var(--accent)}\n.scope .pill svg{color:var(--accent)}\n.scope .pill.tiny{height:37px;width:37px;min-width:37px;padding:0;position:relative}\n.scope .pill .mark{background:none;box-shadow:none;color:var(--ink)}\n.scope .pill .mark svg{color:var(--ink)}\n.scope .pill.tiny .dot{position:absolute;right:1px;top:0;box-shadow:0 0 0 2px var(--overlay)}\n.scope .report{padding:16px;border:1px solid color-mix(in srgb,var(--accent) 9%,transparent);border-radius:16px;position:relative;overflow:hidden;\n  background:radial-gradient(ellipse at 3% 2%,color-mix(in srgb,var(--accent) 10%,transparent),transparent 85%),color-mix(in srgb,var(--accent) 3.3%,transparent)}\n.scope .status-head{display:flex;align-items:center;gap:10px;min-width:0}\n.scope .status-text{flex:1;min-width:0}\n.scope .symbol{display:inline-grid;place-items:center;width:36px;height:36px;flex:none;color:var(--accent);\n  background:color-mix(in srgb,var(--accent) 10%,transparent);border-radius:50%}\n.scope h2{font-size:17px;font-weight:640;line-height:1.33;letter-spacing:-.35px}\n.scope .subtle{display:block;margin-top:2px;line-height:15px;font-size:11.5px;letter-spacing:.12px}\n.scope .pager{display:flex;align-items:center;gap:1px;margin-right:-5px}\n.scope .pager .tool{width:26px;height:26px}\n.scope .route{position:relative;display:grid;gap:9px;margin:15px 0 11px;padding:13px 0 2px 17px;border-top:1px solid var(--line)}\n.scope .route-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:23px}\n.scope .route-key{font-size:12.5px;white-space:nowrap;color:var(--dim)}\n.scope .route-value{font-size:14.5px;font-weight:610;text-align:right;line-height:1.4;letter-spacing:-.15px;overflow-wrap:anywhere}\n.scope .path-line{position:absolute;left:3px;top:25px;bottom:13px;border-left:1.4px solid color-mix(in srgb,var(--dim) 34%,transparent)}\n.scope .endpoint{position:absolute;border:1.5px solid var(--dim);height:7px;width:7px;left:-4px;border-radius:50%;background:var(--paper)}\n.scope .endpoint.start{top:-4px}\n.scope .endpoint.end{bottom:-4px;background:var(--accent);border-color:var(--accent)}\n.scope .accent{color:var(--accent)}\n.scope .explain,.scope .small{color:var(--dim);font-size:12px;line-height:1.6;letter-spacing:.01px;font-weight:400}\n.scope .explain{margin-top:12px;text-wrap:pretty}\n.scope .row{display:flex;align-items:center;gap:9px;padding:11px 7px;justify-content:space-between;font-size:13px;text-align:left;min-height:43px}\n.scope .inspector{margin:4px 0}\n.scope .evidence{border-radius:10px;color:var(--ink);font-weight:540}\n.scope .evidence svg,.scope .transport{color:var(--dim)}\n.scope .transport{font-weight:500;font-size:11px;letter-spacing:.5px}\n.scope .fields{padding:3px 10px 10px}\n.scope dt{font-family:ui-monospace,"SFMono-Regular",Consolas,monospace;font-size:11px;color:var(--dim);overflow-wrap:anywhere}\n.scope dd{font:550 12.5px/1.6 ui-monospace,"SFMono-Regular",Consolas,monospace;overflow-wrap:anywhere}\n.scope .absent{font-size:12px;font-weight:400;color:var(--faint)}\n.scope dd+dt{margin-top:9px}\n.scope .copy,.scope .primary,.scope .clear{padding:9px 13px;border-radius:11px;background:var(--secondary);font-weight:560;color:var(--blue);margin-bottom:8px}\n.scope .primary{background:#0069d5;color:#fff;margin:8px 0}\n.scope .clear{color:var(--dim);width:100%}\n.scope .copy:hover,.scope .clear:hover{background:var(--hover)}\n.scope .link,.scope .text-link{font-size:12.5px;font-weight:540;border-radius:8px;gap:5px;min-height:29px;padding:0 5px;color:var(--blue)}\n.scope .foot,.scope .local{display:flex;align-items:center;gap:5px}\n.scope .foot{padding:7px 3px 9px 6px;justify-content:space-between;border-top:1px solid var(--line);margin-top:2px}\n.scope .local{color:var(--dim);font-size:11.5px}\n.scope .num,.scope .demo-tag{background:var(--secondary);color:var(--dim);font-size:11px;border-radius:10px;min-width:18px;text-align:center;padding:1px 5px}\n.scope .demo-tag{padding:2px 7px;font-size:10.5px;letter-spacing:.1px}\n.scope .options,.scope .popup-settings{border-top:1px solid var(--line)}\n.scope .control-name{display:block;font-weight:500}\n.scope .toggle .small{margin-top:2px}\n.scope .options .row+.row,.scope .popup-settings .row+.row,.scope .history-item+.history-item{border-top:1px solid var(--line)}\n.scope .seg{display:flex;gap:2px;background:var(--secondary);padding:3px;border-radius:10px}\n.scope .choice{padding:4px 9px;min-width:43px;color:var(--dim);font-size:12px;border-radius:7px}\n.scope .choice[aria-pressed=true]{background:var(--highlight);color:var(--ink);box-shadow:0 1px 5px #1113}\n.scope .switch{flex:none;display:flex;align-items:center;width:35px;height:21px;background:var(--line);border-radius:21px;transition:background-color .18s}\n.scope .knob{width:17px;height:17px;border-radius:50%;background:white;box-shadow:0 1px 3px #0003;transform:translateX(2px);transition:transform .2s}\n.scope [aria-checked=true] .switch{background:#19ad67}\n.scope [aria-checked=true] .knob{transform:translateX(16px)}\n.scope .pad{padding:10px 7px 15px}\n.scope .list{max-height:min(386px,56dvh);overflow-y:auto;scrollbar-width:thin;overscroll-behavior:contain;padding:0 2px}\n.scope .history-item{border-radius:8px;gap:9px}\n.scope .history-name{display:block;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;font-weight:580;line-height:20px;font-size:12.5px}\n.scope .history-item .small{color:var(--accent);font-size:11.5px}\n.scope .history-item .time{font-size:11px}\n.scope .empty{padding:24px 8px;text-align:center;color:var(--dim)}\n.scope .notice{position:absolute;top:calc(100% + 10px);right:0;display:flex;align-items:center;padding:6px 10px 6px 6px;\n  width:max-content;max-width:min(352px,100vw - 20px);border-radius:18px;--accent:var(--orange)}\n.scope[data-side=left] .notice{left:0;right:auto}\n.scope .notice-button{padding:6px;gap:10px;text-align:left}\n.scope .notice .symbol{width:32px;height:32px}\n.scope .notice p{margin:1px 7px 0 0;font-size:12px;color:var(--dim);overflow-wrap:anywhere}\n.scope .notice strong{font-size:13px;font-weight:600}\n.scope .snack{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);width:max-content;max-width:95%;font-size:12px;color:var(--overlay);\n  background:var(--ink);border-radius:50px;padding:8px 15px;box-shadow:var(--soft)}\n.scope.popup .card,.scope.float .card{width:100%;border-radius:0;box-shadow:none;max-height:100dvh;min-height:100dvh;backdrop-filter:none;background:var(--overlay)}\n.scope.popup .card{min-height:0;max-height:584px;padding-bottom:7px}\n.scope .onboard{padding:8px 5px}\n.scope .onboard h2{font-size:16px}\n.scope .onboard p{margin:7px 0}\n.scope .popup-links{display:flex;gap:5px;align-items:center;justify-content:space-between;padding:6px 1px}\n.scope .popup-links button{font-size:12px;letter-spacing:-.04px}\n@media(max-width:360px){.scope .route-value{font-size:13px}.scope .bar{gap:3px}.scope .choice{padding:4px 6px;min-width:35px}.scope .report{padding:12px}}\n@media(prefers-reduced-motion:no-preference){\n  .scope.page .card,.scope .notice{animation:scope-see .23s cubic-bezier(.2,.76,.2,1) both;transform-origin:92% 0}\n  .scope [data-tone=live] .dot{animation:scope-pulse 1.8s ease-in-out infinite}\n  @keyframes scope-see{from{opacity:.65;transform:scale(.97) translateY(-2px)}to{opacity:1;transform:none}}\n  @keyframes scope-pulse{0%,100%{opacity:.7}50%{opacity:1;box-shadow:0 0 0 5px color-mix(in srgb,var(--accent) 13%,transparent)}}\n}\n@media(prefers-reduced-motion:reduce){.scope *{transition:none!important;animation:none!important}}\n@media print{.scope.page{display:none}}\n';

  // src/ui.js
  var defaults = { lang: "system", theme: "system", left: false, quiet: false, show: true, compact: false, notify: false };
  function preferences(p) {
    const out = { ...defaults };
    for (const k of Object.keys(defaults)) if (typeof defaults[k] === "boolean" && typeof p?.[k] === "boolean") out[k] = p[k];
    if (["zh", "en", "system"].includes(p?.lang)) out.lang = p.lang;
    if (["light", "dark", "system"].includes(p?.theme)) out.theme = p.theme;
    return out;
  }
  var stamp = (date) => new Date(date).toTimeString().slice(0, 8);
  function elementFactory(doc) {
    function el(tag, cls, ...children) {
      const n = doc.createElement(tag);
      if (cls) n.className = cls;
      for (const child of children) if (child != null && child !== false) n.append(child);
      return n;
    }
    function button(cls, label, act, ...children) {
      const n = el("button", cls, ...children);
      n.type = "button";
      n.setAttribute("aria-label", label);
      n.title = label;
      n.addEventListener("click", act);
      return n;
    }
    return { el, button, span: (cls, ...children) => el("span", cls, ...children), ico: (n, s) => icon(n, s, doc) };
  }
  function panel(root, api, mode = "page") {
    const doc = root.ownerDocument, win = doc.defaultView;
    const { el, button, span, ico } = elementFactory(doc);
    const sheet = el("style");
    sheet.textContent = ui_default;
    const glass = el("section", "scope " + mode);
    const screen = el("div", "screen"), live = el("div", "visually-hidden");
    live.setAttribute("role", "status");
    live.setAttribute("aria-live", "polite");
    glass.append(screen, live);
    root.append(sheet, glass);
    const floating = mode === "page", isPopup = mode === "popup";
    let opened = !floating, view = "home", disclose = false, selected = "", notice = "", timer, snack = "", feedbackTimer;
    let activeChoice = "", drag = false, pos = null, placing = false;
    let t = translator("system"), prefs;
    function action(name, label, fn) {
      const n = button("tool", t(label), fn, ico(name, 17));
      n.dataset.key = label;
      return n;
    }
    function go(place2 = "home", key = "") {
      view = place2;
      selected = key;
      disclose = false;
      opened = true;
      notice = "";
      snack = "";
      render();
      const card2 = screen.querySelector(".card");
      if (card2) card2.focus({ preventScroll: true });
    }
    function minimize(restoreFocus = true) {
      opened = !floating;
      view = "home";
      selected = "";
      notice = "";
      disclose = false;
      render();
      if (restoreFocus) screen.querySelector(".pill")?.focus({ preventScroll: true });
    }
    function message(text) {
      win.clearTimeout(feedbackTimer);
      snack = text;
      live.textContent = text;
      const tip = el("div", "snack", snack);
      screen.querySelector(".snack")?.remove();
      screen.append(tip);
      feedbackTimer = win.setTimeout(() => {
        snack = "";
        tip.remove();
      }, 2100);
    }
    async function copy(r) {
      try {
        const text = JSON.stringify(receipt(r), null, 2);
        await win.navigator.clipboard.writeText(text);
        message(t("copied"));
      } catch {
        message(t("copyFailed"));
      }
    }
    function sourcePair(row, s) {
      const value = s.code === "conflict" ? t("multi") : display(s.value);
      const to = s.source === "label" ? "answer" : s.source;
      const left = span("route-key", t("requested")), right = span("route-key", t(to));
      const first = el("strong", "route-value", display(row.requested));
      first.title = row.requested || t("noData");
      const second = el("strong", "route-value accent", value);
      second.title = s.value || t("noData");
      return el(
        "div",
        "route",
        span("path-line", span("endpoint start"), span("endpoint end")),
        el("div", "route-row", left, first),
        el("div", "route-row", right, second)
      );
    }
    function fields(row) {
      const data = [
        ["model", row.requested],
        ["resolved_model_slug", row.resolved.join(" / ")],
        ["server_ste_metadata.model_slug", row.server.join(" / ")],
        ["assistant.metadata.model_slug", row.label],
        ["openai-model · x-openai-model", row.header.join(" / ")],
        ["thinking_effort", row.effort],
        ["did_auto_switch_to_reasoning", row.automatic ? "true" : ""],
        ["multi_stage_hint", row.task ? "true" : ""]
      ];
      if (row.phase === "label") data.splice(0, data.length, ["data-message-model-slug", row.label]);
      const table = el("dl", "fields");
      for (const [i, [key, v]] of data.entries()) {
        if (!v && i > 3) continue;
        table.append(el("dt", "", key), el("dd", v ? "" : "absent", v || t("noData")));
      }
      const trigger = button("row full evidence", t("sources"), () => {
        disclose = !disclose;
        render();
        if (disclose) screen.querySelector(".evidence")?.scrollIntoView({ block: "nearest" });
      }, ico("evidence", 16), span("grow", t("sources")), span("transport", row.mode === "page" ? t("page") : row.mode.toUpperCase()), ico(disclose ? "down" : "details", 14));
      trigger.dataset.key = "evidence";
      trigger.setAttribute("aria-expanded", String(disclose));
      return el(
        "div",
        "inspector",
        trigger,
        disclose ? table : null,
        disclose ? button("copy full", t("copy"), () => copy(row), ico("copy", 15), t("copy")) : null
      );
    }
    function report(row) {
      const s = result(row);
      const head = el(
        "div",
        "status-head",
        span("symbol", ico(s.tone, 21)),
        el("div", "status-text", el("h2", "", t(s.code)), row && row.phase !== "label" ? span("subtle time", stamp(row.at), row.effort ? " · " + row.effort : "") : null)
      );
      const body = el("div", "report", head, row ? sourcePair(row, s) : null, el("p", "explain", t(s.code, true)));
      body.dataset.tone = s.tone;
      if (row && row.phase !== "label" && row.mode !== "page" && api.rows().length > 1 && !isPopup) {
        const rows = api.rows(), idx = rows.findIndex((r) => r.key === row.key);
        const prev = action("left", "prev", () => go("home", rows[idx + 1]?.key));
        const next = action("details", "next", () => go("home", idx === 1 ? "" : rows[idx - 1]?.key));
        prev.disabled = idx < 0 || idx === rows.length - 1;
        next.disabled = idx <= 0;
        head.append(el("div", "pager", prev, next));
      }
      return el("div", "report-content", body, row ? fields(row) : null);
    }
    function toggle(k, label, onChange, sub = "") {
      const b = button(
        "row full toggle",
        t(label),
        onChange || (() => api.set({ [k]: !prefs[k] })),
        el("div", "grow", span("control-name", t(label)), sub ? el("p", "small", t(sub)) : null),
        span("switch", span("knob"))
      );
      b.dataset.key = k;
      b.setAttribute("role", "switch");
      b.setAttribute("aria-checked", String(!!prefs[k]));
      return b;
    }
    function choices(k, label, items) {
      const group = el("div", "seg");
      for (const item of items) {
        const name = item === "en" ? "English" : item === "zh" ? "中文" : t(item);
        const n = button("choice", name, () => api.set({ [k]: item }), name);
        n.setAttribute("aria-pressed", String(prefs[k] === item));
        n.dataset.key = k + item;
        group.append(n);
      }
      return el("div", "row", span("grow", t(label)), group);
    }
    function settings() {
      return el(
        "div",
        "options",
        choices("theme", "theme", ["system", "light", "dark"]),
        choices("lang", "language", ["system", "zh", "en"]),
        floating ? toggle("compact", "mini") : null,
        floating ? toggle("left", "dock", () => {
          pos = null;
          api.set({ left: !prefs.left });
        }) : null,
        floating ? toggle("quiet", "quiet", null, "quietInfo") : null,
        pos ? button("text-link", t("reset"), () => {
          pos = null;
          render();
        }, t("reset")) : null,
        el("p", "small pad", t("privacy") + " " + t("memory"))
      );
    }
    function history() {
      const rows = api.rows();
      const list = el("div", "list");
      if (!rows.length) list.append(el("p", "empty", t("empty")));
      for (const [i, row] of rows.entries()) {
        const s = result(row);
        const name = [display(row.requested), s.value ? display(s.value) : "—"].join(" → ");
        const item = button(
          "row full history-item",
          name + " " + t(s.code),
          () => go("home", i ? row.key : ""),
          span("dot"),
          el("div", "grow", span("history-name", name), span("small", t(s.code))),
          span("time", stamp(row.at)),
          ico("details", 14)
        );
        item.dataset.tone = s.tone;
        item.dataset.key = row.key;
        list.append(item);
      }
      return el(
        "div",
        "history",
        list,
        el("p", "small pad", t("memory")),
        rows.length ? button("clear", t("clear"), () => {
          api.clear();
          go();
        }, ico("clear", 15), t("clear")) : null
      );
    }
    function card(row) {
      const title = view === "history" ? "recent" : view === "settings" ? "settings" : "scope";
      const header = el(
        "header",
        "bar",
        view === "home" && !selected ? logo(doc) : action("back", "back", () => go(selected ? "history" : "home")),
        el("h1", "grow", view === "home" ? selected ? t("history") : "Scope" : t(title)),
        api.demo ? span("demo-tag", t("demo")) : null
      );
      if (view === "home") {
        if (selected) header.append(button("text-link", t("latest"), () => go(), t("latest")));
        if (api.pip && !selected) header.append(action("pip", "detached", async () => {
          try {
            await api.pip();
            minimize();
          } catch {
            message(t("pinFailed"));
          }
        }));
        if (!isPopup) header.append(action("settings", "settings", () => go("settings")));
      }
      if (floating) header.append(action("close", "close", minimize));
      const content = view === "history" ? history() : view === "settings" ? settings() : api.available?.() === false ? null : report(row);
      const outer = el("div", "card", header, content);
      outer.tabIndex = -1;
      outer.setAttribute("aria-label", t(title));
      outer.setAttribute("role", "region");
      if (view === "home" && isPopup && api.popupBody) outer.append(api.popupBody({ toggle, t, message, go }));
      if (view === "home" && !isPopup) {
        const recent = button("link", t("recent"), () => go("history"), ico("clock", 15), t("recent"), api.rows().length ? span("num", String(api.rows().length)) : null);
        recent.dataset.key = "recent";
        outer.append(el("footer", "foot", span("local", ico("shield", 14), t("local")), recent));
      }
      return outer;
    }
    function pill(row) {
      const s = result(row);
      const shortValue = display(s.value).replace(" · Work", "");
      const showValue = ["label", "different", "liveDiff", "unconfirmed", "serverDiff", "headerDiff", "auto", "unknown"].includes(s.code) && s.value;
      const brief = s.code === "same" ? display(s.value) : s.code === "running" ? row?.requested ? display(row.requested) : t("processing") : s.code === "waiting" ? "Scope" : showValue ? t(s.code) + " · " + shortValue : t(s.code);
      const mini = prefs.compact && s.code !== "different";
      const info = t("expand") + " · " + t(s.code);
      const b = button(
        "pill" + (mini ? " tiny" : ""),
        info,
        () => go(),
        mini ? logo(doc) : span("dot"),
        mini ? span("dot") : span("summary", brief),
        !mini && s.code === "same" ? ico("good", 14) : !mini && s.tone === "warn" ? ico("warn", 16) : !mini ? ico("down", 13) : null
      );
      b.dataset.tone = s.tone;
      b.dataset.key = "pill";
      b.setAttribute("aria-expanded", "false");
      return b;
    }
    function render() {
      prefs = preferences(api.prefs());
      t = translator(prefs.lang);
      glass.lang = t.lang;
      glass.dataset.theme = prefs.theme;
      glass.dataset.side = prefs.left ? "left" : "right";
      if (prefs.theme === "system" && api.theme?.()) glass.dataset.theme = api.theme();
      const focus = root.activeElement?.dataset?.key || doc.activeElement?.dataset?.key;
      const oldScroll = screen.querySelector(".card")?.scrollTop || 0;
      const wasOpen = !!screen.querySelector(".card");
      const row = api.rows().find((r) => r.key === selected) || api.current();
      const shown = opened && row && row.key === selected;
      if (selected && !shown) selected = "";
      const current = result(row);
      glass.dataset.tone = current.tone;
      if (current.code !== activeChoice) {
        activeChoice = current.code;
        live.textContent = t(current.code);
      }
      if (floating && !prefs.show) {
        screen.replaceChildren();
        return;
      }
      screen.replaceChildren(opened ? card(row) : pill(row));
      if (notice && !opened && !prefs.quiet && row?.key === notice && current.alert) {
        const alert = el(
          "div",
          "notice",
          button(
            "notice-button",
            t("warning"),
            () => go(),
            span("symbol", ico("warn", 19)),
            el("div", "grow", el("strong", "", t("different")), el("p", "", display(row.requested) + " → " + display(current.value)))
          ),
          action("close", "toastClose", () => {
            notice = "";
            render();
          })
        );
        screen.append(alert);
      }
      if (snack) screen.append(el("div", "snack", snack));
      const item = screen.querySelector(".card");
      if (item) {
        item.scrollTop = oldScroll;
        if (wasOpen) item.style.animation = "none";
      }
      if (focus) [...screen.querySelectorAll("[data-key]")].find((n) => n.dataset.key === focus)?.focus({ preventScroll: true });
      place();
    }
    function place() {
      if (!floating || placing) return;
      placing = true;
      win.requestAnimationFrame(() => {
        const l = win.innerWidth, h = win.innerHeight, w = screen.offsetWidth, b = screen.offsetHeight;
        const x = pos ? pos[0] : prefs.left ? 18 : l - w - 18;
        const y = pos ? pos[1] : 72;
        glass.style.left = Math.max(8, Math.min(x, l - w - 8)) + "px";
        glass.style.top = Math.max(8, Math.min(y, h - b - 8)) + "px";
        const tip = screen.querySelector(".notice");
        if (tip) {
          const current = glass.getBoundingClientRect();
          const left = Math.max(8, Math.min(current.right - tip.offsetWidth, l - tip.offsetWidth - 8));
          tip.style.left = left - current.left + "px";
          tip.style.right = "auto";
          if (current.bottom + tip.offsetHeight + 18 > h) {
            tip.style.bottom = "calc(100% + 10px)";
            tip.style.top = "auto";
          } else {
            tip.style.top = "calc(100% + 10px)";
            tip.style.bottom = "auto";
          }
        }
        glass.style.visibility = "visible";
        placing = false;
      });
    }
    if (floating) {
      glass.style.visibility = "hidden";
      let offset = null;
      win.addEventListener("resize", place, { passive: true });
      const observer = new ResizeObserver(place);
      observer.observe(screen);
      glass.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || !e.target.closest(".pill") && (!e.target.closest(".bar") || e.target.closest("button"))) return;
        const rect = glass.getBoundingClientRect();
        offset = [e.clientX, e.clientY, rect.left, rect.top, e.pointerId];
        drag = false;
      });
      win.addEventListener("pointermove", (e) => {
        if (!offset || e.pointerId !== offset[4]) return;
        const dx = e.clientX - offset[0], dy = e.clientY - offset[1];
        if (!drag && dx * dx + dy * dy < 36) return;
        drag = true;
        pos = [offset[2] + dx, offset[3] + dy];
        place();
      }, { passive: true });
      const release = () => {
        offset = null;
        if (drag) win.setTimeout(() => {
          drag = false;
        }, 240);
      };
      win.addEventListener("pointerup", release);
      win.addEventListener("pointercancel", release);
      win.addEventListener("blur", release);
      glass.addEventListener("click", (e) => {
        if (drag) {
          e.preventDefault();
          e.stopPropagation();
          drag = false;
        }
      }, true);
      doc.addEventListener("pointerdown", (e) => {
        if (opened && !e.composedPath().includes(root.host || glass) && !drag) {
          opened = false;
          notice = "";
          selected = "";
          view = "home";
          disclose = false;
          render();
        }
      }, true);
    }
    glass.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && view !== "home") {
        e.stopPropagation();
        go();
      } else if (e.key === "Escape" && floating && opened) {
        e.stopPropagation();
        minimize();
      }
    });
    function notify(key) {
      win.clearTimeout(timer);
      if (!opened && !prefs.quiet && floating) {
        notice = key;
        timer = win.setTimeout(() => {
          notice = "";
          render();
        }, 9400);
      }
      render();
    }
    render();
    return { render, notify, open: () => go(), minimize, go, glass };
  }

  // src/stream.js
  var MAX_EVENT = 384 * 1024;
  var object = (v) => v && typeof v === "object" && !Array.isArray(v);
  function urlFor(input, init, origin) {
    try {
      const isRequest = input instanceof Request;
      const method = (init?.method ?? (isRequest ? input.method : "GET")).toUpperCase();
      if (method !== "POST") return null;
      const u = new URL(isRequest ? input.url : input, origin);
      if (u.origin !== origin || !/^\/backend-(?:api|anon)\/(?:f\/)?conversations?\/?$/.test(u.pathname)) return null;
      return u.pathname;
    } catch {
      return null;
    }
  }
  function requestInfo(body) {
    if (typeof body === "string") {
      if (body.length > 3 * 1024 * 1024) return {};
      try {
        body = JSON.parse(body);
      } catch {
        return {};
      }
    }
    if (!object(body)) return {};
    const msg = Array.isArray(body.messages) ? body.messages.slice(-12).reverse().find((m) => !m?.author?.role || m.author.role === "user") : null;
    const hints = [body.system_hints, msg?.metadata?.system_hints, body.conversation_mode?.kind].flat(1);
    const task = hints.some((v) => typeof v === "string" && /^(?:plugin:connector_openai_)?(?:deep_research|deepresearch|image_generation|imagegen|dall_e|picture_v2)$/.test(v));
    return {
      task,
      requested: model(body.model),
      effort: effort(body.thinking_effort || body.reasoning_effort),
      cid: id(body.conversation_id),
      input: id(msg?.id),
      request: id(body.request_id)
    };
  }
  function eventReader(emit, bad) {
    let line = "", data = [], event = "", total = 0, drop = false, afterCR = false;
    function flush() {
      if (data.length && !drop) emit(data.join("\n"), event);
      data = [];
      event = "";
      total = 0;
      drop = false;
    }
    function finishLine() {
      const part = line;
      line = "";
      if (!part && !drop) {
        flush();
        return;
      }
      if (drop || part.startsWith(":")) return;
      const split = part.indexOf(":");
      const key = split < 0 ? part : part.slice(0, split);
      const value = split < 0 ? "" : part.slice(split + 1).replace(/^ /, "");
      if (key === "data") data.push(value);
      else if (key === "event") event = value.slice(0, 80);
    }
    function push(s) {
      for (let i = 0; i < s.length; i++) {
        const char = s[i];
        if (afterCR && char === "\n") {
          afterCR = false;
          continue;
        }
        afterCR = char === "\r";
        if (afterCR || char === "\n") {
          if (drop) {
            if (line === "") flush();
            else line = "";
          } else finishLine();
        } else if (drop) {
          line = "x";
        } else if (++total > MAX_EVENT) {
          bad();
          drop = true;
          data = [];
          line = "x";
        } else line += char;
      }
    }
    return { push, end() {
      if (line) finishLine();
      flush();
    } };
  }
  var terminals = ["message_stream_complete", "stream_complete", "conversation_complete"];
  var transfers = ["stream_handoff", "subscribe_ws_topic", "resume_sse_endpoint"];
  var allowed = /* @__PURE__ */ new Set([
    "model_slug",
    "resolved_model_slug",
    "request_id",
    "conversation_id",
    "did_auto_switch_to_reasoning",
    "parent_id"
  ]);
  function projectMeta(v) {
    if (!object(v)) return {};
    return {
      model_slug: model(v.model_slug),
      resolved_model_slug: model(v.resolved_model_slug),
      request_id: id(v.request_id),
      conversation_id: id(v.conversation_id),
      parent_id: id(v.parent_id),
      did_auto_switch_to_reasoning: v.did_auto_switch_to_reasoning === true
    };
  }
  function signal(meta, kind, base2 = {}) {
    const out = {
      ...base2,
      cid: id(meta?.conversation_id) || base2.cid,
      request: id(meta?.request_id) || base2.request,
      parent: id(meta?.parent_id) || base2.parent
    };
    if (kind === "assistant" || kind === "server" || kind === "route") {
      out.resolved = model(meta?.resolved_model_slug);
      out.automatic = meta?.did_auto_switch_to_reasoning === true;
      if (kind === "server") out.server = model(meta?.model_slug);
      if (kind === "assistant") out.label = model(meta?.model_slug);
    }
    return out;
  }
  function envelope(payload, emit, eventName = "") {
    if (!object(payload)) return;
    const type = typeof payload.type === "string" ? payload.type : eventName;
    const base2 = { cid: id(payload.conversation_id), request: id(payload.request_id) };
    if (transfers.includes(type)) {
      const topic = id(payload.topic_id || payload.topic || payload.data?.topic_id);
      emit({ ...base2, handoff: true, topic });
      if (Array.isArray(payload.options)) for (const item of payload.options.slice(0, 8)) {
        if (item?.type === "subscribe_ws_topic") emit({ ...base2, handoff: true, topic: id(item.topic_id) });
      }
      return;
    }
    if (terminals.includes(type) || !type && terminals.includes(payload.metadata?.type)) {
      emit({ ...base2, end: true });
      return;
    }
    if (type === "error" || payload.error) {
      emit({ ...base2, error: true });
      return;
    }
    if (type === "server_ste_metadata") {
      emit(signal(payload.metadata || payload, "server", base2));
      if (payload.metadata && payload.resolved_model_slug) emit(signal(payload, "route", base2));
      return;
    }
    if (object(payload.server_ste_metadata)) {
      const v = payload.server_ste_metadata;
      emit(signal(v.metadata || v, "server", base2));
    }
    if (payload.resolved_model_slug && !payload.author && !payload.content && (!type || ["delta", "model", "metadata", "message", "model_resolved", "response"].includes(type)))
      emit(signal(payload, "route", base2));
    if (payload.metadata?.resolved_model_slug && !payload.author && !payload.content && (!type || ["delta", "model", "metadata", "message", "model_resolved", "response"].includes(type)))
      emit(signal(payload.metadata, "route", base2));
    const msgs = Array.isArray(payload.messages) ? payload.messages.slice(-24) : [payload.message ?? (payload.author ? payload : void 0)];
    for (const m of msgs) {
      if (!object(m)) continue;
      const role = m.author?.role;
      if (role === "user") emit({ ...base2, user: id(m.id), cid: base2.cid || id(m.metadata?.conversation_id) });
      if (role !== "assistant" || m.recipient && m.recipient !== "all") continue;
      if (m.metadata?.is_visually_hidden_from_conversation === true) continue;
      const hints = { ...base2, message: id(m.id), parent: id(m.parent_id) };
      emit(signal(m.metadata, "assistant", hints));
      if (object(m.metadata?.server_ste_metadata)) {
        const server = m.metadata.server_ste_metadata;
        emit(signal(server.metadata || server, "server", hints));
      }
    }
    if (base2.cid || base2.request) emit(base2);
  }
  function decoder(emit, onIssue = () => {
  }) {
    const channels = /* @__PURE__ */ new Map();
    let channel = 0, encoded = true;
    function issue() {
      channels.clear();
      onIssue();
    }
    function patch(op, state, prefix = "", depth = 0) {
      if (!object(op) || depth > 5) {
        issue();
        return;
      }
      const relative = typeof op.p === "string" ? op.p : depth ? "" : state.path ?? "";
      if (relative.length > 170 || relative && !relative.startsWith("/")) return;
      const path = prefix + relative;
      const action = op.o ?? (depth ? "add" : state.op ?? "add");
      if (!depth) {
        state.path = path;
        state.op = action;
      }
      if (action === "patch") {
        if (!Array.isArray(op.v) || op.v.length > 512) {
          issue();
          return;
        }
        for (const child of op.v) patch(child, state, path, depth + 1);
        return;
      }
      const v = op.v;
      if (!["append", "replace", "add", "remove", "truncate"].includes(action)) {
        issue();
        return;
      }
      const relevant = /^\/(?:message(?:\/(?:author(?:\/role)?|metadata(?:\/(?:model_slug|resolved_model_slug))?))?|metadata(?:\/(?:model_slug|resolved_model_slug))?|resolved_model_slug)$/.test(path);
      if (action === "remove" || action === "truncate") {
        if (!path || relevant) issue();
        return;
      }
      if (path === "" || path === "/message") {
        if (!object(v)) return;
        const root = path ? { message: v } : v;
        if (action !== "append" || root.message || root.type) {
          state.role = root.message?.author?.role === "assistant" && root.message.metadata?.is_visually_hidden_from_conversation !== true && (!root.message.recipient || root.message.recipient === "all") ? "assistant" : root.type === "server_ste_metadata" ? "server" : "";
          state.cid = id(root.conversation_id);
          state.message = id(root.message?.id);
          state.parent = id(root.message?.parent_id || root.message?.metadata?.parent_id);
        }
        envelope(root, emit);
        return;
      }
      if (path === "/message/author" || path === "/message/author/role") {
        state.role = (path.endsWith("/role") ? v : v?.role) === "assistant" ? "assistant" : "";
        return;
      }
      if (path === "/message/id") {
        state.message = id(v);
        return;
      }
      if (path === "/message/parent_id") {
        state.parent = id(v);
        return;
      }
      if (path === "/conversation_id") {
        state.cid = id(v);
        return;
      }
      if (path === "/resolved_model_slug" && state.role) {
        emit({ cid: state.cid, resolved: model(v), message: state.message });
        return;
      }
      const m = path.match(/^\/(message\/)?metadata(?:\/([a-z_]+))?$/);
      if (!m || !state.role || (m[1] ? state.role !== "assistant" : state.role !== "server")) return;
      if (m[2] && !allowed.has(m[2])) return;
      const meta = projectMeta(m[2] ? { [m[2]]: v } : v);
      emit(signal(meta, state.role, { cid: state.cid, message: state.message, parent: state.parent }));
    }
    function read(v, event = "") {
      if (Array.isArray(v)) {
        for (const x of v.slice(0, 128)) envelope(x, emit, event);
        return;
      }
      if (!object(v)) return;
      if ("v" in v && (event === "delta" || "p" in v || "o" in v || "c" in v)) {
        if (!encoded) return;
        if (Number.isInteger(v.c) && v.c >= 0 && v.c < 65536) channel = v.c;
        else if (v.c !== void 0) {
          issue();
          return;
        }
        if (!channels.has(channel)) {
          if (channels.size >= 64) channels.delete(channels.keys().next().value);
          channels.set(channel, {});
        }
        patch(v, channels.get(channel));
      } else envelope(v, emit, event);
    }
    function accept(text, event = "") {
      if (text.length > MAX_EVENT) {
        issue();
        return;
      }
      if (text.trim() === "[DONE]") {
        channels.clear();
        emit({ done: true });
        return;
      }
      if (!text.trim() || ["ping", "keepalive"].includes(event)) return;
      let v;
      try {
        v = JSON.parse(text);
      } catch {
        issue();
        return;
      }
      if (event === "delta_encoding") {
        channels.clear();
        channel = 0;
        encoded = v === "v1";
        if (!encoded) issue();
        return;
      }
      read(v, event);
    }
    return { accept, read, issue };
  }
  function socketItems(text) {
    if (typeof text !== "string" || text.length > MAX_EVENT * 2 || !text.includes("encoded_item")) return [];
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      return [];
    }
    const list = Array.isArray(raw) ? raw.slice(0, 80) : [raw];
    const out = [];
    for (const env of list) {
      const outer = env?.payload, inner = outer?.payload;
      const encoded = inner?.encoded_item ?? outer?.encoded_item ?? env?.encoded_item;
      const topic = id(env?.topic_id || outer?.topic_id || inner?.topic_id);
      if (typeof encoded === "string" && encoded.length <= MAX_EVENT)
        out.push({ topic, text: encoded, cid: id(env?.conversation_id || outer?.conversation_id || inner?.conversation_id) });
    }
    return out;
  }

  // src/watch.js
  var chatFromPath = (path) => id(path.match(/(?:^|\/)c\/([a-zA-Z0-9_-]+)(?:[/?#]|$)/)?.[1]);
  var idleLimit = 10 * 60 * 1e3;
  var maxBytes = 3 * 1024 * 1024;
  function noteAdding(values, value) {
    if (!value || values.length >= 5 || values.includes(value)) return false;
    values.push(value);
    return true;
  }
  function captureBook(output, clock = Date.now) {
    const active = /* @__PURE__ */ new Map();
    const seenTopics = /* @__PURE__ */ new Map();
    function publish(t) {
      const record = clean(t.data);
      if (!record) return;
      const value = JSON.stringify({ record, cid: t.cid, message: t.message });
      if (value === t.last) return;
      t.last = value;
      output(value);
    }
    function finish(t, phase = "complete") {
      if (!active.has(t.data.key)) return;
      t.data.phase = phase;
      active.delete(t.data.key);
      t.cancel?.();
      t.cancel = void 0;
      publish(t);
      if (t.topic) seenTopics.delete(t.topic);
      if (!active.size) seenTopics.clear();
    }
    function start(data, path, key = crypto.randomUUID()) {
      if (active.size >= 16) finish(active.values().next().value, "partial");
      const at = clock();
      const t = {
        input: data.input,
        cid: data.cid || chatFromPath(path),
        request: data.request,
        topic: "",
        message: "",
        lastAt: at,
        data: {
          key,
          at,
          phase: "running",
          mode: "http",
          task: data.task,
          requested: data.requested,
          effort: data.effort,
          server: [],
          header: [],
          resolved: [],
          label: ""
        }
      };
      active.set(key, t);
      publish(t);
      return t;
    }
    function mergeRequest(t, info) {
      if (!active.has(t.data.key)) return;
      t.data.requested ||= info.requested;
      t.data.effort ||= info.effort;
      t.data.task ||= info.task;
      t.cid ||= info.cid;
      t.input ||= info.input;
      t.request ||= info.request;
      publish(t);
    }
    function apply(t, event, transport) {
      if (!active.has(t.data.key)) return;
      if (event.cid && t.cid && t.cid !== event.cid) {
        if (transport !== "ws") t.data.incomplete = true;
        return;
      }
      t.lastAt = clock();
      t.cid ||= event.cid;
      t.request ||= event.request;
      if (event.handoff) {
        t.data.phase = "handoff";
        t.topic ||= event.topic;
        t.handoff = true;
      }
      if (event.error) {
        finish(t, "failed");
        return;
      }
      if (event.end) t.final = true;
      if (event.message) t.message = event.message;
      if (event.label) t.data.label = event.label;
      if (event.automatic) t.data.automatic = true;
      if (event.issue) t.data.incomplete = true;
      noteAdding(t.data.header, event.header);
      noteAdding(t.data.server, event.server);
      noteAdding(t.data.resolved, event.resolved);
      if (transport === "ws") {
        t.data.mode = "ws";
        if (!event.handoff) t.data.phase = "running";
      } else if (t.data.mode !== "ws") t.data.mode = transport;
      publish(t);
    }
    function endHTTP(t, err) {
      if (!active.has(t.data.key)) return;
      if (err) {
        finish(t, err);
        return;
      }
      if (t.handoff && !t.final) return;
      finish(t);
    }
    function socket(text) {
      if (!active.size) return;
      for (const item of socketItems(text)) {
        let parser = item.topic ? seenTopics.get(item.topic) : void 0;
        if (!parser) {
          const events2 = [];
          const parse2 = decoder((s) => events2.push(s), () => events2.push({ issue: true }));
          parser = { events: events2, parse: parse2 };
          if (item.topic) {
            if (seenTopics.size >= 32) seenTopics.delete(seenTopics.keys().next().value);
            seenTopics.set(item.topic, parser);
          }
        }
        const { events, parse } = parser;
        events.length = 0;
        const input = item.text.trimStart();
        if (input.startsWith("{") || input === "[DONE]") parse.accept(input);
        else {
          const reader = eventReader(parse.accept, parse.issue);
          reader.push(input);
          reader.end();
        }
        const matches = [...active.values()].filter((t2) => {
          if (item.cid && t2.cid && t2.cid !== item.cid) return false;
          if (t2.cid && events.some((e) => e.cid && e.cid !== t2.cid)) return false;
          if (t2.topic && item.topic && t2.topic !== item.topic) return false;
          return t2.topic && t2.topic === item.topic || events.some((e) => t2.input && (t2.input === e.parent || t2.input === e.user) || t2.request && t2.request === e.request || t2.message && t2.message === e.message);
        });
        if (matches.length !== 1) {
          events.length = 0;
          continue;
        }
        const t = matches[0];
        if (item.topic) t.topic ||= item.topic;
        for (const event of events) apply(t, event, "ws");
        if (events.some((e) => e.end || e.done)) {
          if (item.topic) seenTopics.delete(item.topic);
          finish(t);
        }
        events.length = 0;
      }
    }
    function expire() {
      for (const t of active.values()) if (clock() - t.lastAt >= idleLimit) finish(t, "timeout");
    }
    return { start, mergeRequest, apply, finish, endHTTP, socket, expire, count: () => active.size };
  }
  async function bodyText(stream, limit) {
    if (!stream) return "";
    const reader = stream.getReader();
    let text = "", size = 0, utf = new TextDecoder();
    try {
      for (; ; ) {
        const { done, value } = await reader.read();
        if (done) return text + utf.decode();
        if ((size += value.byteLength) > limit) {
          reader.cancel().catch(() => {
          });
          return "";
        }
        text += utf.decode(value, { stream: true });
      }
    } finally {
      reader.releaseLock();
    }
  }
  function readInput(input, init) {
    const v = init?.body;
    if (typeof v === "string") return requestInfo(v);
    if (v instanceof Blob && v.size <= maxBytes) return v.text().then(requestInfo);
    if ((v instanceof ArrayBuffer || ArrayBuffer.isView(v)) && v.byteLength <= maxBytes)
      return requestInfo(new TextDecoder().decode(v));
    if (v == null && input instanceof Request && !input.bodyUsed && input.body) {
      return bodyText(input.clone().body, maxBytes).then(requestInfo);
    }
    return {};
  }
  async function observeStream(book, t, response) {
    if (!response.ok) {
      book.finish(t, "failed");
      return;
    }
    const type = (response.headers.get("content-type") || "").toLowerCase();
    const json = type.includes("application/json") && !type.includes("ndjson");
    const mode = json ? "json" : "sse";
    if (!json && type && !type.includes("text/event-stream") && !type.includes("text/plain") || !response.body) {
      book.finish(t, "partial");
      return;
    }
    for (const field of ["openai-model", "x-openai-model"]) {
      const v = model(response.headers.get(field));
      if (v) book.apply(t, { header: v }, mode);
    }
    const clone = response.clone();
    const parse = decoder((e) => book.apply(t, e, mode), () => book.apply(t, { issue: true }, mode));
    if (json) {
      const text = await bodyText(clone.body, maxBytes);
      if (!text) book.finish(t, "partial");
      else {
        try {
          parse.read(JSON.parse(text));
        } catch {
          book.finish(t, "partial");
        }
        book.endHTTP(t);
      }
      return;
    }
    const reader = clone.body.getReader(), utf = new TextDecoder();
    const events = eventReader(parse.accept, parse.issue);
    t.cancel = () => {
      try {
        reader.cancel().catch(() => {
        });
      } catch {
      }
    };
    try {
      for (; ; ) {
        const chunk = await reader.read();
        if (chunk.done) break;
        t.lastAt = Date.now();
        events.push(utf.decode(chunk.value, { stream: true }));
      }
      events.push(utf.decode());
      events.end();
      book.endHTTP(t);
    } finally {
      t.cancel = void 0;
      reader.releaseLock();
    }
  }
  function observe(win, output) {
    const book = captureBook(output);
    let ticker = 0;
    function schedule() {
      if (!ticker) ticker = win.setInterval(() => {
        book.expire();
        if (!book.count()) {
          win.clearInterval(ticker);
          ticker = 0;
        }
      }, 15e3);
    }
    const oldFetch = win.fetch;
    win.fetch = new Proxy(oldFetch, {
      apply(target, self, args) {
        const [request, options] = args;
        if (!urlFor(request, options, win.location.origin)) return Reflect.apply(target, self, args);
        let data, t;
        try {
          data = readInput(request, options);
          t = book.start(data || {}, win.location.pathname);
          schedule();
          if (data instanceof Promise) data.then((d) => book.mergeRequest(t, d)).catch(() => {
          });
        } catch {
        }
        let original;
        try {
          original = Reflect.apply(target, self, args);
        } catch (err) {
          if (t) book.finish(t, "failed");
          throw err;
        }
        if (t) original.then(
          (response) => observeStream(book, t, response),
          (error) => book.finish(t, error?.name === "AbortError" ? "cancelled" : "failed")
        ).catch((e) => book.endHTTP(t, e?.name === "AbortError" ? "cancelled" : "partial"));
        return original;
      }
    });
    const oldWS = win.WebSocket;
    if (typeof oldWS === "function") win.WebSocket = new Proxy(oldWS, {
      construct(target, args, newTarget) {
        const socket = Reflect.construct(target, args, newTarget);
        try {
          const host = new URL(socket.url).hostname;
          if (host === "chatgpt.com" || host.endsWith(".chatgpt.com") || host === "ws.openai.com" || host === "chat.openai.com" || host === "websockets.openai.com")
            socket.addEventListener("message", (ev) => {
              try {
                book.socket(ev.data);
              } catch {
              }
            });
        } catch {
        }
        return socket;
      }
    });
  }

  // src/ledger.js
  var Ledger = class {
    constructor(path) {
      this.entries = [];
      this.ignored = /* @__PURE__ */ new Set();
      this.home = 0;
      this.path = "";
      this.switch(path);
      this.fallback = null;
    }
    switch(path) {
      const cid = chatFromPath(path);
      if (this.path === path) return false;
      const last = this.group;
      this.path = path;
      if (!cid && last?.startsWith("@") && !this.entries.some((e) => e.group === last)) return false;
      const group = cid || "@" + ++this.home;
      if (last === group) return false;
      if (cid && last?.startsWith("@")) {
        const pending = this.entries.filter((e) => e.group === last && ["running", "handoff"].includes(e.row.phase));
        if (pending.length === 1) pending[0].group = cid;
      }
      this.group = group;
      this.fallback = null;
      return true;
    }
    update(packet) {
      const row = clean(packet?.record);
      if (!row || this.ignored.has(row.key)) return null;
      let entry = this.entries.find((e) => e.row.key === row.key);
      const cid = id(packet.cid), msg = id(packet.message);
      if (!entry) {
        entry = { row, group: cid || this.group, origin: this.group };
        this.entries.unshift(entry);
      } else {
        if (!["running", "handoff"].includes(entry.row.phase)) return null;
        row.at = entry.row.at;
        entry.row = row;
        if (cid) entry.group = cid;
      }
      if (msg) entry.message = msg;
      this.entries = this.entries.slice(0, LIMIT);
      return this.belongs(entry) ? entry : null;
    }
    belongs(e) {
      return e.group === this.group || this.group.startsWith("@") && e.origin === this.group;
    }
    rows() {
      return this.entries.filter((e) => this.belongs(e)).map((e) => e.row);
    }
    current() {
      return this.rows()[0] || this.fallback;
    }
    pageLabel(label) {
      const m = model(label);
      if ((this.fallback?.label || "") === m) return false;
      this.fallback = m ? clean({ key: "page-label", phase: "label", mode: "page", label: m, at: Date.now() }) : null;
      return !this.rows().length;
    }
    clear() {
      for (const e of this.entries) if (this.belongs(e)) this.ignored.add(e.row.key);
      if (this.ignored.size > LIMIT * 3) this.ignored = new Set([...this.ignored].slice(-LIMIT * 2));
      this.entries = this.entries.filter((e) => !this.belongs(e));
    }
  };

  // src/client.js
  function client({ storage, send, listen, demo = false, root = null }) {
    const ledger = new Ledger(location.pathname);
    let settings = preferences(), ui, pipUI, pipWin, scheduled = false, lastBadge = "", ready = false;
    let themeWatcher;
    const api = {
      demo,
      rows: () => ledger.rows(),
      current: () => ledger.current(),
      prefs: () => settings,
      set(patch) {
        settings = preferences({ ...settings, ...patch });
        storage?.write(patch);
        refresh();
      },
      clear() {
        ledger.clear();
        refresh();
      },
      theme() {
        const node = document.documentElement;
        if (node?.classList.contains("dark") || node?.style.colorScheme === "dark") return "dark";
        if (node?.classList.contains("light") || node?.style.colorScheme === "light") return "light";
      }
    };
    if ("documentPictureInPicture" in window && !demo) api.pip = async () => {
      if (pipWin && !pipWin.closed) {
        pipWin.focus();
        return;
      }
      const w = await window.documentPictureInPicture.requestWindow({ width: 364, height: 390, preferInitialWindowPlacement: true });
      pipWin = w;
      w.document.title = "Scope";
      w.document.body.style.margin = "0";
      const slot = w.document.createElement("div");
      w.document.body.append(slot);
      pipUI = panel(slot.attachShadow({ mode: "open" }), { ...api, pip: null }, "float");
      w.addEventListener("pagehide", () => {
        pipWin = pipUI = null;
      }, { once: true });
    };
    function refresh() {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        ui?.render();
        pipUI?.render();
        const row = api.current(), badge = result(row).alert ? "!" : "";
        if (send && (badge !== lastBadge || !ready)) {
          send({ type: "badge", badge });
          lastBadge = badge;
          ready = true;
        }
      });
    }
    function sync() {
      if (ledger.switch(location.pathname)) {
        ui?.minimize(false);
        pipUI?.go();
        refresh();
      }
    }
    function receive(packet) {
      if (!packet?.record) return;
      sync();
      const state = ledger.update(packet);
      if (!state) return;
      if (result(state.row).alert) {
        if (api.current()?.key === state.row.key) ui?.notify(state.row.key);
        if (settings.notify && !settings.quiet) send?.({ type: "notify", row: state.row, lang: settings.lang });
      }
      refresh();
    }
    function pageLabel() {
      sync();
      if (ledger.rows().length) return;
      const tags = document.querySelectorAll('[data-message-author-role="assistant"][data-message-model-slug]');
      const node = tags[tags.length - 1];
      if (ledger.pageLabel(node?.getAttribute("data-message-model-slug"))) refresh();
    }
    function init() {
      const host = root || document.createElement("div");
      if (!root) {
        host.id = "scope-route-indicator";
        document.documentElement.append(host);
      }
      ui = panel(host.attachShadow({ mode: "open" }), api);
      if (!demo) {
        pageLabel();
        const timer = setInterval(() => {
          if (!host.isConnected) {
            clearInterval(timer);
            themeWatcher.disconnect();
            return;
          }
          pageLabel();
        }, 1150);
        themeWatcher = new MutationObserver(refresh);
        themeWatcher.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
        window.addEventListener("popstate", sync);
        window.navigation?.addEventListener("navigatesuccess", sync);
      }
      refresh();
    }
    if (storage) {
      storage.read().then((x) => {
        settings = preferences(x);
        refresh();
      }).catch(() => {
      });
      storage.subscribe?.((patch) => {
        settings = preferences({ ...settings, ...patch });
        refresh();
      });
    }
    listen?.((message) => {
      sync();
      if (message?.type === "get") return { row: api.current(), n: api.rows().length };
      if (message?.type === "report") {
        if (!settings.show) api.set({ show: true });
        ui?.go(message.history ? "history" : "home");
        return { ok: true };
      }
      if (message?.type === "sync") refresh();
    });
    if (document.body) init();
    else document.addEventListener("DOMContentLoaded", init, { once: true });
    return { api, receive, show: (view) => ui.go(view), hide: () => ui.minimize(), ledger };
  }

  // src/userscript.js
  if (window.top === window && !document.getElementById("scope-route-indicator")) {
    const instance = client({});
    try {
      observe(window, (value) => instance.receive(JSON.parse(value)));
    } catch {
    }
  }
})();
