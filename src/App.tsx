import { useState } from "react";
import { rollbackToVersion, triggerAtomicSwap } from "./api";
import { useDevTasks } from "./hooks/useDevTasks";
import { useEvolutionStream } from "./hooks/useEvolutionStream";
import { useHistory } from "./hooks/useHistory";
import { useTensorDiff } from "./hooks/useTensorDiff";
import Sidebar, { SectionId, sections } from "./layout/Sidebar";
import TasksDrawer from "./layout/TasksDrawer";
import TopBar from "./layout/TopBar";
import LaunchpadPage from "./pages/LaunchpadPage";
import ObservatoryPage, { ObservatoryTab } from "./pages/ObservatoryPage";

export default function App() {
  const [activeSection, setActiveSection] = useState<SectionId>("launchpad");
  const [activeTab, setActiveTab] = useState<ObservatoryTab>("metrics");
  const [tasksDrawerOpen, setTasksDrawerOpen] = useState(false);
  const [rollbackError, setRollbackError] = useState<string | null>(null);

  const stream = useEvolutionStream();
  const devTasks = useDevTasks();
  const history = useHistory();
  const tensorDiff = useTensorDiff();

  const activeSectionConfig = sections.find((item) => item.id === activeSection) ?? sections[0];
  const policies = stream.status?.layer_policies ?? [];

  const handleSwap = async () => {
    stream.setSwapping(true);
    await triggerAtomicSwap();
  };

  const handleRollback = async (targetVersion: number) => {
    setRollbackError(null);
    try {
      await rollbackToVersion(targetVersion);
    } catch (err) {
      setRollbackError(err instanceof Error ? err.message : String(err));
    }
  };

  const openObservatory = (tab: ObservatoryTab) => {
    setActiveSection("observatory");
    setActiveTab(tab);
  };

  return (
    <main className="grid min-h-full w-full grid-cols-1 gap-3 p-2 lg:grid-cols-[240px_minmax(0,1fr)]">
      <Sidebar activeSection={activeSection} onSelect={setActiveSection} hardware={stream.hardware} />

      <div className="flex min-w-0 flex-col gap-3">
        <TopBar
          headline={activeSectionConfig.headline}
          summary={activeSectionConfig.summary}
          label={activeSectionConfig.label}
          icon={activeSectionConfig.icon}
          status={stream.status}
          swapping={stream.swapping}
          onSwap={handleSwap}
        />

        {activeSection === "observatory" ? (
          <ObservatoryPage
            activeTab={activeTab}
            onChangeTab={setActiveTab}
            status={stream.status}
            metrics={stream.metrics}
            commits={stream.commits}
            fence={stream.fence}
            fenceEvents={stream.fenceEvents}
            hardware={stream.hardware}
            swapping={stream.swapping}
            onSwap={handleSwap}
            onRollback={handleRollback}
            rollbackError={rollbackError}
            history={history}
            tensorDiff={tensorDiff}
          />
        ) : (
          <LaunchpadPage
            metrics={stream.metrics}
            hardware={stream.hardware}
            policies={policies}
            onOpenObservatory={openObservatory}
          />
        )}

        <TasksDrawer
          open={tasksDrawerOpen}
          onToggle={() => setTasksDrawerOpen((o) => !o)}
          devTasks={devTasks}
        />
      </div>
    </main>
  );
}
