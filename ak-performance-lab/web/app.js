/* AK PERFORMANCE//LAB – Oberfläche. © 2026 AK. Alle Rechte vorbehalten. */
"use strict";

const $ = (s) => document.querySelector(s);
const COLORS = ["#ff3b30", "#0a84ff", "#30d158", "#ffd60a", "#bf5af2", "#64d2ff"];
const st = {
  status: "getrennt", info: {}, values: {}, history: {}, since: 0,
  selected: ["0C", "04"], recording: false, tab: "connect", logs: [], analysis: null,
};

// ---------- Hilfsfunktionen ----------
async function api(path, body) {
  const opt = body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  };
  const res = await fetch(path, opt);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 3000);
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function fmt(v) {
  if (typeof v !== "number") return esc(v);
  return Math.abs(v) >= 100 ? Math.round(v).toLocaleString("de-DE") : v.toLocaleString("de-DE", { maximumFractionDigits: 2 });
}
function confirmDialog(title, text) {
  return new Promise((resolve) => {
    const d = $("#confirmDlg");
    $("#dlgTitle").textContent = title;
    $("#dlgText").textContent = text;
    $("#dlgOk").onclick = () => { d.close(); resolve(true); };
    $("#dlgCancel").onclick = () => { d.close(); resolve(false); };
    d.showModal();
  });
}
function pidInfo(code) {
  return (st.info.supported || []).find((p) => p.code === code);
}
function setupCanvas(c) {
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w * dpr || c.height !== h * dpr) { c.width = w * dpr; c.height = h * dpr; }
  const ctx = c.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [ctx, w, h];
}

// ---------- Navigation ----------
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
function showTab(name) {
  st.tab = name;
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + name));
  if (name === "analysis") loadLogs();
  if (name === "live") requestAnimationFrame(drawLive);
}

// ---------- Verbindung ----------
async function loadPorts() {
  const data = await api("/api/ports");
  $("#version").textContent = data.version;
  const sel = $("#portSelect");
  const prev = sel.value;
  sel.innerHTML = data.ports.map((p) =>
    `<option value="${esc(p.id)}">${p.likely ? "★ " : ""}${esc(p.label)}</option>`).join("");
  if (prev && data.ports.some((p) => p.id === prev)) sel.value = prev;
}
$("#refreshPorts").onclick = () => loadPorts().then(() => toast("Anschlüsse aktualisiert"));
$("#connectBtn").onclick = async () => {
  const msg = $("#connectMsg");
  msg.className = "msg";
  msg.textContent = "Verbinde … (bei älteren Autos mit K-Line bis zu 15 Sekunden)";
  $("#connectBtn").disabled = true;
  setPill("verbinde");
  try {
    const snap = await api("/api/connect", { port: $("#portSelect").value, baud: $("#baudSelect").value });
    applySnapshot(snap);
    msg.className = "msg ok";
    msg.textContent = `Verbunden: ${snap.info.supported.length} Messwerte verfügbar.`;
    st.since = 0; st.history = {};
    setTimeout(() => showTab("live"), 600);
  } catch (e) {
    msg.className = "msg err";
    msg.textContent = e.message;
    setPill("fehler");
  } finally {
    $("#connectBtn").disabled = false;
  }
};
$("#disconnectBtn").onclick = async () => {
  applySnapshot(await api("/api/disconnect", {}));
  $("#connectMsg").textContent = "Getrennt.";
};

function setPill(status) {
  const p = $("#statusPill");
  const map = { verbunden: ["pill-on", "Verbunden"], verbinde: ["pill-busy", "Verbinde …"],
    fehler: ["pill-err", "Fehler"], getrennt: ["pill-off", "Getrennt"] };
  const [cls, label] = map[status] || map.getrennt;
  p.className = "pill " + cls;
  p.textContent = label;
}

function applySnapshot(s) {
  const wasConnected = st.status === "verbunden";
  st.status = s.status;
  if (s.info && s.info.supported) st.info = s.info;
  Object.assign(st.values, s.values || {});
  for (const [code, pts] of Object.entries(s.history || {})) {
    const h = (st.history[code] = st.history[code] || []);
    for (const p of pts) h.push(p);
    const cut = s.now - 60;
    while (h.length && h[0][0] < cut) h.shift();
  }
  if (s.now) st.since = s.now;
  setPill(s.status);
  const on = s.status === "verbunden";
  $("#disconnectBtn").disabled = !on;
  $("#recBtn").disabled = !on;
  $("#topVolt").textContent = s.voltage ? s.voltage.toFixed(1).replace(".", ",") : "–";
  $("#topRate").textContent = on ? fmt(s.rate) : "–";
  st.recording = !!(s.log && s.log.name);
  $("#recBtn").classList.toggle("on", st.recording);
  if (st.recording) {
    const m = Math.floor(s.log.seconds / 60), sec = String(s.log.seconds % 60).padStart(2, "0");
    $("#recLabel").textContent = `${m}:${sec}`;
  } else {
    $("#recLabel").textContent = "REC";
  }
  if (s.status === "fehler" && s.error) {
    $("#connectMsg").className = "msg err";
    $("#connectMsg").textContent = s.error;
  }
  if (on !== wasConnected) { renderVehicle(); buildTiles(); }
}

function renderVehicle() {
  const i = st.info;
  if (st.status !== "verbunden") {
    $("#vehicleInfo").innerHTML = "<dt>Status</dt><dd>nicht verbunden</dd>";
    return;
  }
  $("#vehicleInfo").innerHTML = `
    <dt>Adapter</dt><dd>${esc(i.adapter)}</dd>
    <dt>Protokoll</dt><dd>${esc(i.protocol)}</dd>
    <dt>Fahrgestell-Nr.</dt><dd>${esc(i.vin || "vom Fahrzeug nicht unterstützt")}</dd>
    <dt>Messwerte</dt><dd>${i.supported.length} verfügbar</dd>
    <dt>Turbo-Abfrage</dt><dd>${i.fast_mode ? "aktiv (schnellere Messwerte)" : "nicht verfügbar"}</dd>`;
}

// ---------- Live ----------
function buildTiles() {
  const box = $("#tiles");
  const sup = (st.info.supported || []).filter(() => st.status === "verbunden");
  $("#liveEmpty").style.display = sup.length ? "none" : "block";
  st.selected = st.selected.filter((c) => sup.some((p) => p.code === c));
  box.innerHTML = sup.map((p) => `
    <div class="tile" data-code="${p.code}">
      <div class="t-name" title="${esc(p.name)}">${esc(p.name)}</div>
      <div class="t-val${p.text ? " txt" : ""}"><span>–</span>${p.unit ? `<small>${esc(p.unit)}</small>` : ""}</div>
      <div class="bar" style="width:0"></div>
    </div>`).join("");
  box.querySelectorAll(".tile").forEach((t) => t.addEventListener("click", () => {
    const code = t.dataset.code;
    if (pidInfo(code).text) return;
    const i = st.selected.indexOf(code);
    if (i >= 0) st.selected.splice(i, 1);
    else { st.selected.push(code); if (st.selected.length > 4) st.selected.shift(); }
    updateTiles();
  }));
  updateTiles();
}

function updateTiles() {
  document.querySelectorAll(".tile").forEach((t) => {
    const p = pidInfo(t.dataset.code);
    const v = st.values[p.code];
    t.querySelector(".t-val span").textContent = v === undefined ? "–" : (p.text ? v : fmt(v));
    const idx = st.selected.indexOf(p.code);
    t.classList.toggle("sel", idx >= 0);
    t.style.setProperty("--c", idx >= 0 ? COLORS[idx] : "var(--accent)");
    if (typeof v === "number") {
      const pct = Math.max(0, Math.min(100, ((v - p.lo) / (p.hi - p.lo)) * 100));
      t.querySelector(".bar").style.width = pct + "%";
    }
  });
  $("#chartLegend").innerHTML = st.selected.map((c, i) => {
    const p = pidInfo(c);
    return `<span style="--c:${COLORS[i]}">${esc(p.name)} (${esc(p.unit)})</span>`;
  }).join("");
}

function drawGauge(canvas, value, max, label, unit, redFrom) {
  const [ctx, w, h] = setupCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h * 0.62, r = Math.min(w, h * 1.4) * 0.4;
  const a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
  const frac = Math.max(0, Math.min(1, (value || 0) / max));
  ctx.lineCap = "round";
  ctx.lineWidth = 14;
  ctx.strokeStyle = "#232830";
  ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
  if (redFrom) {
    ctx.strokeStyle = "rgba(255,59,48,.35)";
    ctx.beginPath(); ctx.arc(cx, cy, r, a0 + (a1 - a0) * (redFrom / max), a1); ctx.stroke();
  }
  const grad = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
  grad.addColorStop(0, "#ff7a1a"); grad.addColorStop(1, "#ff3b30");
  ctx.strokeStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + (a1 - a0) * frac); ctx.stroke();
  // Skala
  ctx.fillStyle = "#8b929c";
  ctx.font = "11px -apple-system, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    const val = (max / steps) * i;
    ctx.fillText(max >= 1000 ? val / 1000 : Math.round(val), cx + Math.cos(a) * (r - 28), cy + Math.sin(a) * (r - 28) + 4);
  }
  ctx.fillStyle = "#e8eaed";
  ctx.font = "700 40px -apple-system, Segoe UI, sans-serif";
  ctx.fillText(value === undefined ? "–" : Math.round(value).toLocaleString("de-DE"), cx, cy + 8);
  ctx.fillStyle = "#8b929c";
  ctx.font = "13px -apple-system, Segoe UI, sans-serif";
  ctx.fillText(unit, cx, cy + 30);
  ctx.font = "600 12px -apple-system, Segoe UI, sans-serif";
  ctx.fillText(label.toUpperCase(), cx, h - 12);
}

function drawLineChart(canvas, series, xmin, xmax, opts = {}) {
  const [ctx, w, h] = setupCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const pad = { l: 8, r: 8, t: 10, b: 20 };
  ctx.strokeStyle = "#1f242b";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + ((h - pad.t - pad.b) * i) / 4;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
  }
  ctx.fillStyle = "#8b929c";
  ctx.font = "11px -apple-system, Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(opts.leftLabel || "", pad.l, h - 5);
  ctx.textAlign = "right";
  ctx.fillText(opts.rightLabel || "", w - pad.r, h - 5);
  series.forEach((s, idx) => {
    const pts = s.points;
    if (pts.length < 2) return;
    let lo = s.lo, hi = s.hi;
    const vals = pts.map((p) => p[1]);
    lo = Math.min(lo, ...vals); hi = Math.max(hi, ...vals);
    if (hi === lo) hi = lo + 1;
    ctx.strokeStyle = s.color || COLORS[idx];
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const px = pad.l + ((x - xmin) / (xmax - xmin)) * (w - pad.l - pad.r);
      const py = pad.t + (1 - (y - lo) / (hi - lo)) * (h - pad.t - pad.b);
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    });
    ctx.stroke();
  });
}

function drawLive() {
  if (st.tab !== "live") return;
  drawGauge($("#gaugeRpm"), st.values["0C"], 8000, "Drehzahl", "1/min", 6000);
  drawGauge($("#gaugeSpeed"), st.values["0D"], 200, "Geschwindigkeit", "km/h");
  const now = st.since || Date.now() / 1000;
  const series = st.selected.map((c, i) => {
    const p = pidInfo(c);
    return { points: st.history[c] || [], lo: p.lo, hi: p.hi, color: COLORS[i] };
  });
  drawLineChart($("#liveChart"), series, now - 60, now, { leftLabel: "-60 s", rightLabel: "jetzt" });
}

// ---------- Abfrage-Schleife ----------
async function poll() {
  try {
    const s = await api(`/api/state?since=${st.since || 0}`);
    applySnapshot(s);
    if (st.tab === "live") { updateTiles(); drawLive(); }
  } catch (e) { /* Server kurz nicht erreichbar */ }
  setTimeout(poll, st.status === "verbunden" ? 300 : 1500);
}

// ---------- Aufzeichnung ----------
$("#recBtn").onclick = async () => {
  try {
    if (st.recording) {
      const r = await api("/api/log/stop", {});
      toast(`Gespeichert: ${r.name}`);
    } else {
      await api("/api/log/start", { label: "" });
      toast("Aufzeichnung läuft");
    }
  } catch (e) { toast(e.message); }
};

// ---------- Fehlerspeicher ----------
const SEV = { 1: "beobachten", 2: "bald prüfen", 3: "zeitnah Werkstatt" };
function dtcList(title, list, empty) {
  if (!list.length) return `<h3>${title}</h3><p class="hint">${empty}</p>`;
  return `<h3>${title} (${list.length})</h3>` + list.map((d) => `
    <div class="dtc sev${d.severity}">
      <div class="code">${esc(d.code)}</div>
      <div class="text">${esc(d.text)} <small class="hint">· ${SEV[d.severity]}</small></div>
      <div class="tip">${esc(d.hint)}</div>
    </div>`).join("");
}
$("#readDtc").onclick = async () => {
  const out = $("#dtcResult");
  out.innerHTML = '<p class="hint">Lese Fehlerspeicher …</p>';
  try {
    const r = await api("/api/dtc");
    const total = r.stored.length + r.pending.length + r.permanent.length;
    let banner = total === 0
      ? '<div class="banner ok">✓ Keine Fehler gespeichert.</div>'
      : `<div class="banner ${r.mil ? "bad" : "warn"}">${r.mil ? "Motorkontrollleuchte ist AN" : "Motorkontrollleuchte ist aus"} · ${total} Eintrag/Einträge</div>`;
    out.innerHTML = banner +
      dtcList("Gespeicherte Fehler", r.stored, "Keine.") +
      dtcList("Vorgemerkte Fehler (noch nicht bestätigt)", r.pending, "Keine.") +
      (r.permanent.length ? dtcList("Permanente Fehler (erst nach Reparatur und Fahrzyklen weg)", r.permanent, "") : "");
  } catch (e) { out.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; }
};
$("#clearDtc").onclick = async () => {
  const ok = await confirmDialog("Fehlerspeicher löschen?",
    "Die Motorkontrollleuchte geht aus und alle AU-Bereitschaftstests werden zurückgesetzt. " +
    "Bis zur nächsten Abgasuntersuchung muss das Auto erst wieder einige Fahrten gemacht haben. " +
    "Die Ursache eines Fehlers wird durch Löschen nicht behoben. Zündung an, Motor aus.");
  if (!ok) return;
  try {
    const r = await api("/api/dtc/clear", { confirm: true });
    toast(r.ok ? "Fehlerspeicher gelöscht" : "Steuergerät hat das Löschen nicht bestätigt");
    $("#readDtc").click();
  } catch (e) { toast(e.message); }
};

// ---------- AU-Check ----------
$("#readReady").onclick = async () => {
  const out = $("#readyResult");
  out.innerHTML = '<p class="hint">Prüfe …</p>';
  try {
    const r = await api("/api/readiness");
    if (!r.monitors) { out.innerHTML = '<p class="hint">Das Fahrzeug liefert keine Bereitschaftsdaten.</p>'; return; }
    const verdict = r.au_ready
      ? '<div class="banner ok">✓ Voraussichtlich bereit für die Abgasuntersuchung.</div>'
      : `<div class="banner ${r.mil ? "bad" : "warn"}">✗ Noch nicht bereit: ${r.mil ? "Motorkontrollleuchte ist an. " : ""}${r.not_ready.length ? "Offene Tests: " + esc(r.not_ready.join(", ")) : ""}</div>`;
    out.innerHTML = verdict + `<p class="hint">Motor: ${esc(r.engine)} · gespeicherte Fehler: ${r.dtc_count}. Offene Tests schließen sich nach einigen normalen Fahrten (Stadt und Landstraße, Motor ganz warm).</p>` +
      '<div class="monitors">' + r.monitors.map((m) =>
        `<div class="mon"><span>${esc(m.name)}</span><b class="${m.ready ? "ok" : "no"}">${m.ready ? "fertig" : "offen"}</b></div>`).join("") + "</div>";
  } catch (e) { out.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; }
};

// ---------- Auswertung ----------
async function loadLogs() {
  const r = await api("/api/logs");
  st.logs = r.logs;
  $("#logFolder").textContent = "Ordner: " + r.folder;
  const list = $("#logList");
  if (!r.logs.length) list.innerHTML = '<li class="hint">Noch keine Aufzeichnungen.</li>';
  else list.innerHTML = r.logs.map((l) => `
    <li data-name="${esc(l.name)}"><span>${esc(l.name.replace(".csv", "").replace("_", " · "))}</span>
      <span class="acts">
        <a href="/api/download?file=${encodeURIComponent(l.name)}" title="Als CSV speichern (Excel)">⤓</a>
        <button data-del="${esc(l.name)}" title="Löschen">✕</button>
      </span></li>`).join("");
  list.querySelectorAll("li[data-name]").forEach((li) => li.addEventListener("click", (ev) => {
    if (ev.target.closest(".acts")) return;
    list.querySelectorAll("li").forEach((x) => x.classList.remove("sel"));
    li.classList.add("sel");
    analyzeLog(li.dataset.name);
  }));
  list.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
    if (!(await confirmDialog("Aufzeichnung löschen?", b.dataset.del))) return;
    await api("/api/log/delete", { file: b.dataset.del });
    loadLogs();
  }));
  const opts = r.logs.map((l) => `<option>${esc(l.name)}</option>`).join("");
  $("#cmpA").innerHTML = opts; $("#cmpB").innerHTML = opts;
  if (r.logs.length > 1) $("#cmpB").selectedIndex = 0, $("#cmpA").selectedIndex = 1;
}

function scoreRing(score) {
  const color = score === null ? "#8b929c" : score >= 85 ? "#30d158" : score >= 60 ? "#ffd60a" : "#ff453a";
  const pct = score === null ? 0 : score;
  const c = 2 * Math.PI * 52;
  return `<svg class="score" viewBox="0 0 130 130">
    <circle cx="65" cy="65" r="52" fill="none" stroke="#232830" stroke-width="12"/>
    <circle cx="65" cy="65" r="52" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round"
      stroke-dasharray="${(c * pct) / 100} ${c}" transform="rotate(-90 65 65)"/>
    <text x="65" y="72" text-anchor="middle" fill="#e8eaed" font-size="34" font-weight="800">${score ?? "–"}</text>
  </svg>`;
}

async function analyzeLog(name) {
  const out = $("#analysisOut");
  out.innerHTML = '<p class="hint">Werte aus …</p>';
  try {
    const r = await api(`/api/analyze?file=${encodeURIComponent(name)}`);
    st.analysis = r;
    const s = r.summary;
    const channels = Object.keys(r.series).filter((k) => !["zeit_s", "uhrzeit"].includes(k) && r.series[k].some((v) => v !== null));
    const pre = ["0C", "0D", "05"].filter((c) => channels.includes(c));
    out.innerHTML = `
      <div class="card score-wrap">
        ${scoreRing(r.score)}
        <div><h2>Motor-Zustand</h2>
          <p class="hint">Dauer ${Math.floor(s.dauer_s / 60)} min ${s.dauer_s % 60} s · ${s.zeilen} Messpunkte
          ${s.drehzahl ? ` · max. ${fmt(s.drehzahl.max)} 1/min` : ""}${s.tempo ? ` · max. ${fmt(s.tempo.max)} km/h` : ""}</p>
          <p class="hint">Richtwert aus allen Befunden. Ersetzt keine Werkstattdiagnose.</p></div>
      </div>
      ${r.findings.map((f) => `<div class="finding l${f.level}"><div class="f-title">${esc(f.title)}</div>
        <div class="f-text">${esc(f.text)}</div>${f.tip ? `<div class="f-tip">${esc(f.tip)}</div>` : ""}</div>`).join("")}
      <div class="card"><h2>Verlauf</h2>
        <div class="ch-pick">${channels.map((c) => `<label><input type="checkbox" value="${c}" ${pre.includes(c) ? "checked" : ""}>${esc(r.labels[c] || c)}</label>`).join("")}</div>
        <canvas id="logChart" style="width:100%;height:260px"></canvas>
        <div id="logLegend" class="legend"></div>
      </div>`;
    out.querySelectorAll(".ch-pick input").forEach((i) => i.addEventListener("change", drawLogChart));
    drawLogChart();
  } catch (e) { out.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; }
}

function drawLogChart() {
  const r = st.analysis;
  const picked = [...document.querySelectorAll(".ch-pick input:checked")].map((i) => i.value).slice(0, 6);
  const t = r.series.zeit_s;
  const series = picked.map((c, i) => ({
    points: t.map((x, j) => [x, r.series[c][j]]).filter((p) => p[1] !== null && p[0] !== null),
    lo: Infinity, hi: -Infinity, color: COLORS[i],
  }));
  const tmax = t[t.length - 1] || 1;
  drawLineChart($("#logChart"), series, 0, tmax, { leftLabel: "0 s", rightLabel: `${Math.round(tmax)} s` });
  $("#logLegend").innerHTML = picked.map((c, i) => `<span style="--c:${COLORS[i]}">${esc(r.labels[c] || c)}</span>`).join("");
}

$("#cmpBtn").onclick = async () => {
  const a = $("#cmpA").value, b = $("#cmpB").value;
  if (!a || !b) return;
  try {
    const r = await api(`/api/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`);
    const cell = (x, k) => (x ? fmt(x[k]) : "–");
    const delta = (ra, rb) => {
      if (!ra || !rb) return "";
      const d = rb.mittel - ra.mittel;
      return `<span class="${d >= 0 ? "up" : "down"}">${d >= 0 ? "+" : ""}${fmt(Math.round(d * 10) / 10)}</span>`;
    };
    $("#analysisOut").innerHTML = `<div class="card"><h2>Vergleich</h2>
      <p class="hint">A (vorher): ${esc(a)}<br>B (nachher): ${esc(b)}</p>
      <table class="cmp"><tr><th>Wert</th><th>A Ø</th><th>A max</th><th>B Ø</th><th>B max</th><th>Δ Ø</th></tr>
      ${r.rows.map((x) => `<tr><td>${esc(x.label)}</td><td>${cell(x.a, "mittel")}</td><td>${cell(x.a, "max")}</td>
        <td>${cell(x.b, "mittel")}</td><td>${cell(x.b, "max")}</td><td>${delta(x.a, x.b)}</td></tr>`).join("")}
      <tr><td><b>Motor-Zustand</b></td><td colspan="2">${r.a ?? "–"}</td><td colspan="2">${r.b ?? "–"}</td><td></td></tr>
      </table></div>`;
  } catch (e) { toast(e.message); }
};

window.addEventListener("resize", () => { if (st.tab === "live") drawLive(); else if (st.analysis && st.tab === "analysis" && $("#logChart")) drawLogChart(); });

loadPorts().catch(() => toast("Programm nicht erreichbar"));
poll();
