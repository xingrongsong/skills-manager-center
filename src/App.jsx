import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { api, cleanError } from "./lib/api";
import Sidebar from "./components/Sidebar";
import Overview from "./components/Overview";
import AgentsView from "./components/AgentsView";
import AboutView from "./components/AboutView";
import SkillDrawer from "./components/SkillDrawer";
import AgentModal from "./components/AgentModal";
import AddAgentModal from "./components/AddAgentModal";
import ToastStack from "./components/Toast";

export default function App() {
  const [view, setView] = useState("overview");
  const [snapshot, setSnapshot] = useState(null);
  const [appInfo, setAppInfo] = useState(null);
  const [refreshing, setRefreshing] = useState(true);
  const [fatalError, setFatalError] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [toasts, setToasts] = useState([]);
  const [drawer, setDrawer] = useState(null);
  const [drawerDetail, setDrawerDetail] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [agentModalId, setAgentModalId] = useState(null);
  const [addAgentOpen, setAddAgentOpen] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(
    () => window.localStorage.getItem("skills-auto-refresh") || "0",
  );
  const scanningRef = useRef(false);

  const addToast = useCallback((message, type = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setToasts((current) => [...current, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, type === "error" ? 6500 : 4200);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const refresh = useCallback(
    async ({ quiet = false, announce = false } = {}) => {
      if (scanningRef.current) return null;
      scanningRef.current = true;
      if (!quiet) setRefreshing(true);
      try {
        const result = await api.scan();
        setSnapshot(result);
        setFatalError("");
        if (announce) {
          addToast(
            `扫描完成：发现 ${result.stats.totalSkills} 个技能，${result.stats.assignedInstances} 个分配实例`,
            "success",
          );
        }
        return result;
      } catch (error) {
        const message = cleanError(error);
        if (!snapshot) {
          setFatalError(message);
        } else {
          addToast(`扫描失败：${message}`, "error");
        }
        return null;
      } finally {
        scanningRef.current = false;
        setRefreshing(false);
      }
    },
    [addToast, snapshot],
  );

  useEffect(() => {
    refresh();
    api
      .getAppInfo()
      .then(setAppInfo)
      .catch(() => setAppInfo({}));
  }, []);

  useEffect(() => {
    window.localStorage.setItem("skills-auto-refresh", autoRefresh);
    if (autoRefresh === "0") return undefined;
    const timer = window.setInterval(() => {
      refresh({ quiet: true });
    }, Number(autoRefresh) * 1000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, refresh]);

  const loadDrawerSkill = useCallback(async (skillId) => {
    setDrawerLoading(true);
    try {
      const result = await api.getSkill(skillId);
      setDrawerDetail(result);
      return result;
    } catch (error) {
      addToast(cleanError(error), "error");
      setDrawer(null);
      setDrawerDetail(null);
      return null;
    } finally {
      setDrawerLoading(false);
    }
  }, [addToast]);

  const openSkill = useCallback(
    (skillId, tab = "content") => {
      setDrawer({ skillId, initialTab: tab });
      setDrawerDetail(null);
      loadDrawerSkill(skillId);
    },
    [loadDrawerSkill],
  );

  const closeDrawer = useCallback(() => {
    setDrawer(null);
    setDrawerDetail(null);
    setDrawerLoading(false);
  }, []);

  const handleToggleAssign = useCallback(
    async (skill, agent, shouldAssign) => {
      const key = `${skill.id}:${agent.id}`;
      if (busyKey) return;
      setBusyKey(key);
      try {
        const result = shouldAssign
          ? await api.assign(skill.id, agent.id)
          : await api.unassign(skill.id, agent.id);
        addToast(result.message, "success");
        await refresh({ quiet: true });
        if (drawer?.skillId === skill.id) {
          await loadDrawerSkill(skill.id);
        }
      } catch (error) {
        addToast(cleanError(error), "error");
      } finally {
        setBusyKey("");
      }
    },
    [addToast, busyKey, drawer?.skillId, loadDrawerSkill, refresh],
  );

  const handleImport = useCallback(async () => {
    try {
      const selection = await api.chooseSkillFolder();
      if (selection.canceled || !selection.path) return;
      const result = await api.importSkill(selection.path);
      addToast(result.message, "success");
      await refresh({ quiet: true });
      setView("overview");
      openSkill(result.id, "assign");
    } catch (error) {
      addToast(cleanError(error), "error");
    }
  }, [addToast, openSkill, refresh]);

  const handleAddAgent = useCallback(
    async (input) => {
      const result = await api.addCustomAgent(input);
      addToast(result.message, "success");
      await refresh({ quiet: true });
      return result;
    },
    [addToast, refresh],
  );

  const handleRemoveAgent = useCallback(
    async (agent) => {
      const confirmed = window.confirm(
        `确定从管理中心移除“${agent.name}”吗？\n\n其技能目录和已安装技能不会被删除。`,
      );
      if (!confirmed) return;
      try {
        const result = await api.removeCustomAgent(agent.id);
        addToast(result.message, "success");
        if (agentModalId === agent.id) setAgentModalId(null);
        await refresh({ quiet: true });
      } catch (error) {
        addToast(cleanError(error), "error");
      }
    },
    [addToast, agentModalId, refresh],
  );

  const handleOpenPath = useCallback(
    async (targetPath) => {
      if (!targetPath) return;
      try {
        await api.openPath(targetPath);
      } catch (error) {
        addToast(cleanError(error), "error");
      }
    },
    [addToast],
  );

  const agentModal = snapshot?.agents.find(
    (agent) => agent.id === agentModalId,
  );

  if (!snapshot && fatalError) {
    return (
      <div className="fatal-screen">
        <div className="fatal-card">
          <div className="fatal-icon">
            <AlertTriangle size={28} />
          </div>
          <h1>无法启动本地扫描</h1>
          <p>{fatalError}</p>
          <button
            type="button"
            className="button primary"
            onClick={() => refresh()}
          >
            <RefreshCw size={17} />
            重试
          </button>
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="boot-screen">
        <div className="boot-mark">
          <span className="spinner light large" />
        </div>
        <strong>Skills Center</strong>
        <span>正在发现本机 Agent 技能…</span>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        view={view}
        onNavigate={setView}
        stats={snapshot.stats}
        appInfo={appInfo}
      />
      <main className="main-content">
        {view === "overview" ? (
          <Overview
            snapshot={snapshot}
            refreshing={refreshing}
            autoRefresh={autoRefresh}
            onAutoRefresh={setAutoRefresh}
            onRefresh={() => refresh({ announce: true })}
            onImport={handleImport}
            onOpenSkill={openSkill}
            onToggleAssign={handleToggleAssign}
            onOpenPath={handleOpenPath}
            busyKey={busyKey}
          />
        ) : null}
        {view === "agents" ? (
          <AgentsView
            snapshot={snapshot}
            refreshing={refreshing}
            onRefresh={() => refresh({ announce: true })}
            onAddAgent={() => setAddAgentOpen(true)}
            onManageAgent={(agent) => setAgentModalId(agent.id)}
            onRemoveAgent={handleRemoveAgent}
            onOpenPath={handleOpenPath}
            onOpenSkill={openSkill}
          />
        ) : null}
        {view === "about" ? (
          <AboutView
            snapshot={snapshot}
            appInfo={appInfo}
            onOpenPath={handleOpenPath}
          />
        ) : null}
      </main>

      {drawer ? (
        <SkillDrawer
          detail={drawerDetail}
          loading={drawerLoading}
          initialTab={drawer.initialTab}
          snapshot={snapshot}
          busyKey={busyKey}
          onClose={closeDrawer}
          onToggleAssign={handleToggleAssign}
          onOpenPath={handleOpenPath}
        />
      ) : null}

      <AgentModal
        agent={agentModal}
        skills={snapshot.skills}
        busyKey={busyKey}
        onClose={() => setAgentModalId(null)}
        onToggle={handleToggleAssign}
        onOpenSkill={(skillId, tab) => {
          setAgentModalId(null);
          openSkill(skillId, tab);
        }}
        onOpenPath={handleOpenPath}
      />

      <AddAgentModal
        open={addAgentOpen}
        onClose={() => setAddAgentOpen(false)}
        onSubmit={handleAddAgent}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
