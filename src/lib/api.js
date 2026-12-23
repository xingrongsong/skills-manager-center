const bridge = window.skillsAPI;

function unavailable() {
  throw new Error("未检测到桌面端桥接，请通过 npm start 或 npm run dev 启动应用");
}

export const api = {
  scan: () => (bridge ? bridge.scan() : unavailable()),
  getSkill: (skillId) =>
    bridge ? bridge.getSkill(skillId) : unavailable(),
  readSkillFile: (skillId, relativePath) =>
    bridge
      ? bridge.readSkillFile(skillId, relativePath)
      : unavailable(),
  assign: (skillId, agentId) =>
    bridge ? bridge.assign(skillId, agentId) : unavailable(),
  unassign: (skillId, agentId) =>
    bridge ? bridge.unassign(skillId, agentId) : unavailable(),
  importSkill: (sourceDirectory) =>
    bridge ? bridge.importSkill(sourceDirectory) : unavailable(),
  addCustomAgent: (input) =>
    bridge ? bridge.addCustomAgent(input) : unavailable(),
  removeCustomAgent: (agentId) =>
    bridge ? bridge.removeCustomAgent(agentId) : unavailable(),
  chooseSkillFolder: () =>
    bridge ? bridge.chooseSkillFolder() : unavailable(),
  chooseAgentFolder: () =>
    bridge ? bridge.chooseAgentFolder() : unavailable(),
  openPath: (targetPath) =>
    bridge ? bridge.openPath(targetPath) : unavailable(),
  openExternal: (targetUrl) =>
    bridge ? bridge.openExternal(targetUrl) : unavailable(),
  getAppInfo: () => (bridge ? bridge.getAppInfo() : Promise.resolve({})),
};

export function cleanError(error) {
  return String(error?.message || error || "未知错误")
    .replace(
      /^Error invoking remote method '[^']+':\s*(Error:\s*)?/,
      "",
    )
    .replace(/^Error:\s*/, "")
    .trim();
}
