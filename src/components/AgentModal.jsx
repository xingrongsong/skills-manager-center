import { useEffect, useMemo, useState } from "react";
import {
  Check,
  FolderOpen,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  agentInitial,
  shortenPath,
  sourceLabel,
  sourceTone,
} from "../lib/format";

export default function AgentModal({
  agent,
  skills,
  busyKey,
  onClose,
  onToggle,
  onOpenSkill,
  onOpenPath,
}) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    setQuery("");
  }, [agent?.id]);

  useEffect(() => {
    if (!agent) return undefined;
    const handler = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [agent, onClose]);

  const visibleSkills = useMemo(() => {
    if (!agent) return [];
    const keyword = query.trim().toLowerCase();
    return skills.filter((skill) => {
      if (!keyword) return true;
      return `${skill.name} ${skill.description} ${skill.folderName}`
        .toLowerCase()
        .includes(keyword);
    });
  }, [agent, skills, query]);

  if (!agent) return null;

  const assignedCount = skills.filter((skill) =>
    skill.assignedAgentIds.includes(agent.id),
  ).length;

  return (
    <div className="modal-layer" role="presentation" onMouseDown={onClose}>
      <div
        className="modal-card agent-modal"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="agent-modal-head">
          <div
            className="agent-avatar large"
            style={{
              "--agent-color": agent.color,
              "--agent-soft": `${agent.color}1a`,
            }}
          >
            {agentInitial(agent)}
          </div>
          <div className="agent-modal-identity">
            <div className="agent-modal-title-line">
              <h2>{agent.name}</h2>
              {agent.custom ? <span className="tag purple">自定义</span> : null}
              {agent.source === "auto" ? (
                <span className="tag slate">自动发现</span>
              ) : null}
            </div>
            <p>{agent.description}</p>
            <div className="path-line" title={agent.path}>
              {shortenPath(agent.path, 72)}
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="关闭"
          >
            <X size={19} />
          </button>
        </div>

        <div className="agent-modal-summary">
          <div>
            <strong>{assignedCount}</strong>
            <span>已分配技能</span>
          </div>
          <div>
            <strong>{skills.length}</strong>
            <span>技能库总数</span>
          </div>
          <div className="summary-path">
            <span>
              {agent.detected
                ? "目录已检测"
                : agent.pluginSkillCount > 0
                  ? `插件技能 ${agent.pluginSkillCount} 个`
                  : "目录尚未创建"}
            </span>
            <button
              type="button"
              className="text-button"
              onClick={() => onOpenPath(agent.path)}
              disabled={!agent.detected}
            >
              <FolderOpen size={14} />
              打开目录
            </button>
          </div>
        </div>

        <div className="agent-modal-toolbar">
          <div className="search-box grow">
            <Search size={17} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索可分配的技能…"
              autoFocus
            />
          </div>
          <span className="result-count">显示 {visibleSkills.length} 项</span>
        </div>

        <div className="agent-skill-list">
          {visibleSkills.map((skill) => {
            const assigned = skill.assignedAgentIds.includes(agent.id);
            const assignment = (skill.assignments || []).find(
              (item) => item.agentId === agent.id,
            );
            const fromPlugin = !!assignment?.plugin;
            const busy = busyKey === `${skill.id}:${agent.id}`;
            return (
              <div
                key={skill.id}
                className={`agent-skill-row ${assigned ? "assigned" : ""}`}
              >
                <button
                  type="button"
                  className={`check-button ${assigned ? "checked" : ""}`}
                  onClick={() => onToggle(skill, agent, !assigned)}
                  disabled={busy || fromPlugin}
                  title={
                    fromPlugin
                      ? "由插件提供，请在对应 Agent 的插件管理中调整"
                      : undefined
                  }
                  aria-label={
                    fromPlugin
                      ? `${skill.name} 由 ${agent.name} 的插件提供`
                      : assigned
                      ? `取消分配 ${skill.name}`
                      : `分配 ${skill.name}`
                  }
                >
                  {busy ? (
                    <span className="spinner dark tiny" />
                  ) : assigned ? (
                    <Check size={15} strokeWidth={3} />
                  ) : null}
                </button>
                <button
                  type="button"
                  className="agent-skill-copy"
                  onClick={() => onOpenSkill(skill.id, "content")}
                >
                  <span className="agent-skill-name">{skill.name}</span>
                  <span className="agent-skill-description">
                    {skill.description}
                  </span>
                </button>
                {fromPlugin ? <span className="tag purple">插件</span> : null}
                <span className={`tag ${sourceTone(skill.sourceKind)}`}>
                  {sourceLabel(skill.sourceKind)}
                </span>
              </div>
            );
          })}
          {visibleSkills.length === 0 ? (
            <div className="empty-inline">
              <Search size={24} />
              <strong>没有匹配的技能</strong>
              <span>换一个关键词试试</span>
            </div>
          ) : null}
        </div>

        <div className="agent-modal-foot">
          <div className="safety-line">
            <ShieldCheck size={16} />
            <span>
              取消分配只移除该 Agent 的联接；插件提供的技能为只读，需在插件管理中调整。
            </span>
          </div>
          <button type="button" className="button secondary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
