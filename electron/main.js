const { app, BrowserWindow, Menu, protocol, net, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "..", "docs");
protocol.registerSchemesAsPrivileged([{ scheme: "caddie", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

app.whenReady().then(() => {
  protocol.handle("caddie", req => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url).pathname));
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  const win = new BrowserWindow({
    width: 460, height: 860, minWidth: 360, minHeight: 480, backgroundColor: "#12241b",
    icon: path.join(ROOT, "icon-512.png"), webPreferences: { sandbox: true, contextIsolation: true },
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "Fenster", submenu: [
      { label: "Immer im Vordergrund", type: "checkbox", accelerator: "Ctrl+T", click: i => win.setAlwaysOnTop(i.checked) },
      { type: "separator" }, { role: "quit", label: "Beenden" } ] },
    { label: "Bearbeiten", submenu: [{ role: "cut", label: "Ausschneiden" }, { role: "copy", label: "Kopieren" }, { role: "paste", label: "Einfügen" }] },
  ]));
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith("https://")) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", e => e.preventDefault());
  win.loadURL("caddie://app/index.html");
});
app.on("window-all-closed", () => app.quit());
