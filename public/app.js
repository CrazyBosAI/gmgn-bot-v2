const $ = (id) => document.getElementById(id);

function money(n) {
  if (n == null || Number.isNaN(n)) return "—";
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function pct(n) {
  return `${(n * 100).toFixed(0)}%`;
}

function shortTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function pnlClass(n) {
  if (n > 0) return "pos";
  if (n < 0) return "neg";
  return "";
}

function render(state) {
  const running = state.status === "running";
  $("statusDot").className = `dot ${running ? "on" : "off"}`;
  $("statusText").textContent = running
    ? `Running · ${state.mode}`
    : `${state.status} · ${state.mode}`;
  $("modeValue").textContent = state.mode;
  const sim = state.simulationLabel || "paper simulation";
  $("simBadge").textContent = sim;
  $("equityValue").textContent = money(state.equityUsd);
  $("cashValue").textContent = money(state.cashUsd);
  $("realizedValue").textContent = money(state.realizedPnlUsd);
  $("realizedValue").className = `value mono ${pnlClass(state.realizedPnlUsd)}`;
  $("unrealizedValue").textContent = money(state.unrealizedPnlUsd);
  $("unrealizedValue").className = `value mono ${pnlClass(state.unrealizedPnlUsd)}`;
  $("strategyName").textContent = state.strategy;

  const openBody = $("openBody");
  if (!state.openPositions?.length) {
    openBody.innerHTML = `<tr><td colspan="6" class="muted">No open positions</td></tr>`;
  } else {
    openBody.innerHTML = state.openPositions
      .map(
        (p) => `<tr>
        <td>${escapeHtml(p.symbol)}</td>
        <td class="mono">${money(p.sizeUsd)}</td>
        <td class="mono">${Number(p.entryPriceUsd).toPrecision(4)}</td>
        <td class="mono">${Number(p.takeProfitPrice).toPrecision(4)}</td>
        <td class="mono">${Number(p.stopLossPrice).toPrecision(4)}</td>
        <td>${shortTime(new Date(p.openedAt).toISOString())}</td>
      </tr>`,
      )
      .join("");
  }

  const closedBody = $("closedBody");
  if (!state.closedTrades?.length) {
    closedBody.innerHTML = `<tr><td colspan="5" class="muted">None yet</td></tr>`;
  } else {
    closedBody.innerHTML = state.closedTrades
      .map(
        (p) => `<tr>
        <td>${escapeHtml(p.symbol)}</td>
        <td class="mono ${pnlClass(p.pnlUsd)}">${money(p.pnlUsd)}</td>
        <td class="mono">${p.exitPriceUsd != null ? Number(p.exitPriceUsd).toPrecision(4) : "—"}</td>
        <td>${escapeHtml(p.exitReason || "")}</td>
        <td>${p.closedAt ? shortTime(new Date(p.closedAt).toISOString()) : "—"}</td>
      </tr>`,
      )
      .join("");
  }

  const r = state.risk || {};
  $("riskList").innerHTML = [
    ["Kill switch", r.killSwitch ? `ON${r.killReason ? ` · ${r.killReason}` : ""}` : "off"],
    ["Max position", money(r.maxPositionUsd)],
    ["Size % of equity", pct(r.positionSizePct || 0)],
    ["Max open", String(r.maxOpenPositions ?? "—")],
    ["Take profit", pct(r.takeProfitPct || 0)],
    ["Stop loss", pct(r.stopLossPct || 0)],
    ["Daily loss cap", money(r.maxDailyLossUsd)],
    ["Max slippage", `${r.maxSlippagePct ?? "—"}%`],
    ["Min liquidity", money(r.minLiquidityUsd)],
    ["Min contract score", String(r.minContractScore ?? "—")],
    ["Day P&L", money(r.dailyRealizedPnlUsd)],
  ]
    .map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(String(v))}</dd>`)
    .join("");

  const signals = state.recentSignals || [];
  $("signalFeed").innerHTML = signals.length
    ? signals
        .map(
          (s) => `<li>
        <strong>${escapeHtml(s.symbol)}</strong> · ${escapeHtml(s.conviction)} · ${escapeHtml(s.side)}
        <span class="meta">${escapeHtml(s.reason)} · ${shortTime(new Date((s.timestamp || 0) * 1000).toISOString())}</span>
      </li>`,
        )
        .join("")
    : `<li class="muted">No signals yet</li>`;

  const logs = state.recentLogs || [];
  $("logFeed").innerHTML = logs.length
    ? [...logs]
        .reverse()
        .map(
          (l) => `<li>
        [${escapeHtml(l.level)}] ${escapeHtml(l.msg)}
        <span class="meta">${escapeHtml(l.ts)}${l.meta ? " · " + escapeHtml(JSON.stringify(l.meta)) : ""}</span>
      </li>`,
        )
        .join("")
    : `<li class="muted">No logs yet</li>`;

  const tickBit =
    state.simulationTick != null ? ` · sim tick ${state.simulationTick}` : "";
  $("metaLine").textContent = `${sim} · auto-refresh 3s · last scan ${shortTime(state.lastScanAt)} · poll ${state.pollIntervalMs}ms · client ${state.clientKind}${tickBit}`;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function tick() {
  try {
    const res = await fetch("/api/status", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const state = await res.json();
    render(state);
  } catch (err) {
    $("statusDot").className = "dot off";
    $("statusText").textContent = "Dashboard offline";
    $("metaLine").textContent = String(err?.message || err);
  }
}

tick();
setInterval(tick, 3000);
