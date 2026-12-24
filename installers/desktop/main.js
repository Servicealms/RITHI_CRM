// ===========================================================================
// RITHI DESKTOP (FRS-307): a window onto the LIVE site -- nothing of RITHI is
// shipped inside it, so it never needs updating and every release reaches it
// the moment it is deployed, exactly as in a browser.
//
// LOCKED DOWN, because a desktop shell that loads a web page is only as safe as
// what it lets that page do: no Node in the page, context isolation and the
// sandbox on, no preload; the window navigates only within RITHI, its Supabase
// project and Google sign-in -- any other link opens in the person's browser;
// no new windows; every permission request (camera, location...) refused.
// ===========================================================================
const { app, BrowserWindow, shell, session } = require('electron');

const SITE = 'https://servicealms.github.io/RITHI_CRM/';
const ALLOWED = [
  (u) => u.origin === 'https://servicealms.github.io' && u.pathname.startsWith('/RITHI_CRM/'),
  (u) => u.hostname.endsWith('.supabase.co'),          // sign-in and password links
  (u) => u.hostname === 'accounts.google.com',          // "Sign in with Google"
];
const allowed = (raw) => { try { const u = new URL(raw); return u.protocol === 'https:' && ALLOWED.some((f) => f(u)); } catch { return false; } };
const external = (raw) => { try { const u = new URL(raw); if (['https:', 'http:', 'mailto:', 'tel:'].includes(u.protocol)) shell.openExternal(raw); } catch { /* ignore */ } };

if (!app.requestSingleInstanceLock()) app.quit();

function createWindow() {
  const win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 360, minHeight: 500,
    title: 'RITHI', autoHideMenuBar: true, backgroundColor: '#ffffff',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, spellcheck: true },
  });
  // Tells the page it is the installed app (runningInstalled() in install.ts).
  win.webContents.setUserAgent(`${win.webContents.getUserAgent()} RITHI-Desktop/${app.getVersion()}`);
  win.webContents.setWindowOpenHandler(({ url }) => {
    // Downloads and Drive files open in the browser, never in a second window.
    external(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!allowed(url)) { e.preventDefault(); external(url); } });
  win.webContents.on('will-redirect', (e, url) => { if (!allowed(url)) { e.preventDefault(); external(url); } });
  win.loadURL(SITE);
  return win;
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'clipboard-sanitized-write'));
  let win = createWindow();
  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) win = createWindow(); });
});
app.on('web-contents-created', (_e, wc) => wc.on('will-attach-webview', (ev) => ev.preventDefault()));
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
