// AKM Zombie-Disco: kindgerechte Zombie-Tanzfilme, komplett aus Code erzeugt.
// Zeichnen per Canvas (in Chrome/Edge von der GPU gerastert), Musik live per Web Audio,
// Export per MediaRecorder (Hardware-Encoder) direkt auf die Festplatte.
'use strict';
{
const $ = (s) => document.querySelector(s);
const canvas = $('#stage');
const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
const setStatus = (t) => { $('#status').textContent = t; };
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const lerp = (a, b, t) => a + (b - a) * t;
const hash = (i) => { let t = Math.imul(i | 0, 0x9e3779b1) ^ 0x5bd1e995; t ^= t >>> 15; t = Math.imul(t, 0x2c1b3c6d); t ^= t >>> 12; t = Math.imul(t, 0x297a2d39); t ^= t >>> 15; return (t >>> 0) / 4294967296; };
const FT = '"Creepster", Impact, sans-serif';
const FS = '"Baloo 2", "Trebuchet MS", sans-serif';
const INK = '#1d2233';

/* ---------- Daten ---------- */
const SCENES = {
  friedhof: { sky: ['#0b1a3a', '#2b2160', '#5a3d8a'], hill1: '#1d1640', hill2: '#241c4a', ground: '#2f4d2c', ground2: '#1d321c',
    moon: '#fff4cf', glow: 'rgba(255,240,190,.35)', mound: '#4a3424', light: ['#7cf29a', '#b48cff', '#ffd36e'] },
  schloss: { sky: ['#120a26', '#3a1650', '#7a2a6e'], hill1: '#1c0f2c', hill2: '#24133a', ground: '#2a1a3a', ground2: '#160d22',
    moon: '#ffe9f6', glow: 'rgba(255,170,230,.3)', mound: '#3b2647', light: ['#ff5fd2', '#5fd8ff', '#ffe45f'], disco: true },
  kuerbis: { sky: ['#1c1236', '#6a2f5a', '#e0723a'], hill1: '#2a1830', hill2: '#3a2030', ground: '#4a3320', ground2: '#2c1d12',
    moon: '#ffd28a', glow: 'rgba(255,190,110,.35)', mound: '#5e4027', light: ['#ffb347', '#9dff6e', '#ff6ea8'], sun: true },
  strand: { sky: ['#04142a', '#0d3550', '#1f6a7a'], ground: '#cdb88e', ground2: '#9c8659', moon: '#f4fbff',
    glow: 'rgba(200,240,255,.3)', mound: '#a88d5c', light: ['#6ef3ff', '#ff8ad8', '#fff27a'], sea: true },
};
const MOVES = [
  { id: 'arme', name: 'Zombie-Arme' }, { id: 'wackeln', name: 'Wackel-Tanz' }, { id: 'huepfen', name: 'Hüpfen' },
  { id: 'drehen', name: 'Drehung' }, { id: 'klatschen', name: 'Klatschen' }, { id: 'kopf', name: 'Kopf-Wackler' },
  { id: 'seite', name: 'Seitenschritt' },
];
const SKINS = ['#a6dd8e', '#8fd6c4', '#bfaaf0', '#cfe58f', '#9cc9f0', '#f0b7d0'];
const SHIRTS = ['#ef6a3a', '#4f80dc', '#e0508f', '#f2c14e', '#7a5cc8', '#3fb07c', '#ff8f6b'];
const PANTS = ['#36477a', '#5b4733', '#2f5e52', '#4b3a6b'];
const HATS = ['party', 'top', 'bow', 'phones', 'crown', 'none'];
const CAMS = [{ z: 1, x: 0, y: 0 }, { z: 1.1, x: -0.04, y: 0.02 }, { z: 1.1, x: 0.04, y: 0.02 }, { z: 1.16, x: 0, y: 0.05 }];

const st = {
  scene: 'friedhof', n: 4, hats: true, bpm: 116, seed: 1, len: 60, playing: false, t0: 0, useSong: false,
  order: MOVES.map((m) => m.id), zombies: [], kick: 0, bassAvg: 0, prevBass: 0, lastBeat: 0, recording: false,
};
let W = 1920, H = 1080, groundY = 842, bg = null, vig = null;

/* ---------- Hintergrund (einmal pro Szene/Format vorgerendert) ---------- */
function hill(g, y, amp, col, f, ph) {
  g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
  for (let i = 0; i <= 60; i++) { const x = (i / 60) * W; g.lineTo(x, y - amp * (0.6 * Math.sin((x / W) * TAU * f + ph) + 0.4 * Math.sin((x / W) * TAU * f * 2.3 + ph * 2))); }
  g.lineTo(W, H); g.closePath(); g.fill();
}
function tombstone(g, x, y, s, lean, word) {
  g.save(); g.translate(x, y); g.rotate(lean);
  g.fillStyle = '#7b7f99'; g.strokeStyle = '#2a2740'; g.lineWidth = s * 0.06;
  g.beginPath(); g.moveTo(-s * 0.45, 0); g.lineTo(-s * 0.45, -s * 0.7); g.arc(0, -s * 0.7, s * 0.45, Math.PI, 0); g.lineTo(s * 0.45, 0); g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = '#4c4f68'; g.font = `700 ${s * 0.26}px ${FS}`; g.textAlign = 'center'; g.fillText(word, 0, -s * 0.55);
  g.restore();
}
function pumpkin(g, x, y, r) {
  g.save(); g.translate(x, y);
  g.strokeStyle = '#5a2a0c'; g.lineWidth = r * 0.07;
  for (const dx of [-0.45, 0.45, 0]) { g.fillStyle = dx ? '#e8731f' : '#f58a2a'; g.beginPath(); g.ellipse(dx * r, -r * 0.75, r * 0.62, r * 0.75, 0, 0, TAU); g.fill(); g.stroke(); }
  g.fillStyle = '#4f7a2a'; g.fillRect(-r * 0.08, -r * 1.65, r * 0.16, r * 0.3);
  g.fillStyle = '#ffe36a';
  for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * r * 0.35, -r * 1.0); g.lineTo(sx * r * 0.15, -r * 0.75); g.lineTo(sx * r * 0.55, -r * 0.75); g.closePath(); g.fill(); }
  g.beginPath(); g.moveTo(-r * 0.5, -r * 0.5); g.quadraticCurveTo(0, -r * 0.05, r * 0.5, -r * 0.5); g.quadraticCurveTo(0, -r * 0.3, -r * 0.5, -r * 0.5); g.fill();
  g.restore();
}
function palm(g, x, y, h, dir) {
  g.save(); g.translate(x, y); g.strokeStyle = '#06101c'; g.fillStyle = '#06101c';
  g.lineWidth = h * 0.05; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(dir * h * 0.25, -h * 0.5, dir * h * 0.15, -h); g.stroke();
  g.translate(dir * h * 0.15, -h);
  for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i - 2.5) * 0.55; g.save(); g.rotate(a); g.beginPath(); g.ellipse(h * 0.22, 0, h * 0.24, h * 0.045, 0.25, 0, TAU); g.fill(); g.restore(); }
  g.restore();
}
function tree(g, x, y, h) {
  g.strokeStyle = '#120d24'; g.lineCap = 'round';
  const branch = (x0, y0, len, ang, w, d) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    if (d > 0) { branch(x1, y1, len * 0.68, ang - 0.5, w * 0.62, d - 1); branch(x1, y1, len * 0.62, ang + 0.42, w * 0.6, d - 1); }
  };
  branch(x, y, h * 0.45, -Math.PI / 2 + 0.08, h * 0.07, 4);
}
function renderBg() {
  const S = SCENES[st.scene];
  bg = document.createElement('canvas'); bg.width = W; bg.height = H;
  const g = bg.getContext('2d');
  groundY = Math.round(H * 0.78);
  const u = Math.min(W, H);
  const sky = g.createLinearGradient(0, 0, 0, groundY);
  sky.addColorStop(0, S.sky[0]); sky.addColorStop(0.6, S.sky[1]); sky.addColorStop(1, S.sky[2]);
  g.fillStyle = sky; g.fillRect(0, 0, W, groundY + 2);
  for (let i = 0; i < 150; i++) {
    g.globalAlpha = 0.35 + hash(i + 1300) * 0.6; g.fillStyle = '#fff';
    g.beginPath(); g.arc(hash(i) * W, hash(i + 500) * groundY * 0.68, (0.5 + hash(i + 900) * 1.5) * u / 720, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
  // Freundlicher Mond
  const mx = W * (H > W ? 0.7 : 0.8), my = H * (S.sun ? 0.3 : 0.17), mr = u * (S.sun ? 0.12 : 0.085);
  const gl = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 3.4);
  gl.addColorStop(0, S.glow); gl.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gl; g.fillRect(mx - mr * 3.4, my - mr * 3.4, mr * 6.8, mr * 6.8);
  g.fillStyle = S.moon; g.beginPath(); g.arc(mx, my, mr, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(120,90,50,.5)'; g.lineWidth = mr * 0.07; g.lineCap = 'round';
  for (const sx of [-1, 1]) { g.beginPath(); g.arc(mx + sx * mr * 0.35, my - mr * 0.08, mr * 0.14, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
  g.beginPath(); g.arc(mx, my + mr * 0.12, mr * 0.34, Math.PI * 0.2, Math.PI * 0.8); g.stroke();
  g.fillStyle = 'rgba(255,140,160,.35)';
  for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(mx + sx * mr * 0.55, my + mr * 0.2, mr * 0.13, mr * 0.08, 0, 0, TAU); g.fill(); }

  if (S.sea) {
    const hy = H * 0.56, sea = g.createLinearGradient(0, hy, 0, groundY);
    sea.addColorStop(0, '#0b3a52'); sea.addColorStop(1, '#06202f');
    g.fillStyle = sea; g.fillRect(0, hy, W, groundY - hy + 2);
    palm(g, W * 0.06, groundY + H * 0.02, H * 0.42, 1); palm(g, W * 0.94, groundY + H * 0.03, H * 0.36, -1);
  } else {
    hill(g, groundY - H * 0.13, H * 0.06, S.hill1, 1.3, 0.2);
    if (st.scene === 'schloss') {
      const cx = W / 2, cw = u * 0.62, top = groundY - H * 0.36;
      g.fillStyle = '#1a0d28';
      g.fillRect(cx - cw / 2, top + H * 0.12, cw, H * 0.26);
      for (const [dx, tw, th] of [[-0.5, 0.16, 0.34], [0, 0.2, 0.42], [0.5, 0.16, 0.34]]) {
        const tx = cx + dx * cw, tW = cw * tw, tH = H * th;
        g.fillRect(tx - tW / 2, groundY - tH, tW, tH);
        g.beginPath(); g.moveTo(tx - tW * 0.65, groundY - tH); g.lineTo(tx, groundY - tH - tW * 1.1); g.lineTo(tx + tW * 0.65, groundY - tH); g.closePath(); g.fill();
        g.fillStyle = '#ffd86a';
        for (let k = 0; k < 2; k++) { g.beginPath(); g.roundRect(tx - tW * 0.15, groundY - tH + H * (0.06 + k * 0.1), tW * 0.3, H * 0.05, [tW, tW, 0, 0]); g.fill(); }
        g.fillStyle = '#1a0d28';
      }
    }
    hill(g, groundY - H * 0.05, H * 0.035, S.hill2, 2.1, 1.7);
    if (st.scene === 'friedhof') {
      tree(g, W * 0.09, groundY - H * 0.03, H * 0.5);
      g.fillStyle = '#17112e';
      for (let x = 0; x < W; x += u * 0.035) { g.beginPath(); g.moveTo(x, groundY - H * 0.01); g.lineTo(x, groundY - H * 0.07); g.lineTo(x + u * 0.008, groundY - H * 0.085); g.lineTo(x + u * 0.016, groundY - H * 0.07); g.lineTo(x + u * 0.016, groundY - H * 0.01); g.fill(); }
      g.fillRect(0, groundY - H * 0.06, W, H * 0.008);
      const words = ['Buh!', 'Hihi', 'Huhu', 'Ruhe?', 'Tanz!'];
      [0.2, 0.35, 0.63, 0.76, 0.9].forEach((fx, i) => tombstone(g, W * fx, groundY + H * 0.005, u * 0.085, (hash(i + 40) - 0.5) * 0.25, words[i]));
    }
    if (st.scene === 'kuerbis') {
      g.strokeStyle = '#2b1a24'; g.lineWidth = u * 0.006;
      for (let i = 0; i < 26; i++) { const x = hash(i + 70) * W, h = H * (0.12 + hash(i + 80) * 0.08);
        g.beginPath(); g.moveTo(x, groundY); g.lineTo(x + u * 0.01, groundY - h); g.stroke();
        g.beginPath(); g.moveTo(x + u * 0.004, groundY - h * 0.5); g.quadraticCurveTo(x + u * 0.04, groundY - h * 0.7, x + u * 0.05, groundY - h * 0.45); g.stroke(); }
    }
  }
  const gg = g.createLinearGradient(0, groundY, 0, H);
  gg.addColorStop(0, S.ground); gg.addColorStop(1, S.ground2);
  g.fillStyle = gg; g.fillRect(0, groundY, W, H - groundY);
  if (!S.sea) {
    g.strokeStyle = S.ground2; g.lineWidth = u * 0.004;
    for (let i = 0; i < 70; i++) { const x = hash(i + 200) * W, y = groundY + hash(i + 300) * (H - groundY);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - u * 0.006, y - u * 0.016); g.moveTo(x, y); g.lineTo(x + u * 0.006, y - u * 0.018); g.stroke(); }
  } else {
    g.fillStyle = '#e8d6ae';
    for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(hash(i + 200) * W, groundY + hash(i + 300) * (H - groundY), u * 0.003, 0, TAU); g.fill(); }
  }
  if (st.scene === 'kuerbis') { pumpkin(g, W * 0.06, H * 0.97, u * 0.06); pumpkin(g, W * 0.93, H * 0.95, u * 0.075); pumpkin(g, W * 0.82, groundY + H * 0.02, u * 0.04); pumpkin(g, W * 0.17, groundY + H * 0.01, u * 0.035); }

  vig = document.createElement('canvas'); vig.width = W; vig.height = H;
  const v = vig.getContext('2d');
  const vg = v.createRadialGradient(W / 2, H / 2, u * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)');
  v.fillStyle = vg; v.fillRect(0, 0, W, H);
}

/* ---------- Zombie-Bande ---------- */
function buildZombies() {
  // Ab 4 Figuren versetzt in zwei Reihen: jede zweite Position steht hinten, so verdeckt niemand den anderen.
  const n = st.n, staggered = n > 3, portrait = H > W * 1.05;
  const step = staggered ? 0.5 : 0.8;
  const size = Math.min(H * (portrait ? 0.25 : 0.36), (W * 0.95) / ((n - 1) * step + 0.9));
  const list = [];
  for (let i = 0; i < n; i++) {
    const r = staggered ? (i % 2 === (n % 2 ? 0 : 1) ? 1 : 0) : 1;
    const off = (i - (n - 1) / 2) * size * step;
    list.push({ x: W / 2 + off, y: r ? groundY + H * 0.08 : groundY + H * 0.005, size: size * (r ? 1 : 0.8), row: r, c: Math.abs(off) });
  }
  let main = null; for (const z of list) if (z.row === 1 && (!main || z.c < main.c)) main = z;
  list.forEach((z, i) => {
    const h = (k) => hash(st.seed * 97 + i * 13 + k);
    z.idx = i; z.skin = SKINS[(h(1) * SKINS.length) | 0]; z.shirt = SHIRTS[(h(2) * SHIRTS.length) | 0];
    z.pants = PANTS[(h(3) * PANTS.length) | 0]; z.hat = st.hats ? HATS[(h(4) * HATS.length) | 0] : 'none';
    z.hatCol = SHIRTS[(h(5) * SHIRTS.length) | 0]; z.phase = (h(6) - 0.5) * 0.08; z.delay = h(7) * 0.4;
    z.main = z === main;
  });
  if (st.hats) main.hat = 'party';
  list.sort((a, b) => a.row - b.row || b.c - a.c);
  st.zombies = list;
}

/* ---------- Tanzposen ---------- */
const basePose = () => ({ x: 0, jump: 0, lean: 0, bob: 0, knee: 0, aL: 0.25, aR: 0.25, legL: 0, legR: 0, head: 0, spin: 1, mouth: 0, sleepy: 0, look: 0, clap: 0 });
function pose(m, b, t, z, sp) {
  const P = basePose(), p = b - Math.floor(b), s1 = Math.sin(Math.PI * b), s2 = Math.sin(TAU * b);
  switch (m) {
    case 'idle': P.lean = 0.03 * Math.sin(t * 1.3); P.aL = 0.25 + 0.06 * Math.sin(t * 1.7); P.aR = 0.25 + 0.06 * Math.sin(t * 1.9 + 1);
      P.sleepy = 0.3; P.head = 0.06 * Math.sin(t * 0.9 + z.idx); P.look = Math.sin(t * 0.5 + z.idx); break;
    case 'rise': { const r = clamp((sp - z.delay) / 0.55, 0, 1);
      P.aL = P.aR = lerp(2.75, 2.2, ease((r - 0.6) / 0.4)); P.sleepy = 1 - 0.8 * ease((r - 0.5) / 0.5);
      P.mouth = r > 0.8 ? Math.sin(Math.PI * clamp((r - 0.8) / 0.2, 0, 1)) : 0; P.lean = 0.06 * Math.sin(t * 2.5 + z.idx); break; }
    case 'arme': P.aL = 1.7 + 0.15 * s2; P.aR = 1.7 - 0.15 * s2; P.lean = 0.12 * s1; P.bob = 3 * Math.abs(s1);
      P.legL = Math.max(0, s1) * 7; P.legR = Math.max(0, -s1) * 7; P.head = -0.1 * s1; P.mouth = 0.3 + 0.3 * Math.abs(s2); break;
    case 'wackeln': P.lean = 0.1 * s2; P.aL = 0.7 + 0.55 * s2; P.aR = 0.7 - 0.55 * s2; P.knee = 3 * Math.abs(s2); P.head = -0.12 * s2; P.mouth = 0.2; break;
    case 'huepfen': P.jump = 64 * p * (1 - p); P.knee = (p < 0.15 ? 1 - p / 0.15 : 0) * 5; P.aL = P.aR = 2.5 + 0.3 * Math.sin(TAU * p);
      P.legL = P.legR = P.jump > 2 ? 4 : 0; P.mouth = 2.4 * p * (1 - p); break;
    case 'drehen': { const ph = clamp(((b % 4) / 4) * 2, 0, 1); P.spin = Math.cos(TAU * ease(ph)); P.aL = P.aR = 1.35; P.bob = 2 * Math.abs(s2); P.mouth = 0.5; break; }
    case 'klatschen': { const c = 1 - Math.abs(Math.sin(Math.PI * p)); P.aL = P.aR = 0.55 - c; P.bob = 2 * c; P.mouth = c > 0.8 ? 0.6 : 0.1; P.clap = c; P.legL = c * 2; break; }
    case 'kopf': P.head = 0.32 * s1; P.bob = 3 * Math.abs(s2); P.knee = 2 * Math.abs(s2); P.aL = P.aR = 0.5 + 0.3 * Math.abs(s2); P.lean = 0.04 * s1; P.mouth = 0.3; break;
    case 'seite': { const ph = b % 4, tri = ph < 2 ? ph / 2 : (4 - ph) / 2; P.x = (tri - 0.5) * 36;
      P.legL = Math.max(0, s2) * 6; P.legR = Math.max(0, -s2) * 6; P.aL = 0.9 + 0.25 * Math.sin(2 * TAU * b); P.aR = 0.9 - 0.25 * Math.sin(2 * TAU * b);
      P.lean = 0.06 * Math.cos((Math.PI * b) / 2); P.mouth = 0.2; break; }
    case 'winken': P.aR = 2.7 + 0.3 * Math.sin(TAU * b * 2); P.aL = 0.3; P.bob = 2 * Math.abs(s2); P.mouth = 0.5; P.head = 0.08 * s2; break;
    default: break;
  }
  return P;
}
function mix(A, B, k) { const o = {}; for (const key in B) o[key] = lerp(A[key], B[key], k); return o; }

/* ---------- Figur zeichnen (Einheiten: 100 = Körpergröße) ---------- */
function rr(x, y, w, h, r, fill, stroke = true) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); if (stroke) ctx.stroke(); }
function el(x, y, rx, ry, fill, stroke = true) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fillStyle = fill; ctx.fill(); if (stroke) ctx.stroke(); }
function eye(cx, cy, r, P, skin) {
  el(cx, cy, r, r, '#fff');
  el(cx + P.look * r * 0.3, cy + 1, r * 0.45, r * 0.45, INK, false);
  el(cx + P.look * r * 0.3 - r * 0.15, cy - r * 0.1, r * 0.14, r * 0.14, '#fff', false);
  if (P.sleepy > 0.03) {
    ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, r, r, 0, 0, TAU); ctx.clip();
    ctx.fillStyle = skin; ctx.fillRect(cx - r - 1, cy - r - 1, 2 * r + 2, (2 * r + 2) * P.sleepy);
    ctx.beginPath(); ctx.moveTo(cx - r, cy - r + 2 * r * P.sleepy); ctx.lineTo(cx + r, cy - r + 2 * r * P.sleepy); ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.ellipse(cx, cy, r, r, 0, 0, TAU); ctx.stroke();
  }
}
function drawHat(z) {
  switch (z.hat) {
    case 'party':
      ctx.save(); ctx.translate(6, -39); ctx.rotate(0.25);
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(0, -26); ctx.lineTo(10, 0); ctx.closePath(); ctx.fillStyle = z.hatCol; ctx.fill(); ctx.stroke();
      ctx.save(); ctx.clip(); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3;
      for (const y of [-6, -14]) { ctx.beginPath(); ctx.moveTo(-12, y); ctx.lineTo(12, y - 4); ctx.stroke(); } ctx.restore();
      el(0, -27, 4, 4, '#ffd34e'); ctx.restore(); break;
    case 'top':
      rr(-15, -44, 30, 5, 2, '#2a2238'); rr(-10, -64, 20, 21, 2, '#2a2238'); rr(-10, -49, 20, 4, 0, z.hatCol); break;
    case 'bow':
      ctx.save(); ctx.translate(15, -34); ctx.rotate(0.3); ctx.fillStyle = '#ff6fae';
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(sx * 11, -7); ctx.lineTo(sx * 11, 7); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      el(0, 0, 3.5, 3.5, '#ff9cc8'); ctx.restore(); break;
    case 'phones':
      ctx.save(); ctx.lineWidth = 5; ctx.strokeStyle = '#2b2b38'; ctx.beginPath(); ctx.arc(0, -19, 26, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); ctx.restore();
      rr(-30, -27, 9, 16, 4, z.hatCol); rr(21, -27, 9, 16, 4, z.hatCol); break;
    case 'crown':
      ctx.beginPath(); ctx.moveTo(-13, -38); ctx.lineTo(-13, -50); ctx.lineTo(-7, -44); ctx.lineTo(0, -54); ctx.lineTo(7, -44); ctx.lineTo(13, -50); ctx.lineTo(13, -38); ctx.closePath();
      ctx.fillStyle = '#ffd34e'; ctx.fill(); ctx.stroke(); el(0, -42, 2.2, 2.2, '#e0508f', false); break;
    default: break;
  }
}
function drawZombie(x, y, size, P, z) {
  const s = size / 100, spin = Math.abs(P.spin) < 0.06 ? 0.06 * (P.spin < 0 ? -1 : 1) : P.spin;
  ctx.save();
  ctx.translate(x + P.x * s, y - P.jump * s);
  ctx.rotate(P.lean);
  ctx.scale(s * spin, s);
  ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const up = P.knee - P.bob;
  for (const side of [-1, 1]) {
    const lift = side < 0 ? P.legL : P.legR, top = -31 + up, bot = -8 - lift;
    rr(side * 8 - 5.5, top, 11, bot - top, 3, z.pants);
    rr(side * 8 - 3.5, bot - 1, 7, 4, 1, z.skin);
    el(side * 9.5, -2.5 - lift, 8, 4.5, '#2b2b36');
  }
  ctx.save(); ctx.translate(0, up);
  ctx.beginPath(); ctx.moveTo(-17, -26); ctx.lineTo(-17, -52); ctx.quadraticCurveTo(-17, -63, -6, -63); ctx.lineTo(6, -63);
  ctx.quadraticCurveTo(17, -63, 17, -52); ctx.lineTo(17, -26);
  for (let i = 1; i <= 6; i++) ctx.lineTo(17 - (i * 34) / 6, i % 2 ? -21 : -26);
  ctx.closePath(); ctx.fillStyle = z.shirt; ctx.fill(); ctx.stroke();
  if (P.spin > 0) { rr(4, -50, 9, 8, 1.5, 'rgba(0,0,0,.18)'); ctx.beginPath(); ctx.moveTo(5.5, -46); ctx.lineTo(11.5, -46); ctx.stroke(); }
  // Kopf
  ctx.save(); ctx.translate(0, -63); ctx.rotate(P.head);
  rr(-4.5, -5, 9, 7, 2, z.skin);
  el(0, -19, 23, 22, z.skin);
  if (P.spin > 0) {
    ctx.globalAlpha = 0.35; el(-13, -11, 4.5, 3, '#ff7aa8', false); el(13, -11, 4.5, 3, '#ff7aa8', false); ctx.globalAlpha = 1;
    eye(-8, -21, 8.5, P, z.skin); eye(9, -20, 6.5, P, z.skin);
    if (P.mouth > 0.15) { el(1, -7, 5.5 + P.mouth * 1.5, 2 + P.mouth * 5, '#40202e'); el(1, -5 + P.mouth * 2, 3.2, 1.4 + P.mouth * 1.4, '#ff7c9c', false); }
    else { ctx.beginPath(); ctx.arc(1, -11, 6.5, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke(); rr(2, -5.4, 3, 3.2, 0.5, '#fff'); }
  }
  ctx.beginPath(); ctx.moveTo(-3, -37); ctx.lineTo(11, -33);
  for (const k of [0.2, 0.5, 0.8]) { const sx = -3 + 14 * k, sy = -37 + 4 * k; ctx.moveTo(sx - 1, sy - 3); ctx.lineTo(sx + 1, sy + 3); }
  ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-4, -40); ctx.quadraticCurveTo(-8, -48, -2, -50); ctx.moveTo(1, -41); ctx.quadraticCurveTo(2, -50, 7, -48); ctx.stroke();
  drawHat(z);
  ctx.restore();
  // Arme
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(side * 15, -56); ctx.rotate(side < 0 ? P.aL : -P.aR);
    rr(-5.5, -3, 11, 13, 4, z.shirt); rr(-4, 8, 8, 19, 4, z.skin); el(0, 29, 5.8, 5.8, z.skin);
    ctx.restore();
  }
  if (P.clap > 0.85) {
    ctx.strokeStyle = '#ffe45f'; ctx.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 10, -30 + Math.sin(a) * 10); ctx.lineTo(Math.cos(a) * 16, -30 + Math.sin(a) * 16); ctx.stroke(); }
  }
  ctx.restore();
  ctx.restore();
}

/* ---------- Bewegte Szene ---------- */
function drawBat(x, y, s, flap) {
  ctx.fillStyle = '#120c22'; ctx.beginPath(); ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x - s * 0.5, y - s * 0.6 * flap, x - s, y - s * 0.1 * flap); ctx.quadraticCurveTo(x - s * 0.5, y + s * 0.1, x, y + s * 0.15);
  ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.1, x + s, y - s * 0.1 * flap); ctx.quadraticCurveTo(x + s * 0.5, y - s * 0.6 * flap, x, y);
  ctx.fill(); ctx.beginPath(); ctx.arc(x, y + s * 0.05, s * 0.16, 0, TAU); ctx.fill();
}
function drawDynamicBack(t, b, lightAmt) {
  const S = SCENES[st.scene], u = Math.min(W, H);
  for (let i = 0; i < 3; i++) {
    const x = ((t * (0.05 + i * 0.02) + i * 0.37) % 1.4 - 0.2) * W, y = H * (0.12 + 0.09 * i) + Math.sin(t * 1.6 + i) * H * 0.03;
    drawBat(x, y, u * 0.03, Math.sin(t * 11 + i * 2));
  }
  if (S.sea) {
    const mx = W * (H > W ? 0.7 : 0.8);
    ctx.fillStyle = 'rgba(230,250,255,.5)';
    for (let i = 0; i < 9; i++) { const yy = H * 0.57 + i * (groundY - H * 0.57) / 9, w = u * (0.03 + 0.05 * hash(i)) * (1 + 0.3 * Math.sin(t * 2 + i));
      ctx.fillRect(mx - w / 2 + Math.sin(t + i) * u * 0.01, yy, w, u * 0.004); }
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = u * 0.004;
    const wy = groundY - H * 0.005 + Math.sin(t * 1.2) * H * 0.006;
    ctx.beginPath(); for (let x = 0; x <= W; x += W / 40) ctx.lineTo(x, wy + Math.sin(x / W * 30 + t * 2) * u * 0.004); ctx.stroke();
  }
  if (S.disco) {
    const cx = W / 2, cy = H * 0.13, r = u * 0.05;
    ctx.strokeStyle = '#9a8fb0'; ctx.lineWidth = u * 0.003; ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, cy - r); ctx.stroke();
    const gb = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
    gb.addColorStop(0, '#ffffff'); gb.addColorStop(1, '#7d7a92');
    ctx.fillStyle = gb; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(40,30,60,.35)'; ctx.lineWidth = 1;
    for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.ellipse(cx, cy, r, Math.abs(k) * r * 0.3 + 0.1, 0, 0, TAU); ctx.stroke(); }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 26; i++) { const a = t * 0.4 + i * 2.4, px = (0.5 + 0.48 * Math.sin(a)) * W, py = (0.1 + 0.55 * hash(i + 60)) * H;
      ctx.globalAlpha = 0.35 * (0.5 + 0.5 * Math.cos(a)); ctx.fillStyle = S.light[i % 3]; ctx.beginPath(); ctx.arc(px, py, u * 0.006, 0, TAU); ctx.fill(); }
    const rows = 3, cols = 10, rh = (H - groundY) / rows;
    for (let rI = 0; rI < rows; rI++) for (let c = 0; c < cols; c++) {
      const lit = (c + rI * 3 + Math.floor(b)) % 4 === 0;
      ctx.globalAlpha = lit ? 0.5 : 0.08; ctx.fillStyle = S.light[(c + rI) % 3];
      ctx.fillRect((c / cols) * W + 2, groundY + rI * rh + 2, W / cols - 4, rh - 4);
    }
    ctx.restore();
  }
  if (lightAmt > 0.01) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const ox = W * (0.2 + 0.3 * i), ang = Math.sin(t * 0.8 + i * 2.1) * 0.45, L = H * 1.3;
      ctx.globalAlpha = lightAmt * (0.11 + 0.08 * st.kick); ctx.fillStyle = S.light[(i + Math.floor(b)) % 3];
      ctx.beginPath(); ctx.moveTo(ox, -10);
      ctx.lineTo(ox + Math.sin(ang - 0.13) * L, -10 + Math.cos(ang - 0.13) * L); ctx.lineTo(ox + Math.sin(ang + 0.13) * L, -10 + Math.cos(ang + 0.13) * L);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = lightAmt * 0.25; ctx.beginPath(); ctx.ellipse(ox + Math.tan(ang) * (groundY + 10), groundY + H * 0.04, u * 0.13, u * 0.03, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
}
function drawMound(x, y, size, a) {
  ctx.globalAlpha = a; ctx.fillStyle = SCENES[st.scene].mound;
  ctx.beginPath(); ctx.ellipse(x, y + size * 0.01, size * 0.4, size * 0.08, 0, Math.PI, TAU); ctx.fill();
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(x + (i - 2) * size * 0.15, y + size * 0.01, size * 0.045, 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
}

/* ---------- Ablauf des Films ---------- */
function sectionOf(T) {
  if (T < 0) return ['idle', 0];
  if (T < 4) return ['title', T / 4];
  if (T < 9) return ['rise', (T - 4) / 5];
  if (T < st.len - 6) return ['dance', 0];
  if (T < st.len - 2) return ['finale', (T - (st.len - 6)) / 4];
  return ['end', (T - (st.len - 2)) / 2];
}
function activeMoves() {
  const on = st.order.filter((id) => document.querySelector(`#mv-${id}`)?.checked);
  return on.length ? on : ['arme'];
}
function render(T, wall) {
  const idle = T < 0, t = idle ? wall : T, b = (t * st.bpm) / 60;
  const [sec, sp] = sectionOf(T);
  const dStart = (9 * st.bpm) / 60, moves = activeMoves();
  let seg = 0, inSeg = 8, mv = 'idle', prev = 'stand', solo = 0;
  if (sec === 'dance') {
    const db = b - dStart; seg = Math.floor(db / 8); inSeg = db - seg * 8;
    mv = moves[seg % moves.length]; prev = seg > 0 ? moves[(seg - 1) % moves.length] : 'stand';
    if (st.n > 1 && seg % 4 === 3) solo = ease(inSeg / 1.5) * ease((8 - inSeg) / 1.5);
  } else if (sec === 'finale' || sec === 'end') mv = 'winken';
  else if (sec === 'rise' || sec === 'title') mv = 'rise';

  // Kamera
  let cam = { z: 1, x: 0, y: 0 };
  if (sec === 'title') cam = { z: 1.06, x: 0, y: 0.02 };
  else if (sec === 'rise') cam = { z: lerp(1.15, 1, ease(sp)), x: 0, y: lerp(0.06, 0, ease(sp)) };
  else if (sec === 'dance') {
    const a = solo > 0 ? CAMS[3] : CAMS[seg % 3], p0 = seg > 0 ? CAMS[(seg - 1) % 4 === 3 ? 3 : (seg - 1) % 3] : CAMS[0], k = ease(inSeg / 2);
    cam = { z: lerp(p0.z, a.z, k), x: lerp(p0.x, a.x, k), y: lerp(p0.y, a.y, k) };
  }
  const z = cam.z * (1 + 0.008 * st.kick);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.setTransform(z, 0, 0, z, W / 2 - z * (W / 2 + cam.x * W), H / 2 - z * (H / 2 + cam.y * H));
  ctx.drawImage(bg, 0, 0);
  const lightAmt = sec === 'dance' ? 1 : sec === 'finale' ? 1 : sec === 'end' ? 1 - sp : sec === 'rise' ? ease((sp - 0.85) / 0.15) : 0;
  drawDynamicBack(t, b, lightAmt);

  const blend = sec === 'dance' ? ease(inSeg / 0.75) : 1;
  for (const zb of st.zombies) {
    const bb = b + zb.phase;
    let m = mv, pm = prev;
    if (solo > 0 && !zb.main) { m = 'klatschen'; pm = 'klatschen'; }
    let P = pose(m, bb, t, zb, sp);
    if (blend < 1) P = mix(pose(pm, bb, t, zb, sp), P, blend);
    const blink = ((t * 0.7 + zb.idx * 1.37) % 4) < 0.12 ? 1 : 0;
    P.sleepy = Math.max(P.sleepy, blink);
    P.bob += st.kick * 1.5;
    let x = zb.x, y = zb.y, size = zb.size;
    if (zb.main && solo > 0) { x = lerp(x, W / 2, solo); y = lerp(y, groundY + H * 0.12, solo); size = lerp(size, zb.size * 1.22, solo); }
    let rise = 1;
    if (sec === 'title') rise = 0; else if (sec === 'rise') rise = ease((sp - zb.delay) / 0.55);
    const s = size / 100;
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath();
    ctx.ellipse(x + P.x * s, y, size * 0.27 * (1 - P.jump / 70) * rise, size * 0.055, 0, 0, TAU); ctx.fill();
    if (rise < 1) {
      if (rise > 0) {
        ctx.save(); ctx.beginPath(); ctx.rect(x - size * 1.5, y - size * 3, size * 3, size * 3); ctx.clip();
        drawZombie(x, y + (1 - rise) * size * 1.15, size, P, zb); ctx.restore();
      }
      if (rise > 0.02 && rise < 0.9) {
        ctx.fillStyle = SCENES[st.scene].mound;
        for (let i = 0; i < 9; i++) { const a = hash(zb.idx * 20 + i), q = clamp(rise * 1.4 - a * 0.2, 0, 1);
          ctx.beginPath(); ctx.arc(x + (a - 0.5) * size * 0.9 * q, y - size * 0.45 * Math.sin(Math.PI * q) * (0.5 + hash(i + 5)), size * 0.018, 0, TAU); ctx.fill(); }
      }
    } else drawZombie(x, y, size, P, zb);
    const moundA = sec === 'title' || sec === 'rise' ? 1 : sec === 'dance' ? 1 - clamp((T - 9) / 2, 0, 1) : 0;
    if (moundA > 0 && !idle) drawMound(zb.x, zb.y, zb.size, moundA);
  }

  // Konfetti im Finale
  if (sec === 'finale' || sec === 'end') {
    const tf = T - (st.len - 6), u = Math.min(W, H), cols = SCENES[st.scene].light.concat(['#ffffff', '#ff8f6b']);
    for (let i = 0; i < 110; i++) {
      const y = -H * 0.1 - hash(i + 100) * H * 0.4 + tf * (0.18 + hash(i + 50) * 0.25) * H;
      if (y < -20 || y > H) continue;
      const x = hash(i) * W + Math.sin(tf * 3 + i) * u * 0.02;
      ctx.save(); ctx.translate(x, y); ctx.rotate(tf * 4 + i); ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(-u * 0.007, -u * 0.0035, u * 0.014, u * 0.007); ctx.restore();
    }
  }

  // Texte (ohne Kamera)
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(vig, 0, 0);
  const u = Math.min(W, H);
  if (sec === 'title') drawTitle(T);
  if (sec === 'finale' || sec === 'end') {
    const a = ease((T - (st.len - 6)) / 0.5) * (sec === 'end' ? 1 - ease(sp / 0.5) : 1);
    if (a > 0) wobbleText('Tschüss!', W / 2, H * 0.2, u * 0.13 * (1 + 0.06 * st.kick), '#ffe45f', a, T);
  }
  if (sec === 'end') {
    ctx.globalAlpha = ease(sp / 0.6); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = ease((sp - 0.3) / 0.4);
    ctx.textAlign = 'center'; ctx.fillStyle = '#b6ff7a'; ctx.font = `${u * 0.16}px ${FT}`; ctx.fillText('ENDE', W / 2, H * 0.52);
    ctx.fillStyle = '#9a9aa8'; ctx.font = `700 ${u * 0.035}px ${FS}`; ctx.fillText('Ein AKM-Film', W / 2, H * 0.62);
    ctx.globalAlpha = 1;
  }
  if (!idle && T < 0.6) { ctx.globalAlpha = 1 - T / 0.6; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
}
function wobbleText(text, cx, cy, size, fill, alpha, t) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.font = `${size}px ${FT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  let total = ctx.measureText(text).width;
  if (total > W * 0.9) { size *= (W * 0.9) / total; ctx.font = `${size}px ${FT}`; total = ctx.measureText(text).width; }
  let x = cx - total / 2;
  ctx.lineWidth = size * 0.1; ctx.strokeStyle = '#1a0f2a'; ctx.lineJoin = 'round'; ctx.fillStyle = fill;
  [...text].forEach((ch, i) => {
    const w = ctx.measureText(ch).width, y = cy + Math.sin(t * 4 + i * 0.7) * size * 0.06;
    ctx.strokeText(ch, x, y); ctx.fillText(ch, x, y); x += w;
  });
  ctx.restore();
}
function drawTitle(T) {
  const a = ease(T / 0.6) * ease((4 - T) / 0.6), u = Math.min(W, H);
  wobbleText($('#titleIn').value.trim() || 'Die Zombie-Disco', W / 2, H * 0.4, u * 0.15, '#b6ff7a', a, T);
  const name = $('#nameIn').value.trim();
  const sub = name ? `mit ${name} und der Zombie-Bande` : 'mit der Zombie-Bande';
  ctx.save(); ctx.globalAlpha = a * ease((T - 0.6) / 0.6); ctx.textAlign = 'center';
  ctx.font = `700 ${u * 0.05}px ${FS}`; ctx.lineWidth = u * 0.008; ctx.strokeStyle = '#1a0f2a'; ctx.lineJoin = 'round';
  ctx.strokeText(sub, W / 2, H * 0.5); ctx.fillStyle = '#fff'; ctx.fillText(sub, W / 2, H * 0.5);
  ctx.restore();
}

/* ---------- Musik ---------- */
let actx = null, master = null, recDest = null, analyser = null, freq = null, noiseBuf = null, songSrc = null, bassBins = [1, 4];
const song = new Audio(); song.preload = 'auto';
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const MEL = [[69, -1, 72, -1, 76, -1, 81, -1, 80, -1, 76, -1, 72, -1, -1, -1], [65, -1, 69, -1, 72, -1, 77, -1, 76, -1, 72, -1, 69, -1, -1, -1],
  [74, -1, 77, -1, 81, -1, 77, -1, 74, -1, 72, -1, 71, -1, 69, -1], [68, -1, 71, -1, 74, -1, 76, -1, 80, -1, -1, -1, 76, -1, -1, -1]];
const BASS = [45, 41, 38, 40];
const CHORD = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]];

function ensureAudio() {
  if (actx) return;
  actx = new AudioContext();
  master = actx.createGain(); master.gain.value = 0.8;
  const comp = actx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(actx.destination);
  recDest = actx.createMediaStreamDestination(); comp.connect(recDest);
  analyser = actx.createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0.5; comp.connect(analyser);
  freq = new Uint8Array(analyser.frequencyBinCount);
  const hz = actx.sampleRate / analyser.fftSize; bassBins = [Math.max(1, Math.round(40 / hz)), Math.max(2, Math.round(150 / hz))];
  noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  songSrc = actx.createMediaElementSource(song); songSrc.connect(master);
}
const music = {
  timer: 0, step: 0, next: 0, t0: 0, bpm: 116, D: 60, endDone: false, bus: null,
  start(t0, bpm, D) {
    this.stop(); this.t0 = t0; this.bpm = bpm; this.D = D; this.step = 0; this.next = t0; this.endDone = false;
    this.bus = actx.createGain(); this.bus.connect(master);
    this.timer = setInterval(() => this.tick(), 25); this.tick();
  },
  stop() {
    clearInterval(this.timer); this.timer = 0;
    if (this.bus) { const old = this.bus; old.gain.setTargetAtTime(0, actx.currentTime, 0.03); setTimeout(() => old.disconnect(), 400); this.bus = null; }
  },
  tick() {
    if (!this.bus) return;
    const ahead = actx.currentTime + (document.hidden ? 1.5 : 0.15), sp = 15 / this.bpm;
    while (this.next < ahead) { this.play(this.step, this.next, sp); this.step++; this.next += sp; }
  },
  osc(type, f, t, dur, vol) {
    const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur + 0.05);
  },
  kick(t, v) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.35);
  },
  noise(t, dur, vol, type, f, q) {
    const s = actx.createBufferSource(), fl = actx.createBiquadFilter(), g = actx.createGain();
    s.buffer = noiseBuf; fl.type = type; fl.frequency.value = f; fl.Q.value = q || 0.7;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(this.bus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  },
  clap(t) { this.noise(t, 0.16, 0.5, 'bandpass', 1400, 1.2); this.noise(t + 0.012, 0.12, 0.3, 'bandpass', 2000, 1); },
  hat(t, v) { this.noise(t, 0.045, v, 'highpass', 7500); },
  bass(m, t, dur, v) {
    const o = actx.createOscillator(), f = actx.createBiquadFilter(), g = actx.createGain();
    o.type = 'square'; o.frequency.value = mtof(m); f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(220, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur + 0.05);
  },
  lead(m, t, dur) { this.osc('square', mtof(m), t, dur, 0.05); this.osc('triangle', mtof(m) * 2, t, dur * 0.7, 0.03); },
  organ(ch, t, dur, v) {
    for (const m of ch) {
      const o = actx.createOscillator(), f = actx.createBiquadFilter(), g = actx.createGain();
      o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = (Math.random() - 0.5) * 12; f.type = 'lowpass'; f.frequency.value = 1100;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.08); g.gain.setValueAtTime(v, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(f); f.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur + 0.05);
    }
  },
  ghost(t, dur) {
    const o = actx.createOscillator(), l = actx.createOscillator(), lg = actx.createGain(), g = actx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(mtof(76), t); o.frequency.linearRampToValueAtTime(mtof(81), t + dur * 0.3); o.frequency.linearRampToValueAtTime(mtof(72), t + dur);
    l.frequency.value = 5.5; lg.gain.value = 9; l.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.08, t + dur * 0.25); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.bus); o.start(t); l.start(t); o.stop(t + dur + 0.05); l.stop(t + dur + 0.05);
  },
  bell(m, t) { this.osc('sine', mtof(m), t, 2.5, 0.12); this.osc('sine', mtof(m) * 2.76, t, 1.2, 0.04); },
  play(step, time, sp) {
    const ft = time - this.t0, D = this.D;
    if (ft >= D - 2) { if (!this.endDone) { this.endDone = true; this.organ([57, 60, 64, 69], time, 2.2, 0.05); this.bell(81, time); this.kick(time, 0.8); } return; }
    const s = step % 16, bar = Math.floor(step / 16) % 4;
    const sec = ft < 4 ? 0 : ft < 9 ? 1 : ft < D - 6 ? 2 : 3;
    if (sec === 0) {
      if (s === 0) this.organ(CHORD[bar], time, sp * 16, 0.04);
      if (s % 8 === 0) this.bass(BASS[bar], time, sp * 6, 0.16);
      return;
    }
    if (sec === 1) {
      if (s % 4 === 0) this.kick(time, 0.7);
      if (s % 2 === 0) this.bass(BASS[bar] + (s % 4 ? 12 : 0), time, sp * 1.8, 0.2);
      if (s === 0 && bar % 2 === 0) this.ghost(time, sp * 14);
      if (s === 12) this.hat(time, 0.08);
      return;
    }
    if (s % 4 === 0) this.kick(time, 0.9);
    if (s === 4 || s === 12) this.clap(time);
    if (s % 4 === 2) this.hat(time, 0.14); else if (s % 2 === 1) this.hat(time, 0.05);
    if (s % 2 === 0) this.bass(BASS[bar] + (s % 4 ? 12 : 0), time, sp * 1.7, 0.22);
    const melOn = sec === 3 || Math.floor(step / 64) % 2 === 0, n = MEL[bar][s];
    if (melOn && n > 0) this.lead(n + (sec === 3 ? 12 : 0), time, sp * 1.8);
    if (!melOn && (s === 0 || s === 10)) this.organ(CHORD[bar], time, sp * 4, 0.03);
    if (!melOn && s === 0 && bar === 0) this.ghost(time, sp * 12);
  },
};

function analyse(dt, now) {
  if (!analyser) { st.kick *= Math.exp(-dt * 7); return; }
  analyser.getByteFrequencyData(freq);
  let sum = 0; for (let i = bassBins[0]; i < bassBins[1]; i++) sum += freq[i];
  const bass = sum / ((bassBins[1] - bassBins[0]) * 255);
  st.bassAvg += (bass - st.bassAvg) * Math.min(1, dt * 2.5);
  if (bass > st.bassAvg * 1.25 && bass > 0.25 && bass > st.prevBass && now - st.lastBeat > 0.22) { st.kick = 1; st.lastBeat = now; }
  st.prevBass = bass; st.kick *= Math.exp(-dt * 7);
}

/* ---------- Abspielen ---------- */
function filmTime() {
  if (!st.playing) return -1;
  if (st.useSong) return song.currentTime;
  const lat = st.recording ? 0 : (actx.outputLatency || 0) + (actx.baseLatency || 0);
  return Math.max(0, actx.currentTime - st.t0 - lat);
}
function computeLen() {
  const v = $('#len').value;
  if (v === 'song') return st.useSong && song.duration ? Math.max(20, song.duration) : 60;
  return +v;
}
async function startFilm() {
  ensureAudio(); await actx.resume();
  halt();
  st.len = computeLen(); buildZombies();
  if (st.useSong) { song.currentTime = 0; await song.play(); }
  else { st.t0 = actx.currentTime + 0.12; music.start(st.t0, st.bpm, st.len); }
  st.playing = true;
  $('#bigPlay').hidden = true; $('#stopBtn').disabled = false; $('#playBtn').disabled = true;
}
function halt() {
  st.playing = false; music.stop(); song.pause();
  $('#bigPlay').hidden = false; $('#stopBtn').disabled = true; $('#playBtn').disabled = false;
}
function stopFilm() { halt(); if (st.recording) stopRec(); }
$('#playBtn').addEventListener('click', () => { if (!st.recording) startFilm(); });
$('#bigPlay').addEventListener('click', () => { if (!st.recording) startFilm(); });
$('#stopBtn').addEventListener('click', stopFilm);

/* ---------- Bedienung ---------- */
$('#moves').innerHTML = MOVES.map((m) => `<label><input type="checkbox" id="mv-${m.id}" checked> ${m.name}</label>`).join('');
$('#scenes').addEventListener('click', (e) => {
  const btn = e.target.closest('.preset'); if (!btn) return;
  st.scene = btn.dataset.s;
  document.querySelectorAll('#scenes .preset').forEach((x) => x.classList.toggle('active', x === btn));
  renderBg();
});
$('#count').addEventListener('input', (e) => { st.n = +e.target.value; $('#countOut').textContent = st.n; buildZombies(); });
$('#hats').addEventListener('change', (e) => { st.hats = e.target.checked; buildZombies(); });
$('#shuffle').addEventListener('click', () => { st.seed++; buildZombies(); });
$('#bpm').addEventListener('input', (e) => { st.bpm = +e.target.value; $('#bpmOut').textContent = st.bpm; if (st.playing && !st.useSong) setStatus('Neues Tempo gilt ab dem nächsten Abspielen.'); });
$('#mixMoves').addEventListener('click', () => {
  const a = st.order; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  setStatus('Tanzfolge: ' + a.map((id) => MOVES.find((m) => m.id === id).name).join(' → '));
});
let taps = [];
$('#tap').addEventListener('click', () => {
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now); if (taps.length > 6) taps.shift();
  if (taps.length >= 3) {
    const bpm = Math.round(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
    st.bpm = clamp(bpm, 80, 150); $('#bpm').value = st.bpm; $('#bpmOut').textContent = st.bpm;
    setStatus(`Tempo: ${st.bpm} BPM`);
  } else setStatus('Weiter im Takt tippen …');
});
$('#songFile').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  if (song.src) URL.revokeObjectURL(song.src);
  song.src = URL.createObjectURL(f); // gestreamt, nicht komplett in den RAM geladen
  $('#songRadio').disabled = false; $('#songRadio').checked = true; st.useSong = true;
  setStatus(`Lied geladen: ${f.name}. Jetzt das Tempo antippen.`);
});
document.querySelectorAll('input[name=mus]').forEach((r) => r.addEventListener('change', () => { st.useSong = $('#songRadio').checked; }));
song.addEventListener('ended', () => { if (st.playing) stopFilm(); });

const RATIOS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1] };
function applyFormat() {
  const [a, b] = RATIOS[$('#format').value], short = +$('#res').value;
  if (a >= b) { H = short; W = Math.round((short * a) / b); } else { W = short; H = Math.round((short * b) / a); }
  W &= ~1; H &= ~1; canvas.width = W; canvas.height = H;
  $('#stageCap').textContent = `Vorschau · ${$('#format').value} · ${W} × ${H}`;
  renderBg(); buildZombies();
}
['#format', '#res'].forEach((s) => $(s).addEventListener('change', () => { if (!st.playing) applyFormat(); }));
$('#fsBtn').addEventListener('click', () => { if (canvas.requestFullscreen) canvas.requestFullscreen().catch(() => {}); });

/* ---------- Export ---------- */
let rec = null;
const MIMES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
async function startRec() {
  if (!window.MediaRecorder) { setStatus('Aufnahme geht in diesem Browser nicht. Bitte Chrome oder Edge nutzen.'); return; }
  ensureAudio(); await actx.resume();
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) { setStatus('Kein passendes Videoformat gefunden.'); return; }
  const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
  const fileName = `${($('#titleIn').value.trim() || 'Zombie-Disco').replace(/[\\/:*?"<>|]+/g, '_')}.${ext}`;
  let writable = null;
  if (window.showSaveFilePicker) {
    try {
      const h = await showSaveFilePicker({ suggestedName: fileName, types: [{ description: 'Video', accept: { [mime.split(';')[0]]: ['.' + ext] } }] });
      writable = await h.createWritable();
    } catch (err) { if (err.name === 'AbortError') return; }
  }
  halt(); applyFormat();
  const vTrack = canvas.captureStream(+$('#fps').value).getVideoTracks()[0];
  const stream = new MediaStream([vTrack, ...recDest.stream.getAudioTracks()]);
  rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: H >= 1080 || W >= 1080 ? 12e6 : 7e6, audioBitsPerSecond: 256000 });
  let chain = Promise.resolve(); const chunks = [];
  rec.ondataavailable = (ev) => { if (!ev.data.size) return; if (writable) chain = chain.then(() => writable.write(ev.data)); else chunks.push(ev.data); };
  rec.onstop = async () => {
    vTrack.stop(); await chain;
    if (writable) { await writable.close(); setStatus(`Fertig gespeichert: ${fileName}`); }
    else {
      const url = URL.createObjectURL(new Blob(chunks, { type: mime.split(';')[0] }));
      const a = document.createElement('a'); a.href = url; a.download = fileName; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000); setStatus(`Fertig: ${fileName} (Download)`);
    }
    rec = null;
  };
  st.recording = true;
  const btn = $('#recBtn'); btn.classList.add('recording'); btn.textContent = '■ Aufnahme stoppen';
  ['#format', '#res', '#fps', '#len'].forEach((s) => { $(s).disabled = true; });
  rec.start(1000);
  await startFilm();
  setStatus(`Aufnahme läuft (${Math.round(st.len)} Sek.${writable ? ', schreibt direkt auf die Platte' : ''}). Tab bitte im Vordergrund lassen.`);
}
function stopRec() {
  if (!st.recording) return;
  st.recording = false;
  if (rec && rec.state !== 'inactive') rec.stop();
  const btn = $('#recBtn'); btn.classList.remove('recording'); btn.textContent = '● Film aufnehmen und speichern';
  ['#format', '#res', '#fps', '#len'].forEach((s) => { $(s).disabled = false; });
  setStatus('Speichere …');
  halt();
}
$('#recBtn').addEventListener('click', () => (st.recording ? stopRec() : startRec()));
document.addEventListener('visibilitychange', () => { if (document.hidden && st.recording) setStatus('⚠ Tab war im Hintergrund, der Film kann dort ruckeln.'); });

/* ---------- Schleife ---------- */
let last = performance.now(), fpsAcc = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  analyse(dt, now / 1000);
  let T = filmTime();
  if (st.playing && T >= st.len) { stopFilm(); T = -1; }
  render(T, now / 1000);
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) { $('#fpsLbl').textContent = `${Math.round(fpsN / fpsAcc)} fps`; fpsAcc = 0; fpsN = 0; }
  requestAnimationFrame(frame);
}

let framed = false; try { framed = window.top !== window.self; } catch { framed = true; }
if (framed) { document.querySelector('.back').hidden = true; setStatus('Vorschau-Modus: Hier sind Speichern und Vollbild ggf. gesperrt. Für alles die Web-App direkt im Browser öffnen.'); }
applyFormat();
requestAnimationFrame(frame);
}
