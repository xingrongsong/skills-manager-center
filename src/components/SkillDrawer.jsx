import { useEffect, useMemo, useState } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";
import {
  Bot,
  Check,
  CheckCircle2,
  Clipboard,
  Code2,
  File,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  Info,
  Layers3,
  Link2,
  Plug,
  ShieldCheck,
  X,
} from "lucide-react";
import { api, cleanError } from "../lib/api";
import {
  agentInitial,
  formatBytes,
  formatDateTime,
  shortenPath,
  sourceLabel,
  sourceTone,
} from "../lib/format";

const tabs = [
  { id: "assign", label: "分配", icon: Bot },
  { id: "content", label: "技能内容", icon: FileText },
  { id: "files", label: "文件", icon: FolderTree },
  { id: "info", label: "信息", icon: Info },
];

function DefinitionRow({ label, children, mono = false }) {
  return (
    <div className="definition-row">
      <dt>{label}</dt>
      <dd className={mono ? "mono" : ""}>{children}</dd>
    </div>
  );
}

export default function SkillDrawer({
  detail,
  loading,
  initialTab,
  snapshot,
  busyKey,
  onClose,
  onToggleAssign,
  onOpenPath,
}) {
  const [activeTab, setActiveTab] = useState(initialTab || "content");
  const [selectedFile, setSelectedFile] = useState("");
  const [filePreview, setFilePreview] = useState(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab || "content");
  }, [initialTab, detail?.id]);

  useEffect(() => {
    setSelectedFile("");
    setFilePreview(null);
    setFileError("");
    setCopied(false);
  }, [detail?.id]);

  useEffect(() => {
    const handler = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const renderedMarkdown = useMemo(() => {
    if (!detail?.markdown) return "";
    try {
      const body = detail.markdown.replace(
        /^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/,
        "",
      );
      const html = marked.parse(body, {
        gfm: true,
        breaks: false,
      });
      return DOMPurify.sanitize(html);
    } catch {
      return `<pre>${DOMPurify.sanitize(detail.markdown)}</pre>`;
    }
  }, [detail?.markdown]);

  const agents = useMemo(() => {
    if (!detail || !snapshot) return [];
    const assigned = new Set(detail.assignedAgentIds || []);
    return [...snapshot.agents].sort((left, right) => {
      const leftAssigned = assigned.has(left.id) ? 0 : 1;
      const rightAssigned = assigned.has(right.id) ? 0 : 1;
      if (leftAssigned !== rightAssigned) return leftAssigned - rightAssigned;
      const leftAvailable =
        left.detected || left.custom || left.pluginSkillCount > 0 ? 0 : 1;
      const rightAvailable =
        right.detected || right.custom || right.pluginSkillCount > 0 ? 0 : 1;
      return leftAvailable - rightAvailable;
    });
  }, [detail, snapshot]);

  const openFile = async (relativePath) => {
    setSelectedFile(relativePath);
    setFilePreview(null);
    setFileError("");
    setFileLoading(true);
    try {
      const result = await api.readSkillFile(detail.id, relativePath);
      setFilePreview(result);
    } catch (error) {
      setFileError(cleanError(error));
    } finally {
      setFileLoading(false);
    }
  };

  const switchTab = (tabId) => {
    setActiveTab(tabId);
    if (
      tabId === "files" &&
      !selectedFile &&
      detail?.files?.some((item) => item.path === "SKILL.md")
    ) {
      openFile("SKILL.md");
    }
  };

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(detail.root || detail.canonicalPath);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="drawer-layer" role="presentation" onMouseDown={onClose}>
      <aside
        className="skill-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="技能详情"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="drawer-topbar">
          <div className="drawer-topbar-label">
            <span className="drawer-kicker">SKILL WORKSPACE</span>
            <span>技能工作区</span>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="关闭技能详情"
          >
            <X size={19} />
          </button>
        </div>

        {loading && !detail ? (
          <div className="drawer-loading">
            <div className="skeleton-line wide" />
            <div className="skeleton-line medium" />
            <div className="skeleton-card" />
            <div className="skeleton-card tall" />
          </div>
        ) : detail ? (
          <>
            <div className="drawer-skill-head">
              <div className="drawer-title-row">
                <div
                  className={`skill-icon large ${
                    detail.sourceKind === "library" ? "blue" : ""
                  }`}
                >
                  <Layers3 size={24} />
                </div>
                <div className="drawer-title-copy">
                  <div className="drawer-name-line">
                    <h2>{detail.name}</h2>
                    <span className={`tag ${sourceTone(detail.sourceKind)}`}>
                      {sourceLabel(detail.sourceKind)}
                    </span>
                    {detail.libraryPath ? (
                      <span className="tag green">
                        <ShieldCheck size={12} />
                        已纳管
                      </span>
                    ) : null}
                  </div>
                  <p>{detail.description}</p>
                </div>
              </div>

              <div className="drawer-path-card">
                <FolderOpen size={16} />
                <div>
                  <span>当前读取目录</span>
                  <code title={detail.root}>{shortenPath(detail.root, 72)}</code>
                </div>
                <button
                  type="button"
                  className="icon-button small"
                  onClick={copyPath}
                  title={copied ? "已复制" : "复制路径"}
                >
                  {copied ? <Check size={15} /> : <Clipboard size={15} />}
                </button>
                <button
                  type="button"
                  className="button secondary compact"
                  onClick={() => onOpenPath(detail.root)}
                >
                  打开
                </button>
              </div>
            </div>

            <div className="drawer-tabs" role="tablist">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    className={activeTab === tab.id ? "active" : ""}
                    onClick={() => switchTab(tab.id)}
                  >
                    <Icon size={16} />
                    <span>{tab.label}</span>
                    {tab.id === "assign" && detail.assignmentCount > 0 ? (
                      <em>{detail.assignmentCount}</em>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="drawer-body">
              {activeTab === "assign" ? (
                <div className="drawer-section">
                  <div className="callout orange">
                    <div className="callout-icon">
                      <Link2 size={18} />
                    </div>
                    <div>
                      <strong>通过目录联接进行分配</strong>
                      <p>
                        Agent
                        将直接读取中央技能库中的同一份内容。取消分配只移除该
                        Agent
                        的联接或归档其原始目录，技能本体不会丢失；插件提供的技能为只读，需在插件管理中调整。
                      </p>
                    </div>
                  </div>

                  <div className="section-mini-title">
                    <span>选择要使用此技能的 Agent</span>
                    <span>
                      已分配 {detail.assignmentCount} / {agents.length}
                    </span>
                  </div>

                  <div className="assign-agent-list">
                    {agents.map((agent) => {
                      const assigned = detail.assignedAgentIds.includes(
                        agent.id,
                      );
                      const assignment = detail.assignments.find(
                        (item) => item.agentId === agent.id,
                      );
                      const fromPlugin = !!assignment?.plugin;
                      const busy = busyKey === `${detail.id}:${agent.id}`;
                      const available =
                        agent.detected ||
                        agent.custom ||
                        agent.pluginSkillCount > 0;
                      return (
                        <div
                          key={agent.id}
                          className={`assign-agent-row ${
                            assigned ? "assigned" : ""
                          }`}
                        >
                          <div
                            className="agent-avatar small"
                            style={{
                              "--agent-color": agent.color,
                              "--agent-soft": `${agent.color}18`,
                            }}
                          >
                            {agentInitial(agent)}
                          </div>
                          <div className="assign-agent-copy">
                            <div>
                              <strong>{agent.name}</strong>
                              {agent.custom ? (
                                <span className="tag purple tiny">自定义</span>
                              ) : null}
                              {agent.source === "auto" ? (
                                <span className="tag slate tiny">自动发现</span>
                              ) : null}
                              {!available ? (
                                <span className="tag slate tiny">待创建目录</span>
                              ) : null}
                            </div>
                            <span title={agent.path}>{agent.path}</span>
                          </div>
                          <button
                            type="button"
                            className={`assign-toggle ${
                              assigned ? "on" : ""
                            }`}
                            onClick={() =>
                              onToggleAssign(detail, agent, !assigned)
                            }
                            disabled={busy || fromPlugin}
                            title={
                              fromPlugin
                                ? "由插件提供，请在对应 Agent 的插件管理中调整"
                                : undefined
                            }
                          >
                            {busy ? (
                              <span
                                className={`spinner tiny ${
                                  assigned ? "light" : "dark"
                                }`}
                              />
                            ) : fromPlugin ? (
                              <>
                                <Plug size={14} />
                                插件提供
                              </>
                            ) : assigned ? (
                              <>
                                <Check size={15} strokeWidth={3} />
                                已分配
                              </>
                            ) : (
                              "分配"
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {activeTab === "content" ? (
                <div className="drawer-section">
                  <div className="content-toolbar">
                    <div>
                      <FileText size={16} />
                      <strong>SKILL.md</strong>
                      <span>{formatBytes(detail.markdown?.length || 0)}</span>
                    </div>
                    <button
                      type="button"
                      className="text-button"
                      onClick={copyPath}
                    >
                      <Clipboard size={14} />
                      复制目录
                    </button>
                  </div>
                  <article
                    className="markdown-body"
                    dangerouslySetInnerHTML={{ __html: renderedMarkdown }}
                  />
                </div>
              ) : null}

              {activeTab === "files" ? (
                <div className="drawer-section files-section">
                  <div className="file-summary-row">
                    <div>
                      <FolderTree size={17} />
                      <strong>{detail.files.length} 个条目</strong>
                      <span>{formatBytes(detail.totalBytes)}</span>
                    </div>
                    {detail.truncated ? (
                      <span className="tag orange">列表已截断</span>
                    ) : null}
                  </div>
                  <div className="file-list">
                    {detail.files.map((item) => {
                      const depth = item.path.split("/").length - 1;
                      const isDirectory = item.type === "directory";
                      const isSelected = selectedFile === item.path;
                      return (
                        <button
                          key={item.path}
                          type="button"
                          className={`file-row ${
                            isSelected ? "selected" : ""
                          } ${isDirectory ? "directory" : ""}`}
                          style={{ "--file-depth": depth }}
                          onClick={() =>
                            !isDirectory && openFile(item.path)
                          }
                          disabled={isDirectory}
                        >
                          {isDirectory ? (
                            <Folder size={15} />
                          ) : (
                            <File size={15} />
                          )}
                          <span>{item.path.split("/").at(-1)}</span>
                          {!isDirectory ? (
                            <em>{formatBytes(item.size)}</em>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>

                  <div className="file-preview-card">
                    <div className="file-preview-head">
                      <div>
                        <Code2 size={16} />
                        <strong>{selectedFile || "文件预览"}</strong>
                      </div>
                      {filePreview ? (
                        <span>{formatBytes(filePreview.size)}</span>
                      ) : null}
                    </div>
                    {fileLoading ? (
                      <div className="preview-loading">
                        <span className="spinner dark" />
                        正在读取文件…
                      </div>
                    ) : fileError ? (
                      <div className="preview-message error">{fileError}</div>
                    ) : filePreview ? (
                      <pre>{filePreview.content}</pre>
                    ) : (
                      <div className="preview-message">
                        从上方列表选择一个文本文件，即可在此预览内容。
                      </div>
                    )}
                  </div>
                </div>
              ) : null}

              {activeTab === "info" ? (
                <div className="drawer-section">
                  <div className="info-card">
                    <div className="info-card-title">
                      <Info size={17} />
                      技能元数据
                    </div>
                    <dl className="definition-list">
                      <DefinitionRow label="技能 ID" mono>
                        {detail.id}
                      </DefinitionRow>
                      <DefinitionRow label="目录名称" mono>
                        {detail.folderName}
                      </DefinitionRow>
                      <DefinitionRow label="来源类型">
                        {sourceLabel(detail.sourceKind)}
                      </DefinitionRow>
                      <DefinitionRow label="版本">
                        {detail.frontmatter?.version || "未声明"}
                      </DefinitionRow>
                      <DefinitionRow label="许可证">
                        {detail.frontmatter?.license || "未声明"}
                      </DefinitionRow>
                      <DefinitionRow label="兼容性">
                        {detail.frontmatter?.compatibility || "未声明"}
                      </DefinitionRow>
                      <DefinitionRow label="最近更新">
                        {formatDateTime(detail.updatedAt)}
                      </DefinitionRow>
                      <DefinitionRow label="规范路径" mono>
                        {detail.canonicalPath}
                      </DefinitionRow>
                      <DefinitionRow label="技能库路径" mono>
                        {detail.libraryPath || "尚未纳入中央技能库"}
                      </DefinitionRow>
                    </dl>
                  </div>

                  <div className="info-card">
                    <div className="info-card-title">
                      <CheckCircle2 size={17} />
                      当前分配详情
                    </div>
                    {detail.assignments.length ? (
                      <div className="assignment-detail-list">
                        {detail.assignments.map((assignment) => {
                          const agent = snapshot.agents.find(
                            (item) => item.id === assignment.agentId,
                          );
                          return (
                            <div
                              key={assignment.agentId}
                              className="assignment-detail-row"
                            >
                              <span
                                className="agent-dot"
                                style={{
                                  background: agent?.color || "#64748b",
                                }}
                              />
                              <div>
                                <strong>{agent?.name || assignment.agentId}</strong>
                                <code>{assignment.path}</code>
                              </div>
                              {assignment.plugin ? (
                                <span className="tag purple">插件提供</span>
                              ) : (
                                <span className="tag green">
                                  {assignment.managed
                                    ? "库联接"
                                    : assignment.kind === "link"
                                      ? "外部链接"
                                      : "原始目录"}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="empty-inline compact">
                        <span>尚未分配给任何 Agent</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="drawer-footer">
              <div className="safety-line">
                <ShieldCheck size={16} />
                <span>所有操作均在本机完成，可安全读取与调整</span>
              </div>
              <button
                type="button"
                className="button primary"
                onClick={() => switchTab("assign")}
              >
                <Bot size={16} />
                管理分配
              </button>
            </div>
          </>
        ) : (
          <div className="empty-inline drawer-empty">
            <Layers3 size={28} />
            <strong>无法载入技能</strong>
            <span>请关闭后重新扫描</span>
          </div>
        )}
      </aside>
    </div>
  );
}
