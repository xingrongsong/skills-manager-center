import { Bot, Info, LayoutDashboard, Layers3, ShieldCheck } from "lucide-react";

const navigation = [
  { id: "overview", label: "技能总览", icon: LayoutDashboard },
  { id: "agents", label: "Agent 管理", icon: Bot },
  { id: "about", label: "关于工具", icon: Info },
];

export default function Sidebar({ view, onNavigate, stats, appInfo }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <Layers3 size={24} strokeWidth={2.4} />
        </div>
        <div>
          <div className="brand-title">Skills Center</div>
          <div className="brand-subtitle">本地发现 · 读取 · 分配</div>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="主导航">
        {navigation.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${view === item.id ? "active" : ""}`}
              onClick={() => onNavigate(item.id)}
            >
              <Icon size={19} />
              <span>{item.label}</span>
              {item.id === "overview" && stats?.totalSkills > 0 ? (
                <span className="nav-count">{stats.totalSkills}</span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-spacer" />

      <div className="sidebar-note">
        <div className="sidebar-note-title">
          <span className="pulse-dot" />
          本地管理
        </div>
        <p>只调整技能分配与联接，不删除原始技能内容。</p>
        <div className="sidebar-note-foot">
          <ShieldCheck size={14} />
          <span>数据仅保存在此设备</span>
        </div>
      </div>

      <div className="sidebar-version">
        <span>Skills Center</span>
        <span>v{appInfo?.version || "1.0.0"}</span>
      </div>
    </aside>
  );
}
