const { app, BrowserWindow, dialog, session, Menu } = require('electron');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { freePort, health } = require('./backend-health.cjs');

// Etapa 01: somente treinamento. Nunca abra o banco de producao aqui.
const home = path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'SoelVariedades-TREINO');
const logPath = path.join(home, 'backend.log');
const title = 'Soel Variedades — TREINAMENTO';
fs.mkdirSync(path.join(home, 'electron'), { recursive: true });
app.setPath('userData', path.join(home, 'electron'));
app.setName('Soel Variedades');
if (process.platform === 'win32') app.setAppUserModelId('br.com.soel.gestao');
let backend = null;
let windowRef = null;
let quitting = false;
let stopped = false;
let backendExited = false;
let backendError = '';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function rotateLog() {
  if (fs.existsSync(logPath) && fs.statSync(logPath).size > 5 * 1024 * 1024) {
    fs.rmSync(`${logPath}.old`, { force: true });
    fs.renameSync(logPath, `${logPath}.old`);
  }
}

async function start() {
  const root = app.isPackaged ? process.resourcesPath : path.join(__dirname, 'resources');
  const java = path.join(root, 'runtime', 'bin', 'java.exe');
  const jar = path.join(root, 'backend', 'soel.jar');
  if (!fs.existsSync(java) || !fs.existsSync(jar)) {
    throw Error('Java ou backend ausente. Execute scripts/preparar-desktop.ps1.');
  }
  const port = await freePort();
  if (quitting) return;
  const base = `http://127.0.0.1:${port}`;
  const instance = randomBytes(24).toString('hex');
  const env = { ...process.env, SOEL_HOME: home, SOEL_PORT: String(port),
    SOEL_INSTANCE: instance, SOEL_TRAINING: 'true', SOEL_DESKTOP_STDIN: 'true' };
  for (const k of Object.keys(env)) {
    if (/^SOEL_R2_/i.test(k) || /^(JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS)$/i.test(k)) delete env[k];
  }
  rotateLog();
  const log = fs.openSync(logPath, 'a');
  try {
    fs.writeSync(log, `\n--- Desktop ${new Date().toISOString()} ---\n`);
    backend = spawn(java, ['-Xms64m', '-Xmx768m', '-jar', jar], {
      cwd: home, env, windowsHide: true, stdio: ['pipe', log, log]
    });
  } finally { fs.closeSync(log); }
  backend.stdin.on('error', () => {});
  backend.on('error', error => { backendError = error.message; backendExited = true; });
  backend.on('exit', (code, signal) => {
    backendExited = true;
    backendError = `Java encerrou (${code ?? signal ?? 'desconhecido'}).`;
    if (!quitting && windowRef && !windowRef.isDestroyed()) {
      dialog.showErrorBox(title, `Servidor encerrado. Reabra o aplicativo.\nLog: ${logPath}`);
      app.quit();
    }
  });
  const deadline = Date.now() + 120000;
  let ready = false;
  while (!quitting && !backendExited && Date.now() < deadline) {
    if (await health(base, instance)) { ready = true; break; }
    await sleep(500);
  }
  if (quitting) return;
  if (!ready || backendExited) throw Error(`Servidor não iniciou. ${backendError}\nLog: ${logPath}`);

  const ses = session.fromPartition('soel-training'); // sem persistir cookies entre execucoes
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  Menu.setApplicationMenu(null);
  windowRef = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1000, minHeight: 650,
    show: false, title, autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: { session: ses, nodeIntegration: false, contextIsolation: true,
      sandbox: true, webSecurity: true, devTools: false }
  });
  windowRef.on('page-title-updated', event => event.preventDefault());
  windowRef.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  windowRef.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== base) event.preventDefault();
  });
  windowRef.webContents.on('will-redirect', (event, url) => {
    if (new URL(url).origin !== base) event.preventDefault();
  });
  windowRef.webContents.on('will-attach-webview', event => event.preventDefault());
  windowRef.once('ready-to-show', () => { if (!quitting) windowRef?.show(); });
  windowRef.on('closed', () => { windowRef = null; });
  await windowRef.loadURL(base);
}

async function stopBackend() {
  if (!backend || backendExited) return;
  // EOF solicita encerramento normal do Spring. Também funciona se Electron cair.
  backend.stdin.end();
  const deadline = Date.now() + 30000;
  while (!backendExited && Date.now() < deadline) await sleep(200);
  if (!backendExited) {
    fs.appendFileSync(logPath, '\nEncerramento forçado após 30 segundos.\n');
    backend.kill();
    const killDeadline = Date.now() + 5000;
    while (!backendExited && Date.now() < killDeadline) await sleep(100);
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (windowRef && !windowRef.isDestroyed()) {
      if (windowRef.isMinimized()) windowRef.restore();
      windowRef.show(); windowRef.focus();
    }
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', event => {
    if (stopped) return;
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    stopBackend().catch(error => {
      console.error(error);
      if (backend && !backendExited) backend.kill();
    }).finally(() => { stopped = true; app.quit(); });
  });
  app.whenReady().then(start).catch(error => {
    if (!quitting) dialog.showErrorBox(title, error.message);
    app.quit();
  });
}
