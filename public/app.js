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
    return { ok: res.ok, status: res.status, data: json };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, data: { error: `Network error: ${msg}`, code: "network_error" } };
  }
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
  const health = await apiFetch("./healthz");
  if (health.ok) {
    const mode = health.data.mode || "live";
    els.modeText.textContent = mode === "demo" ? "Demo" : "Ready";
    els.modeStatus.dataset.tone = mode === "demo" ? "warning" : "live";
    if (health.data.default_harness) {
      state.harness = health.data.default_harness;
      syncHarnessSelect();
    }
  } else {
    els.modeText.textContent = "Offline";
    els.modeStatus.dataset.tone = "error";
  }

  await refreshHarnesses();
}

function syncHarnessSelect() {
  if (!els.harnessSelect) return;
  const hasOption = [...els.harnessSelect.options].some((o) => o.value === state.harness);
  if (hasOption) {
    els.harnessSelect.value = state.harness;
  }
}

async function refreshHarnesses() {
  const res = await apiFetch("./api/harnesses");
  if (res.ok && Array.isArray(res.data.harnesses) && res.data.harnesses.length > 0) {
    state.harnesses = res.data.harnesses;
    renderHarnessSelect();
    if (res.data.harnesses_enabled === false) {
      showBanner(
        "info",
        "Direct inference mode",
        res.data.notice || "Managed agent harnesses disabled for this org — falling back to direct inference",
      );
    }
  } else if (!res.ok) {
    const isDisabled = res.status === 403 || res.status === 404 || res.data.code === "harnesses_disabled";
    showBanner(
      isDisabled ? "info" : "error",
      isDisabled ? "Direct inference mode" : "Harness gateway unreachable",
      isDisabled
        ? "Managed agent harnesses disabled for this org — falling back to direct inference."
        : res.data.hint
          ? `${res.data.error} ${res.data.hint}`
          : res.data.error || "Could not load harness catalog.",
    );
  }
}

function renderHarnessSelect() {
  if (!els.harnessSelect) return;
  els.harnessSelect.replaceChildren();
  for (const h of state.harnesses) {
    const opt = document.createElement("option");
    opt.value = h.kind;
    opt.textContent = h.kind;
    opt.title = `${h.name} v${h.default_version}${h.agent_provisioned ? ` · rev ${h.agent_revision}` : " · provisions on first run"}`;
    if (state.harness === h.kind) opt.selected = true;
    els.harnessSelect.append(opt);
  }
  syncHarnessSelect();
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
    empty.textContent = filter ? "No matching reviews." : "No reviews persisted yet. Launch a PR review to start.";
    els.historyList.append(empty);
    return;
  }

  for (const r of filtered) {
    const isActive = state.activeReview?.id === r.id;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `history-item${isActive ? " active" : ""}`;
    btn.setAttribute("role", "listitem");
    if (isActive) btn.setAttribute("aria-current", "true");

    const top = document.createElement("div");
    top.className = "history-item-top";

    const repo = document.createElement("span");
    repo.className = "history-repo";
    repo.textContent = `${r.repo_slug}#${r.pr_number}`;

    const iconMeta = reviewIconMeta(r);
    const iconWrap = document.createElement("span");
    iconWrap.className = `history-status-icon tone-${iconMeta.tone}`;
    iconWrap.title = reviewOutcomeLabel(r);
    iconWrap.appendChild(makeSvgIcon(iconMeta.icon, 12, iconMeta.spin ? "icon-spin" : ""));

    top.append(repo, iconWrap);

    const title = document.createElement("div");
    title.className = "history-title";
    title.textContent = r.pr_title || `PR #${r.pr_number}`;

    const meta = document.createElement("div");
    meta.className = "history-meta";

    const leftMeta = document.createElement("span");
    leftMeta.textContent = `${r.harness_kind} · ${r.mode === "fix" ? "Fix" : "Review"}`;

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
  closeExportMenu();
  const res = await apiFetch(`./api/reviews/${encodeURIComponent(id)}`);
  if (!res.ok || !res.data.review) return;

  state.activeReview = res.data.review;
  state.activeEvents = res.data.review.events || [];
  state.severityFilter = "all";
  state.setupExpanded = false;
  syncSeverityTabSelection();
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
        renderEventStream(state.activeEvents, true);
        updateLiveMetersFromEvent(record);
      }
    } catch {}
  });

  es.addEventListener("review.updated", (ev) => {
    try {
      const updated = mergeLiveMeters(state.activeReview, JSON.parse(ev.data));
      state.activeReview = updated;
      upsertHistoryItem(updated);
      renderReportHeaderAndMeta();
      renderTelemetry(updated);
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
      let added = false;
      if (Array.isArray(latest.events)) {
        for (const ev of latest.events) {
          if (!state.activeEvents.some((e) => e.seq === ev.seq)) {
            state.activeEvents.push(ev);
            added = true;
          }
        }
      }
      if (latest.status === "completed" || latest.status === "failed" || latest.status === "canceled") {
        finalize(latest);
      } else {
        const merged = mergeLiveMeters(state.activeReview, latest);
        state.activeReview = merged;
        upsertHistoryItem(merged);
        renderReportHeaderAndMeta();
        renderTelemetry(merged);
        if (added) renderEventStream(state.activeEvents, true);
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
  renderEventStream(state.activeEvents, false);
  renderTraceWaterfall(r);
  renderReportContent(r);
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
  if (r.verdict) {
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
  if (!Number.isFinite(num) || num <= 0) return "Included";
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
  els.metaInstance.textContent = r.instance_key || "—";
  els.metaTokens.textContent = formatCompactTokens(totalTok);
  els.metaCost.textContent = formatCost(usage.cost_usd);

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
  typeSpan.className = `wf-type${isModel ? " is-model" : isTool ? " is-tool" : isErr ? " is-error" : ""}`;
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
    bar.className = `wf-bar${isModel ? " is-model" : isErr ? " is-error" : ""}`;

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
  dur.className = `wf-dur tabular-nums${durMs >= 500 ? " is-prominent" : ""}`;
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
  els.eventStream.innerHTML = "";
  if (!events || events.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-hint";
    empty.textContent = "Waiting for harness events…";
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
    bar.className = `span-bar ${span.status === "error" ? "kind-error" : span.kind === "tool" ? "kind-tool" : "kind-model"}`;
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

function renderReportContent(r) {
  els.reportEmpty.hidden = true;

  if (r.status === "failed") {
    els.summarySection.hidden = false;
    if (els.summaryHeading) els.summaryHeading.textContent = "Review failed";
    const errPrefix = r.error_code ? `[${r.error_code}] ` : "";
    els.summaryText.className = "summary-text banner";
    els.summaryText.textContent = `${errPrefix}${r.error_message || "Harness execution failed."}`;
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
  renderFilteredFindings(findings);

  // Unified Diff / Patch — accurate heading for review vs fix mode
  if (r.patch_diff && r.patch_diff.trim()) {
    els.patchSection.hidden = false;
    const isProposedPatch = r.mode === "fix";
    els.patchHeading.textContent = isProposedPatch ? "Proposed unified patch" : "Reviewed PR diff";
    els.copyPatchLabel.textContent = isProposedPatch ? "Copy patch" : "Copy diff";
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
    if (state.activeReview?.status === "completed" && state.severityFilter === "all") {
      const clean = document.createElement("div");
      clean.className = "findings-clean-row";
      clean.appendChild(makeSvgIcon("check", 14));
      const msg = document.createElement("span");
      msg.textContent = "No defects flagged in this pull request";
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

    const head = document.createElement("div");
    head.className = "finding-head";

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

    const exp = document.createElement("p");
    exp.className = "finding-explanation";
    exp.textContent = f.explanation;

    row.append(head, exp);

    if (f.suggestion) {
      const sug = document.createElement("p");
      sug.className = "finding-suggestion";
      sug.textContent = `Suggested fix: ${f.suggestion}`;
      row.append(sug);
    }

    ul.append(row);
  }

  els.findingsList.append(ul);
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
    gutter.className = "diff-gutter tabular-nums";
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

function syncSeverityTabSelection() {
  document.querySelectorAll(".sev-tab").forEach((b) => {
    const active = b.dataset.sev === state.severityFilter;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", String(active));
  });
}

// Wire controls
function initInteractions() {
  els.bannerClose.addEventListener("click", hideBanner);

  els.sidebarToggle.addEventListener("click", () => {
    const open = els.sidebar.classList.toggle("open");
    els.sidebarToggle.setAttribute("aria-expanded", String(open));
  });

  els.historyFilter.addEventListener("input", renderHistoryList);

  // Harness select
  els.harnessSelect.addEventListener("change", () => {
    state.harness = els.harnessSelect.value || "opencode";
  });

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
    els.ensureLabel.textContent = "Provisioning…";
    try {
      const res = await apiFetch("./api/harnesses/ensure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ harness_kind: state.harness }),
      });
      if (res.ok) {
        showBanner(
          "ok",
          "Harness ready",
          `${res.data.agent.name} (${state.harness}) ${res.data.action} at revision ${res.data.agent.revision}.`,
        );
        await refreshHarnesses();
      } else {
        const isDisabled = res.status === 403 || res.status === 404 || res.data.code === "harnesses_disabled";
        showBanner(
          isDisabled ? "info" : "error",
          isDisabled ? "Direct inference mode" : "Provisioning failed",
          res.data.error || "Unable to provision harness agent.",
        );
      }
    } finally {
      els.ensureBtn.disabled = false;
      els.ensureLabel.textContent = "Provision";
    }
  });

  // Launch Review Form
  els.reviewForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    hideBanner();
    const prUrl = els.prUrlInput.value.trim();
    if (!prUrl) {
      showBanner("error", "PR URL required", "Paste a GitHub PR URL like https://github.com/owner/repo/pull/123.");
      els.prUrlInput.focus();
      return;
    }

    els.launchBtn.disabled = true;
    els.launchBtnLabel.textContent = "Starting…";
    let res;
    try {
      res = await apiFetch("./api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pr_url: prUrl,
          harness_kind: state.harness,
          mode: state.mode,
          focus: els.focusInput.value.trim(),
        }),
      });
    } finally {
      els.launchBtn.disabled = false;
      els.launchBtnLabel.textContent = "Run";
    }

    if (!res.ok) {
      showBanner("error", "Could not start review", res.data.error || "Check the pull request URL.");
      return;
    }

    const review = res.data.review;
    state.activeReview = review;
    state.activeEvents = [];
    state.severityFilter = "all";
    state.setupExpanded = false;
    syncSeverityTabSelection();
    upsertHistoryItem(review);
    renderActiveReview();
    openReviewStream(review.id);
  });

  // Publish Shareable Replay
  els.publishReplayBtn.addEventListener("click", async () => {
    if (!state.activeReview) return;
    hideBanner();
    els.publishReplayBtn.disabled = true;
    els.publishReplayLabel.textContent = "Publishing…";
    try {
      const res = await apiFetch(`./api/reviews/${encodeURIComponent(state.activeReview.id)}/replay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      if (!res.ok) {
        showBanner("error", "Replay publish failed", res.data.error || "Unable to publish B3IQ Turn Replay.");
        return;
      }

      state.activeReview = res.data.review;
      upsertHistoryItem(res.data.review);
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
    a.download = `${state.activeReview.repo_name}-pr-${state.activeReview.pr_number}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  // Keyboard shortcuts (`/` or Cmd/Ctrl+K focuses PR input, Escape closes sidebar/menus)
  document.addEventListener("keydown", (ev) => {
    const tag = document.activeElement?.tagName;
    if ((ev.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") || ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k")) {
      ev.preventDefault();
      els.prUrlInput.focus();
      els.prUrlInput.select();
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
