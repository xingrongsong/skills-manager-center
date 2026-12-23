# Skills Center

本地 Agent Skills 发现、读取、分配与回收管理中心。界面采用桌面控制台风格，所有扫描与文件操作都在本机完成。

## 功能

- 自动扫描常见 Agent 的全局 `skills` 目录、已安装插件中的技能目录，并发现其他本机 Agent 技能目录
- 按 Agent 查看已安装技能数量与完整清单
- 读取并渲染 `SKILL.md`，浏览技能目录中的文本文件
- 将技能分配给任意 Agent，或取消分配
- 导入包含 `SKILL.md` 的外部技能到中央技能库
- 添加自定义 Agent 的 skills 目录
- 手动扫描与 15 / 30 / 60 秒自动刷新

## 上传到 GitHub 的内容

仓库只保存源码和可复现构建所需文件，不保存依赖、构建产物和截图：

- 提交：`.gitignore`、`.github/`、`package.json`、`package-lock.json`、`index.html`、`vite.config.js`、`README.md`、`src/`、`electron/`、`scripts/`、`tests/`
- 忽略：`node_modules/`、`dist/`、`build/`、`release/`、`artifacts/`、环境变量文件、IDE 配置和日志
- `scripts/tools/rcedit.exe` 仅约 149 KB，是 Windows 打包时写入图标和版本信息必需的构建工具，需要随仓库保留

首次上传可以直接在项目根目录执行：

```powershell
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

`.gitignore` 会阻止 `node_modules`、`release` 等大目录进入 Git 历史。不要使用强制添加参数，否则会把数百 MB 的构建产物提交进去。

## 部署与运行

需要 Node.js 20 或更高版本。克隆仓库后使用锁文件安装依赖：

```powershell
git clone https://github.com/<你的用户名>/<仓库名>.git
cd <仓库名>
npm ci
```

启动应用：

```powershell
npm start
```

开发模式：

```powershell
npm run dev
```

运行测试与构建：

```powershell
npm test
npm run build
```

### 本地打包 Windows 便携版

打包需要在 Windows 上执行，并需要 PowerShell 7、.NET Framework 4 和 Windows SDK（提供 `rc.exe`）。

```powershell
npm run package:win
```

打包完成后会生成：

- `release/SkillsCenter-1.0.0-win-x64.exe`：单文件便携版，双击自动释放到本机应用目录并启动
- `release/SkillsCenter-win32-x64/SkillsCenter.exe`：未压缩的免安装目录版

单文件便携版首次启动时会释放到 `%LOCALAPPDATA%\SkillsCenter`，后续启动直接复用；卸载时删除该目录即可。程序未进行商业代码签名，Windows SmartScreen 可能显示“未知发布者”提示。

### 通过 GitHub Actions 自动构建和发布

仓库包含 `.github/workflows/build-windows.yml`，使用 GitHub 托管的 Windows 环境完成构建，不需要把 exe 提交进 Git：

- 推送到任意分支或提交 Pull Request：自动执行 `npm ci`、测试和前端构建
- 在 Actions 页面手动运行 `Build Windows Portable`：额外生成单文件便携版 exe，并作为 Artifact 保存 14 天
- 推送 `v*` 标签（例如 `v1.0.0`）：自动生成 exe 并附加到对应的 GitHub Release，用户可直接从 Releases 下载

发布示例：

```powershell
git tag v1.0.0
git push origin v1.0.0
```

GitHub Pages 不适合部署本项目，因为它是依赖 Electron 运行时的 Windows 桌面应用；应使用源码运行、Actions Artifact 或 GitHub Releases 分发编译后的 exe。

## 已内置的 Agent 路径

| Agent | 默认 skills 目录 |
| --- | --- |
| Codex | `~/.codex/skills` |
| Claude Code | `~/.claude/skills` |
| Agents 共享 | `~/.agents/skills` |
| Gemini / Antigravity | `~/.gemini/config/skills` |
| Cursor | `~/.cursor/skills` |
| OpenCode | `~/.config/opencode/skills` |
| Hermes | `~/.hermes/skills` |
| Grok | `~/.grok/skills` |
| GitHub Copilot | `~/.copilot/skills` |
| OpenClaw | `~/.openclaw/skills` |
| Windsurf | `~/.codeium/windsurf/skills` |

此外，应用会检查用户主目录下的其他隐藏 Agent 目录以及 `~/.config/*/skills`。没有匹配内置路径的 Agent，可在“Agent 管理”中手动添加。

## 插件技能

部分 Agent 会通过插件分发技能，应用会读取各 Agent 的已安装插件清单并扫描对应插件目录：

- Claude Code / WorkBuddy 等：读取 `<Agent 根目录>/plugins/installed_plugins.json` 中的 `installPath`，并遵循 `settings.json` 里 `enabledPlugins` 的禁用状态
- Codex：读取 `~/.codex/config.toml` 中启用的 `[plugins."名称@市场"]`，定位 `~/.codex/plugins/cache/<市场>/<名称>/<版本>`
- Gemini / Antigravity：读取 `~/.gemini/config/config.json` 中启用的插件，扫描 `~/.gemini/config/plugins/<名称>`
- Trae / Trae CN：读取 `<Agent 根目录>/installed-plugins.json` 中的插件路径
- Cursor：扫描 `~/.cursor/plugins/local/<插件>` 本地插件
- 插件清单声明了 `skills` 时以声明为准，否则扫描插件根 `SKILL.md` 与 `skills/` 目录

插件技能同样计入对应 Agent 的已安装技能，并标记为“插件技能”。它们来自插件安装目录而非中央技能库，因此在管理中心内为只读：不能取消分配给插件所属 Agent，也不会被归档或改写；如需停用或卸载，请使用对应 Agent 的插件管理功能。把插件技能分配给其他 Agent 时，会先复制到中央技能库再创建联接。

## 分配与数据安全

技能分配使用目录联接（Windows junction / 符号链接），让多个 Agent 读取同一份中央技能库内容。

- 中央技能库：`~/.skills-manager/library`
- 安全归档：`~/.skills-manager/archive`
- 自定义 Agent 配置：`~/.skills-manager/config.json`
- 取消分配给链接目录时，只移除 Agent 侧联接
- 取消分配给真实目录时，先同步或归档技能内容，再移除 Agent 侧入口
- 插件提供的技能为只读，不会被取消、归档或替换为目录联接
- 遇到同名但无法识别的目标目录时拒绝覆盖并返回错误
- 原始技能内容不会被直接清空

## 项目结构

```text
electron/
  main.cjs                       Electron 主进程与 IPC
  preload.cjs                    安全桥接 API
  services/skills-service.cjs    扫描、读取、分配、取消分配与导入
src/
  App.jsx                        应用状态与页面切换
  components/                    总览、Agent、抽屉、弹窗等界面
  lib/                           API 封装与格式化
tests/
  skills-service.test.cjs        文件系统核心流程测试
```
