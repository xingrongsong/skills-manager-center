import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  FolderOpen,
  Layers3,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  formatClock,
  shortenPath,
  sourceLabel,
  sourceTone,
} from "../lib/format";

const filters = [
  { id: "all", label: "全部" },
  { id: "assigned", label: "已分配" },
  { id: "unassigned", label: "未分配" },
  { id: "library", label: "技能库" },
];

function StatCard({ label, value, tone, caption }) {
  return (
    <div className={`stat-card tone-${tone}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-caption">{caption}</div>
    </div>
  );
}

export default function Overview({
  snapshot,
  refreshing,
  autoRefresh,
  onAutoRefresh,
  onRefresh,
  onImport,
  onOpenSkill,
  onToggleAssign,
  onOpenPath,
  busyKey,
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");

  const skills = snapshot?.skills || [];
  const agents = snapshot?.agents || [];
  const stats = snapshot?.stats;

  const columnAgents = useMemo(() => {
    const assigned = new Set();
    skills.forEach((skill) =>
      skill.assignedAgentIds.forEach((agentId) => assigned.add(agentId)),
    );
    return agents.filter(
      (agent) => agent.detected || agent.custom || assigned.has(agent.id),
    );
  }, [agents, skills]);

  const visibleSkills = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return skills.filter((skill) => {
      if (filter === "assigned" && skill.assignmentCount === 0) return false;
      if (filter === "unassigned" && skill.assignmentCount > 0) return false;
      if (filter === "library" && skill.sourceKind !== "library") return false;
      if (!keyword) return true;
      return `${skill.name} ${skill.description} ${skill.folderName} ${skill.canonicalPath}`
        .toLowerCase()
        .includes(keyword);
    });
  }, [filter, query, skills]);

  const gridStyle = {
    gridTemplateColumns: `minmax(300px, 1.7fr) 84px repeat(${columnAgents.length}, 72px) 108px 126px`,
    minWidth: `${300 + 84 + columnAgents.length * 72 + 108 + 126}px`,
  };

  return (
    <div className="page overview-page">
      <header className="page-header">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            本地技能发现与分配
          </div>
          <h1>Skills 控制台</h1>
          <p>发现、读取并管理每个 Agent 正在使用的技能</p>
        </div>
        <div className="header-actions">
          <label className="refresh-select-wrap">
            <span>自动刷新</span>
            <div className="select-shell">
              <select
                value={autoRefresh}
                onChange={(event) => onAutoRefresh(event.target.value)}
                aria-label="自动刷新频率"
              >
                <option value="0">手动</option>
                <option value="15">15 秒</option>
                <option value="30">30 秒</option>
                <option value="60">60 秒</option>
              </select>
              <ChevronDown size={15} />
            </div>
          </label>
          <button type="button" className="button secondary" onClick={onImport}>
            <Plus size={17} />
            导入技能
          </button>
          <button
            type="button"
            className="button primary"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw size={17} className={refreshing ? "spin" : ""} />
            {refreshing ? "正在扫描…" : "扫描全部"}
          </button>
        </div>
      </header>

      <section className="stats-grid" aria-label="技能统计">
        <StatCard
          label="已发现技能"
          value={stats?.totalSkills ?? 0}
          tone="orange"
          caption={`去重后技能 · ${stats?.unassignedSkills ?? 0} 个尚未分配`}
        />
        <StatCard
          label="已分配实例"
          value={stats?.assignedInstances ?? 0}
          tone="green"
          caption="跨 Agent 的目录联接总数"
        />
        <StatCard
          label="活跃 Agent"
          value={stats?.activeAgents ?? 0}
          tone="blue"
          caption={`已检测 ${stats?.detectedAgents ?? 0} 个技能目录`}
        />
        <StatCard
          label="配置来源"
          value={stats?.sourceCount ?? 0}
          tone="slate"
          caption="含 Agent 目录与中央技能库"
        />
      </section>

      <section className="table-card">
        <div className="table-toolbar">
          <div className="search-box">
            <Search size={18} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索技能名称、描述或目录…"
              aria-label="搜索技能"
            />
            {query ? (
              <button
                type="button"
                className="search-clear"
                onClick={() => setQuery("")}
              >
                清除
              </button>
            ) : null}
          </div>
          <div className="filter-tabs" role="tablist" aria-label="技能筛选">
            {filters.map((item) => (
              <button
                key={item.id}
                type="button"
                className={filter === item.id ? "active" : ""}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="toolbar-spacer" />
          <div className="library-hint">
            <ShieldCheck size={16} />
            <span>取消分配不会删除技能本体</span>
          </div>
        </div>

        <div className="table-scroll">
          <div className="skills-table">
            <div className="skills-grid table-head" style={gridStyle}>
              <div>技能 / 描述</div>
              <div>类型</div>
              {columnAgents.map((agent) => (
                <div
                  key={agent.id}
                  className="agent-column-head"
                  title={`${agent.name} · ${agent.path}`}
                >
                  <span
                    className="agent-dot"
                    style={{ background: agent.color }}
                  />
                  <span>{agent.shortName || agent.name}</span>
                </div>
              ))}
              <div>分配状态</div>
              <div>操作</div>
            </div>

            <div className="table-body">
              {visibleSkills.map((skill) => {
                const pluginAssignments = (skill.assignments || []).filter(
                  (assignment) => assignment.plugin,
                ).length;
                return (
                  <div
                    key={skill.id}
                    className="skills-grid skill-row"
                    style={gridStyle}
                  >
                  <div className="skill-main-cell">
                    <div
                      className={`skill-icon ${
                        skill.sourceKind === "library" ? "blue" : ""
                      }`}
                    >
                      <Layers3 size={19} />
                    </div>
                    <div className="skill-copy">
                      <div className="skill-name-line">
                        <button
                          type="button"
                          className="skill-name-button"
                          onClick={() => onOpenSkill(skill.id, "content")}
                        >
                          {skill.name}
                        </button>
                        {skill.assignmentCount > 0 ? (
                          <span className="mini-badge">
                            {skill.assignmentCount} 个 Agent
                          </span>
                        ) : null}
                      </div>
                      <div className="skill-description" title={skill.description}>
                        {skill.description}
                      </div>
                      <div
                        className="skill-path"
                        title={skill.canonicalPath}
                      >
                        {shortenPath(skill.canonicalPath, 68)}
                      </div>
                    </div>
                  </div>

                  <div className="type-cell">
                    <span className={`tag ${sourceTone(skill.sourceKind)}`}>
                      {sourceLabel(skill.sourceKind)}
                    </span>
                  </div>

                  {columnAgents.map((agent) => {
                    const assigned = skill.assignedAgentIds.includes(agent.id);
                    const assignment = (skill.assignments || []).find(
                      (item) => item.agentId === agent.id,
                    );
                    const fromPlugin = !!assignment?.plugin;
                    const busy = busyKey === `${skill.id}:${agent.id}`;
                    return (
                      <div key={agent.id} className="agent-check-cell">
                        <button
                          type="button"
                          className={`check-button ${
                            assigned ? "checked" : ""
                          }`}
                          disabled={busy || fromPlugin}
                          onClick={() =>
                            onToggleAssign(skill, agent, !assigned)
                          }
                          title={
                            fromPlugin
                              ? `由 ${agent.name} 的插件提供，请在插件管理中调整`
                              : assigned
                              ? `取消分配给 ${agent.name}`
                              : `分配给 ${agent.name}`
                          }
                          aria-label={
                            fromPlugin
                              ? `${agent.name} 通过插件提供此技能`
                              : assigned
                              ? `取消分配给 ${agent.name}`
                              : `分配给 ${agent.name}`
                          }
                        >
                          {busy ? (
                            <span className="spinner dark tiny" />
                          ) : assigned ? (
                            <Check size={15} strokeWidth={3} />
                          ) : null}
                        </button>
                      </div>
                    );
                  })}

                  <div className="status-cell">
                    {skill.assignmentCount > 0 ? (
                      <>
                        <span className="status-line green">
                          <span className="status-dot" />
                          已分配 {skill.assignmentCount}
                        </span>
                        <span className="status-sub">
                          {pluginAssignments > 0
                            ? pluginAssignments === skill.assignments.length
                              ? "由插件提供"
                              : `含 ${pluginAssignments} 个插件`
                            : "目录联接生效"}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="status-line muted">
                          <span className="status-dot" />
                          尚未分配
                        </span>
                        <span className="status-sub">可从右侧分配</span>
                      </>
                    )}
                  </div>

                  <div className="row-actions">
                    <button
                      type="button"
                      className="button primary compact"
                      onClick={() => onOpenSkill(skill.id, "assign")}
                    >
                      管理
                    </button>
                    <button
                      type="button"
                      className="button secondary compact"
                      onClick={() => onOpenSkill(skill.id, "content")}
                    >
                      详情
                    </button>
                  </div>
                  </div>
                );
              })}

              {visibleSkills.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-icon">
                    <Sparkles size={26} />
                  </div>
                  <strong>
                    {skills.length === 0
                      ? "还没有发现任何技能"
                      : "没有符合条件的技能"}
                  </strong>
                  <span>
                    {skills.length === 0
                      ? "导入一个包含 SKILL.md 的目录，或点击“扫描全部”重新检测。"
                      : "调整搜索关键词或切换筛选条件后再试。"}
                  </span>
                  {skills.length === 0 ? (
                    <button
                      type="button"
                      className="button primary"
                      onClick={onImport}
                    >
                      <Plus size={17} />
                      导入第一个技能
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="table-footer">
          <div className="scan-meta">
            <span className="status-dot green static" />
            最后扫描 {formatClock(snapshot?.scannedAt)} · 耗时{" "}
            {snapshot?.durationMs ?? 0} ms · 显示 {visibleSkills.length} /{" "}
            {skills.length} 项
          </div>
          <div className="footer-meta-right">
            {snapshot?.warnings?.length ? (
              <span
                className="warning-meta"
                title={snapshot.warnings.join("\n")}
              >
                <AlertTriangle size={14} />
                {snapshot.warnings.length} 条扫描警告
              </span>
            ) : (
              <span className="ok-meta">
                <ShieldCheck size={14} />
                未发现扫描异常
              </span>
            )}
            <button
              type="button"
              className="footer-link"
              onClick={() => onOpenPath(snapshot?.libraryPath)}
            >
              <FolderOpen size={14} />
              打开技能库
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
