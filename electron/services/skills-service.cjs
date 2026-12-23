const fs = require("node:fs/promises");
const { constants: fsConstants } = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const YAML = require("yaml");

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".venv",
  "venv",
  "__pycache__",
  ".next",
  ".cache",
]);

const MAX_SKILL_SCAN_DEPTH = 3;
const MAX_FILE_ENTRIES = 600;
const MAX_PREVIEW_BYTES = 1024 * 1024;

const PLUGIN_MANIFEST_PATHS = [
  ".claude-plugin/plugin.json",
  ".codebuddy-plugin/plugin.json",
  ".workbuddy-plugin/plugin.json",
  ".cursor-plugin/plugin.json",
  ".codex-plugin/plugin.json",
  ".trae-plugin/plugin.json",
  "plugin.json",
];

function parseCodexPluginSections(raw) {
  const plugins = [];
  let current = null;
  for (const line of String(raw || "").split(/\r?\n/)) {
    const header = line.match(
      /^\s*\[plugins\.(?:"([^"]+)"|'([^']+)'|([^\]]+))\]\s*(?:#.*)?$/,
    );
    if (header) {
      const key = (header[1] || header[2] || header[3] || "").trim();
      const at = key.lastIndexOf("@");
      if (at > 0) {
        current = {
          plugin: key.slice(0, at),
          marketplace: key.slice(at + 1),
          enabled: true,
        };
        plugins.push(current);
      } else {
        current = null;
      }
      continue;
    }
    if (/^\s*\[/.test(line)) {
      current = null;
      continue;
    }
    if (!current) continue;
    const enabled = line.match(/^\s*enabled\s*=\s*(true|false)\b/i);
    if (enabled) {
      current.enabled = enabled[1].toLowerCase() === "true";
    }
  }
  return plugins;
}

function slugify(value) {
  const slug = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "skill";
}

function normalizeForComparison(value) {
  const resolved = path.resolve(value);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function isPathInside(child, parent) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function toPosixPath(value) {
  return value.split(path.sep).join("/");
}

function normalizeDescription(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

async function exists(target) {
  try {
    await fs.access(target, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJsonAtomic(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await fs.rename(temporary, filePath);
}

function stripFrontmatter(markdown) {
  return String(markdown || "").replace(
    /^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/,
    "",
  );
}

function parseFrontmatter(markdown, folderName) {
  const source = String(markdown || "").replace(/^\uFEFF/, "");
  const match = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/);
  let data = {};

  if (match) {
    try {
      const parsed = YAML.parse(match[1]);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        data = parsed;
      }
    } catch {
      data = {};
    }
  }

  const body = stripFrontmatter(source);
  const firstParagraph =
    body
      .split(/\r?\n\s*\r?\n/)
      .map((part) => part.replace(/^#+\s+.*$/gm, "").trim())
      .find((part) => part && !part.startsWith("```")) || "";

  const name = String(data.name || folderName || "未命名技能").trim();
  const description = normalizeDescription(data.description || firstParagraph);

  return {
    name,
    description,
    frontmatter: {
      name,
      description,
      license: data.license ? String(data.license) : "",
      compatibility: data.compatibility ? String(data.compatibility) : "",
      version: data.version ? String(data.version) : "",
      metadata:
        data.metadata && typeof data.metadata === "object" ? data.metadata : {},
    },
  };
}

async function pathKind(target) {
  try {
    const stat = await fs.lstat(target);
    if (stat.isSymbolicLink()) {
      return "link";
    }
    if (stat.isDirectory()) {
      return "directory";
    }
    return "file";
  } catch {
    return "missing";
  }
}

async function resolveLink(target) {
  try {
    return await fs.realpath(target);
  } catch {
    return "";
  }
}

async function filesAreEqual(left, right) {
  const [leftStat, rightStat] = await Promise.all([fs.stat(left), fs.stat(right)]);
  if (leftStat.size !== rightStat.size) {
    return false;
  }
  const [leftHash, rightHash] = await Promise.all([
    crypto.createHash("sha256").update(await fs.readFile(left)).digest("hex"),
    crypto.createHash("sha256").update(await fs.readFile(right)).digest("hex"),
  ]);
  return leftHash === rightHash;
}

async function directoriesAreEqual(left, right) {
  const leftFiles = await listRelativeFiles(left);
  const rightFiles = await listRelativeFiles(right);
  if (leftFiles.length !== rightFiles.length) {
    return false;
  }

  for (let index = 0; index < leftFiles.length; index += 1) {
    if (leftFiles[index] !== rightFiles[index]) {
      return false;
    }
    const equal = await filesAreEqual(
      path.join(left, leftFiles[index]),
      path.join(right, rightFiles[index]),
    );
    if (!equal) {
      return false;
    }
  }
  return true;
}

async function listRelativeFiles(root) {
  const files = [];

  async function walk(current, depth) {
    if (depth > 12) {
      return;
    }
    const entries = await fs.readdir(current, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(absolute, depth + 1);
      } else if (entry.isFile()) {
        files.push(toPosixPath(path.relative(root, absolute)));
      }
    }
  }

  await walk(root, 0);
  return files.sort();
}

class SkillsService {
  constructor(options = {}) {
    this.homeDir = path.resolve(options.homeDir || os.homedir());
    this.managerDir = path.join(this.homeDir, ".skills-manager");
    this.libraryDir = path.join(this.managerDir, "library");
    this.archiveDir = path.join(this.managerDir, "archive");
    this.configPath = path.join(this.managerDir, "config.json");
    this.knownAgents = this.createKnownAgents();
  }

  createKnownAgents() {
    const home = this.homeDir;
    return [
      {
        id: "codex",
        name: "Codex",
        shortName: "Codex",
        description: "OpenAI Codex CLI / Desktop",
        path: path.join(home, ".codex", "skills"),
        color: "#f97316",
      },
      {
        id: "claude",
        name: "Claude Code",
        shortName: "Claude",
        description: "Anthropic Claude Code",
        path: path.join(home, ".claude", "skills"),
        color: "#d97757",
      },
      {
        id: "agents-shared",
        name: "Agents 共享",
        shortName: "Agents",
        description: "跨 Agent 通用技能目录",
        path: path.join(home, ".agents", "skills"),
        color: "#6366f1",
      },
      {
        id: "gemini",
        name: "Gemini / Antigravity",
        shortName: "Gemini",
        description: "Gemini CLI 与 Antigravity",
        path: path.join(home, ".gemini", "config", "skills"),
        color: "#3b82f6",
      },
      {
        id: "cursor",
        name: "Cursor",
        shortName: "Cursor",
        description: "Cursor Agent Skills",
        path: path.join(home, ".cursor", "skills"),
        color: "#334155",
      },
      {
        id: "opencode",
        name: "OpenCode",
        shortName: "OpenCode",
        description: "OpenCode CLI",
        path: path.join(home, ".config", "opencode", "skills"),
        color: "#0f766e",
      },
      {
        id: "hermes",
        name: "Hermes",
        shortName: "Hermes",
        description: "Hermes Agent",
        path: path.join(home, ".hermes", "skills"),
        color: "#8b5cf6",
      },
      {
        id: "grok",
        name: "Grok",
        shortName: "Grok",
        description: "Grok CLI",
        path: path.join(home, ".grok", "skills"),
        color: "#0284c7",
      },
      {
        id: "copilot",
        name: "GitHub Copilot",
        shortName: "Copilot",
        description: "GitHub Copilot CLI",
        path: path.join(home, ".copilot", "skills"),
        color: "#16a34a",
      },
      {
        id: "openclaw",
        name: "OpenClaw",
        shortName: "OpenClaw",
        description: "OpenClaw Agent",
        path: path.join(home, ".openclaw", "skills"),
        color: "#e11d48",
      },
      {
        id: "windsurf",
        name: "Windsurf",
        shortName: "Windsurf",
        description: "Windsurf / Codeium",
        path: path.join(home, ".codeium", "windsurf", "skills"),
        color: "#0891b2",
      },
    ];
  }

  async loadConfig() {
    const config = await readJson(this.configPath, {});
    const customAgents = Array.isArray(config.customAgents)
      ? config.customAgents
          .filter(
            (agent) =>
              agent &&
              typeof agent.id === "string" &&
              typeof agent.name === "string" &&
              typeof agent.path === "string",
          )
          .map((agent) => ({
            id: agent.id,
            name: agent.name.slice(0, 60),
            shortName: String(agent.shortName || agent.name).slice(0, 16),
            description: String(agent.description || "自定义 Agent"),
            path: path.resolve(agent.path),
            color: /^#[0-9a-f]{6}$/i.test(agent.color || "")
              ? agent.color
              : "#f97316",
            custom: true,
            source: "custom",
          }))
      : [];

    return { customAgents };
  }

  async saveConfig(config) {
    await writeJsonAtomic(this.configPath, {
      version: 1,
      customAgents: config.customAgents || [],
    });
  }

  async hasSkillBelow(root) {
    if (!(await exists(root))) {
      return false;
    }
    const queue = [{ current: root, depth: 0 }];
    const visited = new Set();

    while (queue.length) {
      const { current, depth } = queue.shift();
      let real;
      try {
        real = normalizeForComparison(await fs.realpath(current));
      } catch {
        continue;
      }
      if (visited.has(real)) {
        continue;
      }
      visited.add(real);

      if (await exists(path.join(current, "SKILL.md"))) {
        return true;
      }
      if (depth >= MAX_SKILL_SCAN_DEPTH) {
        continue;
      }

      let entries;
      try {
        entries = await fs.readdir(current, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (SKIP_DIRS.has(entry.name)) {
          continue;
        }
        const child = path.join(current, entry.name);
        if (entry.isDirectory() || entry.isSymbolicLink()) {
          queue.push({ current: child, depth: depth + 1 });
        }
      }
    }
    return false;
  }

  async readPluginManifest(pluginRoot) {
    for (const relative of PLUGIN_MANIFEST_PATHS) {
      const manifestPath = path.join(pluginRoot, ...relative.split("/"));
      if (!(await exists(manifestPath))) continue;
      const manifest = await readJson(manifestPath, null);
      if (manifest && typeof manifest === "object" && !Array.isArray(manifest)) {
        return manifest;
      }
    }
    return null;
  }

  async scanPluginSkills(pluginRoot, record = {}) {
    const root = path.resolve(pluginRoot);
    const found = [];
    const seen = new Set();

    const register = (entry) => {
      const key = normalizeForComparison(entry.path);
      if (seen.has(key)) return;
      seen.add(key);
      entry.plugin = true;
      entry.pluginName = record.name || "";
      if (normalizeForComparison(entry.path) === normalizeForComparison(root)) {
        entry.folderName = record.name || entry.folderName;
      }
      found.push(entry);
    };

    if (await exists(path.join(root, "SKILL.md"))) {
      try {
        register(await this.readSkillEntry(root, "plugin"));
      } catch (error) {
        this.warnings.push(`无法读取插件技能 ${root}：${error.message}`);
      }
    }

    const addSkillDirectory = async (directory) => {
      const resolved = path.resolve(directory);
      if (seen.has(normalizeForComparison(resolved))) return;
      if (!(await exists(path.join(resolved, "SKILL.md")))) return;
      try {
        register(await this.readSkillEntry(resolved, "plugin"));
      } catch (error) {
        this.warnings.push(`无法读取插件技能 ${resolved}：${error.message}`);
      }
    };

    const addContainer = async (directory) => {
      const entries = await this.scanSkillRoot(directory, "plugin", {
        maxDepth: 2,
      });
      for (const entry of entries) {
        register(entry);
      }
    };

    const manifest = record.manifest || (await this.readPluginManifest(root));
    const hasDeclaredSkills =
      manifest &&
      typeof manifest === "object" &&
      Object.prototype.hasOwnProperty.call(manifest, "skills");

    if (hasDeclaredSkills) {
      const declared = manifest.skills;
      const items = Array.isArray(declared)
        ? declared
        : typeof declared === "string"
          ? [declared]
          : [];
      for (const item of items) {
        if (typeof item !== "string" || !item.trim()) continue;
        const target = path.resolve(root, item);
        if (
          normalizeForComparison(target) !== normalizeForComparison(root) &&
          !isPathInside(target, root)
        ) {
          continue;
        }
        if (!(await exists(target))) continue;
        if (await exists(path.join(target, "SKILL.md"))) {
          await addSkillDirectory(target);
        } else {
          await addContainer(target);
        }
      }
      return found;
    }

    const skillsDir = path.join(root, "skills");
    if (await exists(skillsDir)) {
      await addContainer(skillsDir);
    }

    return found;
  }

  async readEnabledPlugins(agentRoot) {
    const settings = await readJson(path.join(agentRoot, "settings.json"), null);
    if (
      settings &&
      typeof settings === "object" &&
      settings.enabledPlugins &&
      typeof settings.enabledPlugins === "object"
    ) {
      return settings.enabledPlugins;
    }
    return null;
  }

  async getAgentPluginRoots(agent) {
    const roots = [];
    if (
      !agent ||
      typeof agent.path !== "string" ||
      path.basename(agent.path) !== "skills"
    ) {
      return roots;
    }

    const agentRoot = path.dirname(agent.path);
    const pluginsDir = path.join(agentRoot, "plugins");
    const seen = new Set();
    const addRoot = (rootPath, name = "", manifest) => {
      if (typeof rootPath !== "string" || !rootPath.trim()) return;
      const resolved = path.resolve(rootPath);
      const key = normalizeForComparison(resolved);
      if (seen.has(key)) return;
      seen.add(key);
      roots.push({
        path: resolved,
        name: name || path.basename(resolved),
        manifest:
          manifest && typeof manifest === "object" ? manifest : undefined,
      });
    };

    const installedPluginsFile = path.join(
      pluginsDir,
      "installed_plugins.json",
    );
    if (await exists(installedPluginsFile)) {
      const enabledPlugins = await this.readEnabledPlugins(agentRoot);
      const installed = await readJson(installedPluginsFile, null);
      const registry =
        installed && typeof installed === "object" ? installed.plugins : null;
      if (registry && typeof registry === "object" && !Array.isArray(registry)) {
        for (const [key, value] of Object.entries(registry)) {
          if (enabledPlugins && enabledPlugins[key] === false) continue;
          const entries = Array.isArray(value) ? value : [value];
          for (const entry of entries) {
            if (!entry || typeof entry !== "object") continue;
            const installPath = entry.installPath || entry.path;
            if (
              typeof installPath !== "string" ||
              !(await exists(installPath))
            ) {
              continue;
            }
            addRoot(installPath, key.split("@")[0]);
          }
        }
      }
      return roots;
    }

    const traeInstalledFile = path.join(agentRoot, "installed-plugins.json");
    if (await exists(traeInstalledFile)) {
      const installed = await readJson(traeInstalledFile, null);
      const pluginConfig = await readJson(
        path.join(agentRoot, "plugin-config.json"),
        null,
      );
      const configMap =
        pluginConfig &&
        typeof pluginConfig === "object" &&
        pluginConfig.plugins &&
        typeof pluginConfig.plugins === "object"
          ? pluginConfig.plugins
          : {};
      const marketplaces = Array.isArray(installed?.data?.marketplaces)
        ? installed.data.marketplaces
        : Array.isArray(installed?.marketplaces)
          ? installed.marketplaces
          : [];
      for (const marketplace of marketplaces) {
        const plugins = Array.isArray(marketplace?.plugins)
          ? marketplace.plugins
          : [];
        for (const plugin of plugins) {
          if (!plugin || typeof plugin !== "object") continue;
          const pluginId = String(plugin.plugin_id || plugin.name || "");
          const status = configMap[pluginId];
          if (
            status &&
            (status.user_enabled === false || status.enabled === false)
          ) {
            continue;
          }
          let pluginPath =
            plugin.source && typeof plugin.source.path === "string"
              ? plugin.source.path
              : "";
          const marketplaceName =
            plugin.registry || marketplace?.marketplace?.name || "";
          const pluginName =
            plugin.origin_plugin_name || pluginId.split(":").pop() || "";
          if (
            !pluginPath &&
            marketplaceName &&
            pluginName &&
            plugin.version
          ) {
            pluginPath = path.join(
              agentRoot,
              "plugins",
              marketplaceName,
              pluginName,
              plugin.version,
            );
          }
          if (!pluginPath || !(await exists(pluginPath))) continue;
          let manifest;
          if (typeof plugin.manifest_json === "string") {
            try {
              const parsed = JSON.parse(plugin.manifest_json);
              if (parsed && typeof parsed === "object") manifest = parsed;
            } catch {
              manifest = undefined;
            }
          }
          addRoot(pluginPath, pluginName, manifest);
        }
      }
      return roots;
    }

    const codexConfigFile = path.join(agentRoot, "config.toml");
    const codexCacheDir = path.join(pluginsDir, "cache");
    if (
      (await exists(codexConfigFile)) &&
      (await exists(codexCacheDir))
    ) {
      const raw = await fs.readFile(codexConfigFile, "utf8").catch(() => "");
      const configured = parseCodexPluginSections(raw);
      if (configured.length > 0) {
        for (const item of configured) {
          if (!item.enabled) continue;
          const pluginCache = path.join(
            codexCacheDir,
            item.marketplace,
            item.plugin,
          );
          if (!(await exists(pluginCache))) continue;
          const entries = await fs
            .readdir(pluginCache, { withFileTypes: true })
            .catch(() => []);
          const versions = entries
            .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
            .map((entry) => entry.name);
          if (versions.length === 0) continue;
          let versionName = versions.includes("latest") ? "latest" : "";
          if (!versionName) {
            const sorted = [...versions].sort((left, right) =>
              right.localeCompare(left, "en", { numeric: true }),
            );
            versionName = sorted[0];
          }
          const versionDir = path.join(pluginCache, versionName);
          if (await exists(versionDir)) {
            addRoot(versionDir, item.plugin);
          }
        }
        return roots;
      }
    }

    const geminiConfigFile = path.join(agentRoot, "config.json");
    if ((await exists(geminiConfigFile)) && (await exists(pluginsDir))) {
      const config = await readJson(geminiConfigFile, null);
      const pluginConfig =
        config && typeof config === "object" ? config.plugins : null;
      if (
        pluginConfig &&
        typeof pluginConfig === "object" &&
        !Array.isArray(pluginConfig)
      ) {
        for (const [name, value] of Object.entries(pluginConfig)) {
          if (value && typeof value === "object" && value.enabled === false) {
            continue;
          }
          const pluginDir = path.join(pluginsDir, name);
          if (await exists(pluginDir)) {
            addRoot(pluginDir, name);
          }
        }
        return roots;
      }
    }

    const localPluginsDir = path.join(pluginsDir, "local");
    if (await exists(localPluginsDir)) {
      const entries = await fs
        .readdir(localPluginsDir, { withFileTypes: true })
        .catch(() => []);
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        const pluginDir = path.join(localPluginsDir, entry.name);
        if (
          (entry.isDirectory() || entry.isSymbolicLink()) &&
          (await exists(pluginDir))
        ) {
          addRoot(pluginDir, entry.name);
        }
      }
      return roots;
    }

    if (!agent.custom && (await exists(pluginsDir))) {
      addRoot(pluginsDir, "");
      roots[roots.length - 1].scanTree = true;
    }
    return roots;
  }

  async scanAgentPluginEntries(agent) {
    const roots = await this.getAgentPluginRoots(agent);
    const entries = [];
    const seen = new Set();
    for (const root of roots) {
      let found;
      if (root.scanTree) {
        found = await this.scanSkillRoot(root.path, "plugin", { maxDepth: 7 });
        for (const entry of found) {
          entry.plugin = true;
          entry.pluginName = "";
        }
      } else {
        found = await this.scanPluginSkills(root.path, root);
      }
      for (const entry of found) {
        const key = normalizeForComparison(entry.path);
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push(entry);
      }
    }
    return entries;
  }

  async discoverAgents() {
    const discovered = [];
    const knownPaths = new Set(
      this.knownAgents.map((agent) => normalizeForComparison(agent.path)),
    );

    const consider = async (candidate, label) => {
      if (knownPaths.has(normalizeForComparison(candidate))) {
        return;
      }
      if (!(await this.hasSkillBelow(candidate))) {
        return;
      }
      knownPaths.add(normalizeForComparison(candidate));
      const id = `auto-${slugify(label)}-${crypto
        .createHash("sha1")
        .update(candidate)
        .digest("hex")
        .slice(0, 6)}`;
      discovered.push({
        id,
        name: `${label}（自动发现）`,
        shortName: label.slice(0, 14),
        description: "从本机 Agent 目录自动发现",
        path: candidate,
        color: "#64748b",
        custom: false,
        source: "auto",
      });
    };

    let homeEntries = [];
    try {
      homeEntries = await fs.readdir(this.homeDir, { withFileTypes: true });
    } catch {
      return discovered;
    }

    for (const entry of homeEntries) {
      if (!entry.isDirectory() || !entry.name.startsWith(".")) {
        continue;
      }
      if (entry.name === ".skills-manager" || entry.name === ".config") {
        continue;
      }
      const candidate = path.join(this.homeDir, entry.name, "skills");
      await consider(candidate, entry.name.replace(/^\./, ""));
    }

    const configRoot = path.join(this.homeDir, ".config");
    let configEntries = [];
    try {
      configEntries = await fs.readdir(configRoot, { withFileTypes: true });
    } catch {
      configEntries = [];
    }
    for (const entry of configEntries) {
      if (!entry.isDirectory()) {
        continue;
      }
      const candidate = path.join(configRoot, entry.name, "skills");
      await consider(candidate, entry.name);
    }

    return discovered;
  }

  async buildAgents(config) {
    const discovered = await this.discoverAgents();
    const combined = [
      ...this.knownAgents.map((agent) => ({
        ...agent,
        custom: false,
        source: "builtin",
      })),
      ...config.customAgents,
      ...discovered,
    ];
    const seen = new Set();
    const agents = [];
    for (const agent of combined) {
      const normalized = normalizeForComparison(agent.path);
      if (seen.has(normalized)) {
        continue;
      }
      seen.add(normalized);
      agents.push({
        ...agent,
        detected: await exists(agent.path),
        skillCount: 0,
        pluginSkillCount: 0,
        installedSkills: [],
      });
    }
    return agents;
  }

  async readSkillEntry(skillDirectory, source) {
    const skillFile = path.join(skillDirectory, "SKILL.md");
    const [raw, stat, kind] = await Promise.all([
      fs.readFile(skillFile, "utf8"),
      fs.stat(skillFile),
      pathKind(skillDirectory),
    ]);
    const folderName = path.basename(skillDirectory);
    const parsed = parseFrontmatter(raw, folderName);
    const linkTarget = kind === "link" ? await resolveLink(skillDirectory) : "";

    return {
      id: slugify(parsed.frontmatter.name || folderName),
      folderName,
      name: parsed.name,
      description: parsed.description,
      frontmatter: parsed.frontmatter,
      path: skillDirectory,
      linkTarget,
      kind,
      updatedAt: stat.mtime.toISOString(),
      source,
    };
  }

  async scanSkillRoot(root, source, options = {}) {
    const found = [];
    if (!(await exists(root))) {
      return found;
    }
    const maxDepth = Number.isInteger(options.maxDepth)
      ? options.maxDepth
      : MAX_SKILL_SCAN_DEPTH;

    const queue = [{ current: root, depth: 0 }];
    const visited = new Set();

    while (queue.length) {
      const { current, depth } = queue.shift();
      let real;
      try {
        real = normalizeForComparison(await fs.realpath(current));
      } catch {
        continue;
      }
      if (visited.has(real)) {
        continue;
      }
      visited.add(real);

      if (await exists(path.join(current, "SKILL.md"))) {
        try {
          found.push(await this.readSkillEntry(current, source));
        } catch (error) {
          this.warnings.push(`无法读取 ${current}：${error.message}`);
        }
        continue;
      }
      if (depth >= maxDepth) {
        continue;
      }

      let entries;
      try {
        entries = await fs.readdir(current, { withFileTypes: true });
      } catch (error) {
        this.warnings.push(`无法访问 ${current}：${error.message}`);
        continue;
      }
      entries.sort((left, right) => left.name.localeCompare(right.name));
      for (const entry of entries) {
        if (SKIP_DIRS.has(entry.name)) {
          continue;
        }
        const child = path.join(current, entry.name);
        let isDirectory = entry.isDirectory();
        if (!isDirectory && entry.isSymbolicLink()) {
          try {
            isDirectory = (await fs.stat(child)).isDirectory();
          } catch {
            isDirectory = false;
          }
        }
        if (isDirectory) {
          queue.push({ current: child, depth: depth + 1 });
        }
      }
    }

    return found;
  }

  async scan() {
    const startedAt = Date.now();
    this.warnings = [];
    const config = await this.loadConfig();
    const agents = await this.buildAgents(config);
    const skills = new Map();
    let normalizedLibraryRoot;
    try {
      normalizedLibraryRoot = normalizeForComparison(await fs.realpath(this.libraryDir));
    } catch {
      normalizedLibraryRoot = normalizeForComparison(this.libraryDir);
    }

    const addEntry = (entry, agent = null) => {
      let skill = skills.get(entry.id);
      if (!skill) {
        skill = {
          id: entry.id,
          name: entry.name,
          folderName: entry.folderName,
          description: entry.description,
          frontmatter: entry.frontmatter,
          updatedAt: entry.updatedAt,
          libraryPath: "",
          instances: [],
          assignments: [],
        };
        skills.set(entry.id, skill);
      }

      if (entry.source === "library") {
        skill.libraryPath = entry.path;
        skill.canonicalPath = entry.path;
        skill.folderName = entry.folderName;
        skill.name = entry.name;
        skill.description = entry.description || skill.description;
        skill.frontmatter = entry.frontmatter;
        skill.updatedAt = entry.updatedAt;
        return;
      }

      const instance = {
        agentId: agent.id,
        path: entry.path,
        kind: entry.kind,
        linkTarget: entry.linkTarget,
        plugin: !!entry.plugin,
        pluginName: entry.pluginName || "",
        managedLink:
          entry.kind === "link" &&
          !!entry.linkTarget &&
          normalizeForComparison(entry.linkTarget).startsWith(
            `${normalizedLibraryRoot}${path.sep}`,
          ),
      };
      skill.instances.push(instance);
      skill.assignments.push({
        agentId: agent.id,
        path: entry.path,
        kind: entry.kind,
        linkTarget: entry.linkTarget,
        managed: instance.managedLink,
        plugin: instance.plugin,
        pluginName: instance.pluginName,
      });

      if (!skill.canonicalPath) {
        skill.canonicalPath = entry.path;
        skill.folderName = entry.folderName;
      }
      if (entry.updatedAt > skill.updatedAt) {
        skill.updatedAt = entry.updatedAt;
      }
    };

    const libraryEntries = await this.scanSkillRoot(this.libraryDir, "library");
    for (const entry of libraryEntries) {
      addEntry(entry);
    }

    for (const agent of agents) {
      const localEntries = await this.scanSkillRoot(agent.path, "agent");
      const pluginEntries = await this.scanAgentPluginEntries(agent);
      const unique = new Map();
      for (const entry of [...localEntries, ...pluginEntries]) {
        if (!unique.has(entry.id)) {
          unique.set(entry.id, entry);
        }
      }
      const installed = [...unique.values()];
      agent.skillCount = installed.length;
      agent.pluginSkillCount = installed.filter(
        (entry) => entry.source === "plugin",
      ).length;
      agent.installedSkills = installed.map((entry) => entry.id);
      for (const entry of installed) {
        addEntry(entry, agent);
      }
    }

    const normalizedSkills = [...skills.values()]
      .map((skill) => {
        const assignedAgentIds = new Set(
          skill.assignments.map((assignment) => assignment.agentId),
        );
        let sourceKind = "local";
        if (skill.libraryPath) {
          sourceKind = "library";
        } else if (
          skill.assignments.length > 0 &&
          skill.assignments.every((assignment) => assignment.plugin)
        ) {
          sourceKind = "plugin";
        } else if (
          skill.assignments.length > 0 &&
          skill.assignments.every((assignment) => assignment.kind === "link")
        ) {
          sourceKind = "shared";
        }
        return {
          id: skill.id,
          name: skill.name,
          folderName: skill.folderName,
          description: skill.description || "暂无技能描述",
          frontmatter: skill.frontmatter,
          updatedAt: skill.updatedAt,
          canonicalPath: skill.canonicalPath,
          libraryPath: skill.libraryPath || "",
          sourceKind,
          plugin: skill.assignments.some((assignment) => assignment.plugin),
          assignedAgentIds: [...assignedAgentIds],
          assignmentCount: assignedAgentIds.size,
          assignments: skill.assignments,
        };
      })
      .sort((left, right) => {
        if (right.assignmentCount !== left.assignmentCount) {
          return right.assignmentCount - left.assignmentCount;
        }
        return left.name.localeCompare(right.name, "zh-CN");
      });

    const detectedAgents = agents.filter((agent) => agent.detected || agent.custom);
    const assignedInstances = normalizedSkills.reduce(
      (sum, skill) => sum + skill.assignmentCount,
      0,
    );
    const activeAgents = agents.filter((agent) => agent.skillCount > 0).length;
    const sourceKeys = new Set();
    for (const skill of normalizedSkills) {
      for (const assignment of skill.assignments) {
        sourceKeys.add(path.dirname(assignment.path));
      }
      if (skill.libraryPath) {
        sourceKeys.add(this.libraryDir);
      }
    }

    return {
      scannedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      agents,
      detectedAgents,
      skills: normalizedSkills,
      stats: {
        totalSkills: normalizedSkills.length,
        assignedInstances,
        pluginSkills: normalizedSkills.filter((skill) =>
          skill.assignments.some((assignment) => assignment.plugin),
        ).length,
        activeAgents,
        detectedAgents: detectedAgents.length,
        sourceCount: sourceKeys.size,
        unassignedSkills: normalizedSkills.filter(
          (skill) => skill.assignmentCount === 0,
        ).length,
      },
      libraryPath: this.libraryDir,
      archivePath: this.archiveDir,
      configPath: this.configPath,
      warnings: [...new Set(this.warnings)],
    };
  }

  async listFiles(root) {
    const files = [];
    let totalBytes = 0;
    let truncated = false;

    async function walk(current, depth) {
      if (files.length >= MAX_FILE_ENTRIES) {
        truncated = true;
        return;
      }
      let entries;
      try {
        entries = await fs.readdir(current, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((left, right) => {
        if (left.isDirectory() !== right.isDirectory()) {
          return left.isDirectory() ? -1 : 1;
        }
        return left.name.localeCompare(right.name);
      });

      for (const entry of entries) {
        if (SKIP_DIRS.has(entry.name)) {
          continue;
        }
        if (files.length >= MAX_FILE_ENTRIES) {
          truncated = true;
          break;
        }
        const absolute = path.join(current, entry.name);
        const relative = toPosixPath(path.relative(root, absolute));
        if (entry.isDirectory()) {
          if (depth < 8) {
            files.push({ path: relative, type: "directory", size: 0 });
            await walk(absolute, depth + 1);
          }
        } else if (entry.isFile()) {
          let size = 0;
          try {
            size = (await fs.stat(absolute)).size;
          } catch {
            size = 0;
          }
          totalBytes += size;
          files.push({
            path: relative,
            type: "file",
            size,
            extension: path.extname(entry.name).slice(1).toLowerCase(),
          });
        }
      }
    }

    await walk(root, 0);
    return { files, totalBytes, truncated };
  }

  async getSkill(skillId) {
    const snapshot = await this.scan();
    const skill = snapshot.skills.find((item) => item.id === skillId);
    if (!skill) {
      throw new Error("技能不存在，可能已被移动或删除，请重新扫描");
    }
    const root = skill.libraryPath || skill.canonicalPath;
    const listing = await this.listFiles(root);
    let markdown = "";
    try {
      markdown = await fs.readFile(path.join(root, "SKILL.md"), "utf8");
    } catch (error) {
      throw new Error(`无法读取 SKILL.md：${error.message}`);
    }
    return {
      ...skill,
      root,
      markdown,
      files: listing.files,
      totalBytes: listing.totalBytes,
      truncated: listing.truncated,
      snapshot,
    };
  }

  async readSkillFile(skillId, relativePath) {
    const snapshot = await this.scan();
    const skill = snapshot.skills.find((item) => item.id === skillId);
    if (!skill) {
      throw new Error("技能不存在，请重新扫描");
    }
    const root = skill.libraryPath || skill.canonicalPath;
    if (
      typeof relativePath !== "string" ||
      !relativePath ||
      path.isAbsolute(relativePath)
    ) {
      throw new Error("无效的文件路径");
    }
    const target = path.resolve(root, relativePath);
    if (!isPathInside(target, root)) {
      throw new Error("不允许访问技能目录之外的文件");
    }
    const stat = await fs.lstat(target);
    if (!stat.isFile()) {
      throw new Error("只能读取普通文件");
    }
    if (stat.size > MAX_PREVIEW_BYTES) {
      throw new Error("文件超过 1 MB，无法在应用内预览");
    }
    const buffer = await fs.readFile(target);
    if (buffer.includes(0)) {
      throw new Error("这是二进制文件，无法以文本方式预览");
    }
    return {
      path: relativePath,
      content: buffer.toString("utf8"),
      size: stat.size,
      extension: path.extname(relativePath).slice(1).toLowerCase(),
    };
  }

  async ensureArchiveDir() {
    await fs.mkdir(this.archiveDir, { recursive: true });
  }

  async archiveDirectory(sourcePath, skillId) {
    await this.ensureArchiveDir();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const archivePath = path.join(
      this.archiveDir,
      `${stamp}-${skillId}-${crypto.randomBytes(3).toString("hex")}`,
    );
    await fs.rename(sourcePath, archivePath);
    return archivePath;
  }

  async copyDirectory(source, destination) {
    const temporary = `${destination}.tmp-${process.pid}-${Date.now()}`;
    await fs.mkdir(path.dirname(destination), { recursive: true });
    try {
      await fs.cp(source, temporary, {
        recursive: true,
        dereference: true,
        filter: (sourcePath) => !SKIP_DIRS.has(path.basename(sourcePath)),
      });
      await fs.rename(temporary, destination);
    } catch (error) {
      await fs.rm(temporary, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
  }

  async syncLibraryFrom(skill, sourcePath) {
    await fs.mkdir(this.libraryDir, { recursive: true });
    let sourceReal;
    try {
      sourceReal = await fs.realpath(sourcePath);
    } catch (error) {
      throw new Error(`无法解析技能来源：${error.message}`);
    }

    const libraryPath = path.join(this.libraryDir, skill.id);
    const sourceNormalized = normalizeForComparison(sourceReal);
    const libraryNormalized = normalizeForComparison(libraryPath);

    if (sourceNormalized === libraryNormalized) {
      return { libraryPath, archivedLibrary: "" };
    }

    if (
      (await exists(libraryPath)) &&
      (await directoriesAreEqual(sourceReal, libraryPath))
    ) {
      return { libraryPath, archivedLibrary: "" };
    }

    let archivedLibrary = "";
    if (await exists(libraryPath)) {
      archivedLibrary = await this.archiveDirectory(libraryPath, `${skill.id}-library`);
    }

    try {
      await this.copyDirectory(sourceReal, libraryPath);
    } catch (error) {
      if (archivedLibrary) {
        await fs.rename(archivedLibrary, libraryPath).catch(() => {});
      }
      throw new Error(`无法写入中央技能库：${error.message}`);
    }
    return { libraryPath, archivedLibrary };
  }

  async replaceRealDirectoryWithLibraryLink(entryPath, libraryPath, skillId) {
    const archivePath = await this.archiveDirectory(entryPath, `${skillId}-source`);
    try {
      await fs.symlink(libraryPath, entryPath, "junction");
    } catch (error) {
      await fs.rename(archivePath, entryPath).catch(() => {});
      throw new Error(`无法创建目录联接：${error.message}`);
    }
    return archivePath;
  }

  async assign(skillId, agentId) {
    const snapshot = await this.scan();
    const skill = snapshot.skills.find((item) => item.id === skillId);
    if (!skill) {
      throw new Error("技能不存在，请重新扫描");
    }
    const agent = snapshot.agents.find((item) => item.id === agentId);
    if (!agent) {
      throw new Error("目标 Agent 不存在");
    }

    const currentAssignment = skill.assignments.find(
      (assignment) => assignment.agentId === agentId,
    );
    if (currentAssignment) {
      return {
        changed: false,
        message: `${skill.name} 已分配给 ${agent.name}`,
      };
    }

    await fs.mkdir(agent.path, { recursive: true });
    const targetPath = path.join(agent.path, skill.folderName || skill.id);
    if (await exists(targetPath)) {
      throw new Error(
        `目标目录已存在同名技能或文件：${targetPath}。为避免覆盖，本次未执行分配。`,
      );
    }

    let sourcePath = skill.canonicalPath;
    if (!skill.libraryPath) {
      const sync = await this.syncLibraryFrom(skill, sourcePath);
      const canonicalAssignment = skill.assignments.find(
        (assignment) =>
          normalizeForComparison(assignment.path) ===
          normalizeForComparison(sourcePath),
      );
      if (
        canonicalAssignment &&
        canonicalAssignment.kind === "directory" &&
        !canonicalAssignment.plugin
      ) {
        await this.replaceRealDirectoryWithLibraryLink(
          sourcePath,
          sync.libraryPath,
          skill.id,
        );
      }
      sourcePath = sync.libraryPath;
    } else {
      sourcePath = skill.libraryPath;
    }

    try {
      await fs.symlink(sourcePath, targetPath, "junction");
    } catch (error) {
      throw new Error(`无法创建目录联接：${error.message}`);
    }

    return {
      changed: true,
      message: `已将 ${skill.name} 分配给 ${agent.name}`,
    };
  }

  async unassign(skillId, agentId) {
    const snapshot = await this.scan();
    const skill = snapshot.skills.find((item) => item.id === skillId);
    if (!skill) {
      throw new Error("技能不存在，请重新扫描");
    }
    const agent = snapshot.agents.find((item) => item.id === agentId);
    if (!agent) {
      throw new Error("目标 Agent 不存在");
    }
    const assignment = skill.assignments.find(
      (item) => item.agentId === agentId,
    );
    if (!assignment) {
      return {
        changed: false,
        message: `${skill.name} 尚未分配给 ${agent.name}`,
      };
    }
    if (assignment.plugin) {
      return {
        changed: false,
        message: `该技能由 ${agent.name} 的插件提供，请在插件管理中停用或卸载插件`,
      };
    }

    const entryKind = await pathKind(assignment.path);
    if (entryKind === "missing") {
      return {
        changed: false,
        message: "该分配已不存在，请重新扫描",
      };
    }

    if (entryKind === "link") {
      if (!skill.libraryPath) {
        await this.syncLibraryFrom(skill, assignment.path);
      }
      try {
        await fs.unlink(assignment.path);
      } catch (error) {
        throw new Error(`无法移除目录联接：${error.message}`);
      }
      return {
        changed: true,
        message: `已取消 ${agent.name} 对 ${skill.name} 的分配，技能本体仍保留`,
      };
    }

    if (entryKind !== "directory") {
      throw new Error("目标不是技能目录，无法取消分配");
    }

    const isCanonical =
      normalizeForComparison(skill.canonicalPath) ===
      normalizeForComparison(assignment.path);
    if (!skill.libraryPath || isCanonical) {
      await this.syncLibraryFrom(skill, assignment.path);
    }
    const archivePath = await this.archiveDirectory(
      assignment.path,
      `${skill.id}-unassigned`,
    );

    return {
      changed: true,
      archivePath,
      message: `已取消 ${agent.name} 对 ${skill.name} 的分配；原目录已安全归档，技能库中仍可读取`,
    };
  }

  async importSkill(sourceDirectory) {
    if (typeof sourceDirectory !== "string" || !sourceDirectory.trim()) {
      throw new Error("未选择技能目录");
    }
    const source = path.resolve(sourceDirectory);
    const skillFile = path.join(source, "SKILL.md");
    if (!(await exists(skillFile))) {
      throw new Error("所选目录中没有 SKILL.md，无法识别为技能");
    }

    const raw = await fs.readFile(skillFile, "utf8");
    const parsed = parseFrontmatter(raw, path.basename(source));
    const id = slugify(parsed.frontmatter.name || path.basename(source));
    const destination = path.join(this.libraryDir, id);

    if (
      normalizeForComparison(source) === normalizeForComparison(destination)
    ) {
      throw new Error("该技能已经位于中央技能库中");
    }
    if (await exists(destination)) {
      throw new Error(`技能库中已存在同名技能：${parsed.name}`);
    }

    await this.copyDirectory(source, destination);
    return {
      id,
      name: parsed.name,
      message: `已导入 ${parsed.name} 到中央技能库`,
    };
  }

  expandHome(inputPath) {
    const trimmed = String(inputPath || "").trim();
    if (trimmed === "~") {
      return this.homeDir;
    }
    if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
      return path.join(this.homeDir, trimmed.slice(2));
    }
    return trimmed;
  }

  async addCustomAgent(input) {
    const name = String(input?.name || "").trim();
    const rawPath = this.expandHome(input?.path);
    if (name.length < 1 || name.length > 40) {
      throw new Error("Agent 名称长度需为 1–40 个字符");
    }
    if (!rawPath) {
      throw new Error("请填写 skills 目录");
    }
    if (!path.isAbsolute(rawPath)) {
      throw new Error("skills 目录必须使用绝对路径");
    }

    const normalizedPath = path.resolve(rawPath);
    const config = await this.loadConfig();
    const allAgents = [
      ...this.knownAgents,
      ...config.customAgents,
      ...(await this.discoverAgents()),
    ];
    if (
      allAgents.some(
        (agent) =>
          normalizeForComparison(agent.path) ===
          normalizeForComparison(normalizedPath),
      )
    ) {
      throw new Error("该 skills 目录已经由其他 Agent 管理");
    }

    const palette = [
      "#f97316",
      "#0ea5e9",
      "#8b5cf6",
      "#10b981",
      "#ef4444",
      "#eab308",
      "#ec4899",
      "#6366f1",
    ];
    const agent = {
      id: `custom-${slugify(name)}-${crypto.randomBytes(3).toString("hex")}`,
      name,
      shortName: name.slice(0, 14),
      description: String(input?.description || "自定义 Agent").slice(0, 120),
      path: normalizedPath,
      color: palette[config.customAgents.length % palette.length],
      custom: true,
      source: "custom",
    };
    config.customAgents.push(agent);
    await this.saveConfig(config);
    return { agent, message: `已添加 Agent：${name}` };
  }

  async removeCustomAgent(agentId) {
    const config = await this.loadConfig();
    const target = config.customAgents.find((agent) => agent.id === agentId);
    if (!target) {
      throw new Error("只能移除自定义 Agent");
    }
    config.customAgents = config.customAgents.filter(
      (agent) => agent.id !== agentId,
    );
    await this.saveConfig(config);
    return {
      changed: true,
      message: `已从管理中心移除 ${target.name}，其目录与技能未被删除`,
    };
  }
}

module.exports = {
  SkillsService,
  parseFrontmatter,
  slugify,
};
