const state = {
  harness: "opencode",
  mode: "review",
  harnesses: [],
  reviews: [],
  activeReview: null,
  activeEvents: [],
  severityFilter: "all",
  eventSource: null,
  pollTimer: null,
  traceOpen: false,
};

const els = {
  modePill: document.getElementById("env-mode-pill"),
  modeText: document.getElementById("env-mode-text"),
  gatewayLabel: document.getElementById("gateway-label"),
  ensureBtn: document.getElementById("ensure-harness-btn"),
  themeToggle: document.getElementById("theme-toggle"),
  sidebarToggle: document.getElementById("sidebar-toggle"),
  sidebar: document.getElementById("history-sidebar"),
  historyCount: document.getElementById("history-count"),
  historyFilter: document.getElementById("history-filter"),
  historyList: document.getElementById("history-list"),
  harnessPills: document.getElementById("harness-pills"),
  reviewForm: document.getElementById("review-form"),
  prUrlInput: document.getElementById("pr-url-input"),
  focusInput: document.getElementById("focus-input"),
  launchBtn: document.getElementById("launch-btn"),
  launchBtnLabel: document.getElementById("launch-btn-label"),
  banner: document.getElementById("banner"),
  bannerTitle: document.getElementById("banner-title"),
  bannerText: document.getElementById("banner-text"),
  bannerClose: document.getElementById("banner-close"),
  streamStatusPill: document.getElementById("stream-status-pill"),
  toggleTraceBtn: document.getElementById("toggle-trace-btn"),
  traceDrawer: document.getElementById("trace-drawer"),
  traceIdLabel: document.getElementById("trace-id-label"),
  traceWaterfall: document.getElementById("trace-waterfall"),
  metricInstance: document.getElementById("metric-instance"),
  metricWake: document.getElementById("metric-wake"),
  metricLatency: document.getElementById("metric-latency"),
  metricCalls: document.getElementById("metric-calls"),
  metricTokens: document.getElementById("metric-tokens"),
  metricCost: document.getElementById("metric-cost"),
  eventStream: document.getElementById("event-stream"),
  verdictPill: document.getElementById("verdict-pill"),
  publishReplayBtn: document.getElementById("publish-replay-btn"),
  exportMdBtn: document.getElementById("export-md-btn"),
  exportJsonBtn: document.getElementById("export-json-btn"),
  replayBar: document.getElementById("replay-bar"),
  replayLink: document.getElementById("replay-link"),
  replayUrlRaw: document.getElementById("replay-url-raw"),
  replayEmbedRaw: document.getElementById("replay-embed-raw"),
  prMetaStrip: document.getElementById("pr-meta-strip"),
  prTitleLink: document.getElementById("pr-title-link"),
  prDiffstat: document.getElementById("pr-diffstat"),
  prBranchMeta: document.getElementById("pr-branch-meta"),
  prSessionMeta: document.getElementById("pr-session-meta"),
  summarySection: document.getElementById("summary-section"),
  summaryText: document.getElementById("summary-text"),
  testsRunList: document.getElementById("tests-run-list"),
  findingsSection: document.getElementById("findings-section"),
  findingsList: document.getElementById("findings-list"),
  countAll: document.getElementById("count-all"),
  countCritical: document.getElementById("count-critical"),
  countWarning: document.getElementById("count-warning"),
  countNit: document.getElementById("count-nit"),
  patchSection: document.getElementById("patch-section"),
  patchRawCode: document.getElementById("patch-raw-code"),
  patchViewer: document.getElementById("patch-viewer"),
  reportEmpty: document.getElementById("report-empty"),
};

// Relative API helper so app works behind both root domain and /sbx/<host>/<port>/<token>/
async function apiFetch(relPath, opts = {}) {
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
  return { ok: res.ok, status: res.status, data: json };
}

function showBanner(kind, title, text) {
  els.banner.hidden = false;
  els.banner.className = `banner${kind === "info" ? " banner-info" : kind === "ok" ? " banner-ok" : ""}`;
  els.bannerTitle.textContent = title;
  els.bannerText.textContent = text;
}

function hideBanner() {
  els.banner.hidden = true;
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
  const health = await apiFetch("./healthz");
  if (health.ok) {
    const mode = health.data.mode || "live";
    els.modeText.textContent = mode === "demo" ? "demo preview" : "b3iq live";
    els.modePill.className = `pill ${mode === "demo" ? "pill-warn" : "pill-ok"}`;
    const dot = els.modePill.querySelector(".dot");
    if (dot) dot.className = `dot ${mode === "demo" ? "dot-warn" : "dot-ok"}`;
    els.gatewayLabel.textContent = String(health.data.b3iq_api_url || "").replace(/^https?:\/\//, "");
    if (health.data.default_harness) {
      state.harness = health.data.default_harness;
    }
  } else {
    els.modeText.textContent = "degraded";
    els.modePill.className = "pill pill-crit";
  }

  await refreshHarnesses();
}

async function refreshHarnesses() {
  const res = await apiFetch("./api/harnesses");
  if (res.ok && Array.isArray(res.data.harnesses) && res.data.harnesses.length > 0) {
    state.harnesses = res.data.harnesses;
    renderHarnessPills();
  } else if (!res.ok) {
    showBanner(
      "error",
      "B3IQ Gateway Unreachable",
      res.data.hint ? `${res.data.error} ${res.data.hint}` : res.data.error || "Could not load /v1/agents/harnesses.",
    );
  }
}

function renderHarnessPills() {
  els.harnessPills.innerHTML = "";
  for (const h of state.harnesses) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `harness-pill${state.harness === h.kind ? " active" : ""}`;
    btn.dataset.harness = h.kind;
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(state.harness === h.kind));
    btn.title = `${h.name} v${h.default_version}${h.agent_provisioned ? ` (rev ${h.agent_revision})` : " (will provision on first run)"}`;

    const dot = document.createElement("span");
    dot.className = `dot ${h.available ? "dot-ok" : "dot-warn"}`;
    dot.setAttribute("aria-hidden", "true");

    const name = document.createElement("span");
    name.className = "harness-name";
    name.textContent = h.kind;

    const meta = document.createElement("span");
    meta.className = "harness-meta";
    meta.textContent = h.agent_provisioned
      ? `r${h.agent_revision}`
      : h.auth_node
        ? "node"
        : "key";

    btn.append(dot, name, meta);
    btn.addEventListener("click", () => {
      state.harness = h.kind;
      renderHarnessPills();
    });
    els.harnessPills.append(btn);
  }
}

// History sidebar
async function loadReviews(selectId) {
  const res = await apiFetch("./api/reviews?limit=50");
  if (!res.ok) return;
  state.reviews = res.data.reviews || [];
  els.historyCount.textContent = String(state.reviews.length);
  renderHistoryList();

  if (selectId) {
    await selectReview(selectId);
  } else if (!state.activeReview && state.reviews.length > 0) {
    const latestCompleted = state.reviews.find((r) => r.status === "completed") || state.reviews[0];
    await selectReview(latestCompleted.id);
  }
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
    empty.textContent = filter ? "No matching reviews." : "No reviews persisted yet. Launch a PR review to start.";
    els.historyList.append(empty);
    return;
  }

  for (const r of filtered) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `history-item${state.activeReview?.id === r.id ? " active" : ""}`;
    btn.setAttribute("role", "listitem");

    const top = document.createElement("div");
    top.className = "history-item-top";

    const repo = document.createElement("span");
    repo.className = "history-repo";
    repo.textContent = `${r.repo_slug}#${r.pr_number}`;

    const dot = document.createElement("span");
    dot.className = `dot ${statusDotClass(r)}`;
    dot.title = r.verdict || r.status;

    top.append(repo, dot);

    const title = document.createElement("div");
    title.className = "history-title";
    title.textContent = r.pr_title || `PR #${r.pr_number}`;

    const meta = document.createElement("div");
    meta.className = "history-meta";

    const leftMeta = document.createElement("span");
    leftMeta.textContent = `${r.harness_kind} · ${r.mode}`;

    const rightMeta = document.createElement("span");
    rightMeta.className = "tabular";
    const count = Array.isArray(r.findings) ? r.findings.length : 0;
    rightMeta.textContent = r.status === "completed" ? `${count}f` : r.status;

    meta.append(leftMeta, rightMeta);
    btn.append(top, title, meta);
    btn.addEventListener("click", () => {
      els.sidebar.classList.remove("open");
      void selectReview(r.id);
    });
    els.historyList.append(btn);
  }
}

function statusDotClass(review) {
  if (review.status === "running" || review.status === "queued") return "dot-blue dot-pulse";
  if (review.status === "failed") return "dot-crit";
  if (review.verdict === "request_changes") return "dot-crit";
  if (review.verdict === "comment") return "dot-warn";
  if (review.verdict === "approve") return "dot-ok";
  return "";
}

function closeEventStream() {
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

async function selectReview(id) {
  closeEventStream();
  const res = await apiFetch(`./api/reviews/${encodeURIComponent(id)}`);
  if (!res.ok || !res.data.review) return;

  state.activeReview = res.data.review;
  state.activeEvents = res.data.review.events || [];
  state.severityFilter = "all";
  renderHistoryList();
  renderActiveReview();

  if (state.activeReview.status === "queued" || state.activeReview.status === "running") {
    openReviewStream(state.activeReview.id);
  }
}

function openReviewStream(reviewId) {
  closeEventStream();
  const lastSeq = state.activeEvents.length > 0 ? state.activeEvents[state.activeEvents.length - 1].seq : 0;
  const es = new EventSource(`./api/reviews/${encodeURIComponent(reviewId)}/stream?after_seq=${lastSeq}`);
  state.eventSource = es;
  let settled = false;

  const finalize = (finalReview) => {
    if (settled) return;
    settled = true;
    if (finalReview) {
      state.activeReview = finalReview;
      if (Array.isArray(finalReview.events) && finalReview.events.length >= state.activeEvents.length) {
        state.activeEvents = finalReview.events;
      }
      upsertHistoryItem(finalReview);
      renderActiveReview();
    }
    closeEventStream();
  };

  es.addEventListener("harness", (ev) => {
    try {
      const record = JSON.parse(ev.data);
      if (!state.activeEvents.some((e) => e.seq === record.seq)) {
        state.activeEvents.push(record);
        appendEventRow(record);
        updateLiveMetersFromEvent(record);
      }
    } catch {}
  });

  es.addEventListener("review.updated", (ev) => {
    try {
      const updated = JSON.parse(ev.data);
      state.activeReview = updated;
      upsertHistoryItem(updated);
      renderReportHeaderAndMeta();
    } catch {}
  });

  const handleTerminal = (ev) => {
    try {
      finalize(JSON.parse(ev.data));
    } catch {
      finalize(null);
    }
  };

  es.addEventListener("review.completed", handleTerminal);
  es.addEventListener("review.failed", handleTerminal);
  es.onerror = () => {
    if (state.activeReview && (state.activeReview.status === "completed" || state.activeReview.status === "failed")) {
      closeEventStream();
    }
  };

  // Lightweight polling fallback guarantees live console updates even behind SSE-buffering proxies.
  state.pollTimer = setInterval(async () => {
    if (settled) {
      closeEventStream();
      return;
    }
    try {
      const res = await apiFetch(`./api/reviews/${encodeURIComponent(reviewId)}`);
      const latest = res.ok ? res.data?.review : null;
      if (!latest) return;
      if (Array.isArray(latest.events)) {
        for (const ev of latest.events) {
          if (!state.activeEvents.some((e) => e.seq === ev.seq)) {
            state.activeEvents.push(ev);
            appendEventRow(ev);
          }
        }
      }
      if (latest.status === "completed" || latest.status === "failed" || latest.status === "canceled") {
        finalize(latest);
      } else {
        state.activeReview = latest;
        upsertHistoryItem(latest);
        renderReportHeaderAndMeta();
        renderTelemetry(latest);
      }
    } catch {
      // Ignore transient poll errors while harness turn is active
    }
  }, 750);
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

  renderReportHeaderAndMeta();
  renderTelemetry(r);
  renderEventStream(state.activeEvents);
  renderTraceWaterfall(r);
  renderReplayBar(r);
  renderReportContent(r);
}

function renderReportHeaderAndMeta() {
  const r = state.activeReview;
  if (!r) return;

  // Stream pill
  els.streamStatusPill.textContent = r.status;
  els.streamStatusPill.className = `pill ${
    r.status === "completed"
      ? "pill-ok"
      : r.status === "failed"
        ? "pill-crit"
        : r.status === "running" || r.status === "queued"
          ? "pill-blue"
          : ""
  }`;

  // Verdict pill
  if (r.verdict) {
    const labelMap = {
      approve: "Approve",
      comment: "Comment",
      request_changes: "Request Changes",
    };
    els.verdictPill.textContent = labelMap[r.verdict] || r.verdict;
    els.verdictPill.className = `pill ${
      r.verdict === "approve" ? "pill-ok" : r.verdict === "request_changes" ? "pill-crit" : "pill-warn"
    }`;
  } else if (r.status === "failed") {
    els.verdictPill.textContent = "Failed";
    els.verdictPill.className = "pill pill-crit";
  } else {
    els.verdictPill.textContent = r.status;
    els.verdictPill.className = "pill pill-blue";
  }

  // PR meta strip
  els.prMetaStrip.hidden = false;
  els.prTitleLink.href = r.pr_url;
  els.prTitleLink.textContent = `${r.repo_slug}#${r.pr_number} · ${r.pr_title || "Loading PR..."}`;
  els.prDiffstat.textContent = `+${r.additions} / -${r.deletions} (${r.changed_files} files)`;
  const branchText = r.pr_head_ref ? `${r.pr_head_ref} → ${r.pr_base_ref || "main"}` : `harness ${r.harness_kind}`;
  els.prBranchMeta.textContent = r.pr_author ? `@${r.pr_author} · ${branchText}` : branchText;
  els.prSessionMeta.textContent = r.session_id ? `session ${r.session_id}` : `agent ${r.agent_name}`;

  // Action buttons
  els.publishReplayBtn.disabled = !r.session_id || r.status === "running" || r.status === "queued";
  els.publishReplayBtn.textContent = r.replay_url ? "Republish Replay" : "Publish Replay";
  els.exportMdBtn.href = `./api/reviews/${encodeURIComponent(r.id)}/export.md`;
  els.exportMdBtn.classList.remove("disabled-link");
  els.exportMdBtn.setAttribute("aria-disabled", "false");
  els.exportJsonBtn.disabled = false;
}

function renderTelemetry(r) {
  const usage = r.usage || {};
  const timing = r.timing || {};
  els.metricInstance.textContent = r.instance_key || "—";
  els.metricWake.textContent = r.woke_from || (r.status === "running" ? "waking" : "—");
  const ms = timing.wall_ms ?? timing.harness_ms ?? null;
  els.metricLatency.textContent = ms !== null ? `${(ms / 1000).toFixed(2)}s` : "—";
  els.metricCalls.textContent = `${usage.tool_calls || 0} / ${usage.model_calls || 0}`;
  els.metricTokens.textContent = `${(usage.input_tokens || 0).toLocaleString()} / ${(usage.output_tokens || 0).toLocaleString()}`;
  els.metricCost.textContent = `$${Number(usage.cost_usd || 0).toFixed(4)}`;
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

function renderEventStream(events) {
  els.eventStream.innerHTML = "";
  if (!events || events.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-hint";
    empty.textContent = "Waiting for harness events...";
    els.eventStream.append(empty);
    return;
  }
  for (const ev of events) {
    appendEventRow(ev, false);
  }
  els.eventStream.scrollTop = els.eventStream.scrollHeight;
}

function appendEventRow(ev, autoScroll = true) {
  const placeholder = els.eventStream.querySelector(".empty-state, .empty-hint");
  if (placeholder) placeholder.remove();

  const row = document.createElement("div");
  row.className = "ev-row";

  const head = document.createElement("div");
  head.className = "ev-head";

  const left = document.createElement("div");
  left.className = "ev-head-left";

  const badge = document.createElement("span");
  const isTool = ev.type.includes("tool");
  const isModel = ev.type.includes("model");
  const isErr = ev.type.includes("error") || ev.type.includes("failed");
  badge.className = `ev-type${isTool ? " ev-type-tool" : isModel ? " ev-type-model" : isErr ? " ev-type-error" : ""}`;
  badge.textContent = ev.type;

  const summary = document.createElement("span");
  summary.className = "ev-summary";
  summary.textContent = ev.summary || ev.type;
  summary.title = ev.summary || "";

  left.append(badge, summary);

  const time = document.createElement("span");
  time.className = "ev-time tabular";
  time.textContent = ev.duration_ms ? `${Math.round(ev.duration_ms)}ms` : formatClock(ev.ts);

  head.append(left, time);
  row.append(head);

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
    row.append(details);
  }

  els.eventStream.append(row);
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
    return;
  }

  els.traceIdLabel.textContent = `trace ${r.trace.trace_id}`;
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
    const widthPct = Math.max(2, Math.min(100 - leftPct, ((span.duration_ms || 1) / totalMs) * 100));
    bar.className = `span-bar ${span.status === "error" ? "kind-error" : span.kind === "tool" ? "kind-tool" : "kind-model"}`;
    bar.style.left = `${leftPct}%`;
    bar.style.width = `${widthPct}%`;
    track.append(bar);

    const dur = document.createElement("span");
    dur.className = "span-dur tabular";
    dur.textContent = `${Math.round(span.duration_ms || 0)}ms`;

    row.append(name, track, dur);
    els.traceWaterfall.append(row);
  }
}

function renderReplayBar(r) {
  if (!r.replay_url) {
    els.replayBar.hidden = true;
    return;
  }
  els.replayBar.hidden = false;
  els.replayLink.href = r.replay_url;
  els.replayLink.textContent = r.replay_url;
  els.replayUrlRaw.value = r.replay_url;
  els.replayEmbedRaw.value =
    r.replay_embed_html || `<iframe src="${r.replay_url}?embed=1" width="720" height="460" frameborder="0"></iframe>`;
}

function renderReportContent(r) {
  els.reportEmpty.hidden = true;

  if (r.status === "failed") {
    els.summarySection.hidden = false;
    els.summaryText.textContent = r.error_message || "Harness execution failed.";
    els.testsRunList.hidden = true;
    els.findingsSection.hidden = true;
    els.patchSection.hidden = true;
    return;
  }

  // Summary
  els.summarySection.hidden = false;
  els.summaryText.textContent =
    r.summary || (r.status === "running" || r.status === "queued" ? "Harness is inspecting the pull request..." : "Completed.");

  if (Array.isArray(r.tests_run) && r.tests_run.length > 0) {
    els.testsRunList.hidden = false;
    els.testsRunList.innerHTML = "";
    for (const cmd of r.tests_run) {
      const chip = document.createElement("span");
      chip.className = "test-chip";
      chip.textContent = `$ ${cmd}`;
      els.testsRunList.append(chip);
    }
  } else {
    els.testsRunList.hidden = true;
  }

  // Findings
  const findings = Array.isArray(r.findings) ? r.findings : [];
  els.findingsSection.hidden = false;
  const critCount = findings.filter((f) => f.severity === "critical").length;
  const warnCount = findings.filter((f) => f.severity === "warning").length;
  const nitCount = findings.filter((f) => f.severity === "nit").length;
  els.countAll.textContent = String(findings.length);
  els.countCritical.textContent = String(critCount);
  els.countWarning.textContent = String(warnCount);
  els.countNit.textContent = String(nitCount);
  renderFilteredFindings(findings);

  // Unified Patch Diff
  if (r.patch_diff && r.patch_diff.trim()) {
    els.patchSection.hidden = false;
    els.patchRawCode.textContent = r.patch_diff;
    renderDiffViewer(r.patch_diff);
  } else {
    els.patchSection.hidden = true;
  }
}

function renderFilteredFindings(findings) {
  const visible =
    state.severityFilter === "all"
      ? findings
      : findings.filter((f) => f.severity === state.severityFilter);

  els.findingsList.innerHTML = "";
  if (visible.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-hint";
    empty.textContent =
      state.activeReview?.status === "completed"
        ? state.severityFilter === "all"
          ? "No defects flagged in this pull request."
          : `No ${state.severityFilter} findings.`
        : "Findings will appear once the harness finishes analysis.";
    els.findingsList.append(empty);
    return;
  }

  for (const f of visible) {
    const row = document.createElement("article");
    row.className = "finding-row";

    const head = document.createElement("div");
    head.className = "finding-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "finding-title-wrap";

    const sev = document.createElement("span");
    sev.className = `sev-badge ${f.severity}`;
    sev.textContent = f.severity;

    const title = document.createElement("span");
    title.className = "finding-title";
    title.textContent = f.title;

    titleWrap.append(sev, title);

    const loc = document.createElement("span");
    loc.className = "finding-loc";
    loc.textContent = f.line ? `${f.file}:${f.line}` : f.file;

    head.append(titleWrap, loc);

    const exp = document.createElement("p");
    exp.className = "finding-explanation";
    exp.textContent = f.explanation;

    row.append(head, exp);

    if (f.suggestion) {
      const sug = document.createElement("p");
      sug.className = "finding-suggestion";
      sug.textContent = `Fix: ${f.suggestion}`;
      row.append(sug);
    }

    els.findingsList.append(row);
  }
}

function renderDiffViewer(diffText) {
  els.patchViewer.innerHTML = "";
  const lines = diffText.replace(/\r\n/g, "\n").split("\n");
  let lineNo = 0;

  for (const line of lines) {
    lineNo += 1;
    const row = document.createElement("div");
    let cls = "diff-line";
    if (line.startsWith("diff --git") || line.startsWith("--- ") || line.startsWith("+++ ")) {
      cls += " diff-file";
    } else if (line.startsWith("@@")) {
      cls += " diff-hunk";
    } else if (line.startsWith("+")) {
      cls += " diff-add";
    } else if (line.startsWith("-")) {
      cls += " diff-del";
    }
    row.className = cls;

    const gutter = document.createElement("span");
    gutter.className = "diff-gutter tabular";
    gutter.textContent = String(lineNo);

    const code = document.createElement("span");
    code.textContent = line || " ";

    row.append(gutter, code);
    els.patchViewer.append(row);
  }
}

function formatClock(iso) {
  try {
    const d = new Date(iso);
    return d.toTimeString().slice(0, 8);
  } catch {
    return "";
  }
}

// Wire controls
function initInteractions() {
  els.bannerClose.addEventListener("click", hideBanner);

  els.sidebarToggle.addEventListener("click", () => {
    const open = els.sidebar.classList.toggle("open");
    els.sidebarToggle.setAttribute("aria-expanded", String(open));
  });

  els.historyFilter.addEventListener("input", renderHistoryList);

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
      document.querySelectorAll(".sev-tab").forEach((b) => {
        const active = b.dataset.sev === state.severityFilter;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      if (state.activeReview) {
        renderFilteredFindings(state.activeReview.findings || []);
      }
    });
  });

  // Trace drawer toggle
  els.toggleTraceBtn.addEventListener("click", () => {
    state.traceOpen = !state.traceOpen;
    els.traceDrawer.hidden = !state.traceOpen;
  });

  // Provision Harness button
  els.ensureBtn.addEventListener("click", async () => {
    hideBanner();
    els.ensureBtn.disabled = true;
    els.ensureBtn.textContent = "Provisioning...";
    const res = await apiFetch("./api/harnesses/ensure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ harness_kind: state.harness }),
    });
    els.ensureBtn.disabled = false;
    els.ensureBtn.textContent = "Provision Harness";
    if (res.ok) {
      showBanner(
        "ok",
        "Harness Ready",
        `${res.data.agent.name} (${state.harness}) ${res.data.action} at revision ${res.data.agent.revision}.`,
      );
      await refreshHarnesses();
    } else {
      showBanner("error", "Provisioning Failed", res.data.error || "Unable to provision harness agent.");
    }
  });

  // Launch Review Form
  els.reviewForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    hideBanner();
    const prUrl = els.prUrlInput.value.trim();
    if (!prUrl) {
      showBanner("error", "PR URL Required", "Paste a GitHub PR URL like https://github.com/owner/repo/pull/123.");
      els.prUrlInput.focus();
      return;
    }

    els.launchBtn.disabled = true;
    els.launchBtnLabel.textContent = "Starting...";
    const res = await apiFetch("./api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pr_url: prUrl,
        harness_kind: state.harness,
        mode: state.mode,
        focus: els.focusInput.value.trim(),
      }),
    });
    els.launchBtn.disabled = false;
    els.launchBtnLabel.textContent = "Run Harness";

    if (!res.ok) {
      showBanner("error", "Could Not Start Review", res.data.error || "Check the pull request URL.");
      return;
    }

    const review = res.data.review;
    state.activeReview = review;
    state.activeEvents = [];
    state.severityFilter = "all";
    upsertHistoryItem(review);
    renderActiveReview();
    openReviewStream(review.id);
  });

  // Publish Shareable Replay
  els.publishReplayBtn.addEventListener("click", async () => {
    if (!state.activeReview) return;
    hideBanner();
    els.publishReplayBtn.disabled = true;
    els.publishReplayBtn.textContent = "Publishing...";
    const res = await apiFetch(`./api/reviews/${encodeURIComponent(state.activeReview.id)}/replay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    els.publishReplayBtn.disabled = false;

    if (!res.ok) {
      els.publishReplayBtn.textContent = "Publish Replay";
      showBanner("error", "Replay Publish Failed", res.data.error || "Unable to publish B3IQ Turn Replay.");
      return;
    }

    state.activeReview = res.data.review;
    upsertHistoryItem(res.data.review);
    renderReportHeaderAndMeta();
    renderReplayBar(res.data.review);
    showBanner("ok", "Replay Published", `Shareable replay URL is live at ${res.data.replay.url}`);
  });

  // JSON export
  els.exportJsonBtn.addEventListener("click", () => {
    if (!state.activeReview) return;
    const blob = new Blob([JSON.stringify(state.activeReview, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.activeReview.repo_name}-pr-${state.activeReview.pr_number}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  // Keyboard shortcuts (`/` or Cmd/Ctrl+K focuses PR input, Escape closes sidebar)
  document.addEventListener("keydown", (ev) => {
    const tag = document.activeElement?.tagName;
    if ((ev.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") || ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k")) {
      ev.preventDefault();
      els.prUrlInput.focus();
      els.prUrlInput.select();
    } else if (ev.key === "Escape") {
      els.sidebar.classList.remove("open");
    }
  });
}

// Boot
initThemeToggle();
initCopyButtons();
initInteractions();
void loadSystemInfo();
void loadReviews();
