const { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } = require("electron");
let autoUpdater = null;
try {
  ({ autoUpdater } = require("electron-updater"));
} catch {
  // Updating is optional; the app must still start if the updater is unavailable.
}
const Module = require("node:module");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { registerLocalUpdates } = require("./local-update-ipc.cjs");
const localUpdates = registerLocalUpdates({ app, ipcMain, dialog, BrowserWindow, shell, autoUpdater });
const {
  loadCardTraderToken,
  saveCardTraderToken,
  removeCardTraderToken,
} = require("./cardtrader-config.cjs");
const { registerWishlistPages } = require("./wishlist-pages.cjs");

// The collection lives in IndexedDB for the origin http://127.0.0.1:3000.
// Changing the port would show an empty collection, so it stays fixed.
const PORT = 3000;
const APP_ORIGIN = `http://127.0.0.1:${PORT}`;
const startupLog = path.join(app.getPath("temp"), "deckvault-startup.log");
process.env.DECKVAULT_DESKTOP = "1";
registerWishlistPages({ app, ipcMain, safeStorage, appOrigin: APP_ORIGIN });

// A second copy would try to start another server on the same port: focus the open one instead.
const hasInstanceLock = app.requestSingleInstanceLock();
let mainWindow = null;

if (!hasInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
}

/** Fails with a clear message when another program already uses the app's port. */
function ensurePortAvailable(port) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", (error) => {
      if (error?.code === "EADDRINUSE") {
        reject(
          new Error(
            `A porta ${port} já está sendo usada por outro programa (por exemplo, um servidor "npm run dev" aberto). ` +
              `Feche esse programa e abra o DeckVault de novo. Seus dados não foram alterados.`,
          ),
        );
        return;
      }
      reject(error);
    });
    probe.once("listening", () => probe.close(() => resolve()));
    probe.listen(port, "127.0.0.1");
  });
}

/** A web page on another site; blob:, about: and the app's own pages stay inside DeckVault. */
function isExternalUrl(url) {
  try {
    const parsed = new URL(url);
    const isWeb = parsed.protocol === "https:" || parsed.protocol === "http:";
    return isWeb && parsed.origin !== APP_ORIGIN;
  } catch {
    return false;
  }
}

function openExternalUrl(url) {
  void shell.openExternal(url);
}

async function loadDesktopConfiguration() {
  const token = await loadCardTraderToken(app.getPath("userData"));
  if (token) process.env.CARDTRADER_API_TOKEN = token;
  else delete process.env.CARDTRADER_API_TOKEN;
}

function logStartupError(error) {
  const details = error instanceof Error ? error.stack || error.message : String(error);
  const message = error instanceof Error ? error.message : String(error);
  // The technical stack goes to the log only; the dialog shows the readable message.
  fs.appendFileSync(startupLog, `${new Date().toISOString()}\n${details}\n\n`);
  dialog.showErrorBox(
    "DeckVault não conseguiu iniciar",
    `${message}\n\nDetalhes técnicos: ${startupLog}`,
  );
}

function isMissingUpdateManifest(error) {
  const message = error instanceof Error ? error.message : String(error);
  return error?.statusCode === 404 || message.includes("latest.yml");
}

function sendUpdateStatus(status) {
  for (const window of require("electron").BrowserWindow.getAllWindows()) {
    window.webContents.send("update-status", status);
  }
}

function getStandaloneDirectory() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, ".next", "standalone");
  }

  return path.join(__dirname, "..", ".next", "standalone");
}

function waitForServer(url, timeoutMs = 30000) {
  const startedAt = Date.now();

  return new Promise((resolve, reject) => {
    const check = () => {
      const request = http.get(url, (response) => {
        response.resume();
        resolve();
      });

      request.on("error", () => {
        if (Date.now() - startedAt >= timeoutMs) {
          reject(new Error(`Next.js server did not start at ${url}`));
          return;
        }

        setTimeout(check, 250);
      });
    };

    check();
  });
}

function startNextServer() {
  const standaloneDirectory = getStandaloneDirectory();
  const serverPath = path.join(standaloneDirectory, "server.js");

  if (!fs.existsSync(serverPath)) {
    throw new Error(`Next.js server not found: ${serverPath}`);
  }

  process.chdir(standaloneDirectory);
  process.env.HOSTNAME = "127.0.0.1";
  process.env.PORT = String(PORT);
  const appNodeModules = path.join(process.resourcesPath, "app.asar", "node_modules");
  process.env.NODE_PATH = [path.join(standaloneDirectory, "node_modules"), appNodeModules]
    .filter((directory) => fs.existsSync(directory))
    .join(path.delimiter);
  Module._initPaths();
  require(serverPath);
}

async function createWindow() {
  await ensurePortAvailable(PORT);
  startNextServer();
  await waitForServer(`${APP_ORIGIN}/collection`);

  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: "DeckVault",
    show: true,
    backgroundColor: "#121318",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });

  mainWindow = window;
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });

  // Links to other sites open in the default browser, not inside DeckVault.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) {
      openExternalUrl(url);
      return { action: "deny" };
    }
    return { action: "allow" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!isExternalUrl(url)) return;
    event.preventDefault();
    openExternalUrl(url);
  });

  window.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
    // -3 (ERR_ABORTED) is a navigation that was cancelled, e.g. an external link sent to the browser.
    if (errorCode === -3) return;
    logStartupError(new Error(`Failed to load ${validatedURL}: ${errorCode} ${errorDescription}`));
  });
  await window.loadURL(`${APP_ORIGIN}/collection`);
  checkForUpdates();
}

function checkForUpdates() {
  if (!app.isPackaged || !autoUpdater || localUpdates.isBusy()) return;

  registerUpdateEvents();
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  sendUpdateStatus({ status: "checking" });
  autoUpdater.checkForUpdates().catch((error) => {
    if (isMissingUpdateManifest(error)) {
      sendUpdateStatus({ status: "unavailable" });
      return;
    }

    sendUpdateStatus({ status: "error", message: "Não foi possível verificar atualizações." });
    fs.appendFileSync(
      startupLog,
      `${new Date().toISOString()}\nUpdate check failed: ${error.stack || error.message}\n\n`,
    );
  });
}

let updateEventsRegistered = false;

function registerUpdateEvents() {
  if (!autoUpdater || updateEventsRegistered) return;

  updateEventsRegistered = true;
  autoUpdater.on("update-available", (info) => {
    sendUpdateStatus({ status: "downloading", version: info.version, percent: 0 });
  });
  autoUpdater.on("download-progress", (progress) => {
    sendUpdateStatus({
      status: "downloading",
      percent: Math.round(progress.percent),
      bytesPerSecond: progress.bytesPerSecond,
      transferred: progress.transferred,
      total: progress.total,
    });
  });
  autoUpdater.on("error", (error) => {
    fs.appendFileSync(
      startupLog,
      `${new Date().toISOString()}\nUpdate download failed: ${error.stack || error.message}\n\n`,
    );
    sendUpdateStatus({
      status: "error",
      message: "Não foi possível baixar a atualização. Confira os arquivos da release no GitHub.",
    });
  });
  autoUpdater.on("update-not-available", () => {
    sendUpdateStatus({ status: "current" });
  });
  autoUpdater.on("update-downloaded", async () => {
    if (localUpdates.isBusy()) return;
    sendUpdateStatus({ status: "downloaded", percent: 100 });
    const updateWindow = BrowserWindow.getAllWindows()[0];
    const result = await dialog.showMessageBox(updateWindow, {
      type: "info",
      buttons: ["Reiniciar agora", "Mais tarde"],
      defaultId: 0,
      cancelId: 1,
      title: "Atualização pronta",
      message: "A nova versão do DeckVault foi baixada.",
      detail: "Reinicie agora para aplicar a atualização. Seus dados ficam preservados.",
    });

    if (result.response === 0 && !localUpdates.isBusy()) {
      autoUpdater.quitAndInstall(true, true);
    }
  });
}

ipcMain.handle("check-for-updates", async () => {
  if (localUpdates.isBusy()) throw new Error("Aguarde a atualização local terminar.");
  if (!app.isPackaged) return { status: "development" };
  if (!autoUpdater) throw new Error("O atualizador não está disponível nesta instalação.");

  registerUpdateEvents();
  autoUpdater.autoDownload = true;
  sendUpdateStatus({ status: "checking" });
  let result;
  try {
    result = await autoUpdater.checkForUpdates();
  } catch (error) {
    if (isMissingUpdateManifest(error)) {
      sendUpdateStatus({ status: "unavailable" });
      return { status: "unavailable" };
    }
    sendUpdateStatus({ status: "error", message: "Não foi possível verificar atualizações." });
    throw error;
  }

  if (!result?.isUpdateAvailable) {
    sendUpdateStatus({ status: "current" });
    return { status: "current" };
  }

  return {
    status: "downloading",
    version: result.updateInfo.version,
  };
});

ipcMain.handle("get-app-version", () => app.getVersion());

ipcMain.handle("get-cardtrader-config", () => ({
  configured: Boolean(process.env.CARDTRADER_API_TOKEN),
}));

ipcMain.handle("save-cardtrader-token", async (_event, token) => {
  const savedToken = await saveCardTraderToken(app.getPath("userData"), token);
  process.env.CARDTRADER_API_TOKEN = savedToken;
  return { configured: true };
});

ipcMain.handle("remove-cardtrader-token", async () => {
  await removeCardTraderToken(app.getPath("userData"));
  delete process.env.CARDTRADER_API_TOKEN;
  return { configured: false };
});

if (hasInstanceLock) {
  app.whenReady().then(loadDesktopConfiguration).then(createWindow).catch((error) => {
    logStartupError(error);
    app.quit();
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
