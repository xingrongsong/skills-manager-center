import { useEffect, useState } from "react";
import { Bot, FolderOpen, X } from "lucide-react";
import { api, cleanError } from "../lib/api";

export default function AddAgentModal({ open, onClose, onSubmit }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [agentPath, setAgentPath] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName("");
      setDescription("");
      setAgentPath("");
      setError("");
      setSaving(false);
    }
  }, [open]);

  if (!open) return null;

  const chooseFolder = async () => {
    try {
      const result = await api.chooseAgentFolder();
      if (!result.canceled && result.path) {
        setAgentPath(result.path);
      }
    } catch (chooseError) {
      setError(cleanError(chooseError));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("请填写 Agent 名称");
      return;
    }
    if (!agentPath.trim()) {
      setError("请填写或选择 skills 目录");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        path: agentPath.trim(),
      });
      onClose();
    } catch (submitError) {
      setError(cleanError(submitError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-layer" role="presentation" onMouseDown={onClose}>
      <form
        className="modal-card add-agent-modal"
        onSubmit={handleSubmit}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-heading">
          <div className="modal-title-group">
            <div className="modal-icon orange">
              <Bot size={21} />
            </div>
            <div>
              <h2>添加自定义 Agent</h2>
              <p>指定任意 Agent 存放 skills 的目录，即可纳入统一管理。</p>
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

        <div className="modal-body">
          <label className="field">
            <span className="field-label">Agent 名称</span>
            <input
              className="text-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：My Coding Agent"
              maxLength={40}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">备注（可选）</span>
            <input
              className="text-input"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="例如：公司内部研发 Agent"
              maxLength={120}
            />
          </label>

          <label className="field">
            <span className="field-label">Skills 目录</span>
            <div className="input-with-action">
              <input
                className="text-input"
                value={agentPath}
                onChange={(event) => setAgentPath(event.target.value)}
                placeholder="C:\Users\你的用户名\.your-agent\skills"
              />
              <button
                type="button"
                className="button secondary"
                onClick={chooseFolder}
              >
                <FolderOpen size={16} />
                浏览
              </button>
            </div>
          </label>

          <div className="inline-note">
            请选择 Agent 实际读取 skills 的目录。目录不存在时，首次分配技能会自动创建；从管理中心移除 Agent 不会删除该目录。
          </div>

          {error ? <div className="form-error">{error}</div> : null}
        </div>

        <div className="modal-footer">
          <button type="button" className="button ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="button primary" disabled={saving}>
            {saving ? <span className="spinner light" /> : null}
            {saving ? "正在添加…" : "添加 Agent"}
          </button>
        </div>
      </form>
    </div>
  );
}
