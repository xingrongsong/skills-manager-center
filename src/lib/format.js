export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function formatClock(value) {
  if (!value) return "--:--:--";
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export function formatDateTime(value) {
  if (!value) return "未知";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export function sourceLabel(sourceKind) {
  if (sourceKind === "library") return "技能库";
  if (sourceKind === "shared") return "共享链接";
  if (sourceKind === "plugin") return "插件技能";
  return "本地技能";
}

export function sourceTone(sourceKind) {
  if (sourceKind === "library") return "blue";
  if (sourceKind === "shared") return "green";
  if (sourceKind === "plugin") return "purple";
  return "orange";
}

export function agentInitial(agent) {
  const name = String(agent?.shortName || agent?.name || "A").trim();
  return name.slice(0, 1).toUpperCase();
}

export function shortenPath(value, max = 48) {
  const text = String(value || "");
  if (text.length <= max) return text;
  return `${text.slice(0, 18)}…${text.slice(-(max - 19))}`;
}
