// ==UserScript==
// @name         SaysWho — Model Monitor for ChatGPT
// @namespace    sayswho.local
// @version      0.2.1
// @description  Compare ChatGPT route fields and optional model self-reports on the current page.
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
  var modes = ["sse", "json", "ws", "page", "http", "saved"];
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
      turnResolved: names(input.turnResolved),
      turnServer: names(input.turnServer),
      completed: names(input.completed),
      created: model(input.created),
      pageLabel: model(input.pageLabel),
      savedDefault: model(input.savedDefault),
      serverRequest: model(input.serverRequest),
      inputRoutes: names(input.inputRoutes),
      recovered: model(input.recovered),
      ask: ["auto", "manual", "skipped"].includes(input.ask) ? input.ask : "",
      reported: ["auto", "manual"].includes(input.ask) && input.phase === "complete" ? model(input.reported) : "",
      runtime: ["Harmony", "Codex", "cca"].includes(input.runtime) ? input.runtime : "",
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
  var base = (s) => canonical(s).replace(/-\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, "").replace(/-wm$/, "");
  var automatic = (s) => autoNames.includes(canonical(s)) || /(?:^|-)auto(?:-|$)/.test(canonical(s));
  function display(s) {
    if (!s) return "—";
    const pretty = canonical(s).replace(/-wm$/, "").replace(/^gpt-(?=\d)/, "GPT‑").replace(/^chatgpt(?=-|$)/, "ChatGPT").replace(/-/g, " ").replace(
      /\b(astra|sol|luna|terra|pro|thinking|instant|auto|default|codex|chat|turbo|mini)\b/g,
      (word) => word === "mini" ? word : word[0].toUpperCase() + word.slice(1)
    );
    return pretty + (/-wm$/i.test(s) ? " · Work" : "");
  }
  function result(r) {
    if (!r) return { code: "waiting", tone: "idle", source: "none", value: "", alert: false };
    const resolved = unique([...r.resolved, ...r.turnResolved || []]);
    const server = unique([...r.server, ...r.turnServer || []]);
    const explicit = unique(resolved.map(canonical));
    const completed = unique((r.completed || []).map(canonical));
    const other = unique(server.map(canonical));
    const hdr = unique((r.header || []).map(canonical));
    const [source, value] = [
      ["resolved", resolved[0]],
      ["completed", r.completed?.[0]],
      ["recovered", r.recovered],
      ["inputRoute", r.inputRoutes?.[0]],
      ["server", server[0]],
      ["header", r.header?.[0]],
      ["label", r.label || r.pageLabel],
      ["created", r.created]
    ].find(([, id2]) => id2) || ["none", ""];
    const finished = r.phase === "complete";
    const state = (code, tone = "idle", alert = false) => ({ code, tone, source, value, alert });
    if (["failed", "cancelled", "timeout", "partial"].includes(r.phase)) return state(r.phase);
    if (r.task) return state("task", "live");
    if (explicit.length > 1 || completed.length > 1 || explicit.length && completed.length && base(explicit[0]) !== base(completed[0]) || !explicit.length && !completed.length && (other.length > 1 || hdr.length > 1)) return state("conflict", "caution");
    if (!finished && r.phase !== "label") {
      const provisional = !r.incomplete && r.requested && explicit.length === 1 && !r.automatic && !automatic(value) && !automatic(r.requested) && base(value) !== base(r.requested);
      return provisional ? state("liveDiff", "caution") : state(r.phase, "live");
    }
    if (r.incomplete) return state("partial");
    if (r.mode === "saved") {
      const ref = r.serverRequest || r.savedDefault || r.label;
      if (source === "none" && r.reported) return { ...state("savedClaim"), source: "reported", value: r.reported };
      if (explicit.length && ref && !automatic(ref) && !automatic(value) && !r.automatic && base(ref) !== base(value))
        return state("savedDiff", "caution");
      return state(explicit.length ? "savedRoute" : "savedLabel");
    }
    if (source === "none" && r.runtime && !r.reported) return { ...state("runtimeOnly"), source: "runtime", value: r.runtime };
    if (!r.requested) return state(r.phase === "label" ? "label" : "noRequest");
    if (automatic(r.requested) || automatic(value) || r.automatic) return state("auto", "live");
    if (source === "recovered") return base(value) === base(r.requested) ? state("recoveredSame", "good") : state("recoveredDiff", "caution");
    const answer = r.label || r.pageLabel;
    if (!explicit.length && !completed.length && hdr.length && other.length && base(hdr[0]) !== base(other[0]))
      return state("conflict", "caution");
    if (!explicit.length && !completed.length && answer && !automatic(answer) && base(answer) !== base(r.requested) && base(value) === base(r.requested) && !["created", "inputRoute"].includes(source))
      return { ...state("labelDiff", "caution"), source: "label", value: answer };
    if (source === "inputRoute") {
      if (unique(r.inputRoutes.map(canonical)).length > 1 || other.some((v) => base(v) !== base(r.requested) && base(v) !== base(value)))
        return state("conflict", "caution");
      return base(value) === base(r.requested) ? state("inputSame") : state("inputDiff", "caution");
    }
    if (r.reported && !["resolved", "completed"].includes(source) && (!value || base(value) === base(r.requested))) {
      const diff = base(r.reported) !== base(r.requested);
      return { ...state(diff ? "selfDiff" : "selfOnly", diff ? "caution" : "idle"), source: "reported", value: r.reported };
    }
    if (source === "label" && base(value) !== base(r.requested)) return state("labelDiff", "caution");
    if (source === "created") return state("createdOnly");
    if (source === "label" || source === "none") return state("unknown");
    if (source === "header") return base(value) === base(r.requested) ? state("headerOnly") : state("headerDiff", "caution");
    if (canonical(r.requested) === canonical(value)) {
      if (source === "server") return state("unconfirmed");
      if ([...other, ...hdr, answer].some((v) => v && !automatic(v) && base(v) !== base(value))) return state("mixed", "caution");
      return state("same", "good");
    }
    if (base(r.requested) === base(value)) return state("variant");
    if (source === "server") return state("serverDiff", "caution");
    return state("different", "warn", true);
  }
  function overview(rows) {
    let total = 0, routed = 0, changed = 0, paired = 0, agree = 0;
    for (const row of rows) {
      if (row.phase !== "complete" || row.task) continue;
      total++;
      const r = result(row);
      if (row.incomplete || r.code === "conflict" || !["resolved", "completed", "recovered"].includes(r.source)) continue;
      routed++;
      if (r.alert || r.code === "recoveredDiff") changed++;
      if (row.reported && !automatic(r.value)) {
        paired++;
        if (base(row.reported) === base(r.value)) agree++;
      }
    }
    return { total, routed, changed, paired, agree };
  }
  function receipt(row) {
    const r = clean(row);
    if (!r) return null;
    const { key, ...fields } = r;
    return {
      schema: "sayswho/1",
      time: new Date(fields.at).toISOString(),
      result: result(r).code,
      source: fields.mode,
      state: fields.phase,
      model: fields.requested || null,
      thinking_effort: fields.effort || null,
      resolved_model_slug: fields.resolved,
      turn_resolved_model_slug: fields.turnResolved,
      turn_server_model_slug: fields.turnServer,
      server_ste_model_slug: fields.server,
      model_headers: fields.header,
      assistant_model_slug: fields.label || null,
      response_completed_model: fields.completed,
      response_created_model: fields.created || null,
      page_model_slug: fields.pageLabel || null,
      default_model_slug: fields.savedDefault || null,
      requested_model_slug: fields.serverRequest || null,
      user_resolved_model_slug: fields.inputRoutes,
      saved_resolved_model_slug: fields.recovered || null,
      runtime: fields.runtime || null,
      self_report: fields.reported || null,
      model_question: fields.ask || null,
      multi_stage_hint: fields.task,
      automatic_hint: fields.automatic,
      incomplete: fields.incomplete
    };
  }

  // src/i18n.js
  var dict = {
    ask: ["自动询问型号", "Ask for the model"],
    askInfo: ["在普通文字消息后加一句，请模型在回复末尾注明型号。只发一次。", "Add a line to plain text messages asking for a model name at the end of the reply. One send."],
    claimDiff: ["自报与路由不同", "Self-report differs"],
    reported: ["模型自报", "Self-report"],
    notReported: ["未自报", "No name given"],
    skipped: ["本轮跳过自动询问", "Auto-ask skipped"],
    selfOnly: ["已读到自报型号", "Self-report only", "回复自报的型号与请求相同。未见最终路由。", "The reply names the requested model. No final route was available."],
    selfDiff: ["自报型号不同", "Self-report differs", "回复自报的型号与请求不同。可核对模型选择。", "The reply names another model. Check the model picker."],
    finalCount: ["有路由记录", "Route available"],
    agreeCount: ["自报与路由吻合", "Self-report matches route"],
    changedCount: ["标识不同", "Different IDs"],
    noPairs: ["暂无可比记录", "No pairs yet"],
    task: ["多阶段任务", "Multi-stage task", "已识别到研究或图像任务。当前标识可能只属于规划阶段，无法代表最终使用的模型。", "A research or image task may involve several models. These labels could describe just its planning stage."],
    liveDiff: ["路由暂有差异", "Live IDs differ", "当前路由标识与请求不同，仍在接收本轮信息。", "The current resolved ID differs. This turn is still in progress."],
    waiting: ["等待新回复", "Waiting for a reply", "正常发送消息即可。SaysWho 会自动核对本页每轮可见的模型标识。", "Send a message as usual. SaysWho compares any model labels available for each new turn."],
    label: ["仅有页面标签", "Page label only", "页面标签无法说明这条回复的实际路由。发送新消息时会自动检测。", "A page label alone cannot establish routing. Live checks start with your next message."],
    running: ["正在观察", "Observing", "正在接收本轮信息，结束后再核对。", "Receiving this turn. The comparison will settle when it finishes."],
    handoff: ["正在等待后续信号", "Waiting for handoff", "响应已移交其他通道。只接收能与本轮配对的更新。", "The stream changed channels. Only updates linked to this turn are accepted."],
    same: ["模型标识一致", "Model IDs match", "本轮请求与回复中的路由标识一致。", "The requested and resolved model IDs match for this reply."],
    different: ["模型标识不同", "Model IDs differ", "本轮路由标识和请求不同，可以核对模型选择。", "The resolved ID differs from the request. Check the model picker if needed."],
    unknown: ["未见路由标识", "Route unavailable", "这次回复没有附带路由标识。重新打开对话时会再核对一次。", "This reply had no route ID. SaysWho checks again when you reopen the chat."],
    noRequest: ["请求模型未知", "Request unavailable", "没有捕获请求模型，无法比较。下方仅展示可见字段。", "No requested ID was captured. Only the available response labels are shown."],
    unconfirmed: ["路由未确认", "Route unconfirmed", "服务端标签与请求同名。重开对话时会检查保存的路由。", "The server label matches the request. Reopening the chat checks its saved route."],
    conflict: ["字段互相矛盾", "Conflicting IDs", "这次回复出现了多个互相矛盾的标识。展开检测依据可以逐项核对。", "The IDs disagree. Open Evidence to compare the individual fields."],
    mixed: ["字段存在差异", "Mixed signals", "路由与请求一致，另一个标签不同。展开检测依据查看。", "The route matches your request. Another label differs. Open Evidence to compare them."],
    serverDiff: ["服务端标签不同", "Server label differs", "仅观察到服务端标签变化，缺少明确路由字段，无法确认改派。", "The server label differs. Without a resolved ID, a reroute cannot be confirmed."],
    variant: ["同系列变体", "Label variant", "两个标识仅有 Work 或快照日期后缀差异。", "Only the Work suffix or snapshot date differs."],
    completed: ["回复模型", "Response model"],
    created: ["起始模型", "Initial model"],
    inputRoute: ["初始路由", "Initial route"],
    recovered: ["历史路由", "Saved route"],
    inputSame: ["初始路由一致", "Initial IDs match", "服务端为本次输入标记了同名模型。", "The server assigned the requested name to this input."],
    inputDiff: ["初始路由不同", "Initial IDs differ", "服务端为本次输入标记了另一个模型。", "The server assigned a different model to this input."],
    recoveredSame: ["历史路由一致", "Saved route matches", "重开对话时找到了本轮路由，和原请求相同。", "The saved route for this reply matches the live request."],
    recoveredDiff: ["历史路由不同", "Saved route differs", "重开对话时找到了本轮路由，和原请求不同。", "The saved route for this reply differs from the live request."],
    runtimeOnly: ["仅见运行环境", "Runtime only", "本轮只返回了运行环境，未提供模型标识。", "This turn identified its runtime but omitted the model ID."],
    saved: ["历史记录", "Saved reply"],
    savedDefault: ["记录默认值", "Saved default"],
    savedRequest: ["历史请求标注", "Saved request"],
    runtime: ["运行环境", "Runtime"],
    savedClaim: ["历史自报型号", "Saved self-report", "这条历史回复注明了型号，记录中没有路由标识。", "The saved reply names a model. No route was recorded."],
    savedDiff: ["历史标识不同", "Saved IDs differ", "已保存的路由与这条回复的其他标注不同。", "The saved route differs from another label on this reply."],
    savedRoute: ["已保存路由", "Saved route", "这条历史回复保留了路由标识。", "The chat retained a route ID for this reply."],
    savedLabel: ["已保存标签", "Saved label", "这条历史回复只保留了模型标签。", "This saved reply has a model label and no route ID."],
    createdOnly: ["仅有起始标识", "Initial model only", "回复开始时提供了标识，结束时未返回模型。", "The stream named a model at the start only."],
    labelDiff: ["回复标签不同", "Reply label differs", "回复标签与请求不同，未见最终路由。", "The reply label differs from the request. No final route was reported."],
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
    privacy: ["SaysWho 不保存对话正文。", "SaysWho keeps no message text."],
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
    brand: ["SaysWho 模型观察窗", "SaysWho model monitor"],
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

  // art/icon.svg
  var icon_default = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><path d="M128 4C181 4 208 4 230 26S252 75 252 128 252 208 230 230 181 252 128 252 48 252 26 230 4 181 4 128 4 48 26 26 75 4 128 4Z" fill="#1d1d1f"/><g fill="#ffffff" color="#ffffff"><path transform="rotate(-42 128 128)" fill-rule="evenodd" d="M30 128a60 60 0 1 0 120 0 60 60 0 1 0-120 0z M106 128a60 60 0 1 0 120 0 60 60 0 1 0-120 0z"/></g></svg>\n';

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
  var paths = [...icon_default.matchAll(/<path ([^>]+)\/>/g)].map((match) => [...match[1].matchAll(/([a-z-]+)="([^"]+)"/g)].map(([, key, value]) => [key, value]));
  function logo(doc = document) {
    const mark = doc.createElement("span");
    mark.className = "mark";
    mark.setAttribute("aria-hidden", "true");
    const svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 256 256");
    for (const attributes of paths) {
      const path = doc.createElementNS(ns, "path");
      path.setAttribute("fill", "#fff");
      for (const [key, value] of attributes) path.setAttribute(key, value);
      svg.append(path);
    }
    mark.append(svg);
    return mark;
  }

  // src/ui.css
  var ui_default = `:host{display:block}
:host(#sayswho-route-indicator){all:initial!important;position:fixed!important;left:0!important;top:0!important;width:0!important;height:0!important;z-index:2147483646!important;pointer-events:none!important;isolation:isolate!important}
.sayswho{
  color-scheme:light;
  --ink:#171a21;--dim:#606876;--faint:#687080;--quiet:#596678;--secondary:rgba(57,65,88,.055);
  --paper:rgba(252,253,255,.91);--overlay:rgba(253,254,255,.93);--stroke:rgba(58,66,86,.115);
  --line:rgba(56,68,90,.12);--highlight:#fff;--hover:rgba(47,56,78,.075);--blue:#0065cb;
  --ambient:0 16px 52px -14px #23314c30,0 5px 16px -5px #1b253f15,0 0 0 1px #1e2d4916,inset 0 1px 1px #ffffffcf;
  --soft:0 5px 25px -7px #18264532,0 2px 7px #19264409,0 0 0 1px #16204213,inset 0 1px 0 #ffffffcc;
  --teal:#00765c;--orange:#ad4800;--amber:#875810;--sky:#0060c3;
  --accent:var(--quiet);
  font:400 13px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI Variable Text","Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif;
  color:var(--ink);letter-spacing:normal;text-align:left;text-transform:none;word-spacing:normal;white-space:normal;-webkit-font-smoothing:antialiased;
  pointer-events:auto;direction:ltr;scrollbar-color:var(--stroke) transparent;scrollbar-width:thin;
}
.sayswho[data-theme=dark]{
  color-scheme:dark;--ink:#f5f6fc;--dim:#b0b5c0;--faint:#adb3be;--quiet:#b5c8e2;--secondary:rgba(220,225,255,.075);
  --paper:rgba(31,33,40,.93);--overlay:rgba(38,40,46,.96);--stroke:#ffffff1e;--line:#ffffff21;
  --highlight:#555963;--hover:#ffffff14;--blue:#76bcff;--teal:#5ce3bb;--orange:#ffac63;--amber:#ffd58b;--sky:#77c0ff;
  --ambient:0 18px 46px #0305114d,0 4px 9px #03051133,0 0 0 1px #ffffff21,inset 0 1px 0 #ffffff1c;
  --soft:0 6px 20px #03051130,0 0 0 1px #cbd3fc29,inset 0 1px 0 #ffffff1a;
}
@media(prefers-color-scheme:dark){.sayswho[data-theme=system]{
  color-scheme:dark;--ink:#f5f6fc;--dim:#b0b5c0;--faint:#adb3be;--quiet:#b5c8e2;--secondary:rgba(220,225,255,.075);
  --paper:rgba(31,33,40,.93);--overlay:rgba(38,40,46,.96);--stroke:#ffffff1e;--line:#ffffff21;
  --highlight:#555963;--hover:#ffffff14;--blue:#76bcff;--teal:#5ce3bb;--orange:#ffac63;--amber:#ffd58b;--sky:#77c0ff;
  --ambient:0 18px 46px #0305114d,0 4px 9px #03051133,0 0 0 1px #ffffff21,inset 0 1px 0 #ffffff1c;
  --soft:0 6px 20px #03051130,0 0 0 1px #cbd3fc29,inset 0 1px 0 #ffffff1a;
}}
.sayswho [data-tone=good],.sayswho[data-tone=good]{--accent:var(--teal)}
.sayswho [data-tone=warn],.sayswho[data-tone=warn]{--accent:var(--orange)}
.sayswho [data-tone=caution],.sayswho[data-tone=caution]{--accent:var(--amber)}
.sayswho [data-tone=live],.sayswho[data-tone=live]{--accent:var(--sky)}
.sayswho [data-tone=idle],.sayswho[data-tone=idle]{--accent:var(--quiet)}
.sayswho *{box-sizing:border-box}
.sayswho svg{display:block;flex:none;pointer-events:none}
.sayswho h1,.sayswho h2,.sayswho p,.sayswho dl,.sayswho dd,.sayswho dt{margin:0}
.sayswho button{display:inline-flex;align-items:center;justify-content:center;gap:6px;appearance:none;-webkit-appearance:none;
border:0;margin:0;padding:0;background:none;color:inherit;font:inherit;line-height:inherit;letter-spacing:inherit;text-align:inherit;
cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:background-color .15s,opacity .15s,transform .17s}
.sayswho button:disabled{cursor:default;opacity:.32}
.sayswho button:focus-visible,.sayswho a:focus-visible{outline:2px solid var(--blue);outline-offset:1px}
.sayswho button:not(:disabled):active{transform:scale(.976)}
.sayswho .visually-hidden{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap;pointer-events:none}
.sayswho .grow{flex:1;min-width:0}
.sayswho .full{width:100%}
.sayswho .time{font-variant-numeric:tabular-nums;font-size:11.5px;color:var(--faint);letter-spacing:.18px}
.sayswho .screen{position:relative}
.sayswho.page{position:fixed;top:72px;right:auto;left:auto;z-index:2147483646}
.sayswho .card,.sayswho .pill,.sayswho .notice{
  -webkit-backdrop-filter:saturate(165%) blur(30px);backdrop-filter:saturate(165%) blur(30px);background:var(--paper);
  box-shadow:var(--ambient);border-radius:24px;
}
.sayswho .card{isolation:isolate;width:min(362px,100vw - 16px);max-height:calc(100dvh - 18px);padding:0 13px;
  overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin;outline:0}
.sayswho .bar{display:flex;align-items:center;gap:6px;padding:12px 1px 11px 4px;min-height:51px;user-select:none}
.sayswho.page .bar{cursor:move;touch-action:none}
.sayswho .mark{display:inline-flex;flex:none;width:26px;height:26px}
.sayswho .mark svg{width:100%;height:100%}
.sayswho h1{font-size:16px;font-weight:650;letter-spacing:-.42px;line-height:23px;margin-left:2px}
.sayswho .tool{width:29px;height:29px;flex:none;border-radius:50%;color:var(--dim);line-height:1}
.sayswho .tool[data-key=close],.sayswho .tool[data-key=toastClose]{background:var(--secondary)}
.sayswho .tool:hover:not(:disabled),.sayswho .link:hover,.sayswho .evidence:hover,.sayswho .history-item:hover{background-color:var(--hover)}
.sayswho .pill{display:flex;min-height:36px;padding:8px 12px 8px 14px;max-width:min(310px,100vw - 18px);gap:9px;
  cursor:pointer;touch-action:none;border-radius:999px;font-size:12.5px;user-select:none;font-weight:560;line-height:1.5;
  box-shadow:var(--soft);transition:transform .22s ease,box-shadow .25s;white-space:nowrap;color:var(--ink)}
.sayswho .pill:hover{transform:translateY(-1px);box-shadow:var(--ambient)}
.sayswho .pill .summary{overflow:hidden;text-overflow:ellipsis;min-width:0}
.sayswho .dot{width:7px;height:7px;background:var(--accent);border-radius:50%;flex:none;box-shadow:0 0 0 3.5px color-mix(in srgb,var(--accent) 11%,transparent)}
.sayswho [data-tone=warn].pill,.sayswho [data-tone=warn] .pill{color:var(--accent)}
.sayswho .pill svg{color:var(--accent)}
.sayswho .pill.tiny{height:37px;width:37px;min-width:37px;padding:0;position:relative}
.sayswho .pill .mark{background:none;box-shadow:none;color:var(--ink)}
.sayswho .pill .mark svg{color:var(--ink)}
.sayswho .pill.tiny .dot{position:absolute;right:1px;top:0;box-shadow:0 0 0 2px var(--overlay)}
.sayswho .report{padding:16px;border:1px solid color-mix(in srgb,var(--accent) 9%,transparent);border-radius:16px;position:relative;overflow:hidden;
  background:radial-gradient(ellipse at 3% 2%,color-mix(in srgb,var(--accent) 10%,transparent),transparent 85%),color-mix(in srgb,var(--accent) 3.3%,transparent)}
.sayswho .status-head{display:flex;align-items:center;gap:10px;min-width:0}
.sayswho .status-text{flex:1;min-width:0}
.sayswho .symbol{display:inline-grid;place-items:center;width:36px;height:36px;flex:none;color:var(--accent);
  background:color-mix(in srgb,var(--accent) 10%,transparent);border-radius:50%}
.sayswho h2{font-size:17px;font-weight:640;line-height:1.33;letter-spacing:-.35px}
.sayswho .subtle{display:block;margin-top:2px;line-height:15px;font-size:11.5px;letter-spacing:.12px}
.sayswho .pager{display:flex;align-items:center;gap:1px;margin-right:-5px}
.sayswho .pager .tool{width:26px;height:26px}
.sayswho .route{position:relative;display:grid;gap:9px;margin:15px 0 11px;padding:13px 0 2px 17px;border-top:1px solid var(--line)}
.sayswho .route-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:23px}
.sayswho .route-key{font-size:12.5px;white-space:nowrap;color:var(--dim)}
.sayswho .route-value{font-size:14.5px;font-weight:610;text-align:right;line-height:1.4;letter-spacing:-.15px;overflow-wrap:anywhere}
.sayswho .route-row{position:relative}
.sayswho .route-row:before{content:'';position:absolute;left:-17px;top:calc(50% - 3.5px);border:1.5px solid var(--dim);height:4px;width:4px;border-radius:50%}
.sayswho .route-row:not(:last-child):after{content:'';position:absolute;left:-14px;top:calc(50% + 4px);height:calc(100% + 1px);border-left:1px solid color-mix(in srgb,var(--dim) 34%,transparent)}
.sayswho .route-row:nth-child(2):before{background:var(--accent);border-color:var(--accent)}
.sayswho .claim .route-value{font-weight:510;color:var(--dim);font-size:13px}
.sayswho .claim[data-tone=caution] .route-value,.sayswho .claim[data-tone=caution] .route-key{color:var(--accent)}
.sayswho .follow-up{display:flex;flex-wrap:wrap;gap:0 16px;margin-top:5px}
.sayswho .follow-up .text-link{padding:0}
.sayswho .counts{display:flex;flex-wrap:wrap;gap:5px 12px;justify-content:space-between;background:var(--secondary);border-radius:15px;padding:12px;margin:1px 0 8px}
.sayswho .metric{display:grid;gap:2px}
.sayswho .metric strong{font-size:16px;font-weight:620;font-variant-numeric:tabular-nums}
.sayswho .metric .small{font-size:11px}
.sayswho .accent{color:var(--accent)}
.sayswho .explain,.sayswho .small{color:var(--dim);font-size:12px;line-height:1.6;letter-spacing:.01px;font-weight:400}
.sayswho .explain{margin-top:12px;text-wrap:pretty}
.sayswho .row{display:flex;align-items:center;gap:9px;padding:11px 7px;justify-content:space-between;font-size:13px;text-align:left;min-height:43px}
.sayswho .inspector{margin:4px 0}
.sayswho .evidence{border-radius:10px;color:var(--ink);font-weight:540}
.sayswho .evidence svg,.sayswho .transport{color:var(--dim)}
.sayswho .transport{font-weight:500;font-size:11px;letter-spacing:.5px}
.sayswho .fields{padding:3px 10px 10px}
.sayswho dt{font-family:ui-monospace,"SFMono-Regular",Consolas,monospace;font-size:11px;color:var(--dim);overflow-wrap:anywhere}
.sayswho dd{font:550 12.5px/1.6 ui-monospace,"SFMono-Regular",Consolas,monospace;overflow-wrap:anywhere}
.sayswho .absent{font-size:12px;font-weight:400;color:var(--faint)}
.sayswho dd+dt{margin-top:9px}
.sayswho .copy,.sayswho .primary,.sayswho .clear{padding:9px 13px;border-radius:11px;background:var(--secondary);font-weight:560;color:var(--blue);margin-bottom:8px}
.sayswho .primary{background:#0069d5;color:#fff;margin:8px 0}
.sayswho .clear{color:var(--dim);width:100%}
.sayswho .copy:hover,.sayswho .clear:hover{background:var(--hover)}
.sayswho .link,.sayswho .text-link{font-size:12.5px;font-weight:540;border-radius:8px;gap:5px;min-height:29px;padding:0 5px;color:var(--blue)}
.sayswho .foot,.sayswho .local{display:flex;align-items:center;gap:5px}
.sayswho .foot{padding:7px 3px 9px 6px;justify-content:space-between;border-top:1px solid var(--line);margin-top:2px}
.sayswho .local{color:var(--dim);font-size:11.5px}
.sayswho .num,.sayswho .demo-tag{background:var(--secondary);color:var(--dim);font-size:11px;border-radius:10px;min-width:18px;text-align:center;padding:1px 5px}
.sayswho .demo-tag{padding:2px 7px;font-size:10.5px;letter-spacing:.1px}
.sayswho .options,.sayswho .popup-settings{border-top:1px solid var(--line)}
.sayswho .control-name{display:block;font-weight:500}
.sayswho .toggle .small{margin-top:2px}
.sayswho .options .row+.row,.sayswho .popup-settings .row+.row,.sayswho .history-item+.history-item{border-top:1px solid var(--line)}
.sayswho .seg{display:flex;gap:2px;background:var(--secondary);padding:3px;border-radius:10px}
.sayswho .choice{padding:4px 9px;min-width:43px;color:var(--dim);font-size:12px;border-radius:7px}
.sayswho .choice[aria-pressed=true]{background:var(--highlight);color:var(--ink);box-shadow:0 1px 5px #1113}
.sayswho .switch{flex:none;display:flex;align-items:center;width:35px;height:21px;background:var(--line);border-radius:21px;transition:background-color .18s}
.sayswho .knob{width:17px;height:17px;border-radius:50%;background:white;box-shadow:0 1px 3px #0003;transform:translateX(2px);transition:transform .2s}
.sayswho [aria-checked=true] .switch{background:#19ad67}
.sayswho [aria-checked=true] .knob{transform:translateX(16px)}
.sayswho .pad{padding:10px 7px 15px}
.sayswho .list{max-height:min(386px,56dvh);overflow-y:auto;scrollbar-width:thin;overscroll-behavior:contain;padding:0 2px}
.sayswho .history-item{border-radius:8px;gap:9px}
.sayswho .history-name{display:block;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;font-weight:580;line-height:20px;font-size:12.5px}
.sayswho .history-item .small{color:var(--accent);font-size:11.5px}
.sayswho .history-item .time{font-size:11px}
.sayswho .empty{padding:24px 8px;text-align:center;color:var(--dim)}
.sayswho .notice{position:absolute;top:calc(100% + 10px);right:0;display:flex;align-items:center;padding:6px 10px 6px 6px;
  width:max-content;max-width:min(352px,100vw - 20px);border-radius:18px;--accent:var(--orange)}
.sayswho[data-side=left] .notice{left:0;right:auto}
.sayswho .notice-button{padding:6px;gap:10px;text-align:left}
.sayswho .notice .symbol{width:32px;height:32px}
.sayswho .notice p{margin:1px 7px 0 0;font-size:12px;color:var(--dim);overflow-wrap:anywhere}
.sayswho .notice strong{font-size:13px;font-weight:600}
.sayswho .snack{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);width:max-content;max-width:95%;font-size:12px;color:var(--overlay);
  background:var(--ink);border-radius:50px;padding:8px 15px;box-shadow:var(--soft)}
.sayswho.popup .card,.sayswho.float .card{width:100%;border-radius:0;box-shadow:none;max-height:100dvh;min-height:100dvh;backdrop-filter:none;background:var(--overlay)}
.sayswho.popup .card{min-height:0;max-height:584px;padding-bottom:7px}
.sayswho .onboard{padding:8px 5px}
.sayswho .onboard h2{font-size:16px}
.sayswho .onboard p{margin:7px 0}
.sayswho .popup-links{display:flex;gap:5px;align-items:center;justify-content:space-between;padding:6px 1px}
.sayswho .popup-links button{font-size:12px;letter-spacing:-.04px}
@media(max-width:360px){.sayswho .route-value{font-size:13px}.sayswho .bar{gap:3px}.sayswho .choice{padding:4px 6px;min-width:35px}.sayswho .report{padding:12px}}
@media(prefers-reduced-motion:no-preference){
  .sayswho.page .card,.sayswho .notice{animation:sayswho-see .23s cubic-bezier(.2,.76,.2,1) both;transform-origin:92% 0}
  .sayswho[data-side=left] .card{transform-origin:8% 0}
  .sayswho .pill[data-busy=true] .dot{animation:sayswho-pulse 1.8s ease-in-out infinite}
  @keyframes sayswho-see{from{opacity:.65;transform:scale(.97) translateY(-2px)}to{opacity:1;transform:none}}
  @keyframes sayswho-pulse{0%,100%{opacity:.6;transform:scale(.9)}50%{opacity:1;transform:scale(1.12)}}
}
@media(prefers-reduced-motion:reduce){.sayswho *{transition:none!important;animation:none!important}}
@media print{.sayswho.page{display:none}}
`;

  // src/ui.js
  var defaults = { lang: "system", theme: "system", left: false, quiet: false, show: true, compact: false, notify: false, ask: false };
  function preferences(p) {
    const out = { ...defaults };
    for (const k of Object.keys(defaults)) if (typeof defaults[k] === "boolean" && typeof p?.[k] === "boolean") out[k] = p[k];
    if (["zh", "en", "system"].includes(p?.lang)) out.lang = p.lang;
    if (["light", "dark", "system"].includes(p?.theme)) out.theme = p.theme;
    return out;
  }
  var stamp = (date) => new Date(date).toTimeString().slice(0, 8);
  var observed = (s) => s.source === "runtime" ? s.value : display(s.value);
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
    const glass = el("section", "sayswho " + mode);
    const screen = el("div", "screen"), live = el("div", "visually-hidden");
    live.setAttribute("role", "status");
    live.setAttribute("aria-live", "polite");
    glass.append(screen, live);
    root.append(sheet, glass);
    const floating = mode === "page", isPopup = mode === "popup";
    let opened = !floating, view = "home", disclose = false, selected = "", notice = "", timer, snack = "", feedbackTimer;
    let activeChoice = "", drag = false, pos = null, placing = false;
    let priorView = "", priorDetails = false, priorRow = "", priorPrefs;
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
      const value = s.code === "conflict" ? t("multi") : observed(s);
      const to = s.source === "label" ? "answer" : s.source;
      const saved = row.mode === "saved";
      const firstLabel = saved ? row.serverRequest ? "savedRequest" : row.savedDefault ? "savedDefault" : "answer" : "requested";
      const firstValue = saved ? row.serverRequest || row.savedDefault || (s.source === "resolved" ? row.label : "") : row.requested;
      const left = span("route-key", t(firstLabel)), right = span("route-key", t(to));
      const first = el("strong", "route-value", display(firstValue));
      first.title = firstValue || t("noData");
      const second = el("strong", "route-value accent", value);
      second.title = s.value || t("noData");
      const extra = row.phase === "complete" && s.source !== "reported" && (row.reported || row.ask === "auto" || row.ask === "manual");
      const mismatch = extra && row.reported && !["conflict", "partial", "task"].includes(s.code) && ["resolved", "completed", "recovered"].includes(s.source) && base(row.reported) !== base(s.value);
      const claim = extra ? el(
        "div",
        "route-row claim",
        span("route-key", t(mismatch ? "claimDiff" : "reported")),
        el("strong", "route-value", row.reported ? display(row.reported) : t("notReported"))
      ) : null;
      if (mismatch) claim.dataset.tone = "caution";
      return el(
        "div",
        "route",
        !saved || firstValue ? el("div", "route-row", left, first) : null,
        el("div", "route-row", right, second),
        claim
      );
    }
    function fields(row) {
      const data = [
        ["model", row.requested],
        ["resolved_model_slug", row.resolved.join(" / ")],
        ["server_ste_metadata.model_slug", row.server.join(" / ")],
        ["assistant.metadata.model_slug", row.label],
        ["data-message-model-slug", row.pageLabel],
        ["turn_analytics.server_ste_metadata.resolved_model_slug", row.turnResolved?.join(" / ")],
        ["turn_analytics.server_ste_metadata.model_slug", row.turnServer?.join(" / ")],
        ["response.completed.model", row.completed?.join(" / ")],
        ["response.created.model", row.created],
        ["default_model_slug", row.savedDefault],
        ["requested_model_slug", row.serverRequest],
        ["user.metadata.resolved_model_slug", row.inputRoutes?.join(" / ")],
        ["saved.metadata.resolved_model_slug", row.recovered],
        ["runtime", row.runtime],
        ["self_report", row.reported],
        ["model_question", row.ask],
        ["openai-model · x-openai-model", row.header.join(" / ")],
        ["thinking_effort", row.effort],
        ["did_auto_switch_to_reasoning", row.automatic ? "true" : ""],
        ["multi_stage_hint", row.task ? "true" : ""]
      ];
      if (row.phase === "label") data.splice(0, data.length, ["data-message-model-slug", row.label]);
      const table = el("dl", "fields");
      for (const [i, [key, v]] of data.entries()) {
        if (!v && (i > 3 || row.mode === "saved")) continue;
        table.append(el("dt", "", key), el("dd", v ? "" : "absent", v || t("noData")));
      }
      const trigger = button("row full evidence", t("sources"), () => {
        disclose = !disclose;
        render();
        if (disclose) screen.querySelector(".evidence")?.scrollIntoView({ block: "nearest" });
      }, ico("evidence", 16), span("grow", t("sources")), span("transport", ["page", "saved"].includes(row.mode) ? t(row.mode) : row.mode.toUpperCase()), ico(disclose ? "down" : "details", 14));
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
      if (!api.demo && !isPopup && ["selfOnly", "selfDiff", "unconfirmed", "unknown", "savedLabel", "runtimeOnly", "labelDiff", "serverDiff", "headerOnly", "headerDiff", "label", "createdOnly"].includes(s.code)) {
        const links = el("div", "follow-up");
        if (!prefs.ask && !row.reported)
          links.append(button("text-link ask-prefs", t("ask"), () => {
            go("settings");
            screen.querySelector('[data-key="ask"]')?.focus();
          }, t("ask"), ico("details", 14)));
        if (api.lab) links.append(button("text-link check-lab", t("lab"), (e) => {
          if (e.isTrusted) api.lab();
        }, t("lab"), ico("arrow", 14)));
        if (links.childElementCount) body.append(links);
      }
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
        onChange || ((e) => {
          if (k !== "ask" || e.isTrusted) api.set({ [k]: !prefs[k] });
        }),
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
        !api.demo ? toggle("ask", "ask", null, "askInfo") : null,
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
        const initial = row.mode === "saved" ? row.serverRequest || row.savedDefault || (s.source === "resolved" ? row.label : "") : row.requested;
        const name = (initial ? display(initial) + (s.source === "runtime" ? " · " : " → ") : "") + observed(s);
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
      const { routed, total, agree, paired, changed } = overview(rows);
      const metric = (key, value) => el("div", "metric", span("small", t(key)), el("strong", "", value));
      const summary = el(
        "div",
        "counts",
        metric("finalCount", routed + " / " + total),
        metric("changedCount", String(changed)),
        paired ? metric("agreeCount", agree + " / " + paired) : null
      );
      return el(
        "div",
        "history",
        total ? summary : null,
        list,
        el("p", "small pad", t("memory")),
        rows.length ? button("clear", t("clear"), () => {
          api.clear();
          go();
        }, ico("clear", 15), t("clear")) : null
      );
    }
    function card(row) {
      const title = view === "history" ? "recent" : view === "settings" ? "settings" : "brand";
      const header = el(
        "header",
        "bar",
        view === "home" && !selected ? logo(doc) : action("back", "back", () => go(selected ? "history" : "home")),
        el("h1", "grow", view === "home" ? selected ? t("history") : "SaysWho" : t(title)),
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
      const shortValue = observed(s).replace(" · Work", "");
      const showValue = ["label", "different", "liveDiff", "unconfirmed", "serverDiff", "headerDiff", "auto", "unknown", "savedDiff", "savedRoute", "savedLabel", "savedClaim", "labelDiff", "createdOnly", "selfDiff", "selfOnly", "inputDiff", "inputSame", "recoveredSame", "recoveredDiff", "runtimeOnly", "mixed"].includes(s.code) && s.value;
      const brief = s.code === "same" ? display(s.value) : s.code === "running" ? row?.requested ? display(row.requested) : t("processing") : s.code === "waiting" ? "SaysWho" : showValue ? t(s.code) + " · " + shortValue : t(s.code);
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
      if (["running", "handoff"].includes(row?.phase)) b.dataset.busy = "true";
      return b;
    }
    const motion = win.matchMedia("(prefers-reduced-motion: no-preference)");
    function reveal(node, offset = "translateY(5px)") {
      if (motion.matches && node?.animate) node.animate(
        [{ opacity: 0.42, transform: offset }, { opacity: 1, transform: "none" }],
        { duration: 210, easing: "cubic-bezier(.22,.76,.24,1)" }
      );
    }
    function render() {
      prefs = preferences(api.prefs());
      t = translator(prefs.lang);
      glass.lang = t.lang;
      glass.dataset.theme = prefs.theme;
      glass.dataset.side = prefs.left ? "left" : "right";
      if (prefs.theme === "system" && api.theme?.()) glass.dataset.theme = api.theme();
      const focus = root.activeElement?.dataset?.key;
      const oldScroll = screen.querySelector(".card")?.scrollTop || 0;
      const wasOpen = !!screen.querySelector(".card");
      const row = api.rows().find((r) => r.key === selected) || api.current();
      const shown = opened && row && row.key === selected;
      if (selected && !shown) selected = "";
      const current = result(row);
      glass.dataset.tone = current.tone;
      const statusChange = current.code !== activeChoice;
      if (statusChange) {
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
      const navigation = priorView !== view || priorRow !== selected;
      if (item) {
        if (!navigation) item.scrollTop = oldScroll;
        if (wasOpen) {
          item.style.animation = "none";
          if (navigation) reveal(item.children[1], view === "home" ? "translateX(-7px)" : "translateX(9px)");
          else if (disclose && !priorDetails) reveal(item.querySelector(".fields"));
          else if (statusChange) reveal(item.querySelector(".status-head"));
        }
        if (priorPrefs && motion.matches) for (const control of item.querySelectorAll(".toggle[data-key]")) {
          const key = control.dataset.key;
          if (priorPrefs[key] !== prefs[key]) control.querySelector(".knob")?.animate?.(
            [{ transform: "translateX(" + (prefs[key] ? 2 : 16) + "px)" }, { transform: "translateX(" + (prefs[key] ? 16 : 2) + "px)" }],
            { duration: 190, easing: "cubic-bezier(.22,.8,.28,1)" }
          );
        }
      } else if (wasOpen || statusChange) reveal(screen.querySelector(".summary"), "translateY(2px)");
      priorView = view;
      priorDetails = disclose;
      priorRow = selected;
      priorPrefs = prefs;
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
    }
    render();
    return { render, notify, open: () => go(), minimize, go, glass };
  }

  // src/declaration.js
  var question = /(?:什么|哪[一个种款台部]{0,2}|哪个版本的)(?:\s*(?:AI|GPT|语言|大语言))?\s*模型|模型(?:号|型号|名称|名|版本|标识|ID)?\s*(?:是|叫)?\s*(?:什么|哪个|多少)|(?:标[明注]|说明|写[上出明]?|告诉我|请[回答]|附上|注明|报告|加上|告知|回复|输出|列出).{0,24}(?:模型[名称号]|回复模型|回答模型|模型版本|模型ID)|(?:what|which)\s+(?:(?:ai|gpt|language|specific|exact|openai)\s+){0,3}model\b|(?:state|include|mention|report|give|provide|identify|specify|print|tell me|append|write).{0,40}(?:your model|the model (?:id|name|used)|reply model)|(?:回复模型|reply model|sayswho)\s*[:：]/i;
  function askedForModel(parts) {
    if (!Array.isArray(parts)) return false;
    return parts.slice(-4).some((part) => typeof part === "string" && question.test(part.slice(-680)));
  }
  var modelName = String.raw`(?:(?:chatgpt|gpt)[ -]?\d{1,2}(?:[.-]\d{1,2})?o?(?:[ -](?:astra|sol|terra|luna|pro|thinking|instant|codex|mini|nano|turbo)){0,2}(?:-wm)?|o[1-9]\d?(?:[ -](?:pro|mini))?|\d{1,2}\.\d{1,2}[ -](?:astra|sol|terra|luna))`;
  var intro = String.raw`(?:(?:本[轮次条]|这[条次轮])?(?:回复|回答|响应|作答)?(?:由|使用的|使用|来自|生成)?(?:的)?模型(?:名|名称|型号|版本|号)?(?:为|是)?|(?:本[轮次条]|这[条次轮])?(?:回复|回答|响应)?(?:由|使用了?|是)|我(?:用的是|是|使用的是|使用的模型是)|(?:reply |response |answer |my )?model(?: name| id| used)?(?: is)?|(?:this (?:reply|response|answer) (?:was |is )?)?(?:generated|answered|written|provided) by|i(?: am|'m|’m| am using| am running on| used)|sayswho)`;
  var direct = String.raw`(?:(?:本[次轮条]|这[次轮条])?(?:的)?(?:回答|回复|响应|作答)?(?:所)?(?:使用|采用|调用)(?:的模型|的型号|的)?(?:是|为)?|我是由\s*OpenAI\s*训练的|(?:i am |i'm |i’m )?chatgpt,? (?:running on|powered by)|(?:this |my )?(?:reply|answer|response) (?:used|uses|is from)|(?:the )?model for this (?:reply|answer|response)(?: is)?)`;
  var declaration = new RegExp("^(?:(?:" + intro + "|" + direct + ")[ ：:,，-]*)?(" + modelName + ")(?: *(?:模型)? *(?:生成|回复|作答|回答|提供|完成)?(?:的)?)?[!！。.]?$", "i");
  function identify(text, tagged = false) {
    if (typeof text !== "string") return "";
    const tail = text.slice(-480).trim();
    if (!tail || /(?:^|\n)\s*(?:\x60{3}|~~~)[^\n]*$/u.test(tail)) return "";
    const finalLine = tail.split(/\r?\n/).pop().trim();
    if (!finalLine || finalLine.startsWith(">") || /不确定|无法|可能|或许|not sure|probably|likely|maybe/i.test(finalLine)) return "";
    const line = tagged ? finalLine : finalLine.split(/(?:[。！？]|[.!?]\s+)\s*(?=\S)/).pop().trim();
    const value = line.replace(/[*_\x60]/g, "").replace(/[‑–−‐—－]/g, "-").replace(/\s+/g, " ").trim().replace(/\s*[(（](?:high|low|medium|extra high|xhigh|extended|高|低|中|加长)[)）](?=[!！。.]?$)/i, "").replace(/\s*·\s*Work(?=[!！。.]?$)/i, "-wm");
    const hit = value.match(declaration);
    if (!hit) return "";
    return hit[1].toLowerCase().replace(/^chatgpt/, "gpt").replace(/^gpt[ -]?/, "gpt-").replace(/^\d/, "gpt-$&").replaceAll(" ", "-");
  }
  var instruction = {
    zh: "请在回复最后另起一行写“SaysWho: 本轮实际模型的完整型号”，无法确定时写“SaysWho: unknown”。",
    en: "End with a separate line saying “SaysWho: <exact model for this reply>”. If unknown, write “SaysWho: unknown”."
  };
  var strictOutput = /(?:\b(?:jsonl?|yaml|xml|csv|tsv|diff|patch|code|sql|numbers?|integers?)\s+only\b|\b(?:only|exactly|strictly|valid|raw|pure)\s+(?:output\s+|return\s+|in\s+|with\s+|a\s+|the\s+|one\s+)*(?:jsonl?|yaml|xml|csv|tsv|sql|code|patch|diff|word|letter|number|line|answer|yes|no)\b|\b(?:reply|respond|return|output|print|say|answer) (?:with )?(?:only|exactly|just|in (?:jsonl?|xml|yaml|csv)|nothing but)\b|\b(?:no extra text|nothing else|verbatim|do not append)\b|(?:仅|只|严格|务必|直接)(?:需|要|允许|能|用|可|可以|按|给我)?(?:按|返回|回复|输出|生成|包含|回答|写|给出|提供|说|发|给|用|有|一个|一行|一字|JSON|代码|数字)|(?:不要|不得|禁止|不能)(?:解释|添加|附加|额外|包含|输出|任何)|(?:纯|合法|有效|标准)(?:文本|代码|数字|JSON)|(?:JSON|CSV|YAML|XML)\s*格式|至\s*355.{0,26}整数|不承载语义的整数|严格遵守.{0,10}格式)/iu;
  function prepare(text, inspect, enabled) {
    if (typeof text !== "string" || text.length > 3 * 1024 * 1024) return { info: {} };
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return { info: {} };
    }
    const info = inspect(body);
    if (!enabled || info.ask === "manual") return { info };
    info.ask = "skipped";
    const msg = body?.messages?.at?.(-1), content = msg?.content;
    const parts = content?.parts, prompt = parts?.[0];
    if (!info.requested || info.task || body.action && body.action !== "next" || !Array.isArray(body.messages) || body.messages.length !== 1 || msg?.author?.role !== "user" || !Array.isArray(parts) || parts.length !== 1 || typeof prompt !== "string" || content.content_type && content.content_type !== "text" || !prompt.trim() || msg.metadata?.attachments?.length || msg.metadata?.files?.length || body.attachments?.length || body.files?.length || body.response_format || body.tools?.length || body.tool_choice || msg.metadata?.is_visually_hidden_from_conversation || msg.recipient && msg.recipient !== "all" || strictOutput.test(prompt) || /\b(?:return|output|print|answer|respond|reply|produce|format|emit|generate)\s+(?:(?:as|in|with|a|an|single|valid|formatted|raw)\s+)*(?:jsonl?|xml|yaml|csv|tsv|sql|diff|patch|ndjson|toml)\b|(?:请|以|用|返回|输出|给我|生成|写成|转为)\s*(?:纯|合法|严格的)?\s*(?:jsonl?|csv|xml|yaml|sql|diff|补丁|代码块)|(?:不要|不能)有任何(?:其他|额外)/iu.test(prompt)) return { info };
    const lang = /[\u3400-\u9fff]/.test(prompt) ? "zh" : "en";
    const token = JSON.stringify(prompt), start = text.indexOf(token);
    if (start < 0 || start !== text.lastIndexOf(token)) return { info };
    const replacement = JSON.stringify(prompt + "\n\n" + instruction[lang]);
    info.ask = "auto";
    return { info, text: text.slice(0, start) + replacement + text.slice(start + token.length) };
  }
  function declarationAtEnd(text, mode) {
    if (!["auto", "manual"].includes(mode) || typeof text !== "string") return "";
    if (mode === "auto" && !/^(?:[*_\x60]{0,3})sayswho(?:[*_\x60]{0,3})\s*[:：]/i.test(text.trim().split("\n").pop().trim())) return "";
    return identify(text, mode === "auto");
  }

  // src/stream.js
  var MAX_EVENT = 384 * 1024;
  var object = (v) => v && typeof v === "object" && !Array.isArray(v);
  var anchors = (v) => ({ exchange: id(v?.turn_exchange_id), working: id(v?.working_turn_id) });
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
      ...anchors(body),
      task,
      echo: !!msg?.metadata?.resolved_model_slug,
      ask: msg?.author?.role === "user" && askedForModel(msg.content?.parts) ? "manual" : "",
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
  var terminals = ["message_stream_complete", "stream_complete", "conversation_complete", "turn_complete"];
  var transfers = ["stream_handoff", "subscribe_ws_topic", "resume_sse_endpoint"];
  var allowed = /* @__PURE__ */ new Set([
    "model_slug",
    "resolved_model_slug",
    "default_model_slug",
    "requested_model_slug",
    "turn_exchange_id",
    "working_turn_id",
    "request_id",
    "conversation_id",
    "harness",
    "runtime_source",
    "did_auto_switch_to_reasoning",
    "parent_id"
  ]);
  function runtime(meta) {
    if (meta?.runtime_source === "cca") return "cca";
    if (meta?.harness === "Harmony" || meta?.harness === "Codex") return meta.harness;
    return "";
  }
  function turnSummary(summary, base2 = {}) {
    if (!object(summary)) return null;
    const ste = summary.server_ste_metadata;
    const data = object(ste?.metadata) ? ste.metadata : ste;
    const turnResolved = model(data?.resolved_model_slug);
    const turnServer = model(data?.model_slug);
    const engine = runtime(summary) || runtime(data);
    if (!turnResolved && !turnServer && !engine) return null;
    const match = { ...base2 };
    for (const item of [summary, ste, data]) {
      if (!object(item)) continue;
      const coordinates = {
        ...anchors(item),
        cid: id(item.conversation_id),
        request: id(item.request_id),
        message: id(item.assistant_message_id)
      };
      for (const [key, value] of Object.entries(coordinates)) {
        if (!value) continue;
        if (match[key] && match[key] !== value) return null;
        match[key] = value;
      }
    }
    return {
      ...match,
      turnResolved,
      turnServer,
      runtime: engine,
      summary: true,
      automatic: data?.did_auto_switch_to_reasoning === true || summary.did_auto_switch_to_reasoning === true
    };
  }
  function nested(summary, emit, base2) {
    const observation = turnSummary(summary, base2);
    if (observation) emit(observation);
  }
  function projectMeta(v) {
    if (!object(v)) return {};
    return {
      model_slug: model(v.model_slug),
      resolved_model_slug: model(v.resolved_model_slug),
      default_model_slug: model(v.default_model_slug),
      requested_model_slug: model(v.requested_model_slug),
      turn_exchange_id: id(v.turn_exchange_id),
      working_turn_id: id(v.working_turn_id),
      harness: v.harness,
      runtime_source: v.runtime_source,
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
    if (kind === "user") return { ...base2, user: base2.message, message: "", inputRoute: model(meta?.resolved_model_slug) };
    if (kind === "assistant" || kind === "server" || kind === "route") {
      out.runtime = runtime(meta) || runtime(meta?.turn_analytics);
      out.exchange = id(meta?.turn_exchange_id) || base2.exchange;
      out.working = id(meta?.working_turn_id) || base2.working;
      out.savedDefault = model(meta?.default_model_slug);
      out.serverRequest = model(meta?.requested_model_slug);
      out.resolved = model(meta?.resolved_model_slug);
      out.automatic = meta?.did_auto_switch_to_reasoning === true;
      if (kind === "server") out.server = model(meta?.model_slug);
      if (kind === "assistant") out.label = model(meta?.model_slug);
    }
    return out;
  }
  function publicReply(m) {
    return m?.author?.role === "assistant" && (!m.recipient || m.recipient === "all") && (!m.channel || m.channel === "final") && m.metadata?.is_visually_hidden_from_conversation !== true && (!m.content?.content_type || ["text", "multimodal_text"].includes(m.content.content_type));
  }
  function envelope(payload, emit, eventName = "", readTail = false) {
    if (!object(payload)) return;
    const type = typeof payload.type === "string" ? payload.type : eventName;
    const base2 = { ...anchors(payload), cid: id(payload.conversation_id), request: id(payload.request_id) };
    const attributed = payload.message || (payload.author ? payload : null);
    const canUseSummary = !attributed || publicReply(attributed);
    if (canUseSummary) {
      const context = attributed ? { ...base2, message: id(attributed.id) } : base2;
      nested(payload.turn_analytics, emit, context);
      if (!payload.author) nested(payload.metadata?.turn_analytics, emit, context);
    }
    if (type === "turn_analytics") {
      if (canUseSummary) {
        nested(payload, emit, base2);
        nested(payload.metadata, emit, base2);
        nested(payload.data, emit, base2);
      }
      return;
    }
    if (type === "response.failed" || type === "response.incomplete" || type === "response.cancelled") {
      emit({ ...base2, error: true });
      return;
    }
    const responseObject = !type && payload.object === "response" && payload.status === "completed" && !payload.author && !payload.message && !payload.content && Array.isArray(payload.output);
    if (responseObject || ["response.created", "response.completed", "response.done"].includes(type)) {
      const response = responseObject ? payload : payload.response;
      if (!object(response) || response.error || response.status && !["completed", "in_progress", "queued"].includes(response.status)) {
        emit({ ...base2, issue: true });
        return;
      }
      const field = type === "response.created" ? "created" : "completed";
      if (field === "completed" && response.status && response.status !== "completed") {
        emit({ ...base2, issue: true });
        return;
      }
      if (readTail && field === "completed" && Array.isArray(response.output)) {
        const last = response.output.slice(-24).reverse().find((v) => v?.type === "message" && v.role === "assistant" && (!v.status || v.status === "completed") && (!v.channel || v.channel === "final") && (!v.recipient || v.recipient === "all") && !v.metadata?.is_visually_hidden_from_conversation);
        const part = Array.isArray(last?.content) ? last.content.at(-1) : null;
        if (part?.type === "output_text" && typeof part.text === "string")
          emit({ ...base2, message: id(last.id), tail: part.text.slice(-480), append: false });
      }
      emit({ ...base2, [field]: model(response.model), end: field === "completed" });
      return;
    }
    if (transfers.includes(type)) {
      const topic = id(payload.topic_id || payload.topic || payload.data?.topic_id);
      emit({ ...base2, handoff: true, topic, resume: type === "resume_sse_endpoint" ? payload.endpoint || payload.url : void 0 });
      if (Array.isArray(payload.options)) for (const item of payload.options.slice(0, 8)) {
        if (item?.type === "subscribe_ws_topic") emit({ ...base2, handoff: true, topic: id(item.topic_id) });
        if (item?.type === "resume_sse_endpoint") emit({ ...base2, handoff: true, resume: item.endpoint || item.url });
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
      if (role === "user") emit({
        ...base2,
        user: id(m.id),
        cid: base2.cid || id(m.metadata?.conversation_id),
        inputRoute: model(m.metadata?.resolved_model_slug)
      });
      if (!publicReply(m)) continue;
      const hints = { ...base2, message: id(m.id), parent: id(m.parent_id) };
      emit(signal(m.metadata, "assistant", hints));
      nested(m.metadata?.turn_analytics, emit, hints);
      if (readTail && Array.isArray(m.content?.parts)) {
        const text = m.content.parts.at(-1);
        if (typeof text === "string") emit({ ...hints, tail: text.slice(-480), append: false });
      }
      if (object(m.metadata?.server_ste_metadata)) {
        const server = m.metadata.server_ste_metadata;
        emit(signal(server.metadata || server, "server", hints));
      }
    }
    if (base2.cid || base2.request || base2.exchange || base2.working) emit(base2);
  }
  function decoder(emit, onIssue = () => {
  }, readTail = () => false) {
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
          state.role = publicReply(root.message) ? "assistant" : root.type === "server_ste_metadata" ? "server" : root.message?.author?.role === "user" ? "user" : "";
          state.cid = id(root.conversation_id);
          state.message = id(root.message?.id);
          state.parent = id(root.message?.parent_id || root.message?.metadata?.parent_id);
        }
        envelope(root, emit, "", readTail());
        return;
      }
      if (path === "/message/author" || path === "/message/author/role") {
        const role = path.endsWith("/role") ? v : v?.role;
        state.role = ["assistant", "user"].includes(role) ? role : "";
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
      if (state.role === "assistant" && (path === "/message/recipient" && v !== "all" || path === "/message/channel" && v !== "final" || path === "/message/metadata/is_visually_hidden_from_conversation" && v === true || path === "/message/metadata" && v?.is_visually_hidden_from_conversation === true)) {
        state.role = "";
        return;
      }
      if (state.role === "assistant" && readTail() && /^\/message\/content\/parts\/\d+$/.test(path) && typeof v === "string") {
        emit({ cid: state.cid, message: state.message, parent: state.parent, tail: v.slice(-480), append: action === "append" });
        return;
      }
      if (path === "/resolved_model_slug" && ["assistant", "server"].includes(state.role)) {
        emit({ cid: state.cid, resolved: model(v), message: state.message });
        return;
      }
      const prefixMeta = state.role === "assistant" ? "/message/metadata" : state.role === "server" ? "/metadata" : "";
      if (prefixMeta && path.startsWith(prefixMeta)) {
        const field = path.slice(prefixMeta.length);
        const hints = { cid: state.cid, message: state.message, parent: state.parent };
        if (!field) nested(v?.turn_analytics, emit, hints);
        if (field === "/turn_analytics") {
          nested(v, emit, hints);
          return;
        }
        const child = field.match(/^\/turn_analytics\/server_ste_metadata(?:\/metadata)?(?:\/(resolved_model_slug|model_slug))?$/);
        if (child) {
          nested({ server_ste_metadata: child[1] ? { [child[1]]: v } : v }, emit, hints);
          return;
        }
      }
      const m = path.match(/^\/(message\/)?metadata(?:\/([a-z_]+))?$/);
      if (!m || !state.role || (m[1] ? !["assistant", "user"].includes(state.role) : state.role !== "server")) return;
      if (m[2] && !allowed.has(m[2])) return;
      const meta = projectMeta(m[2] ? { [m[2]]: v } : v);
      emit(signal(meta, state.role, { cid: state.cid, message: state.message, parent: state.parent }));
    }
    function read(v, event = "") {
      if (Array.isArray(v)) {
        if (v.length > 128) issue();
        for (const x of v.slice(0, 128)) if (object(x)) read(x, event);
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
      } else envelope(v, emit, event, readTail());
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
      let encoded = inner?.encoded_item ?? outer?.encoded_item ?? env?.encoded_item;
      if (object(encoded)) encoded = JSON.stringify(encoded);
      const topic = id(env?.topic_id || outer?.topic_id || inner?.topic_id);
      if (typeof encoded === "string" && encoded.length <= MAX_EVENT)
        out.push({
          topic,
          text: encoded,
          cid: id(env?.conversation_id || outer?.conversation_id || inner?.conversation_id),
          exchange: id(env?.turn_exchange_id || outer?.turn_exchange_id || inner?.turn_exchange_id),
          working: id(env?.working_turn_id || outer?.working_turn_id || inner?.working_turn_id)
        });
    }
    return out;
  }

  // src/saved.js
  function detailId(input, init, origin) {
    try {
      const req = input instanceof Request;
      if ((init?.method ?? (req ? input.method : "GET")).toUpperCase() !== "GET") return "";
      const url = new URL(req ? input.url : input, origin);
      if (url.origin !== origin) return "";
      return id(url.pathname.match(/^\/backend-(?:api|anon)\/(?:f\/)?conversation\/([a-z0-9_-]+)\/?$/i)?.[1]);
    } catch {
      return "";
    }
  }
  function savedDeclaration(mapping, node) {
    const answer = node.message;
    let parent = id(node.parent);
    if (!parent || answer.parent_id && parent !== id(answer.parent_id)) return {};
    const walked = /* @__PURE__ */ new Set();
    while (parent && walked.size < 16 && !walked.has(parent) && Object.hasOwn(mapping, parent)) {
      walked.add(parent);
      const p = mapping[parent], m = p?.message;
      if (!m || p.id && id(p.id) !== parent) return {};
      if (m.author?.role === "user") {
        const input = m.content?.parts;
        if (m.metadata?.is_visually_hidden_from_conversation || !Array.isArray(input) || !askedForModel(input)) return {};
        const prompt = input.at(-1);
        const ask = typeof prompt === "string" && Object.values(instruction).some((line) => prompt.endsWith("\n\n" + line)) ? "auto" : "manual";
        const content = answer.content?.parts;
        const reported = declarationAtEnd(Array.isArray(content) ? content.at(-1) : null, ask);
        return reported ? { ask, reported } : {};
      }
      if (m.author?.role !== "tool" && !(m.author?.role === "assistant" && (m.metadata?.is_visually_hidden_from_conversation || m.recipient && m.recipient !== "all" || m.channel && m.channel !== "final"))) return {};
      parent = id(p.parent);
    }
    return {};
  }
  function savedReplies(payload, cid) {
    const mapping = payload?.mapping;
    let cursor = id(payload?.current_node);
    const declared = id(payload?.conversation_id) || id(payload?.id);
    if (!id(cid) || declared && declared !== cid || !mapping || Array.isArray(mapping) || typeof mapping !== "object") return [];
    const seen = /* @__PURE__ */ new Set(), replies = [];
    while (cursor && seen.size < 512 && replies.length < LIMIT && !seen.has(cursor) && Object.hasOwn(mapping, cursor)) {
      seen.add(cursor);
      const node = mapping[cursor], m = node?.message, meta = m?.metadata || {}, message = id(m?.id);
      const current = cursor;
      cursor = id(node?.parent);
      if (!message || id(node?.id) && id(node.id) !== current || m.author?.role !== "assistant" || m.recipient && m.recipient !== "all" || m.channel && m.channel !== "final" || meta.is_visually_hidden_from_conversation === true || m.status && !["finished_successfully", "completed"].includes(m.status) || m.content?.content_type && !["text", "multimodal_text"].includes(m.content.content_type)) continue;
      const label = model(meta.model_slug), route = model(meta.resolved_model_slug);
      const extra = turnSummary(meta.turn_analytics, { cid, message, request: id(meta.request_id) }) || {};
      const declaration2 = savedDeclaration(mapping, node);
      if (!label && !route && !extra.turnResolved && !extra.turnServer && !declaration2.reported) continue;
      const at = Number.isFinite(m.create_time) ? Math.round(m.create_time * (m.create_time < 1e11 ? 1e3 : 1)) : Date.now();
      const record = clean({
        key: crypto.randomUUID(),
        mode: "saved",
        phase: "complete",
        at,
        label,
        ...declaration2,
        turnResolved: [extra.turnResolved],
        turnServer: [extra.turnServer],
        runtime: extra.runtime,
        resolved: [route],
        savedDefault: model(meta.default_model_slug),
        serverRequest: model(meta.requested_model_slug),
        automatic: meta.did_auto_switch_to_reasoning === true || extra.automatic,
        effort: effort(meta.thinking_effort || meta.reasoning_effort)
      });
      replies.push({ record, cid, message });
    }
    return replies;
  }

  // src/watch.js
  var readsTail = (t) => t.data.ask === "auto" || t.data.ask === "manual";
  var chatFromPath = (path) => id(path.match(/(?:^|\/)c\/([a-zA-Z0-9_-]+)(?:[/?#]|$)/)?.[1]);
  var idleLimit = 10 * 60 * 1e3;
  var maxBytes = 3 * 1024 * 1024;
  function noteAdding(values, value) {
    if (!value || values.length >= 5 || values.includes(value)) return false;
    values.push(value);
    return true;
  }
  function captureBook(output, clock = Date.now, origin = "") {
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
      if (phase === "complete" && readsTail(t)) t.data.reported = declarationAtEnd(t.tail, t.data.ask);
      t.tail = "";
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
        exchange: data.exchange,
        working: data.working,
        resume: "",
        echo: data.echo,
        message: "",
        lastAt: at,
        tail: "",
        data: {
          key,
          at,
          phase: "running",
          mode: "http",
          ask: data.ask,
          task: data.task,
          requested: data.requested,
          effort: data.effort,
          server: [],
          header: [],
          completed: [],
          resolved: [],
          turnResolved: [],
          turnServer: [],
          inputRoutes: [],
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
      t.data.ask ||= info.ask;
      t.cid ||= info.cid;
      t.input ||= info.input;
      t.request ||= info.request;
      t.exchange ||= info.exchange;
      t.working ||= info.working;
      t.echo ||= info.echo;
      if (t.pending && !t.echo && t.pending.user === t.input) noteAdding(t.data.inputRoutes, t.pending.route);
      t.pending = null;
      publish(t);
    }
    function apply(t, event, transport) {
      if (!active.has(t.data.key)) return;
      if (event.summary && ["request", "exchange", "working", "message", "cid"].some((k) => event[k] && t[k] && event[k] !== t[k])) return;
      if (event.cid && t.cid && t.cid !== event.cid) {
        if (transport !== "ws") t.data.incomplete = true;
        return;
      }
      t.lastAt = clock();
      t.cid ||= event.cid;
      t.request ||= event.request;
      t.exchange ||= event.exchange;
      t.working ||= event.working;
      if (event.handoff) {
        t.data.phase = "handoff";
        t.topic ||= event.topic;
        t.handoff = true;
        if (typeof event.resume === "string" && event.resume.length <= 2048 && origin) {
          try {
            const url = new URL(event.resume, origin);
            if (url.origin === origin && /^\/backend-(api|anon)\//.test(url.pathname)) t.resume = url.href;
          } catch {
          }
        }
      }
      if (event.error) {
        finish(t, "failed");
        return;
      }
      if (event.end) t.final = true;
      if (event.message && event.message !== t.message) {
        t.message = event.message;
        t.tail = "";
      }
      if (typeof event.tail === "string") {
        if (readsTail(t)) t.tail = event.append ? (t.tail + event.tail).slice(-480) : event.tail.slice(-480);
        return;
      }
      if (event.label) t.data.label = event.label;
      if (event.created) t.data.created = event.created;
      if (event.runtime) t.data.runtime = event.runtime;
      if (event.inputRoute && event.user && !t.echo) {
        if (event.user === t.input) noteAdding(t.data.inputRoutes, event.inputRoute);
        else if (!t.input && t.inputReady) t.pending = { user: event.user, route: event.inputRoute };
      }
      if (event.savedDefault) t.data.savedDefault = event.savedDefault;
      if (event.serverRequest) t.data.serverRequest = event.serverRequest;
      noteAdding(t.data.completed, event.completed);
      if (event.automatic) t.data.automatic = true;
      if (event.issue) t.data.incomplete = true;
      noteAdding(t.data.header, event.header);
      noteAdding(t.data.server, event.server);
      noteAdding(t.data.resolved, event.resolved);
      noteAdding(t.data.turnServer, event.turnServer);
      noteAdding(t.data.turnResolved, event.turnResolved);
      if (transport === "ws") {
        t.data.mode = "ws";
        if (!event.handoff) t.data.phase = "running";
      } else if (t.data.mode !== "ws") t.data.mode = transport;
      publish(t);
    }
    function endHTTP(t, err, continuation = false) {
      if (!active.has(t.data.key)) return;
      if (err) {
        finish(t, err);
        return;
      }
      if (t.handoff && !t.final && !continuation) return;
      finish(t);
    }
    function resume(input, init) {
      if (!origin || !active.size) return;
      try {
        const req = input instanceof Request;
        const method = (init?.method ?? (req ? input.method : "GET")).toUpperCase();
        if (!["GET", "POST"].includes(method)) return;
        const url = new URL(req ? input.url : input, origin);
        const matches = [...active.values()].filter((t2) => t2.handoff && t2.resume === url.href);
        if (matches.length !== 1) return;
        const t = matches[0];
        t.resume = "";
        return t;
      } catch {
      }
    }
    function socket(text) {
      if (!active.size) return;
      for (const item of socketItems(text)) {
        let parser = item.topic ? seenTopics.get(item.topic) : void 0;
        if (!parser) {
          const events2 = [];
          const parse2 = decoder((s) => events2.push(s), () => events2.push({ issue: true }), () => [...active.values()].some(readsTail));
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
          const coordinates = [item, ...events];
          for (const k of ["exchange", "working"]) {
            if (t2[k] && coordinates.some((e) => e[k] && e[k] !== t2[k])) return false;
          }
          return t2.topic && t2.topic === item.topic || coordinates.some((e) => t2.exchange && t2.exchange === e.exchange || t2.working && t2.working === e.working) || events.some((e) => t2.input && (t2.input === e.parent || t2.input === e.user) || t2.request && t2.request === e.request || t2.message && t2.message === e.message);
        });
        if (matches.length !== 1) {
          events.length = 0;
          continue;
        }
        const t = matches[0];
        if (item.topic) t.topic ||= item.topic;
        t.exchange ||= item.exchange;
        t.working ||= item.working;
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
    return { start, mergeRequest, apply, finish, endHTTP, resume, socket, expire, count: () => active.size };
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
  async function observeStream(book, t, response, continuation = false) {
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
    const parse = decoder((e) => book.apply(t, e, mode), () => book.apply(t, { issue: true }, mode), () => readsTail(t));
    if (t.inputReady) await t.inputReady;
    if (json) {
      const text = await bodyText(clone.body, maxBytes);
      if (!text) book.finish(t, "partial");
      else {
        try {
          parse.read(JSON.parse(text));
        } catch {
          book.finish(t, "partial");
        }
        await t.inputReady;
        book.endHTTP(t, void 0, continuation);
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
      await t.inputReady;
      book.endHTTP(t, void 0, continuation);
    } finally {
      t.cancel = void 0;
      reader.releaseLock();
    }
  }
  function preparedInput(request, options) {
    const raw = options?.body;
    const convert = (text, encode = (x) => x) => {
      const { info, text: changed } = prepare(text, requestInfo, true);
      return { info, body: changed === void 0 ? void 0 : encode(changed) };
    };
    if (typeof raw === "string") return convert(raw);
    if (raw instanceof Blob && raw.size <= maxBytes)
      return raw.text().then((text) => convert(text, (s) => new Blob([s], { type: raw.type })));
    if ((raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) && raw.byteLength <= maxBytes)
      return convert(new TextDecoder("utf-8", { fatal: true }).decode(raw), (s) => new TextEncoder().encode(s));
    if (raw == null && request instanceof Request && request.body && !request.bodyUsed)
      return bodyText(request.clone().body, maxBytes).then((text) => convert(text));
    return { info: {} };
  }
  function observe(win, output, autoAsk = () => false) {
    const book = captureBook(output, Date.now, win.location.origin);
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
        const continued = book.resume(request, options);
        if (!continued && !urlFor(request, options, win.location.origin)) {
          const cid = detailId(request, options, win.location.origin);
          const promise = Reflect.apply(target, self, args);
          if (cid) promise.then(async (response) => {
            if (!response.ok || !response.headers.get("content-type")?.includes("application/json") || Number(response.headers.get("content-length")) > maxBytes) return;
            const text = await bodyText(response.clone().body, maxBytes);
            if (!text) return;
            for (const packet of savedReplies(JSON.parse(text), cid)) output(JSON.stringify(packet));
          }).catch(() => {
          });
          return promise;
        }
        const path = win.location.pathname;
        function send(prepared2) {
          let t, actual = args;
          try {
            const data = continued ? {} : prepared2?.info ?? readInput(request, options);
            if (prepared2?.body !== void 0) actual = [request, { ...options, body: prepared2.body }];
            t = continued || book.start(data || {}, path);
            schedule();
            if (data instanceof Promise) t.inputReady = data.then((d) => book.mergeRequest(t, d)).catch(() => {
            });
          } catch {
          }
          let original;
          try {
            original = Reflect.apply(target, self, actual);
          } catch (err) {
            if (t) book.finish(t, "failed");
            throw err;
          }
          if (t) original.then(
            (response) => observeStream(book, t, response, !!continued),
            (error) => book.finish(t, error?.name === "AbortError" ? "cancelled" : "failed")
          ).catch((e) => book.endHTTP(t, e?.name === "AbortError" ? "cancelled" : "partial"));
          return original;
        }
        let prepared;
        try {
          if (!continued && autoAsk() === true) prepared = preparedInput(request, options);
        } catch {
        }
        return prepared instanceof Promise ? prepared.then(send, () => send()) : send(prepared);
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
      this.hiddenSaved = /* @__PURE__ */ new Set();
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
      if (row.mode === "saved") {
        if (!cid || !msg || row.phase !== "complete" || this.hiddenSaved.has(cid)) return null;
        const existing = this.entries.find((e) => e.group === cid && e.message === msg);
        if (existing) {
          const previous = existing.row;
          if (previous.phase !== "complete") return null;
          let changed = false;
          const routes = [...row.resolved, ...row.turnResolved];
          if (unique(routes.map(canonical)).length === 1 && !previous.resolved.length && !previous.turnResolved.length && !previous.completed.length && !previous.recovered) {
            if (previous.mode === "saved") {
              previous.resolved = row.resolved;
              previous.turnResolved = row.turnResolved;
            } else previous.recovered = routes[0];
            previous.automatic ||= row.automatic;
            changed = true;
          }
          if (row.reported && !previous.reported && (previous.mode === "saved" || ["manual", "auto"].includes(previous.ask))) {
            previous.reported = row.reported;
            previous.ask ||= row.ask;
            changed = true;
          }
          return changed && this.belongs(existing) ? existing : null;
        }
        entry = { row, group: cid, origin: cid, message: msg };
        this.entries.push(entry);
        this.entries.sort((a, b) => Number(a.row.mode === "saved") - Number(b.row.mode === "saved") || b.row.at - a.row.at);
        this.entries.length = Math.min(LIMIT, this.entries.length);
        return this.belongs(entry) && this.entries.includes(entry) ? entry : null;
      }
      if (!entry) {
        entry = { row, group: cid || this.group, origin: this.group };
        this.entries.unshift(entry);
      } else {
        if (!["running", "handoff"].includes(entry.row.phase)) return null;
        row.at = entry.row.at;
        entry.row = row;
        if (cid) entry.group = cid;
      }
      if (msg) {
        entry.message = msg;
        this.entries = this.entries.filter((e) => e.row.mode !== "saved" || e.group !== entry.group || e.message !== msg);
      }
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
    // A late page render may fill a gap only for this exact active reply.
    supplement(entry, reported, label) {
      if (!this.entries.includes(entry) || !this.belongs(entry) || !entry.message || entry.row.phase !== "complete" || entry.row.mode === "saved") return false;
      const row = entry.row;
      let changed = false;
      if (!row.reported && ["auto", "manual"].includes(row.ask) && model(reported)) {
        row.reported = reported;
        changed = true;
      }
      if (!row.label && !row.pageLabel && model(label)) {
        row.pageLabel = label;
        changed = true;
      }
      return changed;
    }
    pageLabel(label) {
      const m = model(label);
      if ((this.fallback?.label || "") === m) return false;
      this.fallback = m ? clean({ key: "page-label", phase: "label", mode: "page", label: m, at: Date.now() }) : null;
      return !this.rows().length;
    }
    clear() {
      if (!this.group.startsWith("@")) this.hiddenSaved.add(this.group);
      if (this.hiddenSaved.size > LIMIT) this.hiddenSaved.delete(this.hiddenSaved.values().next().value);
      for (const e of this.entries) if (this.belongs(e)) this.ignored.add(e.row.key);
      if (this.ignored.size > LIMIT * 3) this.ignored = new Set([...this.ignored].slice(-LIMIT * 2));
      this.entries = this.entries.filter((e) => !this.belongs(e));
    }
  };

  // src/client.js
  function replyEnd(node) {
    const bodies = node.querySelectorAll(".markdown");
    const body = bodies[bodies.length - 1];
    if (!body) return "";
    const block = body.lastElementChild || body;
    if (block !== body && !block.matches("p,div")) return "";
    if (block.closest('pre,blockquote,button,[hidden],[aria-hidden="true"]')) return "";
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_ALL);
    let leaf = block;
    while (leaf.lastChild) leaf = leaf.lastChild;
    walker.currentNode = leaf;
    let tail = "";
    for (let i = 0; leaf && i < 60 && tail.length < 480; i++, leaf = walker.previousNode()) {
      if (leaf.nodeType === Node.TEXT_NODE) {
        if (leaf.parentElement?.closest('pre,blockquote,button,[hidden],[aria-hidden="true"]')) return "";
        tail = leaf.data.slice(-(480 - tail.length)) + tail;
        if (tail.includes("\n")) break;
      } else if (leaf.nodeName === "BR") break;
    }
    return tail;
  }
  function client({ storage, send, listen, lab, demo = false, root = null }) {
    const ledger = new Ledger(location.pathname);
    let settings = preferences(), ui, pipUI, pipWin, scheduled = false, lastBadge = "", ready = false;
    let themeWatcher, theme;
    const pending = /* @__PURE__ */ new Map();
    const api = {
      demo,
      lab,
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
        stopPending();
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
      w.document.title = "SaysWho";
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
        stopPending();
        ui?.minimize(false);
        pipUI?.go();
        refresh();
      }
    }
    function stopPending() {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    }
    function checkRendered(entry) {
      const { row, message } = entry;
      if (!message || row.phase !== "complete" || row.mode === "saved" || demo) return;
      const needsReport = () => ["auto", "manual"].includes(row.ask) && !row.reported;
      const needsLabel = () => !row.label && !row.pageLabel && !row.resolved.length && !row.turnResolved.length && !row.completed.length;
      if (!needsReport() && !needsLabel()) return;
      const delays = [100, 350, 900, 1900];
      let tries = 0;
      function sample() {
        pending.delete(row.key);
        sync();
        if (!ledger.belongs(entry) || !ledger.entries.includes(entry)) return;
        const matches = document.querySelectorAll('[data-message-author-role="assistant"][data-message-id="' + message + '"]');
        const node = matches.length === 1 && matches[0];
        if (node && !node.closest('[hidden],[aria-hidden="true"]')) {
          const reported = needsReport() ? declarationAtEnd(replyEnd(node), row.ask) : "";
          const label = needsLabel() ? node.getAttribute("data-message-model-slug") : "";
          if (ledger.supplement(entry, reported, label)) refresh();
        }
        if (tries < delays.length && (needsReport() || needsLabel())) wait();
      }
      function wait() {
        pending.set(row.key, setTimeout(sample, delays[tries++]));
      }
      if (pending.size < 16) wait();
    }
    function receive(packet) {
      if (!packet?.record) return;
      sync();
      const state = ledger.update(packet);
      if (!state) return;
      checkRendered(state);
      if (packet.record.mode !== "saved" && result(state.row).alert) {
        if (api.current()?.key === state.row.key) ui?.notify(state.row.key);
        if (settings.notify && !settings.quiet) send?.({ type: "notify", row: state.row, lang: settings.lang });
      }
      refresh();
    }
    function pageLabel() {
      if (document.hidden && !pipWin) return;
      sync();
      if (ledger.entries.some((e) => ledger.belongs(e))) return;
      const tags = document.querySelectorAll('[data-message-author-role="assistant"][data-message-model-slug]');
      const node = tags[tags.length - 1];
      if (ledger.pageLabel(node?.getAttribute("data-message-model-slug"))) refresh();
    }
    function init() {
      const host = root || document.createElement("div");
      if (!root) {
        host.id = "sayswho-route-indicator";
        document.documentElement.append(host);
      }
      ui = panel(host.attachShadow({ mode: "open" }), api);
      if (!demo) {
        pageLabel();
        const timer = setInterval(() => {
          if (!host.isConnected) {
            clearInterval(timer);
            themeWatcher.disconnect();
            stopPending();
            return;
          }
          pageLabel();
        }, 2200);
        theme = api.theme();
        themeWatcher = new MutationObserver(() => {
          const next = api.theme();
          if (theme !== next && settings.theme === "system") refresh();
          theme = next;
        });
        themeWatcher.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
        document.addEventListener("visibilitychange", pageLabel);
        window.addEventListener("popstate", pageLabel);
        window.navigation?.addEventListener("navigatesuccess", pageLabel);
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
  if (window.top === window && !document.getElementById("sayswho-route-indicator")) {
    const instance = client({});
    try {
      observe(window, (value) => instance.receive(JSON.parse(value)), () => instance.api.prefs().ask);
    } catch {
    }
  }
})();
