let latestPayload = null;
let latestHistory = [];

const ui = {
  // System & pipeline
  apiStatusChip: document.getElementById("apiStatusChip"),
  apiStatusText: document.getElementById("apiStatusText"),
  pipelineStatusChip: document.getElementById("pipelineStatusChip"),
  runAnalysisBtn: document.getElementById("runAnalysisBtn"),

  // Input
  urlInput: document.getElementById("urlInput"),
  recentSelect: document.getElementById("recentSelect"),

  // Errors & feedback
  errorBanner: document.getElementById("errorBanner"),
  errorBannerText: document.getElementById("errorBannerText"),
  loadingOverlay: document.getElementById("loadingOverlay"),
  toast: document.getElementById("toast"),

  // KPI
  kpiCurrentPrice: document.getElementById("kpiCurrentPrice"),
  kpiPriceChangePct: document.getElementById("kpiPriceChangePct"),
  trendArrow: document.getElementById("trendArrow"),
  trendText: document.getElementById("trendText"),
  kpiTimelinePoints: document.getElementById("kpiTimelinePoints"),
  confidencePill: document.getElementById("confidencePill"),

  // Insights
  insightsSummary: document.getElementById("insightsSummary"),
  recommendationsText: document.getElementById("recommendationsText"),
  alertsBadges: document.getElementById("alertsBadges"),
  alertsDetailText: document.getElementById("alertsDetailText"),

  // Chart meta
  chartRange: document.getElementById("chartRange"),
  chartPoints: document.getElementById("chartPoints"),
  lastUpdatedText: document.getElementById("lastUpdatedText"),
  dataSourceText: document.getElementById("dataSourceText"),

  // Chart rendering
  gridLines: document.getElementById("gridLines"),
  axisLabels: document.getElementById("axisLabels"),
  linePath: document.getElementById("linePath"),
  areaPath: document.getElementById("areaPath"),
  maLinePath: document.getElementById("maLinePath"),
  dots: document.getElementById("dots"),

  // Table
  snapshotsTbody: document.getElementById("snapshotsTbody"),
  chartPanelWrap: document.getElementById("chartPanelWrap"),
  snapshotsTableWrap: document.getElementById("snapshotsTableWrap"),
};

(function initTheme() {
  const stored = localStorage.getItem("marketpulse_theme") || "dark";
  document.documentElement.setAttribute("data-theme", stored === "light" ? "light" : "dark");
})();

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme");
  const next = current === "light" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("marketpulse_theme", next);
}

function showToast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add("show");
  setTimeout(() => ui.toast.classList.remove("show"), 2200);
}

function updateApiStatus(isHealthy) {
  if (!ui.apiStatusChip || !ui.apiStatusText) return;
  ui.apiStatusText.textContent = isHealthy ? "LIVE" : "OFFLINE";

  const dot = ui.apiStatusChip.querySelector(".status-dot");
  if (dot) {
    dot.classList.toggle("status-dot--offline", !isHealthy);
    dot.classList.toggle("status-dot--active", isHealthy);
  }

  ui.apiStatusChip.style.borderColor = isHealthy ? "rgba(85, 240, 166, 0.45)" : "rgba(255, 106, 138, 0.45)";
  ui.apiStatusChip.style.background = isHealthy ? "rgba(32,191,107,0.12)" : "rgba(255,92,116,0.09)";
}

async function checkHealth() {
  try {
    const res = await fetch("/health");
    updateApiStatus(res.ok);
  } catch (_) {
    updateApiStatus(false);
  }
}

function setPipelineState(isActive) {
  if (ui.runAnalysisBtn) ui.runAnalysisBtn.disabled = isActive;
  if (ui.pipelineStatusChip) ui.pipelineStatusChip.classList.toggle("hidden", !isActive);
}

function setLoading(isLoading) {
  if (!ui.loadingOverlay) return;
  ui.loadingOverlay.classList.toggle("show", isLoading);
}

function showError(message) {
  if (!ui.errorBanner || !ui.errorBannerText) return;
  ui.errorBannerText.textContent = String(message || "Unknown error");
  ui.errorBanner.classList.remove("hidden");
}

function clearError() {
  if (!ui.errorBanner) return;
  ui.errorBanner.classList.add("hidden");
}

function normalizeText(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "-";
  return raw
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/^\s*[-*]\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function isValidUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch (_) {
    return false;
  }
}

function loadRecentUrls() {
  if (!ui.recentSelect) return;
  const options = JSON.parse(localStorage.getItem("marketpulse_recent_urls") || "[]");
  ui.recentSelect.innerHTML = `<option value="">Select…</option>`;
  options.forEach((url) => {
    const option = document.createElement("option");
    option.value = url;
    const label = String(url)
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, "")
      .slice(0, 44);
    option.textContent = label.length < url.length ? `${label}…` : label;
    ui.recentSelect.appendChild(option);
  });
}

function saveRecentUrl(url) {
  const existing = JSON.parse(localStorage.getItem("marketpulse_recent_urls") || "[]");
  const updated = [url, ...existing.filter((u) => u !== url)].slice(0, 6);
  localStorage.setItem("marketpulse_recent_urls", JSON.stringify(updated));
  loadRecentUrls();
}

function formatMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "-";
  return `$${n.toFixed(2)}`;
}

function formatSignedPct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "-";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

function drawChart(series) {
  ui.dots.innerHTML = "";
  if (ui.gridLines) ui.gridLines.innerHTML = "";
  if (ui.axisLabels) ui.axisLabels.innerHTML = "";
  if (ui.maLinePath) {
    ui.maLinePath.setAttribute("d", "");
    ui.maLinePath.classList.add("hidden");
  }
  ui.linePath.setAttribute("d", "");
  ui.areaPath.setAttribute("d", "");

  if (!series || series.length === 0) {
    document.getElementById("chartRange").textContent = "Range: -";
    document.getElementById("chartPoints").textContent = "Points: 0";
    return;
  }

  const prices = series.map((p) => p.price).filter((v) => Number.isFinite(v));
  if (prices.length === 0) {
    document.getElementById("chartRange").textContent = "Range: -";
    document.getElementById("chartPoints").textContent = "Points: 0";
    return;
  }

  const width = 800;
  const height = 230;
  const leftPad = 52;
  const rightPad = 20;
  const topPad = 18;
  const bottomPad = 24;
  const usableW = width - leftPad - rightPad;
  const usableH = height - topPad - bottomPad;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = Math.max(max - min, 1);
  const pad = span * 0.12;
  const yMin = min - pad;
  const yMax = max + pad;
  const ySpan = Math.max(yMax - yMin, 1);

  // Grid + axes labels
  if (ui.gridLines) {
    const ticks = 4; // 5 lines
    for (let i = 0; i <= ticks; i++) {
      const t = i / ticks; // 0..1 top->bottom
      const y = topPad + t * usableH;
      const value = yMax - t * ySpan;

      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", leftPad.toFixed(2));
      line.setAttribute("x2", (leftPad + usableW).toFixed(2));
      line.setAttribute("y1", y.toFixed(2));
      line.setAttribute("y2", y.toFixed(2));
      ui.gridLines.appendChild(line);

      if (ui.axisLabels) {
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", (leftPad - 10).toFixed(2));
        text.setAttribute("y", (y + 4).toFixed(2));
        text.setAttribute("text-anchor", "end");
        text.textContent = value.toFixed(2);
        ui.axisLabels.appendChild(text);
      }
    }
  }

  if (ui.axisLabels && series.length > 1) {
    const idxs = [0, Math.floor((series.length - 1) / 2), series.length - 1].filter(
      (v, i, arr) => arr.indexOf(v) === i
    );

    idxs.forEach((idx) => {
      const x = leftPad + (idx * usableW) / Math.max(series.length - 1, 1);
      const dt = new Date(series[idx].createdAt);
      const label = Number.isFinite(dt.getTime())
        ? dt.toLocaleDateString(undefined, { month: "short", day: "2-digit" })
        : "";

      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", x.toFixed(2));
      text.setAttribute("y", (height - 8).toFixed(2));
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("class", "x-tick");
      text.textContent = label;
      ui.axisLabels.appendChild(text);
    });
  }

  const points = series.map((s, idx) => {
    const x = leftPad + (idx * usableW) / Math.max(series.length - 1, 1);
    const y = topPad + (1 - (s.price - yMin) / ySpan) * usableH;
    return { x, y, price: s.price };
  });

  const lineD = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
  const areaD = `${lineD} L${points[points.length - 1].x.toFixed(2)} ${(height - bottomPad).toFixed(2)} L${points[0].x.toFixed(2)} ${(height - bottomPad).toFixed(2)} Z`;
  ui.linePath.setAttribute("d", lineD);
  ui.areaPath.setAttribute("d", areaD);

  points.forEach((point) => {
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    const isLatest = point === points[points.length - 1];
    circle.setAttribute("class", isLatest ? "dot dot-latest" : "dot");
    circle.setAttribute("cx", point.x.toFixed(2));
    circle.setAttribute("cy", point.y.toFixed(2));
    circle.setAttribute("r", isLatest ? "5" : "4");
    ui.dots.appendChild(circle);
  });

  // SMA (simple moving average) line for “stock chart feel”
  if (ui.maLinePath) {
    const windowSize = series.length >= 9 ? 5 : series.length >= 5 ? 3 : 0;
    if (windowSize > 0) {
      ui.maLinePath.classList.remove("hidden");
      let d = "";
      let started = false;
      for (let i = 0; i < series.length; i++) {
        if (i < windowSize - 1) continue;
        const slice = series.slice(i - windowSize + 1, i + 1).map((s) => s.price);
        const avg = slice.reduce((a, b) => a + b, 0) / slice.length;
        const x = leftPad + (i * usableW) / Math.max(series.length - 1, 1);
        const y = topPad + (1 - (avg - yMin) / ySpan) * usableH;
        d += `${started ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)} `;
        started = true;
      }
      ui.maLinePath.setAttribute("d", d.trim());
    } else {
      ui.maLinePath.setAttribute("d", "");
      ui.maLinePath.classList.add("hidden");
    }
  }

  // Re-trigger the line animation on updates
  ui.linePath.style.animation = "none";
  // eslint-disable-next-line no-unused-expressions
  ui.linePath.getBoundingClientRect();
  ui.linePath.style.animation = "";

  document.getElementById("chartRange").textContent = `Range: ${min.toFixed(2)} - ${max.toFixed(2)}`;
  document.getElementById("chartPoints").textContent = `Points: ${series.length}`;
}

function showResult(payload) {
  latestPayload = payload;

  // Confidence is based on how much history we already have for this URL.
  const timelinePoints = Number(payload.timeline_points || 0);
  const confidence = timelinePoints >= 6 ? "High" : timelinePoints >= 3 ? "Medium" : "Low";
  if (ui.confidencePill) ui.confidencePill.textContent = `Confidence: ${confidence}`;

  if (ui.insightsSummary) ui.insightsSummary.textContent = normalizeText(payload.insights);
  if (ui.recommendationsText) ui.recommendationsText.textContent = normalizeText(payload.recommendations);
  if (ui.alertsDetailText) ui.alertsDetailText.textContent = normalizeText(payload.alerts);

  if (ui.alertsBadges) ui.alertsBadges.innerHTML = "";
}

function deriveTrendLabel(prices) {
  // Mirrors backend classification logic (increasing/decreasing/stable/fluctuating)
  if (prices.length <= 1) return "insufficient";
  const first = prices[0];
  const latest = prices[prices.length - 1];
  const delta = latest - first;
  const allUp = prices.every((p, i) => i === prices.length - 1 || p <= prices[i + 1]);
  const allDown = prices.every((p, i) => i === prices.length - 1 || p >= prices[i + 1]);
  if (allUp) return "increasing";
  if (allDown) return "decreasing";
  const avg = prices.reduce((a, b) => a + b, 0) / Math.max(prices.length, 1);
  const avgChange = Math.abs(delta) / Math.max(avg, 1);
  return avgChange < 0.05 ? "stable" : "fluctuating";
}

function featureDiff(prevFeatures, nextFeatures) {
  const prevSet = new Set((prevFeatures || []).map(String));
  const nextSet = new Set((nextFeatures || []).map(String));
  let added = 0;
  let removed = 0;
  nextSet.forEach((f) => {
    if (!prevSet.has(f)) added += 1;
  });
  prevSet.forEach((f) => {
    if (!nextSet.has(f)) removed += 1;
  });
  return { added, removed };
}

function renderDerivedSignals(series) {
  const safeSeries = series || [];
  const timelinePoints = Array.isArray(latestHistory) ? latestHistory.length : safeSeries.length;

  // Default skeleton
  if (ui.kpiCurrentPrice) ui.kpiCurrentPrice.textContent = "-";
  if (ui.kpiPriceChangePct) {
    ui.kpiPriceChangePct.textContent = "-";
    ui.kpiPriceChangePct.classList.remove("pos", "neg", "neu");
    ui.kpiPriceChangePct.classList.add("neu");
  }
  if (ui.trendArrow) {
    ui.trendArrow.textContent = "—";
    ui.trendArrow.classList.remove("pos", "neg", "neu");
    ui.trendArrow.classList.add("neu");
  }
  if (ui.trendText) ui.trendText.textContent = "—";
  if (ui.kpiTimelinePoints) ui.kpiTimelinePoints.textContent = String(timelinePoints || 0);

  if (!safeSeries || safeSeries.length === 0) {
    if (ui.alertsBadges) ui.alertsBadges.innerHTML = "";
    return;
  }

  const prices = safeSeries.map((s) => s.price).filter((v) => Number.isFinite(v));
  const first = prices[0];
  const last = prices[prices.length - 1];

  if (ui.kpiCurrentPrice && Number.isFinite(last)) ui.kpiCurrentPrice.textContent = formatMoney(last);

  if (Number.isFinite(first) && Number.isFinite(last) && first !== 0) {
    const delta = last - first;
    const pctChange = (delta / first) * 100;

    if (ui.kpiPriceChangePct) {
      ui.kpiPriceChangePct.textContent = formatSignedPct(pctChange);
      ui.kpiPriceChangePct.classList.remove("pos", "neg", "neu");
      ui.kpiPriceChangePct.classList.add(pctChange > 0 ? "pos" : pctChange < 0 ? "neg" : "neu");
    }

    const trend = deriveTrendLabel(prices);
    const trendCapital = trend === "stable" ? "Stable" : trend.charAt(0).toUpperCase() + trend.slice(1);

    if (ui.trendArrow) {
      const arrow = trend === "increasing" ? "↑" : trend === "decreasing" ? "↓" : "→";
      ui.trendArrow.textContent = arrow;
      ui.trendArrow.classList.remove("pos", "neg", "neu");
      ui.trendArrow.classList.add(trend === "increasing" ? "pos" : trend === "decreasing" ? "neg" : "neu");
    }
    if (ui.trendText) ui.trendText.textContent = trendCapital;

    // Alert badges based on price movement rules
    if (ui.alertsBadges) {
      const badges = [];
      const majorDrop = pctChange <= -20;
      const stable = Math.abs(pctChange) < 5;

      const badgeIcon = (type) => {
        const fill = type === "neg" ? "#ff6a8a" : type === "pos" ? "#55f0a6" : "rgba(232,235,255,0.9)";
        return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M12 2l-2 7H3l6 4-2 7 5-4 5 4-2-7 6-4h-7l-2-7Z" stroke="${fill}" stroke-width="2" stroke-linejoin="round"/>
        </svg>`;
      };

      if (majorDrop) {
        badges.push(
          `<div class="alert-badge neg"><span class="badge-icon">${badgeIcon("neg")}</span>Price Drop Detected</div>`
        );
      }
      if (stable) {
        badges.push(
          `<div class="alert-badge neu"><span class="badge-icon">${badgeIcon("neu")}</span>Stable Pricing</div>`
        );
      }
      if (badges.length === 0) {
        badges.push(
          `<div class="alert-badge neu"><span class="badge-icon">${badgeIcon("neu")}</span>No Major Alert</div>`
        );
      }

      ui.alertsBadges.innerHTML = badges.join("");
    }

    if (ui.kpiTimelinePoints) ui.kpiTimelinePoints.textContent = String(timelinePoints);
  } else {
    if (ui.trendText) ui.trendText.textContent = "Insufficient history";
    if (ui.alertsBadges) ui.alertsBadges.innerHTML = "";
  }

  // Confidence (matches backend demo: based on timeline size)
  const confidence = timelinePoints >= 6 ? "High" : timelinePoints >= 3 ? "Medium" : "Low";
  if (ui.confidencePill) ui.confidencePill.textContent = `Confidence: ${confidence}`;
}

function renderTimeline() {
  const history = latestHistory || [];
  if (!ui.snapshotsTbody) return;

  if (history.length === 0) {
    ui.snapshotsTbody.innerHTML = `<tr><td colspan="3" class="table-empty">No snapshots yet.</td></tr>`;
    return;
  }

  const rows = history.map((item, idx) => {
    const prev = idx > 0 ? history[idx - 1] : null;
    const dt = new Date(item.created_at).toLocaleString();

    const price = item?.state?.price != null ? Number(item.state.price) : NaN;
    const priceText = Number.isFinite(price) ? price.toFixed(2) : "-";

    let deltaText = "-";
    let deltaClass = "";
    if (
      prev &&
      prev?.state?.price != null &&
      Number.isFinite(price) &&
      Number.isFinite(Number(prev.state.price))
    ) {
      const prevPrice = Number(prev.state.price);
      const d = price - prevPrice;
      const pct = prevPrice > 0 ? (d / prevPrice) * 100 : 0;
      const sign = d > 0 ? "+" : "";
      deltaText = `${sign}${d.toFixed(2)} (${formatSignedPct(pct)})`;
      deltaClass = d > 0 ? "delta-pos" : d < 0 ? "delta-neg" : "delta-neu";
    }

    const deltaCell = deltaClass
      ? `<span class="${deltaClass}">${escapeHtml(deltaText)}</span>`
      : escapeHtml(deltaText);

    return `<tr>
      <td>${escapeHtml(dt)}</td>
      <td class="num">${escapeHtml(priceText)}</td>
      <td class="num">${deltaCell}</td>
    </tr>`;
  });

  // Show newest snapshots first.
  ui.snapshotsTbody.innerHTML = rows.reverse().join("");
}

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

async function loadHistoryAndRenderChart(productUrl) {
  try {
    const response = await fetch(`/history?product_url=${encodeURIComponent(productUrl)}`);
    if (!response.ok) {
      latestHistory = [];
      if (ui.chartPanelWrap) ui.chartPanelWrap.classList.add("is-updating");
      if (ui.snapshotsTableWrap) ui.snapshotsTableWrap.classList.add("is-updating");
      drawChart([]);
      renderTimeline();
      renderDerivedSignals([]);
      showError("No history found for this product URL.");
      window.setTimeout(() => {
        if (ui.chartPanelWrap) ui.chartPanelWrap.classList.remove("is-updating");
        if (ui.snapshotsTableWrap) ui.snapshotsTableWrap.classList.remove("is-updating");
      }, 420);
      return;
    }
    const payload = await response.json();
    latestHistory = payload.snapshots || [];

    // Last updated timestamp from latest snapshot
    if (ui.lastUpdatedText) {
      const last = latestHistory.length > 0 ? latestHistory[latestHistory.length - 1] : null;
      if (last?.created_at) ui.lastUpdatedText.textContent = new Date(last.created_at).toLocaleString();
      else ui.lastUpdatedText.textContent = new Date().toLocaleString();
    }

    const series = latestHistory
      .map((s) => ({
        price: s?.state?.price != null ? Number(s.state.price) : NaN,
        createdAt: s?.created_at,
      }))
      .filter((s) => Number.isFinite(s.price));

    if (ui.chartPanelWrap) ui.chartPanelWrap.classList.add("is-updating");
    if (ui.snapshotsTableWrap) ui.snapshotsTableWrap.classList.add("is-updating");

    drawChart(series);
    renderTimeline();
    renderDerivedSignals(series);

    window.setTimeout(() => {
      if (ui.chartPanelWrap) ui.chartPanelWrap.classList.remove("is-updating");
      if (ui.snapshotsTableWrap) ui.snapshotsTableWrap.classList.remove("is-updating");
    }, 420);
  } catch (_) {
    latestHistory = [];
    if (ui.chartPanelWrap) ui.chartPanelWrap.classList.add("is-updating");
    if (ui.snapshotsTableWrap) ui.snapshotsTableWrap.classList.add("is-updating");
    drawChart([]);
    renderTimeline();
    renderDerivedSignals([]);
    showError("Failed to load snapshot history for the selected product.");
    window.setTimeout(() => {
      if (ui.chartPanelWrap) ui.chartPanelWrap.classList.remove("is-updating");
      if (ui.snapshotsTableWrap) ui.snapshotsTableWrap.classList.remove("is-updating");
    }, 420);
  }
}

function copyInsights() {
  if (!latestPayload) return showToast("Run analysis first.");
  const text = `Product: ${latestPayload.product}\nTrend: ${latestPayload.price_trend}\nInsights: ${latestPayload.insights}\nRecommendations: ${latestPayload.recommendations}`;
  navigator.clipboard.writeText(text).then(() => showToast("Insights copied to clipboard.")).catch(() => showToast("Could not copy insights."));
}

function downloadJson() {
  if (!latestPayload) return showToast("Run analysis first.");
  const blob = new Blob([JSON.stringify(latestPayload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `marketpulse-report-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("JSON downloaded.");
}

function exportReport() {
  if (!latestPayload) {
    alert("Run analysis first to export report.");
    return;
  }
  const html = `<html><head><title>MarketPulse AI Report</title><style>body{font-family:Arial,sans-serif;margin:28px;color:#0d1a3d}.box{border:1px solid #ccd5f1;border-radius:8px;padding:12px;margin-bottom:10px;background:#f8faff}pre{background:#f1f4ff;padding:12px;border-radius:8px;white-space:pre-wrap}</style></head><body><h1>MarketPulse AI - Competitive Intelligence Report</h1><p>Generated: ${escapeHtml(new Date().toLocaleString())}</p><div class="box"><strong>Product:</strong> ${escapeHtml(latestPayload.product || "-")}</div><div class="box"><strong>Timeline Points:</strong> ${escapeHtml(latestPayload.timeline_points ?? "-")}</div><div class="box"><strong>Price Trend:</strong><br>${escapeHtml(latestPayload.price_trend || "-")}</div><div class="box"><strong>Feature Changes:</strong><br>${escapeHtml(latestPayload.feature_changes || "-")}</div><div class="box"><strong>Insights:</strong><br>${escapeHtml(latestPayload.insights || "-")}</div><div class="box"><strong>Recommendations:</strong><br>${escapeHtml(latestPayload.recommendations || "-")}</div><div class="box"><strong>Alerts:</strong><br>${escapeHtml(latestPayload.alerts || "-")}</div><pre>${escapeHtml(JSON.stringify(latestPayload, null, 2))}</pre></body></html>`;
  const win = window.open("", "_blank");
  if (!win) return alert("Please allow popups to export report.");
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
}

async function runAnalyze() {
  clearError();

  const productUrl = ui.urlInput ? ui.urlInput.value.trim() : "";
  if (!productUrl || !isValidUrl(productUrl)) {
    showError("Please enter a valid URL (must start with http:// or https://).");
    return;
  }

  saveRecentUrl(productUrl);
  setPipelineState(true);
  setLoading(true);

  try {
    const response = await fetch("/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product_url: productUrl }),
    });

    let payload = null;
    try {
      payload = await response.json();
    } catch (_) {
      payload = {};
    }

    if (!response.ok) {
      showResult({
        product: "Request failed",
        price_trend: "-",
        feature_changes: "-",
        insights: payload?.detail || "Unknown error",
        recommendations: "Check URL and API keys.",
        alerts: "Alert: Request failed.",
        timeline_points: 0,
      });
      drawChart([]);
      renderTimeline();
      renderDerivedSignals([]);
      showError(payload?.detail || "Request failed.");
      return;
    }

    showResult(payload);
    await loadHistoryAndRenderChart(productUrl);
    showToast("Analysis completed.");
  } catch (error) {
    showResult({
      product: "Network error",
      price_trend: "-",
      feature_changes: "-",
      insights: "Network request failed. Check server and internet connection.",
      recommendations: "Try again, or verify backend health.",
      alerts: "Alert: Network request failed.",
      timeline_points: 0,
    });
    drawChart([]);
    renderTimeline();
    renderDerivedSignals([]);
    showError(String(error?.message || error || "Network error"));
  } finally {
    setPipelineState(false);
    setLoading(false);
  }
}

if (ui.urlInput) ui.urlInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") runAnalyze();
});

window.toggleTheme = toggleTheme;
window.runAnalyze = runAnalyze;
window.copyInsights = copyInsights;
window.downloadJson = downloadJson;
window.exportReport = exportReport;

loadRecentUrls();
checkHealth();
setInterval(checkHealth, 15000);

if (ui.recentSelect) {
  ui.recentSelect.addEventListener("change", () => {
    const value = ui.recentSelect.value;
    if (!value) return;
    if (ui.urlInput) ui.urlInput.value = value;
    showToast("Loaded from recent URLs.");
  });
}
