import {
  Bot,
  CheckCircle2,
  FolderOpen,
  Layers3,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
} from "lucide-react";
import { agentInitial, shortenPath } from "../lib/format";

export default function AgentsView({
  snapshot,
  refreshing,
  onRefresh,
  onAddAgent,
  onManageAgent,
  onRemoveAgent,
  onOpenPath,
  onOpenSkill,
}) {
  const agents = snapshot?.agents || [];
  const skills = snapshot?.skills || [];
  const skillsById = new Map(skills.map((skill) => [skill.id, skill]));

  const orderedAgents = [...agents].sort((left, right) => {
    const leftRank = left.custom ? 0 : left.detected ? 1 : 2;
    const rightRank = right.custom ? 0 : right.detected ? 1 : 2;
    if (leftRank !== rightRank) return leftRank - rightRank;
    if (right.skillCount !== left.skillCount) {
      return right.skillCount - left.skillCount;
    }
    return left.name.localeCompare(right.name, "zh-CN");
  });

  const detectedCount = agents.filter(
    (agent) => agent.detected || agent.custom || agent.pluginSkillCount > 0,
  ).length;
  const agentsWithSkills = agents.filter((agent) => agent.skillCount > 0).length;

  return (
    <div className="page agents-page">
      <header className="page-header">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            Agent 目录与技能清单
          </div>
          <h1>Agent 管理</h1>
          <p>按 Agent 查看已安装技能，并精确控制每一项技能的分配状态</p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="button secondary"
            onClick={onAddAgent}
          >
            <Plus size={17} />
            添加 Agent
          </button>
          <button
            type="button"
            className="button primary"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw size={17} className={refreshing ? "spin" : ""} />
            {refreshing ? "正在扫描…" : "重新扫描"}
          </button>
        </div>
      </header>

      <section className="agent-overview-strip">
        <div className="agent-overview-item">
          <div className="overview-icon orange">
            <Bot size={20} />
          </div>
          <div>
            <strong>{detectedCount}</strong>
            <span>个 Agent 已接入管理</span>
          </div>
        </div>
        <div className="agent-overview-item">
          <div className="overview-icon green">
            <CheckCircle2 size={20} />
          </div>
          <div>
            <strong>{agentsWithSkills}</strong>
            <span>个 Agent 正在使用技能</span>
          </div>
        </div>
        <div className="agent-overview-item">
          <div className="overview-icon blue">
            <Layers3 size={20} />
          </div>
          <div>
            <strong>{snapshot?.stats?.assignedInstances ?? 0}</strong>
            <span>个已生效的技能分配</span>
          </div>
        </div>
        <div className="agent-overview-note">
          内置常见 Agent 路径，并自动发现其他带有 <code>skills</code>{" "}
          目录的本地 Agent；已安装插件中的技能也会一并汇总。未列出的 Agent 可手动添加。
        </div>
      </section>

      <div className="section-title-row">
        <div>
          <h2>全部 Agent</h2>
          <span>共 {agents.length} 个条目</span>
        </div>
        <div className="legend-row">
          <span>
            <i className="legend-dot detected" />
            已检测
          </span>
          <span>
            <i className="legend-dot waiting" />
            未检测到目录
          </span>
        </div>
      </div>

      <section className="agent-grid">
        {orderedAgents.map((agent) => {
          const installed = (agent.installedSkills || [])
            .map((skillId) => skillsById.get(skillId))
            .filter(Boolean);
          const assignedCount = skills.filter((skill) =>
            skill.assignedAgentIds.includes(agent.id),
          ).length;
          const available =
            agent.detected || agent.custom || agent.pluginSkillCount > 0;

          return (
            <article
              key={agent.id}
              className={`agent-card ${available ? "" : "not-detected"}`}
              style={{
                "--agent-color": agent.color,
                "--agent-soft": `${agent.color}16`,
              }}
            >
              <div className="agent-card-head">
                <div className="agent-avatar">
                  {agentInitial(agent)}
                </div>
                <div className="agent-card-title">
                  <div>
                    <h3>{agent.name}</h3>
                    {agent.custom ? (
                      <span className="tag purple">自定义</span>
                    ) : null}
                    {agent.source === "auto" ? (
                      <span className="tag slate">自动发现</span>
                    ) : null}
                    {agent.pluginSkillCount > 0 ? (
                      <span className="tag purple">
                        插件 {agent.pluginSkillCount}
                      </span>
                    ) : null}
                  </div>
                  <p>{agent.description}</p>
                </div>
                {agent.custom ? (
                  <button
                    type="button"
                    className="icon-button danger-hover"
                    onClick={() => onRemoveAgent(agent)}
                    title="从管理中心移除"
                    aria-label={`移除 ${agent.name}`}
                  >
                    <Trash2 size={17} />
                  </button>
                ) : null}
              </div>

              <div className="agent-status-row">
                <span
                  className={`availability ${available ? "online" : "offline"}`}
                >
                  <span className="status-dot" />
                  {agent.detected
                    ? "目录已检测"
                    : agent.pluginSkillCount > 0
                      ? `插件技能 ${agent.pluginSkillCount} 个`
                      : "目录尚未创建"}
                </span>
                {agent.source === "auto" ? (
                  <span className="auto-label">自动发现</span>
                ) : null}
              </div>

              <div className="agent-count-row">
                <div>
                  <strong>{installed.length}</strong>
                  <span>已安装技能</span>
                </div>
                <div>
                  <strong>{assignedCount}</strong>
                  <span>由中心分配</span>
                </div>
              </div>

              <div className="agent-skill-chips">
                {installed.slice(0, 5).map((skill) => (
                  <button
                    key={skill.id}
                    type="button"
                    className="skill-chip"
                    onClick={() => onOpenSkill(skill.id, "content")}
                    title={skill.description}
                  >
                    <Layers3 size={13} />
                    <span>{skill.name}</span>
                  </button>
                ))}
                {installed.length > 5 ? (
                  <button
                    type="button"
                    className="skill-chip more"
                    onClick={() => onManageAgent(agent)}
                  >
                    +{installed.length - 5}
                  </button>
                ) : null}
                {installed.length === 0 ? (
                  <div className="no-skills-inline">
                    <Layers3 size={15} />
                    <span>尚未发现已安装技能</span>
                  </div>
                ) : null}
              </div>

              <div className="agent-path" title={agent.path}>
                <FolderOpen size={14} />
                <span>{shortenPath(agent.path, 50)}</span>
              </div>

              <div className="agent-card-actions">
                <button
                  type="button"
                  className="button soft-primary"
                  onClick={() => onManageAgent(agent)}
                >
                  <Settings2 size={16} />
                  管理技能
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => onOpenPath(agent.path)}
                  disabled={!agent.detected}
                >
                  <FolderOpen size={16} />
                  打开目录
                </button>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
