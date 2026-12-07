// KI-Engine (ComfyUI) für „KI-Clips“: einrichten, starten, beenden.
// Die Engine läuft nur, solange sie gebraucht wird. „Beenden“ gibt den Arbeitsspeicher sofort wieder frei.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BASE = process.env.AKM_KI_DIR || path.join(os.homedir(), 'AKM-KI');
const PORT = 8199; // eigener Port, damit eine bereits installierte ComfyUI (8188) nicht stört
let proc = null;     // laufende Engine
let setup = null;    // laufende Einrichtung
let log = [];
let listeners = new Set();
let state = 'aus';   // aus | startet | bereit | einrichten | fehler

function push(line) {
  const l = String(line).replace(/\x1b\[[0-9;]*m/g, '').replace(/\r/g, '\n').split('\n').filter((s) => s.trim());
  for (const s of l) { log.push(s); if (log.length > 400) log.shift(); emit(s); }
}
function emit(line = '') { const st = status(); for (const fn of listeners) fn(st, line); }
function setState(s) { state = s; emit(); }

function installed() { return fs.existsSync(path.join(BASE, '.ready')) && fs.existsSync(path.join(BASE, 'venv')); }

function status() {
  return { state, installed: installed(), base: BASE, port: PORT, url: `http://127.0.0.1:${PORT}`,
    output: path.join(BASE, 'data', 'output'), platform: process.platform, arch: process.arch,
    ramGB: Math.round(os.totalmem() / 1073741824) };
}

function runSetup(scriptPath) {
  if (setup) return status();
  log = [];
  setState('einrichten');
  // Login-Shell nicht nötig: das Skript nutzt nur curl, tar und eigene Werkzeuge mit festen Pfaden.
  setup = spawn('/bin/bash', [scriptPath], { env: { ...process.env, AKM_KI_DIR: BASE, PATH: `/usr/bin:/bin:/usr/sbin:/sbin:${process.env.PATH || ''}` } });
  setup.stdout.on('data', push); setup.stderr.on('data', push);
  setup.on('close', (code) => {
    setup = null;
    push(code === 0 ? 'AKM› Einrichtung abgeschlossen.' : `AKM› Einrichtung abgebrochen (Code ${code}). Erneut starten setzt fort.`);
    setState(code === 0 ? 'aus' : 'fehler');
  });
  return status();
}

function cancelSetup() { if (setup) setup.kill('SIGTERM'); }

function start(origin, { safe = false } = {}) {
  if (proc) return status();
  if (!installed()) { push('AKM› Engine ist noch nicht eingerichtet.'); setState('fehler'); return status(); }
  const py = path.join(BASE, 'venv', 'bin', 'python');
  const args = [path.join(BASE, 'ComfyUI', 'main.py'), '--listen', '127.0.0.1', '--port', String(PORT),
    '--base-directory', path.join(BASE, 'data'), '--enable-cors-header', origin, '--disable-auto-launch'];
  if (safe) args.push('--force-fp32'); // „Sicherer Modus“, falls Clips schwarz oder fleckig werden
  if (process.env.AKM_KI_ARGS) args.push(...process.env.AKM_KI_ARGS.split(' ').filter(Boolean)); // z. B. --cpu zum Testen ohne Grafik
  setState('startet');
  push(`AKM› Starte Engine${safe ? ' (sicherer Modus, fp32)' : ''} …`);
  proc = spawn(py, args, { cwd: path.join(BASE, 'ComfyUI'),
    env: { ...process.env, PYTORCH_ENABLE_MPS_FALLBACK: '1', PYTHONUNBUFFERED: '1' } });
  proc.stdout.on('data', (d) => { push(d); if (/To see the GUI go to|Starting server/.test(String(d))) setState('bereit'); });
  proc.stderr.on('data', (d) => { push(d); if (/To see the GUI go to|Starting server/.test(String(d))) setState('bereit'); });
  proc.on('close', (code) => { proc = null; push(`AKM› Engine beendet${code ? ` (Code ${code})` : ''}. Arbeitsspeicher ist frei.`); setState(code && state !== 'aus' ? 'fehler' : 'aus'); });
  return status();
}

function stop() {
  if (!proc) return status();
  state = 'aus';
  const p = proc; p.kill('SIGTERM');
  setTimeout(() => { if (p.exitCode === null) p.kill('SIGKILL'); }, 5000);
  return status();
}

function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function getLog() { return log.join('\n'); }
function shutdown() { cancelSetup(); if (proc) proc.kill('SIGKILL'); }

module.exports = { status, runSetup, cancelSetup, start, stop, onChange, getLog, shutdown, BASE };
