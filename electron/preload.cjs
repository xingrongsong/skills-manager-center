const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("skillsAPI", {
  scan: () => ipcRenderer.invoke("skills:scan"),
  getSkill: (skillId) => ipcRenderer.invoke("skills:get", skillId),
  readSkillFile: (skillId, relativePath) =>
    ipcRenderer.invoke("skills:read-file", skillId, relativePath),
  assign: (skillId, agentId) =>
    ipcRenderer.invoke("skills:assign", skillId, agentId),
  unassign: (skillId, agentId) =>
    ipcRenderer.invoke("skills:unassign", skillId, agentId),
  importSkill: (sourceDirectory) =>
    ipcRenderer.invoke("skills:import", sourceDirectory),
  addCustomAgent: (input) => ipcRenderer.invoke("skills:add-agent", input),
  removeCustomAgent: (agentId) =>
    ipcRenderer.invoke("skills:remove-agent", agentId),
  chooseSkillFolder: () => ipcRenderer.invoke("skills:choose-skill-folder"),
  chooseAgentFolder: () => ipcRenderer.invoke("skills:choose-agent-folder"),
  openPath: (targetPath) => ipcRenderer.invoke("skills:open-path", targetPath),
  openExternal: (targetUrl) =>
    ipcRenderer.invoke("skills:open-external", targetUrl),
  getAppInfo: () => ipcRenderer.invoke("app:info"),
});
