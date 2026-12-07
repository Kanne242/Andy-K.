// AKM Studio: Desktop-Hülle für die Web-App aus ../web.
// Die Seiten laufen über einen kleinen lokalen Server (nur 127.0.0.1, von außen nicht erreichbar),
// damit Mikrofon, Speichern-Dialog und YouTube-Player wie im Browser funktionieren.
const { app, BrowserWindow, Menu, shell, session, dialog, ipcMain } = require('electron');
const ki = require('./ki');
const http = require('http');
const fs = require('fs');
const path = require('path');

// Grafikkarte voll nutzen: auch auf Laptops die starke GPU, keine Sperrliste, GPU-Rasterung.
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const WEB = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'web');
const STUDIO = path.join(__dirname, 'studio.html');
// Fester Port, damit gespeicherte Einstellungen (localStorage) beim nächsten Start wieder da sind.
const PORT = 17321;
let base = '';
let win = null;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.mp4': 'video/mp4',
  '.webm': 'video/webm', '.epub': 'application/epub+zip', '.txt': 'text/plain; charset=utf-8',
};

function serve(req, res) {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (p === '/studio' || p === '/studio.html') return send(res, STUDIO);
  if (p.startsWith('/ki-output/')) {
    // Fertige KI-Clips direkt von der Platte, auch wenn die Engine aus ist.
    const root = ki.status().output;
    const f = path.normalize(path.join(root, p.slice('/ki-output/'.length)));
    if (!f.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
    return send(res, f);
  }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(WEB, p));
  if (!file.startsWith(WEB)) { res.writeHead(403); return res.end(); }
  send(res, file);
}

function send(res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size, 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer(serve);
    srv.once('error', () => {
      // Port belegt (z. B. zweite Kopie der App): freien Port nehmen.
      const s2 = http.createServer(serve);
      s2.listen(0, '127.0.0.1', () => resolve(s2.address().port));
    });
    srv.listen(PORT, '127.0.0.1', () => resolve(PORT));
  });
}

const isLocal = (url) => url.startsWith(base);

function go(page) { if (win) win.loadURL(base + page); }

function buildMenu() {
  const tpl = [
    { label: 'Studio', submenu: [
      { label: 'Startseite', accelerator: 'CmdOrCtrl+0', click: () => go('/studio') },
      { type: 'separator' },
      { label: 'Visualizer', accelerator: 'CmdOrCtrl+1', click: () => go('/visualizer/') },
      { label: 'Zombie-Disco', accelerator: 'CmdOrCtrl+2', click: () => go('/zombie/') },
      { label: 'KI-Clips', accelerator: 'CmdOrCtrl+5', click: () => go('/ki/') },
      { label: 'AKM Tube', accelerator: 'CmdOrCtrl+3', click: () => go('/') },
      { label: 'E-Books', accelerator: 'CmdOrCtrl+4', click: () => go('/epub/') },
      { type: 'separator' },
      { role: 'quit', label: 'Beenden' },
    ] },
    { label: 'Bearbeiten', submenu: [
      { role: 'undo', label: 'Rückgängig' }, { role: 'redo', label: 'Wiederholen' }, { type: 'separator' },
      { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einfügen' },
      { role: 'selectAll', label: 'Alles auswählen' },
    ] },
    { label: 'Ansicht', submenu: [
      { role: 'togglefullscreen', label: 'Vollbild', accelerator: 'F11' },
      { role: 'reload', label: 'Neu laden' },
      { type: 'separator' },
      { role: 'zoomIn', label: 'Größer' }, { role: 'zoomOut', label: 'Kleiner' }, { role: 'resetZoom', label: 'Originalgröße' },
      { type: 'separator' },
      { role: 'toggleDevTools', label: 'Entwicklerwerkzeuge' },
    ] },
    { label: 'Hilfe', submenu: [
      { label: 'Grafikkarte anzeigen', click: () => {
        const w = new BrowserWindow({ width: 900, height: 700, title: 'GPU-Status', autoHideMenuBar: true });
        w.loadURL('chrome://gpu');
      } },
      { label: 'Über AKM Studio', click: () => dialog.showMessageBox(win, { type: 'info', title: 'AKM Studio',
        message: 'AKM Studio ' + app.getVersion(),
        detail: 'Visualizer · Zombie-Disco · AKM Tube · E-Books\nRendering auf der Grafikkarte, Export direkt auf die Festplatte.' }) },
    ] },
  ];
  if (process.platform === 'darwin') tpl.unshift({ role: 'appMenu' });
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

async function createWindow() {
  const port = await startServer();
  base = `http://127.0.0.1:${port}`;

  // Mikrofon / Line-In und Vollbild nur für die eigenen Seiten erlauben.
  const ok = new Set(['media', 'fullscreen', 'clipboard-sanitized-write', 'fileSystem']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) =>
    cb(ok.has(perm) && isLocal(details.requestingUrl || wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => ok.has(perm) && isLocal(origin || ''));

  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 600,
    backgroundColor: '#141516', title: 'AKM Studio', icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
      // Wichtig für den Export: Rendering läuft weiter, auch wenn das Fenster im Hintergrund ist.
      backgroundThrottling: false,
    },
  });

  // Fremde Links (YouTube, GitHub …) im normalen Browser öffnen.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isLocal(url)) return { action: 'allow' };
    shell.openExternal(url); return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!isLocal(url)) { e.preventDefault(); shell.openExternal(url); } });

  // KI-Engine: Befehle nur von den eigenen Seiten annehmen.
  const own = (e) => isLocal(e.senderFrame ? e.senderFrame.url : '');
  const kiScript = app.isPackaged ? path.join(process.resourcesPath, 'ki', 'setup.sh') : path.join(__dirname, 'ki', 'setup.sh');
  ipcMain.handle('ki:status', (e) => own(e) && ki.status());
  ipcMain.handle('ki:setup', (e) => own(e) && ki.runSetup(kiScript));
  ipcMain.handle('ki:cancelSetup', (e) => own(e) && ki.cancelSetup());
  ipcMain.handle('ki:start', (e, o) => own(e) && ki.start(base, { safe: !!(o && o.safe) }));
  ipcMain.handle('ki:stop', (e) => own(e) && ki.stop());
  ipcMain.handle('ki:log', (e) => own(e) && ki.getLog());
  ipcMain.handle('ki:openFolder', (e) => { if (own(e)) { fs.mkdirSync(ki.status().output, { recursive: true }); shell.openPath(ki.status().output); } });
  ki.onChange((st, line) => { if (win && !win.isDestroyed()) win.webContents.send('ki:change', st, line); });

  buildMenu();
  win.loadURL(base + '/studio');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => ki.shutdown()); // Engine nie im Hintergrund weiterlaufen lassen
}
