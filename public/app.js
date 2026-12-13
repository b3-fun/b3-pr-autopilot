B3UI.mount();

const state = {
  harness: "opencode",
  mode: "review",
  paste: false,
  demo: false,
  harnesses: [],
  reviews: [],
  activeReview: null,
  activeEvents: [],
  severityFilter: "all",
  traceOpen: false,
  setupExpanded: false,
};

const els = {
  modeStatus: document.getElementById("env-mode-status"),
  modeDot: document.getElementById("env-mode-dot"),
  modeText: document.getElementById("env-mode-text"),
  ensureBtn: document.getElementById("ensure-harness-btn"),
  ensureLabel: document.getElementById("ensure-harness-label"),
  themeToggle: document.getElementById("theme-toggle"),
  sidebarToggle: document.getElementById("sidebar-toggle"),
  sidebar: document.getElementById("history-sidebar"),
  historyCount: document.getElementById("history-count"),
  historyFilter: document.getElementById("history-filter"),
  historyList: document.getElementById("history-list"),
  webhookInfoBtn: document.getElementById("webhook-info-btn"),
  webhookDialog: document.getElementById("webhook-dialog"),
  webhookDialogClose: document.getElementById("webhook-dialog-close"),
  copyWebhookBtn: document.getElementById("copy-webhook-btn"),
  harnessSelect: document.getElementById("harness-select"),
  focusToggleBtn: document.getElementById("focus-toggle-btn"),
  focusRow: document.getElementById("focus-row"),
  reviewForm: document.getElementById("review-form"),
  prUrlInput: document.getElementById("pr-url-input"),
  focusInput: document.getElementById("focus-input"),
  launchBtn: document.getElementById("launch-btn"),
  launchBtnLabel: document.getElementById("launch-btn-label"),
  banner: document.getElementById("banner"),
  bannerTitle: document.getElementById("banner-title"),
  bannerText: document.getElementById("banner-text"),
  bannerClose: document.getElementById("banner-close"),
  streamStatusText: document.getElementById("stream-status-text"),
  toggleTraceBtn: document.getElementById("toggle-trace-btn"),
  traceDrawer: document.getElementById("trace-drawer"),
  traceIdLabel: document.getElementById("trace-id-label"),
  traceWaterfall: document.getElementById("trace-waterfall"),
  execMetaLine: document.getElementById("exec-meta-line"),
  metaInstance: document.getElementById("meta-instance"),
  metaTokens: document.getElementById("meta-tokens"),
  metaCost: document.getElementById("meta-cost"),
  eventStream: document.getElementById("event-stream"),
  verdictPill: document.getElementById("verdict-pill"),
  reviewExportMenu: document.getElementById("review-export-menu"),
  reviewExportTrigger: document.getElementById("review-export-trigger"),
  copyReplayBtn: document.getElementById("copy-replay-btn"),
  publishReplayBtn: document.getElementById("publish-replay-btn"),
  publishReplayLabel: document.getElementById("publish-replay-label"),
  exportMdBtn: document.getElementById("export-md-btn"),
  exportJsonBtn: document.getElementById("export-json-btn"),
  prMetaStrip: document.getElementById("pr-meta-strip"),
  prTitleLink: document.getElementById("pr-title-link"),
  prDiffstat: document.getElementById("pr-diffstat"),
  prBranchMeta: document.getElementById("pr-branch-meta"),
  summarySection: document.getElementById("summary-section"),
  summaryHeading: document.getElementById("summary-heading"),
  summaryText: document.getElementById("summary-text"),
  testsRunList: document.getElementById("tests-run-list"),
  findingsSection: document.getElementById("findings-section"),
  severityTabs: document.getElementById("severity-tabs"),
  findingsList: document.getElementById("findings-list"),
  countAll: document.getElementById("count-all"),
  countCritical: document.getElementById("count-critical"),
  countWarning: document.getElementById("count-warning"),
  countNit: document.getElementById("count-nit"),
  patchSection: document.getElementById("patch-section"),
  patchHeading: document.getElementById("patch-heading"),
  copyPatchLabel: document.getElementById("copy-patch-label"),
  patchRawCode: document.getElementById("patch-raw-code"),
  patchViewer: document.getElementById("patch-viewer"),
  reportEmpty: document.getElementById("report-empty"),
  execution: document.getElementById("execution-body"),
  executionToggle: document.getElementById("execution-toggle"),
  detail: document.getElementById("finding-detail"),
  back: document.getElementById("return-finding"),
  toastRegion: document.getElementById("toast-region"),
};

// Crisp 12px / 14px inline SVG icons (zero status dots on completed/static states)
const SVG_NS = "http://www.w3.org/2000/svg";

function makeSvgIcon(name, size = 12, extraClass = "") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  if (extraClass) svg.setAttribute("class", extraClass);

  const addPath = (d, opts = {}) => {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", opts.width || "1.5");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    svg.appendChild(p);
  };
  const addCircle = (cx, cy, r, opts = {}) => {
    const c = document.createElementNS(SVG_NS, "circle");
    c.setAttribute("cx", String(cx));
    c.setAttribute("cy", String(cy));
    c.setAttribute("r", String(r));
    c.setAttribute("stroke", "currentColor");
    c.setAttribute("stroke-width", opts.width || "1.5");
    svg.appendChild(c);
  };

  if (name === "check") {
    addCircle(8, 8, 6);
    addPath("M5.5 8.1 7.2 9.8 10.6 6.2");
  } else if (name === "alert") {
    addCircle(8, 8, 6);
    addPath("M8 5.2v3.3M8 10.8h.01");
  } else if (name === "warn") {
    addPath("M8 2.4 14 13H2L8 2.4Z");
    addPath("M8 6.4v3M8 11.2h.01");
  } else if (name === "spinner") {
    addPath("M8 2.5a5.5 5.5 0 1 1-4.8 2.8");
  } else if (name === "chevron") {
    addPath("M6 4.2 10 8l-4 3.8");
  } else if (name === "info") {
    addCircle(8, 8, 6);
    addPath("M8 7.2v3.6M8 5.2h.01");
  }
  return svg;
}

function setPillContent(el, { text, tone = "quiet", icon = null, spin = false }) {
  el.className = "b3-pill";
  el.dataset.tone = tone;
  el.replaceChildren();
  if (icon) {
    el.appendChild(makeSvgIcon(icon, 12, spin ? "icon-spin" : ""));
  }
  const span = document.createElement("span");
  span.textContent = text;
  el.appendChild(span);
}

// Relative API helper so app works behind both root domain and /sbx/<host>/<port>/<token>/
async function apiFetch(relPath, opts = {}) {
  try {
    const res = await fetch(`./${relPath.replace(/^\.?\//, "")}`, {
      cache: "no-store",
      headers: { Accept: "application/json", ...(opts.headers || {}) },
      ...opts,
    });
    const text = await res.text();
    let json = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { error: text || `HTTP ${res.status}` };
    }
    return { ok: res.ok, status: res.status, data: json || {} };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, data: { error: `Network error: ${msg}`, code: "network_error" } };
  }
}

function showBanner(kind, title, text) {
  els.banner.hidden = false;
  els.banner.className = B3UI.cn("banner", kind === "info" && "banner-info", kind === "ok" && "banner-ok");
  els.bannerTitle.textContent = title;
  els.bannerText.textContent = text;
}

function hideBanner() {
  els.banner.hidden = true;
}

function toast(message) {
  if (!els.toastRegion) return;
  const node = document.createElement("div");
  node.className = "toast";
  node.textContent = message;
  els.toastRegion.appendChild(node);
  setTimeout(() => {
    node.style.opacity = "0";
    node.style.transform = "translateY(6px)";
    setTimeout(() => node.remove(), 220);
  }, 2400);
}

function closeExportMenu() {
  if (els.reviewExportMenu) els.reviewExportMenu.open = false;
}

// Theme toggle synced via data-theme and <meta name="color-scheme">
function applyTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = next;
}

function initThemeToggle() {
  const initial = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  applyTheme(initial);
  els.themeToggle.addEventListener("click", () => {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      localStorage.setItem("b3-pr-autopilot-scheme", next);
    } catch {}
  });
  window.addEventListener("storage", (ev) => {
    if (ev.key === "b3-pr-autopilot-scheme" && (ev.newValue === "light" || ev.newValue === "dark")) {
      applyTheme(ev.newValue);
    }
  });
}

// Accessible copy button with Invoker Commands + fallback + VoiceOver repeat handling
const copyTimers = new WeakMap();
let lastCopyAnnouncement = "";

function reportCopy(button, ok) {
  const tip = button.nextElementSibling;
  if (!tip) return;
  clearTimeout(copyTimers.get(button));
  button.removeAttribute("data-copied");
  button.removeAttribute("data-failed");
  let message = ok ? "Copied" : "Copy failed";
  if (message === lastCopyAnnouncement) message += "\u00A0";
  lastCopyAnnouncement = message;
  tip.textContent = "";
  void button.offsetWidth;
  button.setAttribute(ok ? "data-copied" : "data-failed", "");
  requestAnimationFrame(() => {
    tip.textContent = message;
  });
  copyTimers.set(
    button,
    setTimeout(() => {
      button.removeAttribute("data-copied");
      button.removeAttribute("data-failed");
      tip.textContent = "";
    }, 2000),
  );
}

async function copyFromTarget(button, target) {
  if (!target) return;
  const text = target.matches("input, textarea") ? target.value : target.textContent || "";
  if (!text.trim()) return;
  try {
    await navigator.clipboard.writeText(text);
    reportCopy(button, true);
  } catch {
    reportCopy(button, false);
  }
}

function initCopyButtons() {
  if ("CommandEvent" in window) {
    document.addEventListener(
      "command",
      (event) => {
        if (event.command === "--copy") {
          void copyFromTarget(event.source, event.target);
        }
      },
      true,
    );
  } else {
    document.addEventListener("click", (event) => {
      if (event.defaultPrevented) return;
      const btn = event.target.closest('button[command="--copy"]');
      if (!btn) return;
      const target = document.getElementById(btn.getAttribute("commandfor") || "");
      void copyFromTarget(btn, target);
    });
  }
}

// Load health & harnesses
async function loadSystemInfo() {
  // Start discovery in parallel. Apply the deployment defaults before the catalog.
  const catalog = apiFetch("./api/harnesses");
  const health = await apiFetch("./healthz");
  if (health.ok) {
    const mode = health.data.mode || "live";
    state.demo = mode === "demo";
    els.webhookInfoBtn.hidden = !health.data.webhook_signature_required;
    if (state.demo) {
      els.prUrlInput.type = "text";
      els.prUrlInput.value = "Catalog #42 · Pagination";
      document.querySelector(".shortcut-kbd").hidden = true;
      els.prUrlInput.readOnly = true;
      document.getElementById("url-mode").textContent = "Sample PR";
    }
    syncSource();
    els.modeText.textContent = mode === "demo" ? "Demo" : "Ready";
    els.modeStatus.dataset.tone = mode === "demo" ? "warning" : "live";
    if (health.data.default_harness) {
      state.harness = health.data.default_harness;
      els.harnessSelect.value = state.harness;
    }
  } else {
    els.modeText.textContent = "Offline";
    els.modeStatus.dataset.tone = "error";
  }

  await refreshHarnesses(catalog);
}

async function refreshHarnesses(catalog = apiFetch("./api/harnesses")) {
  const res = await catalog;
  if (res.ok && Array.isArray(res.data.harnesses) && res.data.harnesses.length > 0) {
    state.harnesses = res.data.harnesses;
    state.direct = res.data.harnesses_enabled === false;
    syncSource();
    renderHarnessSelect();
    if (res.data.harnesses_enabled === false) {
      showBanner(
        "info",
        "Direct inference mode",
        res.data.notice || "The harness catalog is unavailable. Reviews can use direct inference.",
      );
    }
  } else if (!res.ok) {
    const isDisabled = res.status === 403 || res.status === 404 || res.data.code === "harnesses_disabled";
    showBanner(
      isDisabled ? "info" : "error",
      isDisabled ? "Direct inference mode" : "Harness gateway unreachable",
      isDisabled
        ? "The harness catalog is unavailable. Reviews can use direct inference."
        : res.data.hint
          ? `${res.data.error} ${res.data.hint}`
          : res.data.error || "Could not load harness catalog.",
    );
  }
}

function syncHarnessChoice() {
  state.harness = els.harnessSelect.value;
  const selected = state.harnesses.find(h => h.kind === state.harness);
  els.harnessSelect.title = selected
    ? `${selected.name} v${selected.default_version}${selected.agent_provisioned ? ` · rev ${selected.agent_revision}` : " · provisions on first run"}`
    : agentLabel(state.harness);
}

function renderHarnessSelect() {
  const options = state.harnesses.map(({ kind, available }) => ({
    value: String(kind),
    label: agentLabel(kind),
    disabled: !state.direct && available === false,
  }));
  const selected = options.find(o => !o.disabled && o.value === state.harness)
    ?? options.find(o => !o.disabled) ?? options[0];
  B3UI.setOptions(els.harnessSelect, options, selected.value);
  syncHarnessChoice();
}

// History sidebar
async function loadReviews(selectId) {
  const res = await apiFetch("./api/reviews?limit=50");
  if (!res.ok) return;
  state.reviews = res.data.reviews || [];
  els.historyCount.textContent = String(state.reviews.length);
  renderHistoryList();

  // History is shared. Opening a previous review is an explicit action.
  if (selectId) await selectReview(selectId);
}

function reviewOutcomeLabel(r) {
  if (r.status === "completed") {
    const count = Array.isArray(r.findings) ? r.findings.length : 0;
    if (count === 0) {
      return r.verdict === "approve" ? "Approved" : "No findings";
    }
    return count === 1 ? "1 finding" : `${count} findings`;
  }
  const map = {
    running: "Running",
    queued: "Queued",
    failed: "Failed",
    canceled: "Canceled",
  };
  return map[r.status] || r.status;
}

function reviewIconMeta(r) {
  if (r.status === "running" || r.status === "queued") {
    return { icon: "spinner", tone: "brand", spin: true };
  }
  if (r.status === "failed" || r.verdict === "request_changes") {
    return { icon: "alert", tone: "error", spin: false };
  }
  if (r.verdict === "comment") {
    return { icon: "warn", tone: "warning", spin: false };
  }
  return { icon: "check", tone: "success", spin: false };
}

function renderHistoryList() {
  const filter = (els.historyFilter.value || "").trim().toLowerCase();
  const filtered = filter
    ? state.reviews.filter(
        (r) =>
          r.repo_slug.toLowerCase().includes(filter) ||
          r.pr_title.toLowerCase().includes(filter) ||
          String(r.pr_number).includes(filter),
      )
    : state.reviews;

  els.historyList.innerHTML = "";
  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-hint";
    empty.textContent = filter ? "No matching reviews." : "No reviews yet.";
    els.historyList.append(empty);
    return;
  }

  for (const r of filtered) {
    const isActive = state.activeReview?.id === r.id;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = B3UI.cn("history-item", isActive && "active");
    btn.setAttribute("role", "listitem");
    if (isActive) btn.setAttribute("aria-current", "true");

    const top = document.createElement("div");
    top.className = "history-item-top";

    const repo = document.createElement("span");
    repo.className = "history-repo";
    repo.textContent = `${r.repo_slug}#${r.pr_number}`;

    const iconMeta = reviewIconMeta(r);
    const iconWrap = document.createElement("span");
    iconWrap.className = B3UI.cn("history-status-icon", `tone-${iconMeta.tone}`);
    iconWrap.title = reviewOutcomeLabel(r);
    iconWrap.appendChild(makeSvgIcon(iconMeta.icon, 12, iconMeta.spin ? "icon-spin" : ""));

    top.append(repo, iconWrap);

    const title = document.createElement("div");
    title.className = "history-title";
    title.textContent = r.pr_title || `PR #${r.pr_number}`;

    const meta = document.createElement("div");
    meta.className = "history-meta";

    const leftMeta = document.createElement("span");
    const path = reviewPath(r, r.events || []);
    const label = path === "direct" ? "Direct" : path === "sample" ? "Sample" : agentLabel(r.harness_kind);
    leftMeta.textContent = `${label} · ${r.mode === "fix" ? "Fix" : "Review"}`;

    const rightMeta = document.createElement("span");
    rightMeta.className = "tabular-nums";
    rightMeta.textContent = reviewOutcomeLabel(r);

    meta.append(leftMeta, rightMeta);
    btn.append(top, title, meta);
    btn.addEventListener("click", () => {
      els.sidebar.classList.remove("open");
      void selectReview(r.id);
    });
    els.historyList.append(btn);
  }
}

function mergeLiveMeters(prev, next) {
  if (!prev || !next || prev.id !== next.id) return next;
  if (next.status !== "queued" && next.status !== "running") return next;
  const pu = prev.usage || {};
  const nu = next.usage || {};
  return {
    ...next,
    woke_from: next.woke_from || prev.woke_from || null,
    usage: {
      ...nu,
      input_tokens: Math.max(Number(pu.input_tokens || 0), Number(nu.input_tokens || 0)),
      output_tokens: Math.max(Number(pu.output_tokens || 0), Number(nu.output_tokens || 0)),
      cache_read_tokens: Math.max(Number(pu.cache_read_tokens || 0), Number(nu.cache_read_tokens || 0)),
      cache_write_tokens: Math.max(Number(pu.cache_write_tokens || 0), Number(nu.cache_write_tokens || 0)),
      reasoning_tokens: Math.max(Number(pu.reasoning_tokens || 0), Number(nu.reasoning_tokens || 0)),
      cost_usd: Math.max(Number(pu.cost_usd || 0), Number(nu.cost_usd || 0)),
      model_calls: Math.max(Number(pu.model_calls || 0), Number(nu.model_calls || 0)),
      tool_calls: Math.max(Number(pu.tool_calls || 0), Number(nu.tool_calls || 0)),
    },
  };
}
// A review can finish while the operator inspects an earlier result. Keep
// its events with its own subscription and only redraw the selected review.
const reviewStreams = new Map();
let selectionVersion = 0;

// Only display operation labels and problem codes the service recognizes.
// Saved reviews from before diagnostics were added have no harness_issue.
const harnessOperations = new Set(["List harnesses", "List agents", "Look up agent", "Create agent", "Update agent", "Send turn", "Read events"]);
const harnessCodes = new Set(["feature_not_enabled", "feature_disabled", "agent_not_found", "route_not_found",
  "agent_session_not_found", "harness_personal_agent", "forbidden", "scope_escalation", "http_403", "http_404"]);
function harnessDetail(issue) {
  if (!issue || !harnessOperations.has(issue.operation) || ![403,404].includes(issue.status)) return "";
  const code = harnessCodes.has(issue.code) && !issue.code.startsWith("http_") ? ` · ${issue.code}` : "";
  const reason = ["scope", "scope_escalation"].includes(issue.reason) ? ` · ${issue.reason}` : "";
  const why = issue.reason === "scope_escalation" || issue.code === "scope_escalation" ? "The agent needs permissions beyond this service."
    : issue.code === "harness_personal_agent" ? "This personal agent has restricted access."
    : issue.code === "feature_not_enabled" || issue.code === "feature_disabled" ? "Managed harnesses are not enabled."
    : issue.status === 403 ? "Access was denied." : "The requested resource was unavailable.";
  return `${issue.operation} · HTTP ${issue.status}${code}${reason}. ${why}`;
}

const reviewMilestones = new Map([
  ["autopilot.github.fetch", ["GitHub", "Requesting the pull request diff"]],
  ["autopilot.github.ready", ["GitHub", "Diff received"]],
  ["autopilot.harness.ensure", ["Harness", "Checking agent setup"]],
  ["autopilot.harness.ready", ["Harness", "Agent ready"]],
  ["autopilot.harness.fallback", ["Model", "Switched to direct inference", "warning"]],
  ["job.queued", ["Harness", "Waiting for a session"]],
  ["session.waking", ["Harness", "Waking the session"]],
  ["harness.turn.started", ["Harness", "Review started"]],
  ["harness.tool.requested", ["Agent", "Tool requested"]],
  ["harness.tool.completed", ["Agent", "Tool returned"]],
  ["harness.model.completed", ["Model", "Response received"]],
  ["harness.turn.completed", ["Review", "Turn complete"]],
  ["harness.turn.failed", ["Harness", "Turn failed", "error"]],
  ["harness.turn.interrupted", ["Harness", "Turn interrupted", "warning"]],
  ["autopilot.error", ["Review", "Processing failed", "error"]],
]);

// Tool names, inputs, event text and error messages can contain private data.
function toolAction(input) {
  if (typeof input !== "string") return "";
  if (/^git (?:diff|fetch) /.test(input)) return "Read diff";
  if (/^npm test\b/.test(input)) return "Test command";
  return "";
}

function logReviewEvent(run, event, previous) {
  const milestone = reviewMilestones.get(event.type);
  if (!run || !milestone) return;
  const [source, label, tone = "info"] = milestone;
  const paired = previous?.type === "harness.tool.requested" && previous.tool_name === event.tool_name
    && Number.isFinite(event.seq) && event.seq === previous.seq + 1;
  const action = source === "Agent" ? toolAction(paired ? previous.tool_input : event.tool_input) : "";
  const message = !action ? label : event.type === "harness.tool.requested" ? action : `${action} · response`;
  const failed = ["error", "failed"].includes(event.tool_status);
  const detail = event.type === "autopilot.harness.fallback"
    ? harnessDetail(event.harness_issue)
    : Number.isFinite(event.duration_ms) ? formatDuration(event.duration_ms) : "";
  run.log(source, failed ? "Tool reported an error" : message, { detail, tone: failed ? "warning" : tone });
}

function proposalFor(review) {
  return review.mode === "fix" && review.status === "completed" ? review.patch_diff?.trim() || "" : "";
}

function finishReview(run, review) {
  if (!run) return;
  if (review.usage?.cost_usd > 0) run.snapshot?.({costUsd: review.usage.cost_usd});
  if (review.status === "canceled") return run.end("Review canceled", {tone:"warning"});
  if (review.status !== "completed") return run.end("Review failed", {tone:"error"});
  if (review.preview) return run.end("Diff preview ready", {tone:"success"});
  const count = review.findings?.length || 0;
  run.log("Review", `${count} ${count === 1 ? "finding" : "findings"}${proposalFor(review) ? " · Patch proposed" : ""}`);
  if (review.input?.truncated) run.end("Review ready · Partial diff", {tone:"warning"});
  else run.end("Review ready", {tone:"success"});
}

async function selectReview(id) {
  const selection = ++selectionVersion;
  closeExportMenu();
  const res = await apiFetch(`./api/reviews/${encodeURIComponent(id)}`);
  if (selection !== selectionVersion) return;
  if (!res.ok || !res.data.review) {
    showBanner("error", "Could not open review", "Refresh the list and try again.");
    return;
  }
  state.activeReview = res.data.review;
  state.activeEvents = reviewStreams.get(id)?.events || res.data.review.events || [];
  state.severityFilter = "all";
  state.setupExpanded = false;
  syncSeverityTabSelection();
  renderHistoryList();
  renderActiveReview();

  if (["queued", "running"].includes(state.activeReview.status) && !reviewStreams.has(id)) {
    const sample = reviewPath(state.activeReview, state.activeEvents) === "sample";
    const run = window.B3Activity?.start({title:"Follow review", mode:sample ? "sample" : "live"});
    openReviewStream(id, run);
  }
}

function openReviewStream(reviewId, run) {
  const events = state.activeEvents;
  const seen = new Set(events.map(ev => ev.seq));
  const selected = () => state.activeReview?.id === reviewId;
  const path = `./api/reviews/${encodeURIComponent(reviewId)}`;
  const es = new EventSource(`${path}/stream?after_seq=${events.at(-1)?.seq || 0}`);
  let settled = false, polling = false, reconnecting = false, misses = 0;
  reviewStreams.set(reviewId, {events});
  events.forEach((event, i) => logReviewEvent(run, event, events[i - 1]));

  function append(event) {
    if (settled || seen.has(event.seq)) return false;
    seen.add(event.seq);
    events.push(event);
    logReviewEvent(run, event, events.at(-2));
    return true;
  }

  function close() {
    settled = true;
    clearInterval(timer);
    es.close();
    reviewStreams.delete(reviewId);
  }

  function update(review) {
    if (settled || review?.id !== reviewId) return;
    let added = false;
    for (const event of review.events || []) if (append(event)) added = true;
    const terminal = ["completed", "failed", "canceled"].includes(review.status);
    if (terminal) {
      close();
      finishReview(run, review);
    }
    upsertHistoryItem(review);
    if (!selected()) return;
    state.activeReview = mergeLiveMeters(state.activeReview, review);
    if (terminal) {
      renderActiveReview();
    } else {
      renderReportHeaderAndMeta();
      renderTelemetry(state.activeReview);
      if (added) renderEventStream(events, true);
    }
  }

  es.addEventListener("harness", ev => {
    try {
      const record = JSON.parse(ev.data);
      if (append(record) && selected()) {
        renderEventStream(events, true);
        updateLiveMetersFromEvent(record);
      }
    } catch { /* A snapshot can recover a malformed event. */ }
  });
  for (const event of ["review.updated", "review.completed", "review.failed"]) {
    es.addEventListener(event, ev => {
      try { update(JSON.parse(ev.data)); }
      catch { /* Let polling recover an interrupted packet. */ }
    });
  }
  es.onerror = () => {
    if (settled || reconnecting) return;
    reconnecting = true;
    run?.log("Stream", "Connection interrupted · Checking saved progress", {tone:"warning"});
  };
  es.onopen = () => { reconnecting = false; };

  // Keep one request in flight even on a slow connection. A stale response
  // cannot regress a completed review or overwrite a different selection.
  const timer = setInterval(async () => {
    if (settled || polling) return;
    polling = true;
    try {
      const res = await apiFetch(path, {signal:AbortSignal.timeout(15000)});
      if (settled) return;
      if (res.ok && res.data.review) {
        misses = 0;
        update(res.data.review);
      } else if (res.status === 404 || (++misses >= 5 && es.readyState !== EventSource.OPEN)) {
        close();
        run?.end("Review updates unavailable", {tone:"warning"});
        if (selected()) showBanner("error", "Review updates unavailable", "Reopen the review from history.");
      }
    } finally {
      polling = false;
    }
  }, 1500);
}

function upsertHistoryItem(review) {
  const idx = state.reviews.findIndex((r) => r.id === review.id);
  if (idx >= 0) {
    state.reviews[idx] = { ...state.reviews[idx], ...review };
  } else {
    state.reviews.unshift(review);
  }
  els.historyCount.textContent = String(state.reviews.length);
  renderHistoryList();
}

function renderActiveReview() {
  const r = state.activeReview;
  if (!r) return;

  const running = ["queued", "running"].includes(r.status);
  const path = r.transient ? "direct" : reviewPath(r, state.activeEvents);
  const who = path === "direct" ? "Direct inference" : path === "unknown" ? "Review" : agentLabel(r.harness_kind);
  const mode = r.mode === "fix" ? "Fix" : "Review";
  document.querySelector(".pane-report .pane-heading").textContent = who === "Review" ? mode : who + " · " + mode;
  resetPlayback();
  state.traceOpen = false;
  els.traceDrawer.hidden = true;
  els.toggleTraceBtn.setAttribute("aria-pressed", "false");
  document.querySelector(".console-grid").hidden = false;
  document.querySelector(".pane-report").hidden = running;
  document.getElementById("review-example").hidden = true;
  document.getElementById("review-heading").hidden = true;
  document.querySelector(".pane-timeline").hidden = Boolean(r.transient);
  setExecutionExpanded(false);
  renderReportHeaderAndMeta();
  renderTelemetry(r);
  renderEventStream(state.activeEvents, false);
  renderTraceWaterfall(r);
  renderReportContent(r);
  if (r.status === "completed" && !document.getElementById("focus-review").hidden) {
    document.querySelector(".pane-report").scrollIntoView({block:"start", behavior:"instant"});
  }
}

function renderReportHeaderAndMeta() {
  const r = state.activeReview;
  if (!r) return;

  // Unboxed inline execution status + duration (e.g. "Completed · 9.49s")
  const timing = r.timing || {};
  const elapsedMs = timing.wall_ms ?? timing.harness_ms ?? null;
  const statusMap = {
    completed: { text: "Completed", tone: "success" },
    failed: { text: "Failed", tone: "error" },
    running: { text: "Running…", tone: "brand" },
    queued: { text: "Queued…", tone: "brand" },
    canceled: { text: "Canceled", tone: "quiet" },
  };
  const st = statusMap[r.status] || { text: r.status || "Idle", tone: "quiet" };
  els.streamStatusText.dataset.tone = st.tone;
  els.streamStatusText.textContent =
    r.status === "completed" && elapsedMs !== null
      ? `${st.text} · ${formatDuration(elapsedMs)}`
      : st.text;

  // Verdict pill on Review panel left
  els.verdictPill.hidden = false;
  if (r.preview) {
    setPillContent(els.verdictPill, { text: "Preview", tone: "quiet" });
  } else if (r.verdict) {
    const verdictMap = {
      approve: { text: "Approved", tone: "success", icon: "check" },
      comment: { text: "Comment", tone: "warning", icon: "warn" },
      request_changes: { text: "Changes requested", tone: "error", icon: "alert" },
    };
    setPillContent(els.verdictPill, verdictMap[r.verdict] || { text: r.verdict, tone: "quiet" });
  } else if (r.status === "failed") {
    setPillContent(els.verdictPill, { text: "Failed", tone: "error", icon: "alert" });
  } else {
    const pillFallback = {
      completed: { text: "Completed", tone: "success", icon: "check" },
      running: { text: "Running", tone: "brand", icon: "spinner", spin: true },
      queued: { text: "Queued", tone: "brand", icon: "spinner", spin: true },
      canceled: { text: "Canceled", tone: "quiet", icon: "info" },
    };
    setPillContent(els.verdictPill, pillFallback[r.status] || { text: r.status || "—", tone: "quiet" });
  }

  // PR meta strip — concise title + diffstat + quiet branch line
  els.prMetaStrip.hidden = false;
  els.prTitleLink.href = r.pr_url;
  const metaLoaded = Boolean(r.pr_author || r.pr_head_sha || r.changed_files > 0 || r.additions > 0 || r.deletions > 0);
  const titleFallback = r.status === "failed" && !metaLoaded ? `PR #${r.pr_number} (metadata unavailable)` : "Loading pull request…";
  els.prTitleLink.textContent = `${r.repo_slug}#${r.pr_number} · ${r.pr_title || titleFallback}`;
  const fileWord = r.changed_files === 1 ? "file" : "files";
  if (r.status === "failed" && !metaLoaded) {
    els.prDiffstat.hidden = true;
    els.prDiffstat.textContent = "";
  } else {
    els.prDiffstat.hidden = false;
    els.prDiffstat.textContent = `+${r.additions} / -${r.deletions} · ${r.changed_files} ${fileWord}`;
  }
  const branchText = r.pr_head_ref ? `${r.pr_head_ref} → ${r.pr_base_ref || "main"}` : r.harness_kind;
  els.prBranchMeta.textContent = r.pr_author ? `@${r.pr_author} · ${branchText}` : branchText;

  if (r.transient || r.input?.source === "sample") {
    els.prTitleLink.removeAttribute("href");
    els.prTitleLink.textContent = r.transient ? "Pasted diff" : "Sample · " + r.pr_title;
    els.prBranchMeta.textContent = r.transient ? (r.preview ? "Local preview" : "Direct inference · " + r.model) + " · Omitted from history" : "Offline example · No GitHub request";
    els.prDiffstat.hidden = Boolean(r.transient);
  } else if (r.pr_head_sha) {
    els.prBranchMeta.textContent += " · " + r.pr_head_sha.slice(0, 8);
  }
  els.exportMdBtn.hidden = Boolean(r.transient);
  els.publishReplayBtn.hidden = els.copyReplayBtn.hidden = Boolean(
    r.transient || reviewPath(r, state.activeEvents) !== "managed" || !r.session_id
  );
  // Export menu items
  els.reviewExportTrigger.setAttribute("aria-disabled", "false");
  els.copyReplayBtn.disabled = !r.replay_url;
  els.copyReplayBtn.title = r.replay_url ? r.replay_url : "Publish replay first to generate a shareable link";
  els.publishReplayBtn.disabled = !r.session_id || r.status === "running" || r.status === "queued";
  els.publishReplayLabel.textContent = r.replay_url ? "Republish replay" : "Publish replay";
  els.exportMdBtn.href = `./api/reviews/${encodeURIComponent(r.id)}/export.md`;
  els.exportMdBtn.classList.remove("disabled-link");
  els.exportMdBtn.setAttribute("aria-disabled", "false");
  els.exportJsonBtn.disabled = false;
}

function agentLabel(kind) {
  return { opencode:"OpenCode", codex:"Codex", pi:"Pi", "claude-code":"Claude Code" }[kind] || kind || "Agent";
}

function reviewPath(r, events) {
  if (r.input?.source === "sample" || r.session_id?.startsWith("ses_demo")) return "sample";
  if (events.some(e => e.type === "autopilot.harness.fallback")) return "direct";
  if (r.session_id || events.some(e => e.type === "harness.turn.started")) return "managed";
  if (["queued", "running"].includes(r.status)) return "starting";
  return "unknown";
}

// The short trail is a selection of actual records. The complete event list
// remains available below, including tool payloads and any setup failures.
function stepList(events) {
  const labels = {
    "autopilot.github.fetch":"Fetch PR", "autopilot.github.ready":"Diff loaded",
    "autopilot.harness.ensure":"Set up agent", "autopilot.harness.ready":"Agent ready",
    "autopilot.harness.fallback":"Fallback", "session.waking":"Wake session",
    "harness.turn.started":"Start turn", "harness.model.completed":"Model response",
    "harness.turn.completed":"Turn complete", "harness.turn.failed":"Turn failed",
    "autopilot.error":"Error",
  };
  const steps = [];
  for (const ev of events) {
    let title = labels[ev.type];
    if (ev.type === "harness.tool.requested") title = ev.tool_name || "Tool request";
    if (ev.type === "harness.tool.completed") {
      // Pair only immediately adjacent requests to avoid attributing concurrent tools.
      const prev = steps.at(-1);
      const paired = prev?.event.type === "harness.tool.requested" && prev.event.tool_name === ev.tool_name
        && Number.isFinite(ev.seq) && ev.seq === prev.event.seq + 1;
      const input = paired ? steps.pop().event.tool_input : ev.tool_input;
      title = toolAction(input) || ev.tool_name || "Tool result";
      steps.push({title, event:ev, input});
      continue;
    }
    if (title) steps.push({ title, event:ev });
  }
  return steps.length > 5 ? [steps[0], ...steps.slice(-4)] : steps;
}

const playButton = document.getElementById("play-events");
const stageList = document.getElementById("agent-stages");
const stepDetail = document.getElementById("agent-detail");
let replayTimer, playbackRun;
function resetPlayback() {
  clearTimeout(replayTimer);
  playbackRun?.end("Replay stopped", {tone:"warning"});
  playbackRun = null;
  replayTimer = null;
  playButton.textContent = "Replay steps";
  stepDetail.hidden = true;
  stageList.querySelectorAll("button").forEach(btn => btn.setAttribute("aria-pressed", "false"));
}

function inspectStep(button) {
  const {title, event:ev, input} = button.step;
  stageList.querySelectorAll("button").forEach(btn => btn.setAttribute("aria-pressed", String(btn === button)));
  document.getElementById("step-name").textContent = title + " · " + ev.type;
  document.getElementById("step-body").textContent = [
    ev.summary, input || ev.tool_input, ev.tool_output, ev.text,
  ].filter(Boolean).join("\n");
  stepDetail.hidden = false;
}

playButton.addEventListener("click", () => {
  const playing = Boolean(replayTimer);
  resetPlayback();
  if (playing) return;
  const sample = reviewPath(state.activeReview, state.activeEvents) === "sample";
  const run = window.B3Activity?.start({title:"Replay saved steps",mode:sample ? "sample" : "live"});
  playbackRun = run;
  playButton.textContent = "Stop replay";
  const buttons = [...stageList.querySelectorAll("button")];
  let index = 0;
  function advance() {
    if (index >= buttons.length) {
      replayTimer = null;
      run?.end("Replay complete", {tone:"success"});
      playbackRun = null;
      playButton.textContent = "Replay steps";
      return;
    }
    const {event, input} = buttons[index].step;
    logReviewEvent(run, { ...event, tool_input: input || event.tool_input });
    inspectStep(buttons[index++]);
    replayTimer = setTimeout(advance, 1550);
  }
  advance();
});
document.getElementById("step-close").addEventListener("click", () => {
  stageList.querySelector('[aria-pressed="true"]')?.focus();
  resetPlayback();
});

function renderSteps(events) {
  const r = state.activeReview;
  if (!r || r.transient) return;
  const path = reviewPath(r, events);
  const agent = agentLabel(r.harness_kind);
  const fallback = path === "direct";
  const name = document.getElementById("agent-name");
  name.textContent = fallback ? r.model || "Model" : agent;
  const badge = document.getElementById("agent-mode");
  badge.textContent = { sample:"Simulated trace", managed:"Managed harness", direct:"Direct inference",
    starting:"Requested", unknown:"No confirmed session" }[path];
  badge.dataset.tone = fallback ? "warning" : path === "managed" ? "brand" : "quiet";
  const note = document.getElementById("agent-note");
  const issue = fallback && events.find(e => e.type === "autopilot.harness.fallback")?.harness_issue;
  note.textContent = fallback ? `${agent} · ${issue?.explanation || "Managed harness unavailable."}`
    : path === "sample" ? "Offline example · Commands and timings are simulated."
    : path === "managed" ? [r.agent_name, r.model].filter(Boolean).join(" · ")
    : r.status === "failed" ? r.error_message || "Review failed before the session started."
    : events.at(-1)?.summary || (path === "starting" ? "Preparing review…" : "No execution details saved.");
  note.hidden = !note.textContent;
  const steps = stepList(events);
  const active = ["queued", "running"].includes(r.status);
  playButton.hidden = active || steps.length < 2;
  stageList.hidden = steps.length === 0;
  const selected = stageList.querySelector('[aria-pressed="true"]')?.step?.event;
  const focused = stageList.contains(document.activeElement);
  const buttons = steps.map((step, i) => {
    const ev = step.event;
    const failed = /(error|failed)/i.test(ev.type + " " + (ev.tool_status || ""));
    const button = document.createElement("button");
    button.type = "button";
    button.step = step;
    button.title = ev.summary || ev.type;
    button.setAttribute("aria-pressed", "false");
    button.dataset.tone = failed ? "error" : active && i === steps.length-1 ? "running" : "normal";
    const title = document.createElement("strong");
    title.textContent = step.title;
    const info = document.createElement("span");
    info.textContent = path === "sample" && step.title === "Test command" ? "Not run" : failed ? "Failed" : Number.isFinite(ev.duration_ms) ? formatDuration(ev.duration_ms) : formatClock(ev.ts);
    button.append(title, info);
    button.addEventListener("click", () => {
      const close = button.getAttribute("aria-pressed") === "true";
      resetPlayback();
      if (!close) inspectStep(button);
    });
    return button;
  });
  stageList.replaceChildren(...buttons);
  const match = selected && buttons.find(btn => btn.step.event === selected);
  if (match) {
    inspectStep(match);
    if (focused) match.focus({preventScroll:true});
  } else if (selected) {
    stepDetail.hidden = true;
  }
}

function formatDuration(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)} ms`;
}

function formatCompactTokens(total) {
  const n = Number(total || 0);
  if (!Number.isFinite(n) || n <= 0) return "0 tokens";
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k tokens`;
  return `${n.toLocaleString()} tokens`;
}

function formatCost(usd) {
  const num = Number(usd || 0);
  if (!Number.isFinite(num) || num <= 0) return "Cost unavailable";
  if (num < 0.01) return "<$0.01";
  return `$${num.toFixed(2)}`;
}

function formatWakeLabel(wokeFrom, status) {
  if (!wokeFrom) return status === "running" ? "Waking…" : "—";
  return wokeFrom.charAt(0).toUpperCase() + wokeFrom.slice(1);
}

function renderTelemetry(r) {
  const usage = r.usage || {};
  const timing = r.timing || {};
  const inTok = usage.input_tokens || 0;
  const outTok = usage.output_tokens || 0;
  const totalTok = inTok + outTok;

  els.execMetaLine.hidden = false;
  renderSteps(state.activeEvents);
  els.metaInstance.textContent = reviewPath(r, state.activeEvents) === "direct" ? "Direct inference" : r.instance_key || "—";
  els.metaTokens.textContent = formatCompactTokens(totalTok);
  els.metaCost.textContent = reviewPath(r, state.activeEvents) === "sample" ? "Simulated usage" : formatCost(usage.cost_usd);

  const ms = timing.wall_ms ?? timing.harness_ms ?? null;
  const wake = formatWakeLabel(r.woke_from, r.status);
  els.execMetaLine.title =
    `Instance: ${r.instance_key || "—"} · Wake: ${wake} · Latency: ${formatDuration(ms)} · ` +
    `Tools/Models: ${usage.tool_calls || 0}/${usage.model_calls || 0} · ` +
    `Tokens: ${inTok.toLocaleString()} in / ${outTok.toLocaleString()} out`;
}

function updateLiveMetersFromEvent(ev) {
  if (!state.activeReview) return;
  const r = state.activeReview;
  r.usage = r.usage || { input_tokens: 0, output_tokens: 0, cost_usd: 0, model_calls: 0, tool_calls: 0 };
  if (ev.woke_from) r.woke_from = ev.woke_from;
  if (ev.type === "harness.tool.requested") r.usage.tool_calls = (r.usage.tool_calls || 0) + 1;
  if (ev.type === "harness.model.completed") {
    r.usage.model_calls = (r.usage.model_calls || 0) + 1;
    r.usage.input_tokens = (r.usage.input_tokens || 0) + (ev.input_tokens || 0);
    r.usage.output_tokens = (r.usage.output_tokens || 0) + (ev.output_tokens || 0);
    r.usage.cost_usd = Number(((r.usage.cost_usd || 0) + (ev.cost_usd || 0)).toFixed(6));
  }
  renderTelemetry(r);
}

// Classify setup/queue/wake events so they fold cleanly above the real harness events
function isSetupEvent(ev) {
  const t = ev.type || "";
  if (t === "autopilot.error") return false;
  if (t.startsWith("autopilot.")) return true;
  if (t === "job.queued" || t === "job.running" || t === "session.waking" || t === "session.delivered") return true;
  return false;
}

function eventTimestampMs(ev) {
  const parsed = Date.parse(ev.ts || "");
  return Number.isFinite(parsed) ? parsed : null;
}

function buildWaterfallRow(ev, { startMs, totalSpanMs, maxBarMs, compact = false }) {
  const li = document.createElement("li");
  li.className = "wf-item";

  const row = document.createElement("div");
  row.className = "wf-row";

  const main = document.createElement("div");
  main.className = "wf-main";

  const isTool = ev.type.includes("tool");
  const isModel = ev.type.includes("model");
  const isErr = ev.type.includes("error") || ev.type.includes("failed");

  const typeSpan = document.createElement("span");
  typeSpan.className = B3UI.cn("wf-type", isModel ? "is-model" : isTool ? "is-tool" : isErr && "is-error");
  typeSpan.textContent = ev.type;

  const summary = document.createElement("span");
  summary.className = "wf-summary";
  summary.textContent = ev.summary || ev.type;
  summary.title = ev.summary || ev.type;

  main.append(typeSpan, summary);

  // Proportional waterfall bar
  const barCell = document.createElement("div");
  const rawDur =
    typeof ev.duration_ms === "number"
      ? ev.duration_ms
      : typeof ev.raw?.duration_ms === "number"
        ? ev.raw.duration_ms
        : typeof ev.raw?.timing?.wall_ms === "number"
          ? ev.raw.timing.wall_ms
          : 0;
  const durMs = rawDur > 0 ? rawDur : 0;
  if (durMs > 0 && !compact) {
    barCell.className = "wf-bar-cell";
    const bar = document.createElement("div");
    bar.className = B3UI.cn("wf-bar", isModel ? "is-model" : isErr && "is-error");

    const tsMs = eventTimestampMs(ev);
    let leftPct = 0;
    let widthPct = Math.max(4, Math.min(100, (durMs / Math.max(1, maxBarMs)) * 100));
    if (tsMs !== null && startMs !== null && totalSpanMs > 0) {
      const endOffset = Math.max(0, tsMs - startMs);
      const startOffset = Math.max(0, endOffset - durMs);
      leftPct = Math.min(92, (startOffset / totalSpanMs) * 100);
      widthPct = Math.max(5, Math.min(100 - leftPct, (durMs / totalSpanMs) * 100));
    }
    bar.style.left = `${leftPct.toFixed(1)}%`;
    bar.style.width = `${widthPct.toFixed(1)}%`;
    barCell.appendChild(bar);
  } else {
    barCell.className = "wf-bar-cell is-empty";
  }

  const dur = document.createElement("span");
  dur.className = B3UI.cn("wf-dur tabular-nums", durMs >= 500 && "is-prominent");
  dur.textContent = durMs > 0 ? formatDuration(durMs) : formatClock(ev.ts);

  row.append(main, barCell, dur);
  li.appendChild(row);

  const detailText = [
    ev.tool_input ? `input:\n${ev.tool_input}` : "",
    ev.tool_output ? `output:\n${ev.tool_output}` : "",
    ev.text && ev.type === "harness.message" ? ev.text : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  if (detailText) {
    const details = document.createElement("details");
    details.className = "ev-details";
    const sum = document.createElement("summary");
    sum.textContent = ev.tool_name ? `Inspect ${ev.tool_name} payload` : "Inspect output";
    const pre = document.createElement("pre");
    pre.textContent = detailText;
    details.append(sum, pre);
    li.appendChild(details);
  }

  return li;
}

function renderEventStream(events, autoScroll = false) {
  renderSteps(events);
  els.eventStream.innerHTML = "";
  if (!events || events.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-hint";
    empty.textContent = ["running", "queued"].includes(state.activeReview?.status)
      ? "Waiting for events…" : "No events recorded.";
    els.eventStream.append(empty);
    return;
  }

  const setupEvents = [];
  const harnessEvents = [];
  for (const ev of events) {
    if (isSetupEvent(ev)) {
      setupEvents.push(ev);
    } else {
      harnessEvents.push(ev);
    }
  }

  const timestamps = events.map(eventTimestampMs).filter((t) => t !== null);
  const startMs = timestamps.length > 0 ? Math.min(...timestamps) : null;
  const endMs = timestamps.length > 0 ? Math.max(...timestamps) : null;
  const reviewTiming = state.activeReview?.timing || {};
  const maxEventDur = events.reduce((m, e) => Math.max(m, Number(e.duration_ms || 0)), 0);
  const tsSpan = startMs !== null && endMs !== null ? Math.max(0, endMs - startMs) : 0;
  const totalSpanMs = Math.max(1, reviewTiming.wall_ms || 0, reviewTiming.harness_ms || 0, tsSpan, maxEventDur);
  const maxBarMs = Math.max(1, maxEventDur, totalSpanMs);

  // Compute setup & wake duration cleanly
  let setupMs = 0;
  const timingSetup = (reviewTiming.queue_ms || 0) + (reviewTiming.wake_ms || 0) + (reviewTiming.deliver_ms || 0);
  if (timingSetup > 0) {
    setupMs = timingSetup;
  } else if (setupEvents.length > 0) {
    const firstSetup = eventTimestampMs(setupEvents[0]);
    const boundaryEv = harnessEvents[0] || setupEvents[setupEvents.length - 1];
    const boundaryTs = eventTimestampMs(boundaryEv);
    if (firstSetup !== null && boundaryTs !== null && boundaryTs >= firstSetup) {
      setupMs = boundaryTs - firstSetup;
    }
  }

  // Collapsible Setup & wake group (shown when setup events exist)
  if (setupEvents.length > 0) {
    const details = document.createElement("details");
    details.className = "setup-group";
    if (state.setupExpanded || harnessEvents.length === 0) {
      details.open = true;
    }
    details.addEventListener("toggle", () => {
      if (harnessEvents.length > 0) {
        state.setupExpanded = details.open;
      }
    });

    const summary = document.createElement("summary");
    summary.className = "setup-summary";

    const left = document.createElement("div");
    left.className = "setup-summary-left";
    left.appendChild(makeSvgIcon("chevron", 12, "setup-chevron"));

    const label = document.createElement("span");
    label.className = "setup-label";
    label.textContent = "Setup & wake";

    const count = document.createElement("span");
    count.className = "setup-count";
    count.textContent = `· ${setupEvents.length} ${setupEvents.length === 1 ? "step" : "steps"}`;

    left.append(label, count);

    const barCell = document.createElement("div");
    if (setupMs > 0) {
      barCell.className = "wf-bar-cell";
      const bar = document.createElement("div");
      bar.className = "wf-bar";
      bar.style.left = "0%";
      bar.style.width = `${Math.max(4, Math.min(100, (setupMs / totalSpanMs) * 100)).toFixed(1)}%`;
      barCell.appendChild(bar);
    } else {
      barCell.className = "wf-bar-cell is-empty";
    }

    const dur = document.createElement("span");
    dur.className = "wf-dur tabular-nums";
    dur.textContent = setupMs > 0 ? formatDuration(setupMs) : "0 ms";

    summary.append(left, barCell, dur);

    const childrenWrap = document.createElement("div");
    childrenWrap.className = "setup-children";
    const childList = document.createElement("ul");
    childList.className = "wf-list";
    for (const ev of setupEvents) {
      childList.appendChild(buildWaterfallRow(ev, { startMs, totalSpanMs, maxBarMs, compact: true }));
    }
    childrenWrap.appendChild(childList);
    details.append(summary, childrenWrap);
    els.eventStream.appendChild(details);
  }

  // Main flat hairline waterfall list for real harness events
  if (harnessEvents.length > 0) {
    const list = document.createElement("ul");
    list.className = "wf-list";
    for (const ev of harnessEvents) {
      list.appendChild(buildWaterfallRow(ev, { startMs, totalSpanMs, maxBarMs, compact: false }));
    }
    els.eventStream.appendChild(list);
  }

  if (autoScroll) {
    els.eventStream.scrollTop = els.eventStream.scrollHeight;
  }
}

function renderTraceWaterfall(r) {
  const hasTrace = Boolean(r.trace && Array.isArray(r.trace.spans) && r.trace.spans.length > 0);
  els.toggleTraceBtn.disabled = !hasTrace;
  if (!hasTrace) {
    els.traceDrawer.hidden = true;
    state.traceOpen = false;
    els.toggleTraceBtn.setAttribute("aria-pressed", "false");
    return;
  }

  els.traceIdLabel.textContent = r.trace.trace_id;
  els.traceWaterfall.innerHTML = "";
  const totalMs = Math.max(1, r.trace.duration_ms || 1);
  const startMs = Date.parse(r.trace.started_at) || 0;

  for (const span of r.trace.spans) {
    const row = document.createElement("div");
    row.className = "span-row";

    const name = document.createElement("span");
    name.className = "span-name";
    name.textContent = span.name;
    name.title = `${span.kind} · ${span.name} (${span.source})`;

    const track = document.createElement("div");
    track.className = "span-track";

    const bar = document.createElement("div");
    const offset = startMs > 0 ? Math.max(0, (Date.parse(span.started_at) || startMs) - startMs) : 0;
    const leftPct = Math.min(96, (offset / totalMs) * 100);
    const widthPct = Math.max(3, Math.min(100 - leftPct, ((span.duration_ms || 1) / totalMs) * 100));
    bar.className = B3UI.cn("span-bar", span.status === "error" ? "kind-error" : span.kind === "tool" ? "kind-tool" : "kind-model");
    bar.style.left = `${leftPct}%`;
    bar.style.width = `${widthPct}%`;
    track.append(bar);

    const dur = document.createElement("span");
    dur.className = "span-dur tabular-nums";
    dur.textContent = formatDuration(span.duration_ms || 0);

    row.append(name, track, dur);
    els.traceWaterfall.append(row);
  }
}

function renderEvidence(r) {
  const input = r.input;
  const coverage = document.getElementById("coverage");
  coverage.dataset.partial = String(Boolean(input?.truncated));
  document.getElementById("download-input").hidden = !input;
  document.getElementById("digest").hidden = !input;
  document.getElementById("digest").open = false;
  document.getElementById("digest-value").textContent = input?.sha256 ?? "";
  if (!input) {
    coverage.textContent = "Input unavailable · Locations unverified";
    return;
  }
  const source = { github: "GitHub diff", patch: "Patch series", sample: "Sample diff", paste: "Pasted diff" }[input.source];
  const bytes = input.bytes.toLocaleString();
  coverage.textContent = input.truncated
    ? "Partial input · " + bytes + " of " + input.total_bytes.toLocaleString() + " bytes · Check remaining changes"
    : source + " · " + bytes + " bytes";
}

function renderReportContent(r) {
  document.getElementById("focus-review").hidden = true;
  els.reportEmpty.hidden = true;
  renderEvidence(r);
  const patch = proposalFor(r);
  document.getElementById("open-proposal").hidden = !patch;

  if (r.status === "failed" || r.status === "canceled") {
    document.getElementById("proposal").hidden = true;
    els.summarySection.hidden = false;
    if (els.summaryHeading) els.summaryHeading.textContent = r.status === "canceled" ? "Review canceled" : "Review failed";
    const errPrefix = r.error_code ? `[${r.error_code}] ` : "";
    els.summaryText.className = "summary-text banner";
    els.summaryText.textContent = `${errPrefix}${r.error_message || (r.status === "canceled" ? "The review was stopped." : "Review failed.")}`;
    els.testsRunList.hidden = true;
    els.findingsSection.hidden = true;
    els.patchSection.hidden = true;
    return;
  }

  // Summary
  els.summarySection.hidden = false;
  if (els.summaryHeading) els.summaryHeading.textContent = "Summary";
  els.summaryText.className = "summary-text";
  els.summaryText.textContent =
    r.summary || (r.status === "running" || r.status === "queued" ? "Harness is inspecting the pull request…" : "Completed.");

  if (r.input?.source === "sample") {
    els.testsRunList.hidden = false;
    els.testsRunList.textContent = "Suggested test · Not run";
    const cmd = document.createElement("code");
    cmd.className = "test-chip";
    cmd.textContent = "npm test -- catalog";
    els.testsRunList.append(cmd);
  } else if (Array.isArray(r.tests_run) && r.tests_run.length > 0) {
    els.testsRunList.hidden = false;
    els.testsRunList.textContent = "Model reports · Unverified";
    for (const cmd of r.tests_run) {
      const chip = document.createElement("span");
      chip.className = "test-chip";
      chip.textContent = `$ ${cmd}`;
      els.testsRunList.append(chip);
    }
  } else {
    els.testsRunList.hidden = Boolean(r.preview);
    els.testsRunList.textContent = "No tests reported";
  }

  // Findings — hide severity filter completely when findings.length === 0
  const findings = Array.isArray(r.findings) ? r.findings : [];
  els.findingsSection.hidden = false;
  const critCount = findings.filter((f) => f.severity === "critical").length;
  const warnCount = findings.filter((f) => f.severity === "warning").length;
  const nitCount = findings.filter((f) => f.severity === "nit").length;
  els.countAll.textContent = String(findings.length);
  els.countCritical.textContent = String(critCount);
  els.countWarning.textContent = String(warnCount);
  els.countNit.textContent = String(nitCount);
  els.severityTabs.hidden = findings.length === 0;

  const proposal = document.getElementById("proposal");
  proposal.hidden = !patch;
  proposal.open = false;
  document.getElementById("proposal-raw").textContent = patch;
  renderDiffViewer(patch, document.getElementById("proposal-viewer"));
  els.patchHeading.textContent = r.input ? "Input diff" : "Finding details";
  els.patchRawCode.textContent = r.input?.diff || "";
  renderDiffViewer(els.patchRawCode.textContent, els.patchViewer);
  els.patchViewer.hidden = !els.patchRawCode.textContent;
  document.getElementById("copy-patch-btn").hidden = els.patchViewer.hidden;
  els.findingsSection.hidden = Boolean(r.preview);
  document.querySelector(".review-grid").classList.toggle("preview", Boolean(r.preview));
  renderFilteredFindings(findings);
}

function renderFilteredFindings(findings) {
  const visible =
    state.severityFilter === "all"
      ? findings
      : findings.filter((f) => f.severity === state.severityFilter);

  els.findingsList.innerHTML = "";
  els.patchSection.hidden = els.patchViewer.hidden && visible.length === 0 && document.getElementById("proposal").hidden;
  els.detail.hidden = true;
  els.patchViewer.querySelector(".diff-target")?.classList.remove("diff-target");
  document.getElementById("focus-review").hidden = true;
  if (visible.length === 0) {
    if (state.activeReview?.status === "completed" && state.severityFilter === "all") {
      const clean = document.createElement("div");
      clean.className = "findings-clean-row";
      clean.appendChild(makeSvgIcon("check", 14));
      const msg = document.createElement("span");
      msg.textContent = "No findings reported for this input";
      clean.appendChild(msg);
      els.findingsList.append(clean);
      return;
    }

    const empty = document.createElement("div");
    empty.className = "empty-hint";
    empty.textContent =
      state.activeReview?.status === "completed"
        ? `No ${state.severityFilter} findings.`
        : "Findings will appear once the harness finishes analysis.";
    els.findingsList.append(empty);
    return;
  }

  const sevMeta = {
    critical: { label: "Critical", tone: "error", icon: "alert" },
    warning: { label: "Warning", tone: "warning", icon: "warn" },
    nit: { label: "Nit", tone: "quiet", icon: "info" },
  };

  const ul = document.createElement("ul");
  ul.className = "findings-rows";

  for (const f of visible) {
    const row = document.createElement("li");
    row.className = "finding-row";

    const head = document.createElement("button");
    head.className = "finding-head";
    head.type = "button";
    head.setAttribute("aria-controls", "patch-section");
    head.setAttribute("aria-pressed", "false");
    head.addEventListener("click", () => inspectFinding(f, head, true));

    const titleWrap = document.createElement("div");
    titleWrap.className = "finding-title-wrap";

    const sev = document.createElement("span");
    const sm = sevMeta[f.severity] || sevMeta.nit;
    setPillContent(sev, { text: sm.label, tone: sm.tone, icon: sm.icon });

    const title = document.createElement("span");
    title.className = "finding-title";
    title.textContent = f.title;

    titleWrap.append(sev, title);

    const loc = document.createElement("span");
    loc.className = "finding-loc";
    loc.textContent = f.line ? `${f.file}:${f.line}` : f.file;

    head.append(titleWrap, loc);

    row.append(head);
    ul.append(row);
  }

  els.findingsList.append(ul);
  inspectFinding(visible[0], ul.querySelector("button"), false);
}

// Pair a deletion with the exact cited PR text and old-side line in the
// proposed patch. Ambiguous or unrelated edits stay in the full patch viewer.
function renderFocus(f, target) {
  const review = state.activeReview;
  const focus = document.getElementById("focus-review");
  focus.hidden = !target || review.status !== "completed";
  if (focus.hidden) return;
  const citation = target.lastElementChild.textContent.slice(1);
  const matches = Array.from(document.querySelectorAll("#proposal-viewer .diff-del")).filter(row =>
    row.dataset.file === f.file && Number(row.firstElementChild.textContent) === f.line &&
    row.lastElementChild.textContent.slice(1) === citation);
  const paired = matches.length === 1 && !matches[0].previousElementSibling?.classList.contains("diff-del") &&
    matches[0].nextElementSibling?.classList.contains("diff-add");
  const excerpt = document.getElementById("focus-lines");
  excerpt.replaceChildren();
  function line(text, kind) {
    const code = document.createElement("code");
    code.className = B3UI.cn("focus-line", kind);
    code.textContent = text;
    excerpt.append(code);
  }
  line(paired ? "- " + citation : citation, paired ? "removed" : "cited");
  if (paired) {
    let next = matches[0].nextElementSibling;
    while (next?.classList.contains("diff-add") && excerpt.children.length < 5) {
      line("+ " + next.lastElementChild.textContent.slice(1), "added");
      next = next.nextElementSibling;
    }
    if (next?.classList.contains("diff-add")) line("… See full patch", "cited");
  }
  const sample = review.input.source === "sample";
  document.getElementById("focus-title").textContent = f.title;
  document.getElementById("focus-location").textContent = f.file + ":" + f.line;
  document.getElementById("focus-kind").textContent = paired ? "Proposed change" : "Cited input";
  document.getElementById("focus-description").textContent = f.explanation;
  document.getElementById("page-example").hidden = !(sample && f.file === "src/catalog.ts" && f.line === 12);
  document.getElementById("copy-full-proposal").hidden = !paired || !proposalFor(review);
  document.getElementById("verification").textContent = sample ? "Sample · Tests not run"
    : review.tests_run?.length ? "Model reports tests · Unverified" : "No test run reported";
  document.getElementById("jump-to-trace").hidden = Boolean(review.transient);
}
document.getElementById("jump-to-trace").onclick = () => {
  setExecutionExpanded(true);
  els.executionToggle.focus({preventScroll:true});
  document.querySelector(".pane-timeline").scrollIntoView({block:"start"});
};
document.getElementById("jump-to-input").onclick = () => {
  els.patchViewer.focus({preventScroll:true});
  els.patchSection.scrollIntoView({block:"start"});
};

function inspectFinding(f, trigger, moveFocus) {
  els.findingsList.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
  trigger.setAttribute("aria-pressed", "true");
  els.detail.hidden = false;
  document.getElementById("finding-location").textContent = f.line ? f.file + ":" + f.line : f.file;
  document.getElementById("finding-text").textContent = f.explanation;
  document.getElementById("suggestion").textContent = f.suggestion ? "Suggested fix · " + f.suggestion : "";
  els.patchViewer.querySelector(".diff-target")?.classList.remove("diff-target");
  const target = f.input_row && state.activeReview?.input ? els.patchViewer.children[f.input_row - 1] : null;
  document.getElementById("line-note").textContent = target ? ""
    : els.patchViewer.hidden ? "No saved input." : "No unique match in the input. Verify this location manually.";
  if (target) target.classList.add("diff-target");
  renderFocus(f, target);
  els.patchViewer.scrollTop = target
    ? target.getBoundingClientRect().top - els.patchViewer.getBoundingClientRect().top + els.patchViewer.scrollTop - els.patchViewer.clientHeight / 2 : 0;
  els.patchViewer.scrollLeft = 0;
  if (moveFocus && target && !document.getElementById("focus-review").hidden) {
    const heading = document.getElementById("focus-title");
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:"start"});
    return;
  }
  if (moveFocus) {
    const focusTarget = els.patchViewer.hidden ? els.back : els.patchViewer;
    focusTarget.focus({ preventScroll: true });
    els.patchSection.scrollIntoView({ block: "nearest" });
  }
}

function setExecutionExpanded(open) {
  els.execution.hidden = !open;
  els.executionToggle.textContent = open ? "Hide trace" : "Show trace";
  els.executionToggle.setAttribute("aria-expanded", String(open));
  els.toggleTraceBtn.hidden = !open;
}


function renderDiffViewer(diffText, viewer) {
  viewer.replaceChildren();
  if (!diffText) return;
  const fragment = document.createDocumentFragment();
  const lines = diffText.replace(/\r\n/g, "\n").split("\n");
  let oldFile = "";
  let oldLine = 0, newLine = 0, oldRemaining = 0, remaining = 0;
  for (const line of lines) {
    const row = document.createElement("div");
    const gutter = document.createElement("span");
    gutter.className = "diff-gutter tabular-nums";
    row.className = "diff-line";
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (line.startsWith("diff --git ")) {
      oldFile = "";
      oldRemaining = remaining = 0;
      row.classList.add("diff-file");
    } else if (!oldRemaining && !remaining && (line.startsWith("--- ") || line.startsWith("+++ "))) {
      if (line.startsWith("--- ")) oldFile = line.slice(4).replace(/^a\//, "");
      row.classList.add("diff-file");
    } else if (hunk) {
      oldLine = Number(hunk[1]);
      oldRemaining = Number(hunk[2] ?? 1);
      newLine = Number(hunk[3]);
      remaining = Number(hunk[4] ?? 1);
      row.classList.add("diff-hunk");
    } else if ((oldRemaining || remaining) && /^[+ -]/.test(line)) {
      if (line[0] !== "+") {
        if (oldRemaining > 0) oldRemaining--;
        gutter.textContent = String(oldLine++);
      } else row.classList.add("diff-add");
      if (line[0] !== "-") {
        if (remaining > 0) remaining--;
        gutter.textContent = String(newLine++);
      } else { row.classList.add("diff-del"); row.dataset.file = oldFile; }
    }
    const code = document.createElement("span");
    code.textContent = line || " ";

    row.append(gutter, code);
    fragment.append(row);
  }
  viewer.append(fragment);
}

function formatClock(iso) {
  try {
    const d = new Date(iso);
    return d.toTimeString().slice(0, 8);
  } catch {
    return "";
  }
}

function syncSeverityTabSelection() {
  document.querySelectorAll(".sev-tab").forEach((b) => {
    const active = b.dataset.sev === state.severityFilter;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", String(active));
  });
}

function syncSource() {
  const paste = state.paste;
  document.getElementById("url-mode").setAttribute("aria-pressed", String(!paste));
  document.getElementById("paste-mode").setAttribute("aria-pressed", String(paste));
  document.getElementById("pasted-diff").hidden = !paste;
  els.prUrlInput.closest(".input-url").hidden = paste;
  els.harnessSelect.hidden = paste || Boolean(state.direct);
  els.ensureBtn.hidden = paste || state.demo || Boolean(state.direct);
  els.focusToggleBtn.hidden = state.demo;
  document.querySelector('[aria-label="Review mode"]').hidden = paste && state.demo;
  document.getElementById("review-example").hidden = paste || Boolean(state.activeReview);
  document.getElementById("source-hint").textContent = paste
    ? state.demo ? "Preview only · No model call or history" : "Sent to inference only. Remove secrets before pasting."
    : state.demo ? "Simulated steps · Choose Fix for a patch"
    : state.direct ? "Harness catalog unavailable · Direct inference fallback"
    : "Run sets up the selected agent. History stays in this browser.";
  if (!els.launchBtn.disabled) els.launchBtnLabel.textContent = paste && state.demo ? "Preview" : "Run";
}

function initInteractions() {
  for (const id of ["paste-mode", "url-mode"]) {
    document.getElementById(id).addEventListener("click", () => {
      if (state.paste !== (id === "paste-mode")) {
        els.focusInput.value = "";
        els.focusInput.dispatchEvent(new Event("input"));
      }
      state.paste = id === "paste-mode";
      syncSource();
      (state.paste ? document.getElementById("pasted-diff") : els.prUrlInput).focus();
    });
  }
  document.getElementById("open-proposal").addEventListener("click", () => {
    const panel = document.getElementById("proposal");
    panel.open = true;
    panel.querySelector("summary").focus({ preventScroll: true });
    panel.scrollIntoView({ block: "center" });
  });
  document.getElementById("download-input").addEventListener("click", () => {
    const input = state.activeReview?.input;
    if (!input) return;
    const url = URL.createObjectURL(new Blob([input.diff], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "input-" + input.sha256.slice(0, 12) + ".diff";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.getElementById("sample-pr").addEventListener("click", () => {
    void startReview(true);
  });
  els.executionToggle.addEventListener("click", () => setExecutionExpanded(els.execution.hidden));
  const returnToFinding = () => els.findingsList.querySelector('[aria-pressed="true"]')?.focus();
  els.back.addEventListener("click", returnToFinding);
  els.patchSection.addEventListener("keydown", event => {
    if (event.key === "Escape") returnToFinding();
  });
  els.bannerClose.addEventListener("click", hideBanner);

  els.sidebarToggle.addEventListener("click", () => {
    const open = els.sidebar.classList.toggle("open");
    els.sidebarToggle.setAttribute("aria-expanded", String(open));
  });

  els.historyFilter.addEventListener("input", renderHistoryList);

  // Harness select
  els.harnessSelect.addEventListener("change", syncHarnessChoice);

  // Optional focus row toggle
  const syncFocusToggleState = () => {
    const hasFocus = Boolean(els.focusInput.value.trim());
    els.focusToggleBtn.dataset.active = String(hasFocus || !els.focusRow.hidden);
  };
  els.focusToggleBtn.addEventListener("click", () => {
    const willOpen = els.focusRow.hidden;
    els.focusRow.hidden = !willOpen;
    els.focusToggleBtn.setAttribute("aria-expanded", String(willOpen));
    syncFocusToggleState();
    if (willOpen) els.focusInput.focus();
  });
  els.focusInput.addEventListener("input", syncFocusToggleState);

  // Webhook info dialog
  if (els.webhookInfoBtn && els.webhookDialog) {
    els.webhookInfoBtn.addEventListener("click", () => {
      if (typeof els.webhookDialog.showModal === "function") {
        els.webhookDialog.showModal();
      }
    });
    els.webhookDialogClose?.addEventListener("click", () => els.webhookDialog.close());
    els.webhookDialog.addEventListener("click", (ev) => {
      if (ev.target === els.webhookDialog) els.webhookDialog.close();
    });
    els.copyWebhookBtn?.addEventListener("click", async () => {
      const basePath = window.location.pathname.replace(/\/index\.html$/i, "").replace(/\/+$/, "");
      const endpoint = `${window.location.origin}${basePath}/api/webhooks/github`;
      try {
        await navigator.clipboard.writeText(endpoint);
        toast("Copied webhook endpoint");
      } catch {
        toast("Clipboard unavailable");
      }
    });
  }

  // Export menu auto-dismiss on outside click or menu item click
  els.reviewExportTrigger.addEventListener("click", (ev) => {
    if (!state.activeReview) {
      ev.preventDefault();
    }
  });
  document.addEventListener("click", (ev) => {
    if (els.reviewExportMenu && els.reviewExportMenu.open && !els.reviewExportMenu.contains(ev.target)) {
      closeExportMenu();
    }
  });
  els.reviewExportMenu?.querySelectorAll(".b3-menu-item").forEach((item) => {
    item.addEventListener("click", () => closeExportMenu());
  });

  // Copy replay URL from Export menu
  els.copyReplayBtn.addEventListener("click", async () => {
    const url = state.activeReview?.replay_url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast("Copied replay URL");
    } catch {
      toast("Clipboard copy unavailable");
    }
  });

  // Mode toggle
  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode === "fix" ? "fix" : "review";
      document.querySelectorAll(".seg-btn").forEach((b) => {
        const active = b.dataset.mode === state.mode;
        b.classList.toggle("active", active);
        b.setAttribute("aria-checked", String(active));
      });
    });
  });

  // Severity tabs
  document.querySelectorAll(".sev-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.severityFilter = btn.dataset.sev || "all";
      syncSeverityTabSelection();
      if (state.activeReview) {
        renderFilteredFindings(state.activeReview.findings || []);
      }
    });
  });

  // Trace drawer toggle
  els.toggleTraceBtn.addEventListener("click", () => {
    state.traceOpen = !state.traceOpen;
    els.traceDrawer.hidden = !state.traceOpen;
    els.toggleTraceBtn.setAttribute("aria-pressed", String(state.traceOpen));
  });

  // Provision harness button
  els.ensureBtn.addEventListener("click", async () => {
    hideBanner();
    els.ensureBtn.disabled = true;
    const run = window.B3Activity?.start({title:"Prepare coding agent",mode:state.demo ? "demo" : "live"});
    run?.log("Harness", "Requesting agent setup");
    els.ensureLabel.textContent = "Provisioning…";
    try {
      const res = await apiFetch("./api/harnesses/ensure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ harness_kind: state.harness }),
      });
      if (res.ok && res.data.agent) {
        run?.end("Agent ready", {tone:"success"});
        showBanner(
          "ok",
          "Harness ready",
          `${res.data.agent.name} (${state.harness}) ${res.data.action} at revision ${res.data.agent.revision}.`,
        );
        await refreshHarnesses();
      } else {
        const detail = harnessDetail(res.data.harness_issue);
        if (detail) run?.log("Harness", "Setup unavailable", {detail, tone:"warning"});
        run?.end("Agent setup failed", {tone:"error"});
        const isDisabled = res.status === 403 || res.status === 404 || res.data.code === "harnesses_disabled";
        showBanner(
          isDisabled ? "info" : "error",
          isDisabled ? "Agent setup unavailable" : "Provisioning failed",
          isDisabled ? `${res.data.harness_issue?.explanation || "Setup unavailable."} Reviews can use direct inference.`
            : res.data.error || "Unable to provision harness agent.",
        );
      }
    } finally {
      els.ensureBtn.disabled = false;
      els.ensureLabel.textContent = "Provision";
    }
  });

  // Launch Review Form
  els.reviewForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void startReview(false);
  });

  async function startReview(sample) {
    if (els.launchBtn.disabled) return;
    hideBanner();
    const prUrl = sample || state.demo ? "https://github.com/sample/catalog/pull/42" : els.prUrlInput.value.trim();
    const paste = state.paste;
    const diff = document.getElementById("pasted-diff").value;
    if (paste && !diff.trim()) {
      showBanner("error", "Diff required", "Paste the output of git diff.");
      return;
    }
    if (!paste && !prUrl) {
      showBanner("error", "PR URL required", "Paste a GitHub PR URL like https://github.com/owner/repo/pull/123.");
      els.prUrlInput.focus();
      return;
    }

    const mode = sample ? "sample" : state.demo ? "demo" : "live";
    const title = paste ? (state.demo ? "Preview pasted diff" : "Review pasted diff") : "Review pull request";
    const run = window.B3Activity?.start({title, mode});
    run?.log("Review", paste ? (state.demo ? "Preparing preview" : "Requesting direct inference")
      : mode === "live" ? "Submitting review" : "Loading the catalog example");
    els.launchBtn.disabled = true;
    document.getElementById("sample-pr").disabled = true;
    els.launchBtnLabel.textContent = "Starting…";
    let res;
    try {
      res = await apiFetch(paste ? "./api/review-diff" : "./api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(sample ? { sample: true } : paste ? { diff } : { pr_url: prUrl }),
          harness_kind: state.harness,
          mode: sample ? "fix" : state.mode,
          focus: sample ? "" : els.focusInput.value.trim(),
        }),
      });
    } finally {
      els.launchBtn.disabled = false;
      document.getElementById("sample-pr").disabled = false;
      syncSource();
    }

    if (!res.ok || !res.data.review) {
      run?.end("Could not start review", {tone:"error"});
      showBanner("error", "Could not start review", res.data.error || "Check the pull request URL.");
      return;
    }

    const review = res.data.review;
    selectionVersion++;
    state.activeReview = review;
    state.activeEvents = review.events || [];
    state.severityFilter = "all";
    state.setupExpanded = false;
    syncSeverityTabSelection();
    if (review.transient) {
      document.getElementById("pasted-diff").value = "";
      renderHistoryList();
    } else {
      upsertHistoryItem(review);
    }
    renderActiveReview();
    if (review.transient || !["running","queued"].includes(review.status)) {
      state.activeEvents.forEach((event, i) => logReviewEvent(run, event, state.activeEvents[i - 1]));
      finishReview(run, review);
    } else openReviewStream(review.id, run);
  }

  // Publish Shareable Replay
  els.publishReplayBtn.addEventListener("click", async () => {
    if (!state.activeReview) return;
    hideBanner();
    els.publishReplayBtn.disabled = true;
    const run = window.B3Activity?.start({title:"Publish replay",mode:"live"});
    run?.log("Replay", "Requesting a shareable link");
    els.publishReplayLabel.textContent = "Publishing…";
    try {
      const res = await apiFetch(`./api/reviews/${encodeURIComponent(state.activeReview.id)}/replay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      if (!res.ok || !res.data.review?.replay_url) {
        run?.end("Replay publication failed", {tone:"error"});
        showBanner("error", "Replay publish failed", res.data.error || "Unable to publish B3IQ Turn Replay.");
        return;
      }

      run?.end("Replay published", {tone:"success"});
      upsertHistoryItem(res.data.review);
      if (state.activeReview?.id !== res.data.review.id) return;
      state.activeReview = res.data.review;
      renderReportHeaderAndMeta();
      toast("Replay published — link ready in Export");
    } finally {
      const r = state.activeReview;
      els.publishReplayBtn.disabled = !r || !r.session_id || r.status === "running" || r.status === "queued";
      els.publishReplayLabel.textContent = r?.replay_url ? "Republish replay" : "Publish replay";
    }
  });

  // JSON export
  els.exportJsonBtn.addEventListener("click", () => {
    if (!state.activeReview) return;
    const blob = new Blob([JSON.stringify(state.activeReview, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = state.activeReview.transient ? "pasted-review.json" : `${state.activeReview.repo_name}-pr-${state.activeReview.pr_number}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  // Keyboard shortcuts (`/` or Cmd/Ctrl+K focuses PR input, Escape closes sidebar/menus)
  document.addEventListener("keydown", (ev) => {
    if (ev.defaultPrevented || document.activeElement?.matches('[role="combobox"], [role="option"]')) return;
    const tag = document.activeElement?.tagName;
    if ((ev.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") || ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k")) {
      ev.preventDefault();
      const target = state.paste ? document.getElementById("pasted-diff") : els.prUrlInput;
      target.focus();
      target.select();
    } else if (ev.key === "Escape") {
      els.sidebar.classList.remove("open");
      closeExportMenu();
    }
  });
}

// Boot
initThemeToggle();
initCopyButtons();
initInteractions();
void loadSystemInfo();
void loadReviews();
