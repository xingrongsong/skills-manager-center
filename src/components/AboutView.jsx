import {
  Archive,
  Bot,
  CheckCircle2,
  Database,
  FolderOpen,
  Layers3,
  Link2,
  LockKeyhole,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
} from "lucide-react";

const capabilities = [
  {
    icon: ScanSearch,
    title: "自动发现",
    text: "扫描常见 Agent 的全局 skills 目录、已安装插件中的技能，并自动发现其他带技能的本机目录。",
  },
  {
    icon: Layers3,
    title: "统一读取",
    text: "解析 SKILL.md 元数据与正文，同时浏览技能目录内的文本文件。",
  },
  {
    icon: Link2,
    title: "安全分配",
    text: "将中央技能库通过目录联接分配给多个 Agent，保持内容一致。",
  },
  {
    icon: Archive,
    title: "无损取消",
    text: "取消分配只移除联接；遇到原始目录时先安全归档。插件提供的技能保持只读，不修改插件文件。",
  },
];

export default function AboutView({ snapshot, appInfo, onOpenPath }) {
  const agents = snapshot?.agents || [];

  return (
    <div className="page about-page">
      <header className="page-header">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            本地优先 · 透明可控
          </div>
          <h1>关于 Skills Center</h1>
          <p>一个用于发现、读取、分配与回收 Agent Skills 的本地桌面工具</p>
        </div>
      </header>

      <section className="about-hero">
        <div className="about-hero-brand">
          <div className="brand-mark xl">
            <Layers3 size={34} strokeWidth={2.2} />
          </div>
          <div>
            <span className="about-kicker">SKILLS CENTER</span>
            <h2>让每个 Agent 的技能一目了然</h2>
            <p>
              Skills Center
              直接读取本机文件系统，不依赖云端账户。你可以按 Agent
              查看技能清单，读取完整技能内容，并用一次点击完成分配或取消分配。
            </p>
          </div>
        </div>
        <div className="about-hero-badges">
          <span>
            <LockKeyhole size={15} />
            完全本地
          </span>
          <span>
            <ShieldCheck size={15} />
            不删除原始内容
          </span>
          <span>
            <RefreshCw size={15} />
            实时重新扫描
          </span>
        </div>
      </section>

      <section className="capability-grid">
        {capabilities.map((item) => {
          const Icon = item.icon;
          return (
            <article key={item.title} className="capability-card">
              <div className="capability-icon">
                <Icon size={21} />
              </div>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          );
        })}
      </section>

      <div className="about-columns">
        <section className="about-card">
          <div className="about-card-head">
            <div>
              <Database size={19} />
              <h3>本机数据位置</h3>
            </div>
            <span className="tag slate">只在本机</span>
          </div>
          <div className="path-list">
            <div className="path-item">
              <div className="path-icon orange">
                <Layers3 size={18} />
              </div>
              <div>
                <strong>中央技能库</strong>
                <code>{snapshot?.libraryPath || "加载中…"}</code>
              </div>
              <button
                type="button"
                className="button secondary compact"
                onClick={() => onOpenPath(snapshot?.libraryPath)}
              >
                <FolderOpen size={15} />
                打开
              </button>
            </div>
            <div className="path-item">
              <div className="path-icon blue">
                <Archive size={18} />
              </div>
              <div>
                <strong>安全归档</strong>
                <code>{snapshot?.archivePath || "加载中…"}</code>
              </div>
              <button
                type="button"
                className="button secondary compact"
                onClick={() => onOpenPath(snapshot?.archivePath)}
              >
                <FolderOpen size={15} />
                打开
              </button>
            </div>
            <div className="path-item">
              <div className="path-icon slate">
                <ShieldCheck size={18} />
              </div>
              <div>
                <strong>管理中心配置</strong>
                <code>{snapshot?.configPath || "加载中…"}</code>
              </div>
              <button
                type="button"
                className="button secondary compact"
                onClick={() => onOpenPath(snapshot?.configPath)}
              >
                <FolderOpen size={15} />
                打开
              </button>
            </div>
          </div>
          <div className="about-safety-note">
            <ShieldCheck size={17} />
            <p>
              <strong>无损原则：</strong>
              当取消分配遇到真实技能目录时，工具会先把目录安全归档，再移除
              Agent 侧的技能入口。任何操作都不会直接清空原始技能文件。
            </p>
          </div>
        </section>

        <section className="about-card">
          <div className="about-card-head">
            <div>
              <Bot size={19} />
              <h3>已接入的 Agent</h3>
            </div>
            <span className="tag orange">{agents.length} 个条目</span>
          </div>
          <div className="supported-agent-list">
            {agents.map((agent) => (
              <div key={agent.id} className="supported-agent-row">
                <span
                  className="agent-dot"
                  style={{ background: agent.color }}
                />
                <div>
                  <strong>{agent.name}</strong>
                  <code title={agent.path}>{agent.path}</code>
                </div>
                {agent.detected || agent.custom ? (
                  <span className="availability online">
                    <CheckCircle2 size={14} />
                    已检测
                  </span>
                ) : (
                  <span className="availability offline">未创建</span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      <footer className="about-footer">
        <span>Skills Center v{appInfo?.version || "1.0.0"}</span>
        <span>
          Electron {appInfo?.electron || "—"} · {appInfo?.platform || "—"}
        </span>
        <span>本地技能管理，不上传任何技能内容</span>
      </footer>
    </div>
  );
}
