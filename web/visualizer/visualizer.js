// AKM Visualizer: Beat-synchrone Musikvideos.
// Rendering per WebGL2-Shader auf der GPU, Audio wird gestreamt (nicht dekodiert in den RAM),
// Export per MediaRecorder (Hardware-Encoder) mit direktem Schreiben auf die Festplatte.
'use strict';

const $ = (s) => document.querySelector(s);
const canvas = $('#stage');
const statusEl = $('#status');
const setStatus = (t) => { statusEl.textContent = t; };

/* ---------- WebGL ---------- */
const gl = canvas.getContext('webgl2', {
  powerPreference: 'high-performance', antialias: false, alpha: false, depth: false, stencil: false,
  premultipliedAlpha: false, preserveDrawingBuffer: false,
});
if (!gl) {
  document.body.innerHTML = '<p style="padding:30px">Dieser Browser unterstützt kein WebGL2. Bitte aktuelles Chrome, Edge, Firefox oder Safari verwenden.</p>';
  throw new Error('no webgl2');
}
$('#gpuLbl').textContent = gl.getParameter(gl.RENDERER) || 'unbekannt';

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const PRELUDE = `#version 300 es
precision highp float;
uniform vec2 uRes, uTexRes;
uniform float uTime, uBass, uMid, uHigh, uKick, uBeat, uInt, uGlitch, uStrobe, uHasTex, uHasText;
uniform sampler2D uTex, uText;
out vec4 o;
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+1.),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*n2(p); p=p*2.03+17.1; a*=.5; } return v; }
vec3 bg(vec2 uv){ vec2 s=uRes/uTexRes; float k=max(s.x,s.y); vec2 t=(uv-.5)*uRes/(uTexRes*k)+.5; return texture(uTex,t).rgb; }
`;

const MAIN = `
void main(){
  vec2 fc=gl_FragCoord.xy, uv=fc/uRes, p=(fc-.5*uRes)/min(uRes.x,uRes.y);
  vec3 c=scene(fc);
  vec4 tx=texture(uText, uv); c=mix(c, tx.rgb, tx.a*uHasText);
  c*=1.-.45*dot(p*.8,p*.8);
  c+=(h21(fc+fract(uTime)*100.)-.5)*.05;
  c+=FLASH*uStrobe*uKick*uKick*uKick;
  o=vec4(clamp(c,0.,1.),1.);
}`;

const SCENES = {
  // Andy Kay: tiefe, fließende Nebel, Teal / Violett, weiche Ringe auf der Bassdrum
  andykay: `
const vec3 FLASH=vec3(.35,.7,.9);
vec3 scene(vec2 fc){
  vec2 uv=fc/uRes, p=(fc-.5*uRes)/min(uRes.x,uRes.y);
  float t=uTime*.06; p*=rot(uTime*.02);
  float r=length(p);
  vec2 q=vec2(fbm(p*1.5+t), fbm(p*1.5-t+3.7));
  float f=fbm(p*2.2+q*2.+vec2(t*1.5,-t));
  vec3 c=mix(vec3(.005,.02,.045), vec3(.03,.3,.4), smoothstep(.2,.9,f));
  c=mix(c, vec3(.38,.1,.55), smoothstep(.55,.95,fbm(q*3.+t*2.))*.7);
  float rings=pow(sin(r*16.-uTime*1.2-uBass*3.)*.5+.5, 14.);
  c+=vec3(.2,.65,.85)*rings*(.08+uKick*.55)*smoothstep(1.1,.05,r)*uInt;
  c*=.75+uBass*.55*uInt+uMid*.2;
  c+=vec3(.6,.9,1.)*uHigh*uHigh*.15*fbm(p*30.+uTime);
  if(uHasTex>.5){ vec3 b=bg(uv+(q-.5)*.012*uInt); c=b*(.45+.6*f)*(.85+uKick*.25*uInt)+c*.55; }
  return c;
}`,
  // Comrade East: Konstruktivismus, Rot / Schwarz / Creme, Scheibe dreht pro Beat weiter
  comrade: `
const vec3 FLASH=vec3(1.,.15,.1);
vec3 scene(vec2 fc){
  vec2 uv=fc/uRes, p=(fc-.5*uRes)/min(uRes.x,uRes.y);
  p*=1.-uKick*.04*uInt;
  vec2 rp=p*rot(.6+sin(uTime*.15)*.15);
  float r=length(p), a=atan(p.y,p.x);
  vec3 red=vec3(.82,.04,.04), cream=vec3(.93,.89,.8);
  vec3 c=vec3(.025,.02,.02);
  c=mix(c, red*.28, step(.5,fract(rp.x*3.+uTime*.25))*.6);
  if(uHasTex>.5){ float l=smoothstep(.25,.75,dot(bg(uv),vec3(.3,.59,.11)));
    c=mix(c, mix(vec3(.02), mix(red,cream,step(.8,l)), l), .75); }
  float disc=smoothstep(.302,.298,r*(1.-uBass*.15*uInt));
  float wedges=step(.5,fract(a/6.28318*8.+uBeat*.0625));
  c=mix(c, mix(red,vec3(.03),wedges), disc);
  c=mix(c, cream, smoothstep(.01,0.,abs(r-.34-uKick*.05*uInt)));
  c=mix(c, cream, step(abs(rp.y+.42),.05+uMid*.02)*.92);
  c=mix(c, red, step(abs(rp.y-.5),.015));
  c*=.86+.14*sin(fc.y*1.5708);
  return c;
}`,
  // AK UNIT: Dark Wave, Neon-Grid, Sonne, VHS-Jitter
  akunit: `
const vec3 FLASH=vec3(.9,.2,.8);
vec3 scene(vec2 fc){
  fc.x+=(h21(vec2(floor(fc.y/6.),floor(uTime*24.)))-.5)*uGlitch*uKick*60.*(uRes.y/1080.);
  vec2 uv=fc/uRes, p=(fc-.5*uRes)/uRes.y;
  float hor=-.08;
  vec3 c=mix(vec3(.04,0.,.09), vec3(.32,.02,.3), smoothstep(.5,hor,p.y));
  if(uHasTex>.5){ float s=.004*(1.+uKick*2.*uGlitch);
    vec3 b=vec3(bg(uv+vec2(s,0.)).r, bg(uv).g, bg(uv-vec2(s,0.)).b);
    c=mix(c, c*.35+b*vec3(.95,.55,1.)*.85, .8*step(hor,p.y)); }
  vec2 sp=p-vec2(0.,hor+.2); float sr=length(sp);
  float sun=smoothstep(.21,.205,sr);
  sun*=mix(1., step(0.,sin(p.y*110.-uTime*1.5)), smoothstep(hor+.22,hor+.02,p.y));
  c=mix(c, mix(vec3(1.,.15,.55),vec3(1.,.75,.25),smoothstep(-.15,.2,sp.y)), sun*(.85+uBass*.3));
  c+=vec3(.9,.1,.55)*.004/(.02+sr*sr)*(1.+uBass*1.5*uInt);
  if(p.y<hor){
    float d=hor-p.y, z=.25/d, x=p.x*z, zz=z+uTime*1.6;
    float lx=smoothstep(.5-2.5*fwidth(x),.5,abs(fract(x)-.5));
    float lz=smoothstep(.5-2.5*fwidth(zz),.5,abs(fract(zz)-.5));
    float g=max(lx,lz)*exp(-z*.12);
    c=mix(vec3(.03,0.,.06), vec3(.1,.85,1.)*(.8+uKick*.8*uInt), g);
    c+=vec3(.6,.05,.5)*exp(-d*25.)*.5;
  }
  c+=smoothstep(.015,0.,abs(fract(uv.y*.5-uTime*.07)-.5))*.08*h21(fc+uTime);
  return c;
}`,
  // PHASE//FORGE: monochromer Industrie-Tunnel, Glitch-Blöcke, Invert auf jedem 8. Beat
  phaseforge: `
const vec3 FLASH=vec3(1.);
vec3 scene(vec2 fc){
  vec2 blk=floor(fc/vec2(uRes.x/14.,uRes.y/26.));
  float on=step(1.-(uGlitch*uKick*.55+uGlitch*.02), h21(blk+floor(uTime*14.)));
  fc.x+=on*(h21(blk*1.7+3.)-.5)*uRes.x*.2;
  vec2 uv=fc/uRes, p=(fc-.5*uRes)/min(uRes.x,uRes.y);
  p*=rot(sin(uTime*.1)*.1);
  float d=max(abs(p.x),abs(p.y));
  float z=.22/max(d,.002)+uTime*1.1+uBass*.4;
  float lines=smoothstep(.42,.49,abs(fract(z)-.5));
  float n=fbm(vec2(atan(p.y,p.x)*4.,z*1.5));
  vec3 c=vec3(n*.22)*smoothstep(0.,.45,d);
  c+=vec3(lines)*smoothstep(.02,.5,d)*(.25+uKick*.9*uInt);
  if(uHasTex>.5){ float l=smoothstep(.15,.85,dot(bg(uv),vec3(.3,.59,.11))); c=max(c*.7, vec3(l)*.85); }
  c=vec3(dot(c,vec3(.3333)));
  c=mix(c, 1.-c, step(.6,uKick)*step(6.5,mod(uBeat,8.))*step(.01,uGlitch));
  c*=vec3(.92,.96,1.);
  c+=on*.15;
  return c;
}`,
};

const PRESETS = {
  andykay: { artist: 'Andy Kay', intensity: 1, strobe: 0.12, glitch: 0.1,
    prompt: 'Cinematic slow dolly through an endless deep-blue nebula tunnel, bioluminescent teal and violet light filaments pulsing softly, volumetric fog, hypnotic progressive house atmosphere, ultra smooth camera motion, anamorphic lens, subtle 35mm film grain, dark moody color grade, seamless loop, no text, 4K, 24fps' },
  comrade: { artist: 'Comrade East', intensity: 1.1, strobe: 0.55, glitch: 0.2,
    prompt: '1980s industrial factory hall in high-contrast black and white, heavy machinery pistons hammering in strict rhythm, red warning lights flashing, Soviet constructivist poster aesthetic, red and black color scheme, sparks and steam, handheld 16mm film look, raw oldschool EBM mood, seamless loop, no text, 4K' },
  akunit: { artist: 'AK UNIT', intensity: 1, strobe: 0.25, glitch: 0.35,
    prompt: 'Gothic dark wave music video: lone figure in a long black coat standing in a rain-soaked neon city at night, magenta and cyan neon reflections on wet asphalt, slow motion, drifting fog, 1980s VHS texture, light chromatic aberration, melancholic dark synth-pop mood, cinematic lighting, seamless loop, no text, 4K' },
  phaseforge: { artist: 'PHASE//FORGE', intensity: 1.2, strobe: 0.75, glitch: 0.5,
    prompt: 'Brutalist concrete warehouse rave, white strobe lights cutting through dense haze, steel girders and chains, slow push-in camera, thin laser beams, raw underground dark techno atmosphere, monochrome high-contrast black and white, grainy 16mm, seamless loop, no text, 4K' },
};
const NEGATIVE = 'text, watermark, logo, subtitles, blurry, low quality, distorted faces, extra limbs, flicker';

function compile(type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
const vs = compile(gl.VERTEX_SHADER, VERT);
const UNIFORMS = ['uRes', 'uTexRes', 'uTime', 'uBass', 'uMid', 'uHigh', 'uKick', 'uBeat', 'uInt', 'uGlitch', 'uStrobe', 'uHasTex', 'uHasText', 'uTex', 'uText'];
const programs = {};
for (const [name, body] of Object.entries(SCENES)) {
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, PRELUDE + body + MAIN));
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (const n of UNIFORMS) u[n] = gl.getUniformLocation(p, n);
  programs[name] = { p, u };
}

// Bildschirmfüllendes Dreieck
const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

function makeTex() {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  return t;
}
const bgTex = makeTex();
const textTex = makeTex();
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

/* ---------- Zustand ---------- */
const state = {
  preset: 'andykay', hasTex: 0, texW: 1, texH: 1, bgVideo: null,
  bass: 0, mid: 0, high: 0, bassAvg: 0, prevBass: 0, kick: 0, beats: 0, lastBeat: -1,
  recording: false,
};

/* ---------- Audio ---------- */
const audio = new Audio();
audio.preload = 'auto';
let actx = null, analyser = null, elemSrc = null, liveSrc = null, liveStream = null, recDest = null, freq = null;
let bands = null;

function ensureAudio() {
  if (actx) return;
  actx = new AudioContext({ latencyHint: 'playback' });
  analyser = actx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.55;
  recDest = actx.createMediaStreamDestination();
  elemSrc = actx.createMediaElementSource(audio);
  elemSrc.connect(analyser); elemSrc.connect(actx.destination); elemSrc.connect(recDest);
  freq = new Uint8Array(analyser.frequencyBinCount);
  const hz = actx.sampleRate / analyser.fftSize;
  const r = (a, b) => [Math.max(1, Math.round(a / hz)), Math.max(2, Math.round(b / hz))];
  bands = { bass: r(35, 150), mid: r(300, 2000), high: r(4000, 12000) };
}

function bandAvg([a, b]) { let s = 0; for (let i = a; i < b; i++) s += freq[i]; return s / ((b - a) * 255); }

function analyse(dt, now) {
  if (!analyser) { state.kick *= Math.exp(-dt * 7); return; }
  analyser.getByteFrequencyData(freq);
  const bass = bandAvg(bands.bass), mid = bandAvg(bands.mid), high = bandAvg(bands.high);
  const k = Math.min(1, dt * 12);
  state.bass += (bass - state.bass) * k; state.mid += (mid - state.mid) * k; state.high += (high - state.high) * k;
  state.bassAvg += (bass - state.bassAvg) * Math.min(1, dt * 2.5);
  const sens = +$('#sens').value;
  if (bass > state.bassAvg * sens && bass > 0.22 && bass > state.prevBass && now - state.lastBeat > 0.22) {
    state.kick = 1; state.beats++; state.lastBeat = now;
  }
  state.prevBass = bass;
  state.kick *= Math.exp(-dt * 7);
}

let trackName = '';
$('#audioFile').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  stopLive();
  if (audio.src) URL.revokeObjectURL(audio.src);
  audio.src = URL.createObjectURL(f); // gestreamt von der Platte, kein Dekodieren in den RAM
  trackName = f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
  $('#titleIn').value = trackName.replace(/^.*?\s-\s/, '');
  $('#playBtn').disabled = false; $('#seek').disabled = false; $('#recBtn').disabled = false;
  $('#hello').hidden = true;
  setStatus('Track geladen: ' + f.name);
  drawText();
});

$('#playBtn').addEventListener('click', async () => {
  ensureAudio(); await actx.resume();
  if (audio.paused) audio.play(); else audio.pause();
});
audio.addEventListener('play', () => { $('#playBtn').textContent = '❚❚'; if (state.bgVideo) state.bgVideo.play(); });
audio.addEventListener('pause', () => { $('#playBtn').textContent = '▶'; if (state.bgVideo && !liveSrc) state.bgVideo.pause(); });
audio.addEventListener('ended', () => { if (state.recording && !liveSrc) stopRec(); });
$('#seek').addEventListener('input', (e) => { if (audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration; });

const fmt = (s) => { s = Math.max(0, s | 0); return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; };

async function startLive() {
  ensureAudio(); await actx.resume();
  try {
    liveStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (err) { setStatus('Kein Zugriff auf den Audio-Eingang: ' + err.message); return; }
  audio.pause();
  liveSrc = actx.createMediaStreamSource(liveStream);
  liveSrc.connect(analyser); liveSrc.connect(recDest); // nicht auf die Lautsprecher: keine Rückkopplung
  $('#liveBtn').classList.add('on'); $('#liveBtn').textContent = 'Live-Eingang aktiv (beenden)';
  $('#recBtn').disabled = false; $('#hello').hidden = true;
  if (state.bgVideo) state.bgVideo.play();
  setStatus('Live-Eingang läuft. Aufnahme läuft, bis du sie stoppst.');
}
function stopLive() {
  if (!liveSrc) return;
  liveSrc.disconnect(); liveStream.getTracks().forEach((t) => t.stop());
  liveSrc = null; liveStream = null;
  $('#liveBtn').classList.remove('on'); $('#liveBtn').textContent = 'Live-Eingang (Mikro / Line-In)';
  if (!audio.src) $('#recBtn').disabled = true;
}
$('#liveBtn').addEventListener('click', () => (liveSrc ? stopLive() : startLive()));

/* ---------- Preset / Regler ---------- */
function applyPreset(name, setSliders) {
  state.preset = name;
  document.querySelectorAll('.preset').forEach((b) => b.classList.toggle('active', b.dataset.p === name));
  const P = PRESETS[name];
  if (setSliders) { $('#intensity').value = P.intensity; $('#strobe').value = P.strobe; $('#glitch').value = P.glitch; }
  $('#artistIn').value = P.artist;
  $('#promptBox').value = P.prompt + '\n\nNegative prompt: ' + NEGATIVE;
  drawText();
}
$('#presets').addEventListener('click', (e) => { const b = e.target.closest('.preset'); if (b) applyPreset(b.dataset.p, true); });
$('#copyPrompt').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#promptBox').value); setStatus('Prompt kopiert.'); }
  catch { $('#promptBox').select(); document.execCommand('copy'); setStatus('Prompt kopiert.'); }
});

/* ---------- Hintergrund ---------- */
const MAX_TEX = 2048;
$('#bgFile').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  clearBg();
  if (f.type.startsWith('video/')) {
    const v = document.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.src = URL.createObjectURL(f);
    await new Promise((res) => { v.onloadeddata = res; v.onerror = res; });
    state.bgVideo = v; state.texW = v.videoWidth || 1; state.texH = v.videoHeight || 1;
    if (!audio.paused || liveSrc) v.play(); else { v.currentTime = 0.01; }
  } else {
    let bmp = await createImageBitmap(f);
    const sc = Math.min(1, MAX_TEX / Math.max(bmp.width, bmp.height));
    if (sc < 1) { const big = bmp; bmp = await createImageBitmap(big, { resizeWidth: Math.round(big.width * sc), resizeHeight: Math.round(big.height * sc), resizeQuality: 'high' }); big.close(); }
    gl.bindTexture(gl.TEXTURE_2D, bgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    state.texW = bmp.width; state.texH = bmp.height;
    bmp.close(); // Bild liegt jetzt nur noch im Grafikspeicher
  }
  state.hasTex = 1; $('#bgClear').hidden = false;
  e.target.value = '';
});
function clearBg() {
  if (state.bgVideo) { state.bgVideo.pause(); URL.revokeObjectURL(state.bgVideo.src); state.bgVideo.removeAttribute('src'); state.bgVideo.load(); state.bgVideo = null; }
  state.hasTex = 0; $('#bgClear').hidden = true;
}
$('#bgClear').addEventListener('click', clearBg);

/* ---------- Text-Overlay (einmal zeichnen, dann als Textur auf der GPU) ---------- */
const tc = document.createElement('canvas');
const tctx = tc.getContext('2d');
function drawText() {
  tc.width = Math.round(canvas.width / 2); tc.height = Math.round(canvas.height / 2);
  const w = tc.width, h = tc.height, x = tctx;
  x.clearRect(0, 0, w, h);
  const artist = $('#artistIn').value.trim().toUpperCase();
  const title = $('#titleIn').value.trim().toUpperCase();
  if ($('#showText').checked && (artist || title)) {
    const s = Math.min(w, h) / 540, pad = 34 * s, base = h - pad;
    const ls = (v) => { if ('letterSpacing' in x) x.letterSpacing = v; };
    x.textBaseline = 'alphabetic'; x.shadowBlur = 0;
    switch (state.preset) {
      case 'andykay':
        ls(`${6 * s}px`); x.font = `300 ${30 * s}px system-ui, "Segoe UI", sans-serif`; x.fillStyle = 'rgba(225,242,255,.94)';
        x.fillText(artist, pad, base - 26 * s);
        ls(`${3 * s}px`); x.font = `400 ${14 * s}px system-ui, sans-serif`; x.fillStyle = 'rgba(120,220,235,.9)';
        x.fillText(title, pad, base);
        break;
      case 'comrade': {
        ls('0px'); x.font = `900 ${34 * s}px Impact, "Arial Narrow", "Arial Black", sans-serif`;
        const aw = x.measureText(artist).width;
        x.fillStyle = '#d10a0a'; x.fillRect(pad - 8 * s, base - 64 * s, aw + 16 * s, 42 * s);
        x.fillStyle = '#eee3cc'; x.fillText(artist, pad, base - 30 * s);
        x.font = `700 ${15 * s}px "Arial Narrow", Arial, sans-serif`; ls(`${2 * s}px`);
        const tw = x.measureText(title).width;
        x.fillStyle = '#0a0a0a'; x.fillRect(pad - 8 * s, base - 17 * s, tw + 16 * s, 24 * s);
        x.fillStyle = '#eee3cc'; x.fillText(title, pad, base);
        break; }
      case 'akunit':
        ls(`${3 * s}px`); x.font = `italic 700 ${32 * s}px "Trebuchet MS", system-ui, sans-serif`;
        x.shadowColor = 'rgba(255,40,170,.9)'; x.shadowBlur = 14 * s; x.fillStyle = '#ffd6f2';
        x.fillText(artist, pad, base - 26 * s);
        x.shadowColor = 'rgba(0,220,255,.9)'; x.shadowBlur = 10 * s; x.fillStyle = '#c9f7ff';
        x.font = `italic 500 ${15 * s}px "Trebuchet MS", system-ui, sans-serif`;
        x.fillText(title, pad, base);
        break;
      default: // phaseforge
        ls(`${2 * s}px`); x.font = `700 ${26 * s}px ui-monospace, Consolas, "Courier New", monospace`; x.fillStyle = '#f2f2f2';
        x.fillText(artist, pad, base - 26 * s);
        x.font = `400 ${13 * s}px ui-monospace, Consolas, monospace`; x.fillStyle = 'rgba(230,230,230,.75)';
        x.fillText('[ ' + title + ' ]', pad, base);
    }
  }
  gl.bindTexture(gl.TEXTURE_2D, textTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc);
  tc.width = tc.height = 1; // 2D-Puffer sofort wieder freigeben
}
['#artistIn', '#titleIn'].forEach((s) => $(s).addEventListener('input', drawText));
$('#showText').addEventListener('change', drawText);

/* ---------- Format ---------- */
const RATIOS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5] };
function applyFormat() {
  const [a, b] = RATIOS[$('#format').value];
  const short = +$('#res').value;
  let w, h;
  if (a >= b) { h = short; w = Math.round((short * a) / b); } else { w = short; h = Math.round((short * b) / a); }
  canvas.width = w & ~1; canvas.height = h & ~1; // gerade Maße für den Encoder
  gl.viewport(0, 0, canvas.width, canvas.height);
  $('#stageCap').textContent = `Vorschau · ${$('#format').value} · ${canvas.width} × ${canvas.height}`;
  drawText();
}
['#format', '#res'].forEach((s) => $(s).addEventListener('change', () => { if (!state.recording) applyFormat(); }));

/* ---------- Render-Schleife ---------- */
let last = performance.now(), fpsAcc = 0, fpsN = 0, seekTick = 0;
function frame(nowMs) {
  const dt = Math.min(0.1, (nowMs - last) / 1000); last = nowMs;
  const now = nowMs / 1000;
  analyse(dt, now);

  const prog = programs[state.preset], u = prog.u;
  gl.useProgram(prog.p);
  if (state.bgVideo && state.bgVideo.readyState >= 2) {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, state.bgVideo);
  }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bgTex);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textTex);
  gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uText, 1);
  gl.uniform2f(u.uRes, canvas.width, canvas.height);
  gl.uniform2f(u.uTexRes, state.texW, state.texH);
  gl.uniform1f(u.uTime, now % 3600);
  gl.uniform1f(u.uBass, state.bass); gl.uniform1f(u.uMid, state.mid); gl.uniform1f(u.uHigh, state.high);
  gl.uniform1f(u.uKick, state.kick); gl.uniform1f(u.uBeat, state.beats % 1024);
  gl.uniform1f(u.uInt, +$('#intensity').value);
  gl.uniform1f(u.uGlitch, +$('#glitch').value);
  gl.uniform1f(u.uStrobe, +$('#strobe').value);
  gl.uniform1f(u.uHasTex, state.hasTex);
  gl.uniform1f(u.uHasText, $('#showText').checked ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  // Anzeige (nur ein paar Mal pro Sekunde)
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) { $('#fpsLbl').textContent = `${Math.round(fpsN / fpsAcc)} fps`; fpsAcc = 0; fpsN = 0; }
  if (++seekTick % 10 === 0 && audio.duration && !liveSrc) {
    $('#seek').value = Math.round((audio.currentTime / audio.duration) * 1000);
    $('#timeLbl').textContent = fmt(audio.currentTime);
  }
  if (state.recording) checkRecEnd();
  requestAnimationFrame(frame);
}

/* ---------- Export ---------- */
let rec = null, recEndAt = Infinity, recStartWall = 0;
const MIMES = ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const BITRATE = { 720: 8e6, 1080: 16e6, 1440: 26e6, 2160: 45e6 };

async function startRec() {
  if (!window.MediaRecorder) { setStatus('Aufnahme wird von diesem Browser nicht unterstützt. Bitte Chrome oder Edge nutzen.'); return; }
  ensureAudio(); await actx.resume();
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) { setStatus('Kein passendes Videoformat gefunden.'); return; }
  const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
  const base = (($('#artistIn').value + ' - ' + ($('#titleIn').value || 'Visualizer')).replace(/[\\/:*?"<>|]+/g, '_')).trim();
  const fileName = `${base} [${$('#format').value.replace(':', 'x')}].${ext}`;

  let writable = null;
  if (window.showSaveFilePicker) {
    try {
      const h = await showSaveFilePicker({ suggestedName: fileName, types: [{ description: 'Video', accept: { [mime.split(';')[0]]: ['.' + ext] } }] });
      writable = await h.createWritable();
    } catch (err) { if (err.name === 'AbortError') return; }
  }

  applyFormat();
  const fps = +$('#fps').value;
  const vTrack = canvas.captureStream(fps).getVideoTracks()[0];
  const stream = new MediaStream([vTrack, ...recDest.stream.getAudioTracks()]);
  rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: BITRATE[$('#res').value], audioBitsPerSecond: 320000 });
  let chain = Promise.resolve(); const chunks = [];
  rec.ondataavailable = (ev) => {
    if (!ev.data.size) return;
    if (writable) chain = chain.then(() => writable.write(ev.data)); // direkt auf die Platte
    else chunks.push(ev.data);
  };
  rec.onstop = async () => {
    vTrack.stop();
    await chain;
    if (writable) { await writable.close(); setStatus(`Fertig gespeichert: ${fileName}`); }
    else {
      const url = URL.createObjectURL(new Blob(chunks, { type: mime.split(';')[0] }));
      const a = document.createElement('a'); a.href = url; a.download = fileName; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setStatus(`Fertig: ${fileName} (Download)`);
    }
    rec = null;
  };

  state.recording = true;
  const btn = $('#recBtn'); btn.classList.add('recording'); btn.textContent = '■ Aufnahme stoppen';
  ['#format', '#res', '#fps'].forEach((s) => { $(s).disabled = true; });

  const len = +$('#lenSec').value;
  if (!liveSrc) {
    audio.pause();
    audio.currentTime = Math.max(0, +$('#startAt').value || 0);
    await new Promise((r) => (audio.seeking ? audio.addEventListener('seeked', r, { once: true }) : r()));
    if (state.bgVideo) state.bgVideo.currentTime = 0;
    recEndAt = len > 0 ? audio.currentTime + len : Infinity;
    rec.start(1000);
    await audio.play();
  } else {
    recStartWall = performance.now() / 1000;
    recEndAt = len > 0 ? len : Infinity;
    rec.start(1000);
  }
  setStatus(`Aufnahme läuft (${mime.split(';')[0]}, ${canvas.width}×${canvas.height}, ${fps} fps${writable ? ', schreibt direkt auf die Platte' : ''}). Tab bitte im Vordergrund lassen.`);
}

function checkRecEnd() {
  if (liveSrc) { if (performance.now() / 1000 - recStartWall >= recEndAt) stopRec(); }
  else if (audio.currentTime >= recEndAt) stopRec();
}

function stopRec() {
  if (!state.recording) return;
  state.recording = false;
  if (!liveSrc) audio.pause();
  if (rec && rec.state !== 'inactive') rec.stop();
  const btn = $('#recBtn'); btn.classList.remove('recording'); btn.textContent = '● Video aufnehmen';
  ['#format', '#res', '#fps'].forEach((s) => { $(s).disabled = false; });
  setStatus('Speichere …');
}
$('#recBtn').addEventListener('click', () => (state.recording ? stopRec() : startRec()));

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.recording) setStatus('⚠ Tab war im Hintergrund. Dort pausiert der Browser das Rendern, das Video kann ruckeln.');
});

$('#fsBtn').addEventListener('click', () => { if (canvas.requestFullscreen) canvas.requestFullscreen(); });

gl.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setStatus('Grafikkontext verloren. Bitte Seite neu laden.'); });

/* ---------- Start ---------- */
let framed = false; try { framed = window.top !== window.self; } catch { framed = true; }
if (framed) {
  document.querySelector('.back').hidden = true;
  setStatus('Vorschau-Modus: Hier sind Export, Live-Eingang und Vollbild ggf. gesperrt. Für alles bitte die Web-App direkt im Browser öffnen.');
}
applyPreset('andykay', true);
applyFormat();
requestAnimationFrame(frame);
