// AKM KI-Clips: steuert die lokale KI-Engine (ComfyUI + Wan 2.1 1,3B) und zeigt die Clips an.
'use strict';
const $ = (s) => document.querySelector(s);
const K = window.akmKI || null; // nur in der Desktop-App AKM Studio vorhanden
let ENGINE = 'http://127.0.0.1:8199';
const CLIENT = 'akm-' + Math.random().toString(36).slice(2);
const LS = 'akm-ki-v1';

const MODEL = { unet: 'wan2.1_t2v_1.3B_fp16.safetensors', clip: 'umt5_xxl_int8_convrot.safetensors', vae: 'wan_2.1_vae.safetensors' };
const FPS = 16; // Wan 2.1 erzeugt 16 Bilder pro Sekunde
const SIZES = {
  draft: { '16:9': [512, 288], '9:16': [288, 512], '1:1': [384, 384] },
  std: { '16:9': [832, 480], '9:16': [480, 832], '1:1': [624, 624] },
};
const NEG_BASE = 'text, watermark, logo, subtitles, signature, blurry, low quality, jpeg artifacts, deformed, distorted, extra limbs, '
  + 'bad anatomy, static image, still frame, overexposed, washed out colors, flickering';
const PRESETS = {
  andykay: {
    prompt: 'Brutalist industrial interior at night, slow dolly shot past tall weathered concrete pillars, thin copper rings glowing softly in the dark, '
      + 'rusted red horizontal bars, floating dust in volumetric light beams, deep brown and black palette with warm copper highlights, '
      + 'hypnotic and calm, smooth cinematic camera movement, 35mm film grain',
    negative: NEG_BASE + ', people, bright daylight, saturated colors' },
  comrade: {
    prompt: 'Black and white 1980s industrial landscape at night, steel mining headframe and cooling towers, drifting smoke, '
      + 'floodlights over a concrete wall, a single red star glowing on a tower, high contrast grainy film, Eastern Bloc constructivist mood, '
      + 'slow push-in camera',
    negative: NEG_BASE + ', color, modern buildings, cars' },
  akunit: {
    prompt: 'Lone figure in a long black coat standing in a vast corridor of giant black monoliths, black eclipse sun with a bright white corona '
      + 'at the end of the corridor, thick fog, wet reflective ground, monochrome black and white with a subtle red glow, slow forward camera, '
      + 'melancholic and epic, film grain',
    negative: NEG_BASE + ', bright colors, crowd, daylight' },
  phaseforge: {
    prompt: 'Dark underground bunker corridor with rusted black steel walls, glowing orange embers drifting through the air, orange industrial '
      + 'lamps flickering, heavy metal doors, thick haze, raw dark techno atmosphere, black metal look lit only by orange light, '
      + 'slow push-in camera, gritty 16mm film',
    negative: NEG_BASE + ', blue light, people, clean surfaces' },
  zombie: {
    prompt: 'Cute friendly cartoon zombies dancing happily at a colorful night-time disco party in a graveyard, big round eyes, big smiles, '
      + 'green skin, party hats, glowing pumpkins and fairy lights, full moon, bright playful colors, 3D animated family film style, '
      + 'cheerful and funny, smooth camera',
    negative: NEG_BASE + ', scary, horror, blood, gore, violence, realistic, dark, creepy faces, teeth, weapons' },
};

const store = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } })();
store.clips = store.clips || [];
const save = () => localStorage.setItem(LS, JSON.stringify(store));

let preset = store.preset || 'andykay';
let online = false, busy = false, kiState = null, current = null;

/* ---------- Engine-Status ---------- */
function fmtGB(b) { return (b / 1073741824).toFixed(1).replace('.', ',') + ' GB'; }
async function ping() {
  try {
    const r = await fetch(ENGINE + '/system_stats', { cache: 'no-store' });
    if (!r.ok) throw 0;
    const s = (await r.json()).system;
    online = true;
    const used = s.ram_total - s.ram_free;
    $("#ramLbl").textContent = `${fmtGB(used)} von ${fmtGB(s.ram_total)} im System belegt`;
    $('#ramBar').style.width = Math.min(100, used / s.ram_total * 100).toFixed(1) + '%';
  } catch {
    online = false;
    $('#ramLbl').textContent = 'Engine aus, belegt keinen Speicher';
    $('#ramBar').style.width = '0%';
  }
  render();
  return online;
}

function render() {
  const st = kiState;
  const setupRunning = st && st.state === 'einrichten';
  const ready = K ? !!(st && st.installed) : online;
  let label = online ? 'Bereit' : 'Aus';
  if (st && st.state === 'startet' && !online) label = 'Startet …';
  if (setupRunning) label = 'Wird eingerichtet …';
  if (K && st && !st.installed && !setupRunning) label = 'Noch nicht eingerichtet';
  if (!K && !online) label = 'Nicht verbunden';
  $('#engState').textContent = label;
  $('#setupBtn').hidden = !K || (st && st.installed) || setupRunning;
  $('#cancelSetupBtn').hidden = !setupRunning;
  $('#startBtn').disabled = !K || !ready || online || busy || (st && st.state === 'startet');
  $('#stopBtn').disabled = !K || !online || busy;
  $('#genBtn').disabled = busy || !ready || setupRunning;
  let hint = '';
  if (!K) hint = 'KI-Clips laufen in der Desktop-App AKM Studio. Dort wird die Engine mit einem Klick eingerichtet und gestartet.';
  else if (st && !st.installed && !setupRunning) {
    hint = 'Einmalig nötig: lädt die KI-Engine und das Modell Wan 2.1 (ca. 9 GB Download, 13 GB auf der Platte, je nach Internet 15–60 Minuten). '
      + `Alles liegt danach im Ordner ${st.base}.`;
    if (st.platform !== 'darwin') hint += ' Hinweis: Die Einrichtung ist für Macs mit Apple Silicon gebaut.';
  } else if (st && st.installed && !online) hint = 'Die Engine startet automatisch, wenn du einen Clip erzeugst. Solange sie aus ist, belegt sie keinen Speicher.';
  else if (online) hint = 'Während ein Clip entsteht, belegt die Engine einige GB. Andere große Programme (Browser mit vielen Tabs, DAW) am besten schließen.';
  $('#engHint').textContent = hint;
}

if (K) {
  K.onChange((st, line) => {
    kiState = st;
    if (line) appendLog(line);
    render();
  });
  K.status().then((st) => { kiState = st; ENGINE = st.url; render(); ping(); });
  K.log().then((t) => { $('#log').textContent = t || ''; });
}
function appendLog(line) {
  const el = $('#log');
  el.textContent += (el.textContent ? '\n' : '') + line;
  if (el.textContent.length > 60000) el.textContent = el.textContent.slice(-40000);
  el.scrollTop = el.scrollHeight;
  if (kiState && kiState.state === 'einrichten') {
    const m = line.match(/([\d.,]+)\s?%/);
    setStatus(line.startsWith('AKM›') ? line.replace('AKM› ', '') : (m ? `Download … ${m[1]} %` : $('#status').textContent));
  }
}
setInterval(ping, 3000); ping();

$('#setupBtn').addEventListener('click', async () => {
  $('#logBox').open = true;
  kiState = await K.setup(); render();
});
$('#cancelSetupBtn').addEventListener('click', () => K.cancelSetup());
$('#startBtn').addEventListener('click', async () => { kiState = await K.start({ safe: $('#safeMode').checked }); render(); });
$('#stopBtn').addEventListener('click', async () => { kiState = await K.stop(); render(); });
$('#folderBtn').addEventListener('click', () => { if (K) K.openFolder(); else setStatus('Den Ordner kann nur die Desktop-App öffnen.'); });
$('#folderBtn').hidden = !K;

async function ensureEngine() {
  if (await ping()) return true;
  if (!K) throw new Error('Keine Engine erreichbar. Bitte die Desktop-App AKM Studio verwenden.');
  setStatus('Starte die Engine …');
  kiState = await K.start({ safe: $('#safeMode').checked });
  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    await new Promise((r) => setTimeout(r, 1500));
    if (await ping()) return true;
    if (kiState && kiState.state === 'fehler') break;
  }
  $('#logBox').open = true;
  throw new Error('Die Engine ist nicht gestartet. Details stehen im Protokoll.');
}

/* ---------- Projekt & Prompt ---------- */
function applyPreset(p, keepText) {
  preset = p; store.preset = p; save();
  document.querySelectorAll('.preset').forEach((b) => b.classList.toggle('active', b.dataset.p === p));
  if (!keepText) { $('#prompt').value = PRESETS[p].prompt; $('#negative').value = PRESETS[p].negative; }
}
document.querySelectorAll('.preset').forEach((b) => b.addEventListener('click', () => applyPreset(b.dataset.p)));
['prompt', 'negative'].forEach((id) => $('#' + id).addEventListener('input', () => { store[id] = $('#' + id).value; save(); }));
applyPreset(preset, !!store.prompt);
if (store.prompt) { $('#prompt').value = store.prompt; $('#negative').value = store.negative || PRESETS[preset].negative; }

/* ---------- Workflow für ComfyUI ---------- */
function workflow({ prompt, negative, w, h, frames, steps, seed, prefix }) {
  return {
    1: { class_type: 'UNETLoader', inputs: { unet_name: MODEL.unet, weight_dtype: 'default' } },
    2: { class_type: 'CLIPLoader', inputs: { clip_name: MODEL.clip, type: 'wan', device: 'default' } },
    3: { class_type: 'VAELoader', inputs: { vae_name: MODEL.vae } },
    4: { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['2', 0] } },
    5: { class_type: 'CLIPTextEncode', inputs: { text: negative, clip: ['2', 0] } },
    6: { class_type: 'ModelSamplingSD3', inputs: { model: ['1', 0], shift: 8 } },
    7: { class_type: 'EmptyHunyuanLatentVideo', inputs: { width: w, height: h, length: frames, batch_size: 1 } },
    8: { class_type: 'KSampler', inputs: { model: ['6', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['7', 0],
      seed, steps, cfg: 6, sampler_name: 'uni_pc', scheduler: 'simple', denoise: 1 } },
    9: { class_type: 'VAEDecode', inputs: { samples: ['8', 0], vae: ['3', 0] } },
    10: { class_type: 'CreateVideo', inputs: { images: ['9', 0], fps: FPS } },
    11: { class_type: 'SaveVideo', inputs: { video: ['10', 0], filename_prefix: prefix, format: 'mp4', 'format.codec': 'h264' } },
  };
}

/* ---------- Erzeugen ---------- */
const setStatus = (t) => { $('#status').textContent = t; };
const setProg = (f) => { $('#progBar').style.width = (Math.max(0, Math.min(1, f)) * 100).toFixed(1) + '%'; };
const PHASE = { 1: 'Lade Modell …', 2: 'Lade Text-Encoder …', 3: 'Lade VAE …', 4: 'Verstehe den Prompt …', 5: 'Verstehe den Prompt …',
  8: 'Erzeuge Bilder', 9: 'Setze die Bilder zusammen …', 10: 'Erstelle das Video …', 11: 'Speichere …' };

let ws = null, runId = null, t0 = 0, stepT0 = 0;
function openWS() {
  return new Promise((res, rej) => {
    if (ws && ws.readyState === 1) return res();
    ws = new WebSocket(ENGINE.replace('http', 'ws') + '/ws?clientId=' + CLIENT);
    ws.onopen = () => res();
    ws.onerror = () => rej(new Error('Keine Verbindung zur Engine.'));
    ws.onmessage = (ev) => { if (typeof ev.data === 'string') onMsg(JSON.parse(ev.data)); };
  });
}

function onMsg({ type, data }) {
  if (!runId || (data && data.prompt_id && data.prompt_id !== runId)) return;
  if (type === 'executing' && data.node) {
    setStatus(PHASE[data.node] || 'Arbeite …');
    if (data.node === '8') stepT0 = Date.now();
    if (data.node === '9') setProg(0.93);
  } else if (type === 'progress' && String(data.node) === '8') {
    const done = data.value, all = data.max;
    const per = done > 0 ? (Date.now() - stepT0) / done : 0;
    const rest = per ? Math.round(per * (all - done) / 1000) : 0;
    setStatus(`Erzeuge Bilder · Schritt ${done} von ${all}` + (rest ? ` · noch ca. ${rest >= 60 ? Math.round(rest / 60) + ' Min.' : rest + ' s'}` : ''));
    setProg(0.08 + 0.85 * done / all);
  } else if (type === 'executed' && String(data.node) === '11') {
    const f = (data.output && (data.output.images || data.output.videos) || [])[0];
    if (f) finish(f);
  } else if (type === 'execution_error') {
    fail(new Error(data.exception_message || 'Fehler in der Engine.'));
  } else if (type === 'execution_interrupted') {
    fail(new Error('Abgebrochen.'));
  }
}

async function generate() {
  const prompt = $('#prompt').value.trim();
  if (!prompt) { setStatus('Bitte einen Prompt eingeben.'); return; }
  busy = true; render(); setProg(0.02);
  $('#abortBtn').hidden = false;
  try {
    await ensureEngine();
    await openWS();
    const [w, h] = SIZES[$('#quality').value][$('#format').value];
    if ($('#seedRnd').checked) $('#seed').value = Math.floor(Math.random() * 2 ** 32);
    const job = { prompt, negative: $('#negative').value.trim() || NEG_BASE, w, h, frames: +$('#length').value,
      steps: +$('#steps').value, seed: +$('#seed').value, prefix: `AKM/${preset}` };
    setStatus('Auftrag geht an die Engine …');
    const r = await fetch(ENGINE + '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: workflow(job), client_id: CLIENT }) });
    const j = await r.json();
    if (!r.ok || j.error) {
      const nodeErr = j.node_errors && Object.values(j.node_errors)[0];
      throw new Error((j.error && j.error.message) + (nodeErr ? ': ' + nodeErr.errors.map((e) => e.details || e.message).join(', ') : ''));
    }
    runId = j.prompt_id; t0 = Date.now();
    current = { ...job, preset, time: Date.now() };
  } catch (e) { fail(e); }
}

async function finish(f) {
  const secs = Math.round((Date.now() - t0) / 1000);
  const clip = { ...current, file: f.filename, sub: f.subfolder || '', took: secs };
  delete clip.negative;
  store.clips.unshift(clip); store.clips = store.clips.slice(0, 60); save();
  runId = null; busy = false; setProg(1);
  setStatus(`Fertig in ${secs >= 60 ? Math.floor(secs / 60) + ' Min. ' + (secs % 60) + ' s' : secs + ' s'}.`);
  $('#abortBtn').hidden = true;
  showClip(clip); listClips();
  if (K && $('#autoStop').checked) { kiState = await K.stop(); setStatus($('#status').textContent + ' Engine beendet, Speicher ist frei.'); }
  render();
}

function fail(e) {
  runId = null; busy = false; setProg(0);
  $('#abortBtn').hidden = true;
  let msg = e.message || String(e);
  if (/out of memory|MPS backend out of memory|Insufficient Memory/i.test(msg)) msg = 'Zu wenig Arbeitsspeicher. Bitte Entwurfsqualität oder eine kürzere Länge wählen und andere Programme schließen.';
  setStatus('⚠ ' + msg);
  render();
}

$('#genBtn').addEventListener('click', generate);
$('#abortBtn').addEventListener('click', async () => {
  try { await fetch(ENGINE + '/interrupt', { method: 'POST' }); } catch {}
  if (runId) fail(new Error('Abgebrochen.'));
});

/* ---------- Clips ---------- */
function clipURL(c) {
  // In der Desktop-App liest der lokale Server die Dateien direkt, auch wenn die Engine aus ist.
  return K ? `/ki-output/${c.sub ? encodeURIComponent(c.sub) + '/' : ''}${encodeURIComponent(c.file)}`
    : `${ENGINE}/view?filename=${encodeURIComponent(c.file)}&subfolder=${encodeURIComponent(c.sub)}&type=output`;
}
function showClip(c) {
  const v = $('#player');
  v.src = clipURL(c); v.hidden = false; v.play().catch(() => {});
  $('#hello').hidden = true; $('#stageActions').hidden = false; $('#stageCap').hidden = false;
  $('#saveBtn').href = v.src; $('#saveBtn').setAttribute('download', c.file);
  const name = { andykay: 'Andy Kay', comrade: 'Comrade East', akunit: 'AK UNIT', phaseforge: 'PHASE//FORGE', zombie: 'Zombie-Disco' }[c.preset] || '';
  $('#stageCap').textContent = `${name} · ${c.w} × ${c.h} · ${(c.frames / FPS).toFixed(1).replace('.', ',')} s · Seed ${c.seed}`;
  document.querySelectorAll('.clips button').forEach((b) => b.classList.toggle('on', b.dataset.f === c.file));
}
function listClips() {
  const ul = $('#clips'); ul.textContent = '';
  if (!store.clips.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'Noch keine Clips.'; ul.append(li); return; }
  for (const c of store.clips.slice(0, 12)) {
    const li = document.createElement('li'); const b = document.createElement('button'); b.dataset.f = c.file;
    const d = new Date(c.time);
    b.innerHTML = `<span></span><small>${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</small>`;
    b.firstChild.textContent = c.file;
    b.addEventListener('click', () => showClip(c));
    li.append(b); ul.append(li);
  }
}
listClips();
if (store.clips[0]) showClip(store.clips[0]);

$('#useBtn').addEventListener('click', async () => {
  try {
    const blob = await (await fetch($('#player').src)).blob();
    await new Promise((res, rej) => {
      const rq = indexedDB.open('akm-studio', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('handoff');
      rq.onerror = () => rej(rq.error);
      rq.onsuccess = () => {
        const tx = rq.result.transaction('handoff', 'readwrite');
        tx.objectStore('handoff').put(blob, 'clip');
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      };
    });
    location.href = '../visualizer/#ki';
  } catch (e) { setStatus('⚠ Clip konnte nicht übergeben werden: ' + e.message); }
});

render();
