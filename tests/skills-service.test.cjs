const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { SkillsService, parseFrontmatter } = require("../electron/services/skills-service.cjs");

async function makeHome() {
  return fs.mkdtemp(path.join(os.tmpdir(), "skills-center-test-"));
}

async function writeSkill(root, folder, options = {}) {
  const directory = path.join(root, folder);
  await fs.mkdir(directory, { recursive: true });
  const name = options.name || folder;
  const description = options.description || `Description for ${name}`;
  const markdown = [
    "---",
    `name: ${name}`,
    `description: ${description}`,
    "license: MIT",
    "---",
    "",
    `# ${name}`,
    "",
    `Body for ${name}.`,
    "",
  ].join("\n");
  await fs.writeFile(path.join(directory, "SKILL.md"), markdown, "utf8");
  if (options.extraFile) {
    const extraPath = path.join(directory, options.extraFile);
    await fs.mkdir(path.dirname(extraPath), { recursive: true });
    await fs.writeFile(extraPath, options.extraContent || "extra", "utf8");
  }
  return directory;
}

async function cleanup(home) {
  await fs.rm(home, { recursive: true, force: true });
}

async function writeJsonFile(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(value, null, 2), "utf8");
}

test("parses folded frontmatter and preserves skill metadata", () => {
  const parsed = parseFrontmatter(
    [
      "---",
      "name: demo-skill",
      "description: >-",
      "  First line",
      "  second line.",
      "version: 1.2.0",
      "license: Apache-2.0",
      "---",
      "",
      "# Demo",
      "",
      "Fallback paragraph.",
    ].join("\n"),
    "demo-folder",
  );

  assert.equal(parsed.name, "demo-skill");
  assert.equal(parsed.description, "First line second line.");
  assert.equal(parsed.frontmatter.version, "1.2.0");
  assert.equal(parsed.frontmatter.license, "Apache-2.0");
});

test("scans known agents and merges duplicate skills into one record", async () => {
  const home = await makeHome();
  try {
    await writeSkill(path.join(home, ".codex", "skills"), "alpha");
    await writeSkill(path.join(home, ".claude", "skills"), "alpha");
    await writeSkill(path.join(home, ".claude", "skills"), "beta");
    await writeSkill(path.join(home, ".agents", "skills"), "gamma");

    const service = new SkillsService({ homeDir: home });
    const snapshot = await service.scan();

    assert.equal(snapshot.stats.totalSkills, 3);
    assert.equal(snapshot.stats.assignedInstances, 4);
    assert.equal(snapshot.stats.activeAgents, 3);

    const alpha = snapshot.skills.find((skill) => skill.id === "alpha");
    assert.deepEqual(
      alpha.assignedAgentIds.sort(),
      ["claude", "codex"].sort(),
    );
    assert.equal(alpha.assignmentCount, 2);
    assert.equal(alpha.sourceKind, "local");

    const codex = snapshot.agents.find((agent) => agent.id === "codex");
    const claude = snapshot.agents.find((agent) => agent.id === "claude");
    assert.equal(codex.skillCount, 1);
    assert.equal(claude.skillCount, 2);
    assert.equal(codex.detected, true);
  } finally {
    await cleanup(home);
  }
});

test("assigns through the library and unassigns without deleting content", async () => {
  const home = await makeHome();
  try {
    const original = await writeSkill(
      path.join(home, ".claude", "skills"),
      "alpha",
      { extraFile: "reference.md", extraContent: "keep me" },
    );
    const service = new SkillsService({ homeDir: home });

    await service.assign("alpha", "codex");
    let snapshot = await service.scan();
    let alpha = snapshot.skills.find((skill) => skill.id === "alpha");

    assert.equal(alpha.assignmentCount, 2);
    assert.ok(alpha.libraryPath.endsWith(path.join(".skills-manager", "library", "alpha")));
    assert.equal(
      await fs.readFile(path.join(alpha.libraryPath, "reference.md"), "utf8"),
      "keep me",
    );
    assert.equal(
      await fs.readFile(path.join(home, ".codex", "skills", "alpha", "SKILL.md"), "utf8"),
      await fs.readFile(path.join(original, "SKILL.md"), "utf8"),
    );

    const claudeEntry = await fs.lstat(
      path.join(home, ".claude", "skills", "alpha"),
    );
    const codexEntry = await fs.lstat(
      path.join(home, ".codex", "skills", "alpha"),
    );
    assert.equal(claudeEntry.isSymbolicLink(), true);
    assert.equal(codexEntry.isSymbolicLink(), true);

    await service.unassign("alpha", "codex");
    snapshot = await service.scan();
    alpha = snapshot.skills.find((skill) => skill.id === "alpha");
    assert.deepEqual(alpha.assignedAgentIds, ["claude"]);
    await assert.rejects(fs.access(path.join(home, ".codex", "skills", "alpha")));

    await service.unassign("alpha", "claude");
    snapshot = await service.scan();
    alpha = snapshot.skills.find((skill) => skill.id === "alpha");
    assert.equal(alpha.assignmentCount, 0);
    assert.equal(alpha.sourceKind, "library");
    assert.equal(
      await fs.readFile(path.join(alpha.libraryPath, "reference.md"), "utf8"),
      "keep me",
    );
  } finally {
    await cleanup(home);
  }
});

test("does not overwrite an unrelated target directory during assignment", async () => {
  const home = await makeHome();
  try {
    const source = await writeSkill(path.join(home, ".claude", "skills"), "alpha");
    const conflict = path.join(home, ".codex", "skills", "alpha");
    await fs.mkdir(conflict, { recursive: true });
    await fs.writeFile(path.join(conflict, "important.txt"), "do not overwrite");

    const service = new SkillsService({ homeDir: home });
    await assert.rejects(
      service.assign("alpha", "codex"),
      /目标目录已存在同名技能或文件/,
    );

    assert.equal(
      await fs.readFile(path.join(conflict, "important.txt"), "utf8"),
      "do not overwrite",
    );
    assert.ok((await fs.stat(path.join(source, "SKILL.md"))).isFile());
  } finally {
    await cleanup(home);
  }
});

test("imports a skill, reads its files, and blocks path traversal", async () => {
  const home = await makeHome();
  try {
    const external = await writeSkill(
      path.join(home, "external"),
      "demo",
      { extraFile: "scripts/run.txt", extraContent: "echo demo" },
    );
    const service = new SkillsService({ homeDir: home });
    const imported = await service.importSkill(external);

    assert.equal(imported.id, "demo");
    const detail = await service.getSkill("demo");
    assert.equal(detail.sourceKind, "library");
    assert.equal(detail.assignmentCount, 0);
    assert.ok(detail.files.some((file) => file.path === "scripts/run.txt"));

    const file = await service.readSkillFile("demo", "scripts/run.txt");
    assert.equal(file.content, "echo demo");
    await assert.rejects(
      service.readSkillFile("demo", "../outside.txt"),
      /不允许访问技能目录之外的文件/,
    );
  } finally {
    await cleanup(home);
  }
});

test("adds and removes custom agents without touching their directories", async () => {
  const home = await makeHome();
  try {
    const customPath = path.join(home, "tools", "my-agent", "skills");
    await writeSkill(customPath, "custom-skill");
    const service = new SkillsService({ homeDir: home });

    const added = await service.addCustomAgent({
      name: "My Agent",
      description: "Custom test agent",
      path: customPath,
    });
    let snapshot = await service.scan();
    const agent = snapshot.agents.find((item) => item.id === added.agent.id);
    assert.equal(agent.custom, true);
    assert.equal(agent.skillCount, 1);
    assert.ok(snapshot.skills.some((skill) => skill.id === "custom-skill"));

    await assert.rejects(
      service.addCustomAgent({ name: "Duplicate", path: customPath }),
      /已经由其他 Agent 管理/,
    );

    await service.removeCustomAgent(added.agent.id);
    snapshot = await service.scan();
    assert.equal(
      snapshot.agents.some((item) => item.id === added.agent.id),
      false,
    );
    assert.ok((await fs.stat(path.join(customPath, "custom-skill", "SKILL.md"))).isFile());
  } finally {
    await cleanup(home);
  }
});

test("scans installed plugin skills and keeps plugin assignments read-only", async () => {
  const home = await makeHome();
  try {
    const claudeRoot = path.join(home, ".claude");
    const pluginsDir = path.join(claudeRoot, "plugins");
    const pluginRoot = path.join(pluginsDir, "cache", "market", "plugin-a", "1.0.0");
    const disabledRoot = path.join(pluginsDir, "cache", "market", "disabled", "1.0.0");
    const pluginSkill = await writeSkill(path.join(pluginRoot, "skills"), "plug-skill", {
      description: "Plugin provided skill",
      extraFile: "references/guide.md",
      extraContent: "plugin guide",
    });
    const disabledSkill = await writeSkill(
      path.join(disabledRoot, "skills"),
      "disabled-skill",
    );
    await writeJsonFile(path.join(pluginRoot, ".claude-plugin", "plugin.json"), {
      name: "plugin-a",
      version: "1.0.0",
    });
    await writeJsonFile(path.join(disabledRoot, ".claude-plugin", "plugin.json"), {
      name: "disabled",
      version: "1.0.0",
    });
    await writeJsonFile(path.join(pluginsDir, "installed_plugins.json"), {
      version: 2,
      plugins: {
        "plugin-a@market": [{ scope: "user", installPath: pluginRoot }],
        "disabled@market": [{ scope: "user", installPath: disabledRoot }],
      },
    });
    await writeJsonFile(path.join(claudeRoot, "settings.json"), {
      enabledPlugins: {
        "plugin-a@market": true,
        "disabled@market": false,
      },
    });
    await writeSkill(path.join(claudeRoot, "skills"), "alpha");

    const service = new SkillsService({ homeDir: home });
    let snapshot = await service.scan();
    const claude = snapshot.agents.find((agent) => agent.id === "claude");

    assert.equal(claude.skillCount, 2);
    assert.equal(claude.pluginSkillCount, 1);
    assert.equal(snapshot.stats.pluginSkills, 1);
    assert.equal(
      snapshot.skills.some((skill) => skill.id === "disabled-skill"),
      false,
    );

    const plugSkill = snapshot.skills.find((skill) => skill.id === "plug-skill");
    assert.equal(plugSkill.sourceKind, "plugin");
    assert.equal(plugSkill.plugin, true);
    assert.equal(plugSkill.assignments[0].plugin, true);
    assert.equal(plugSkill.assignments[0].agentId, "claude");

    const blocked = await service.unassign("plug-skill", "claude");
    assert.equal(blocked.changed, false);
    assert.match(blocked.message, /插件/);
    assert.equal((await fs.lstat(pluginSkill)).isSymbolicLink(), false);

    await service.assign("plug-skill", "codex");
    snapshot = await service.scan();
    const assigned = snapshot.skills.find((skill) => skill.id === "plug-skill");
    const codexAssignment = assigned.assignments.find(
      (assignment) => assignment.agentId === "codex",
    );
    const claudeAssignment = assigned.assignments.find(
      (assignment) => assignment.agentId === "claude",
    );
    assert.equal(codexAssignment.plugin, false);
    assert.equal(codexAssignment.managed, true);
    assert.equal(claudeAssignment.plugin, true);
    assert.equal((await fs.lstat(pluginSkill)).isSymbolicLink(), false);
    assert.equal(
      await fs.readFile(path.join(pluginSkill, "references", "guide.md"), "utf8"),
      "plugin guide",
    );
    assert.equal(
      (await fs.lstat(path.join(home, ".codex", "skills", "plug-skill"))).isSymbolicLink(),
      true,
    );
    assert.equal(
      await fs.readFile(
        path.join(home, ".codex", "skills", "plug-skill", "references", "guide.md"),
        "utf8",
      ),
      "plugin guide",
    );
    assert.ok(
      assigned.libraryPath.endsWith(path.join(".skills-manager", "library", "plug-skill")),
    );
    assert.ok(await fs.stat(disabledSkill));
  } finally {
    await cleanup(home);
  }
});

test("honors plugin manifest skill declarations for auto-discovered agents", async () => {
  const home = await makeHome();
  try {
    const workbuddyRoot = path.join(home, ".workbuddy");
    const pluginsDir = path.join(workbuddyRoot, "plugins");
    const pluginRoot = path.join(pluginsDir, "cache", "market", "plug", "1.0.0");
    await writeSkill(pluginRoot, ".", { name: "plug-root" });
    await writeSkill(path.join(pluginRoot, "skills"), "one");
    await writeSkill(path.join(pluginRoot, "skills"), "two");
    await writeSkill(path.join(pluginRoot, "skills"), "undeclared");
    await writeSkill(path.join(pluginRoot, "experts"), "helper");
    await writeJsonFile(path.join(pluginRoot, ".codebuddy-plugin", "plugin.json"), {
      name: "plug",
      skills: ["./skills/one", "./skills/two"],
    });
    await writeJsonFile(path.join(pluginsDir, "installed_plugins.json"), {
      version: 2,
      plugins: {
        "plug@market": [{ scope: "user", installPath: pluginRoot }],
      },
    });
    await writeSkill(path.join(workbuddyRoot, "skills"), "regular");

    const service = new SkillsService({ homeDir: home });
    const snapshot = await service.scan();
    const agent = snapshot.agents.find(
      (item) => item.path === path.join(workbuddyRoot, "skills"),
    );

    assert.ok(agent);
    assert.equal(agent.source, "auto");
    assert.equal(agent.skillCount, 4);
    assert.equal(agent.pluginSkillCount, 3);
    const ids = snapshot.skills.map((skill) => skill.id).sort();
    assert.deepEqual(ids, ["one", "plug-root", "regular", "two"]);
    const rootSkill = snapshot.skills.find((skill) => skill.id === "plug-root");
    assert.equal(rootSkill.folderName, "plug");
    assert.equal(rootSkill.sourceKind, "plugin");
    assert.equal(rootSkill.assignments[0].plugin, true);
  } finally {
    await cleanup(home);
  }
});

test("scans enabled Codex plugins from config.toml and skips disabled ones", async () => {
  const home = await makeHome();
  try {
    const codexRoot = path.join(home, ".codex");
    const cacheDir = path.join(codexRoot, "plugins", "cache");
    await writeSkill(
      path.join(cacheDir, "openai-primary-runtime", "pdf", "26.1221.11919", "skills"),
      "pdf-skill",
    );
    await writeSkill(
      path.join(cacheDir, "custom-market", "disabled", "1.0.0", "skills"),
      "off-skill",
    );
    await fs.mkdir(codexRoot, { recursive: true });
    await fs.writeFile(
      path.join(codexRoot, "config.toml"),
      [
        '[plugins."pdf@openai-primary-runtime"]',
        "  enabled = true",
        "",
        '[plugins."disabled@custom-market"]',
        "  enabled = false",
        "",
      ].join("\n"),
      "utf8",
    );

    const service = new SkillsService({ homeDir: home });
    const snapshot = await service.scan();
    const codex = snapshot.agents.find((agent) => agent.id === "codex");

    assert.equal(codex.skillCount, 1);
    assert.equal(codex.pluginSkillCount, 1);
    assert.ok(snapshot.skills.some((skill) => skill.id === "pdf-skill"));
    assert.equal(
      snapshot.skills.some((skill) => skill.id === "off-skill"),
      false,
    );
  } finally {
    await cleanup(home);
  }
});
