const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { SkillsService } = require("./services/skills-service.cjs");

let mainWindow = null;
const service = new SkillsService();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1540,
    height: 960,
    minWidth: 1180,
    minHeight: 720,
    show: false,
    backgroundColor: "#f4f6fa",
    title: "Skills Center · 本地技能管理中心",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  Menu.setApplicationMenu(null);

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  ipcMain.handle("skills:scan", () => service.scan());
  ipcMain.handle("skills:get", (_event, skillId) =>
    service.getSkill(String(skillId || "")),
  );
  ipcMain.handle("skills:read-file", (_event, skillId, relativePath) =>
    service.readSkillFile(String(skillId || ""), String(relativePath || "")),
  );
  ipcMain.handle("skills:assign", (_event, skillId, agentId) =>
    service.assign(String(skillId || ""), String(agentId || "")),
  );
  ipcMain.handle("skills:unassign", (_event, skillId, agentId) =>
    service.unassign(String(skillId || ""), String(agentId || "")),
  );
  ipcMain.handle("skills:import", (_event, sourceDirectory) =>
    service.importSkill(String(sourceDirectory || "")),
  );
  ipcMain.handle("skills:add-agent", (_event, input) =>
    service.addCustomAgent(input || {}),
  );
  ipcMain.handle("skills:remove-agent", (_event, agentId) =>
    service.removeCustomAgent(String(agentId || "")),
  );

  ipcMain.handle("skills:choose-skill-folder", async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showOpenDialog(owner, {
      title: "选择包含 SKILL.md 的技能目录",
      buttonLabel: "选择技能目录",
      properties: ["openDirectory"],
    });
    return {
      canceled: result.canceled,
      path: result.filePaths[0] || "",
    };
  });

  ipcMain.handle("skills:choose-agent-folder", async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showOpenDialog(owner, {
      title: "选择 Agent 存放 skills 的目录",
      buttonLabel: "选择目录",
      properties: ["openDirectory", "createDirectory"],
    });
    return {
      canceled: result.canceled,
      path: result.filePaths[0] || "",
    };
  });

  ipcMain.handle("skills:open-path", async (_event, targetPath) => {
    if (typeof targetPath !== "string" || !path.isAbsolute(targetPath)) {
      throw new Error("无效的路径");
    }
    let resolved = path.resolve(targetPath);
    if (!fs.existsSync(resolved)) {
      const directory = path.extname(resolved) ? path.dirname(resolved) : resolved;
      fs.mkdirSync(directory, { recursive: true });
      resolved = directory;
    }
    const result = await shell.openPath(resolved);
    if (result) {
      throw new Error(result);
    }
    return { ok: true };
  });

  ipcMain.handle("skills:open-external", async (_event, targetUrl) => {
    const url = new URL(String(targetUrl || ""));
    if (!["https:", "http:"].includes(url.protocol)) {
      throw new Error("不支持的链接协议");
    }
    await shell.openExternal(url.toString());
    return { ok: true };
  });

  ipcMain.handle("app:info", () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: process.platform,
    homeDir: service.homeDir,
  }));
}

app.whenReady().then(() => {
  if (process.platform === "win32") {
    app.setAppUserModelId("com.local.skills-center");
  }
  registerIpcHandlers();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
