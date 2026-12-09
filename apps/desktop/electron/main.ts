import { mkdirSync } from 'node:fs';
import { app, BrowserWindow, dialog, shell } from 'electron';
import { startProductApp, type ProductApp } from '../src/product/app.ts';

/**
 * ApplyPilot's desktop shell. It starts the app's local server on 127.0.0.1 (a random free port, reachable only
 * from this computer) with the user's data in Electron's per-user folder, and shows it in a window. The page
 * runs with no Node access; links to job sites open in the person's normal browser.
 */
let product: ProductApp | null = null;

if (!app.requestSingleInstanceLock()) {
  app.quit(); // a second launch focuses the first window instead (below)
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(start).catch((err: unknown) => {
    dialog.showErrorBox('ApplyPilot could not start', (err as Error).stack ?? String(err));
    app.quit();
  });
}

async function start(): Promise<void> {
  // APPLYPILOT_HOME lets tests and demos use a throwaway folder; people get their own user-data folder.
  const root = process.env['APPLYPILOT_HOME'] || app.getPath('userData');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  process.chdir(root); // anything that still writes a relative path lands in the user's folder
  product = await startProductApp({ root, log: (m) => console.error(m) });

  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 900,
    minHeight: 600,
    title: 'ApplyPilot',
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const own = (url: string) => url === product!.url || url.startsWith(`${product!.url}/`);
  // Resumes and screenshots open in a new ApplyPilot window; everything else (job postings) in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (own(url)) return { action: 'allow' };
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (own(url)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  });
  win.once('ready-to-show', () => win.show());
  await win.loadURL(product.url);
}

let quitting = false;
app.on('before-quit', (event) => {
  if (quitting || !product) return;
  // Let a run in progress stop cleanly; nothing half-done is recorded as applied.
  event.preventDefault();
  quitting = true;
  void product.close().finally(() => app.quit());
});
app.on('window-all-closed', () => app.quit());
