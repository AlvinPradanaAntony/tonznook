import { useEffect, useState, type ReactNode } from "react";
import { useDemoStore } from "../../demo/demoStore";
import { TAB_BY_ID } from "../../notch/tabs/registry";
import type { MonitorInfo, DisplayConfig } from "../../platform/windowBridge";
import type { ModuleId, TonznookSettings } from "../../settings/store";
import type { ActivePageId, BentoNetworkSubView, SpecialPageId } from "../../shell/useNotchState";
import {
  BarChart2,
  Bell,
  ChevronLeft,
  Inbox,
  LayoutGrid,
  Music,
  Pin,
  PinOff,
  Settings,
  Wifi,
  Wrench,
} from "../../ui/icons";
import {
  DropView,
  NotifsView,
  SnapView,
  SupportView,
} from "../modules/SpecialPages";
import { QuickSettingsView } from "../settings/QuickSettingsView";
import { BentoControlsView } from "./BentoControlsView";
import { BentoMediaView } from "./BentoMediaView";
import { BentoNetworkView } from "./BentoNetworkViews";
import { BentoOverview, type OverviewSubView } from "./BentoOverviewViews";
import { BentoShelfView } from "./BentoShelfView";
import { BentoStatsView } from "./BentoStatsView";

export type BentoRailTab =
  | "overview"
  | "media"
  | "stats"
  | "network"
  | "shelf"
  | "controls";

interface RailItem {
  id: BentoRailTab;
  label: string;
  icon: ReactNode;
}

const RAIL_ITEMS: readonly RailItem[] = [
  { id: "overview", label: "Overview", icon: <LayoutGrid className="size-4" /> },
  { id: "media", label: "Media", icon: <Music className="size-4" /> },
  { id: "stats", label: "Stats", icon: <BarChart2 className="size-4" /> },
  { id: "network", label: "Network", icon: <Wifi className="size-4" /> },
  { id: "shelf", label: "Shelf", icon: <Inbox className="size-4" /> },
  { id: "controls", label: "Controls", icon: <Wrench className="size-4" /> },
];

interface BentoNotchLayoutProps {
  isOpen: boolean;
  activeTab: ModuleId;
  networkView: BentoNetworkSubView | null;
  specialPage: SpecialPageId | null;
  activePage: ActivePageId;
  settingsSection: "position" | "look" | "modules" | "pomodoro" | "display";
  settings: TonznookSettings;
  pinned: boolean;
  monitors: MonitorInfo[];
  onRefreshMonitors: () => void;
  onUpdateDisplayConfig: (patch: Partial<DisplayConfig>) => void;
  onSelectTab: (tab: ModuleId) => void;
  onSelectNetworkView: (view: BentoNetworkSubView) => void;
  onOpenSpecial: (
    page: SpecialPageId,
    section?: "position" | "look" | "modules" | "pomodoro" | "display",
  ) => void;
  onClearSpecial: () => void;
  onCloseNotch: () => void;
  onTogglePinned: () => void;
  onNetworkMonitorActiveChange: (active: boolean) => void;
  holdOpen: (id: string) => void;
  releaseHold: (id: string) => void;
}

export function BentoNotchLayout({
  isOpen,
  activeTab,
  networkView,
  specialPage,
  settingsSection,
  settings,
  pinned,
  monitors,
  onRefreshMonitors,
  onUpdateDisplayConfig,
  onSelectTab,
  onSelectNetworkView,
  onOpenSpecial,
  onClearSpecial,
  onCloseNotch,
  onTogglePinned,
  onNetworkMonitorActiveChange,
  holdOpen,
  releaseHold,
}: BentoNotchLayoutProps) {
  const { data } = useDemoStore();
  const [railTab, setRailTab] = useState<BentoRailTab>("overview");
  const [overviewSub, setOverviewSub] = useState<OverviewSubView>("grid");
  const [moduleOverride, setModuleOverride] = useState<ModuleId | null>(null);
  const [hoveredRail, setHoveredRail] = useState<BentoRailTab | null>(null);

  const hasNetworkSelection = networkView !== null;
  const networkSub = networkView ?? "radar";
  const networkMonitorActive =
    isOpen && specialPage === null && moduleOverride === null &&
    railTab === "network" && networkSub === "monitor";
  useEffect(() => {
    if (!networkMonitorActive) return;
    onNetworkMonitorActiveChange(true);
    return () => onNetworkMonitorActiveChange(false);
  }, [networkMonitorActive, onNetworkMonitorActiveChange]);

  // Sync external tab jumps (e.g. clicking closed-bar activity or buddy chat)
  useEffect(() => {
    if (!isOpen || specialPage !== null) return;
    if (hasNetworkSelection) {
      setRailTab("network");
      setModuleOverride(null);
    } else if (activeTab === "dashboard") {
      setRailTab("overview");
      setOverviewSub("grid");
      setModuleOverride(null);
    } else if (activeTab === "home") {
      setRailTab("media");
      setModuleOverride(null);
    } else if (activeTab === "stats") {
      setRailTab("stats");
      setModuleOverride(null);
    } else if (activeTab === "shelf") {
      setRailTab("shelf");
      setModuleOverride(null);
    } else if (activeTab === "control") {
      setRailTab("controls");
      setModuleOverride(null);
    } else if (activeTab === "bluetooth") {
      setRailTab("network");
      setModuleOverride(null);
    } else if (activeTab === "calendar") {
      setRailTab("overview");
      setOverviewSub("calendar");
      setModuleOverride(null);
    } else if (activeTab === "weather") {
      setRailTab("overview");
      setOverviewSub("weather");
      setModuleOverride(null);
    } else {
      setModuleOverride(activeTab);
    }
  }, [activeTab, hasNetworkSelection, isOpen, specialPage]);

  const handleRailSelect = (id: BentoRailTab) => {
    onClearSpecial();
    setModuleOverride(null);
    setRailTab(id);
    if (id === "overview") {
      setOverviewSub("grid");
      onSelectTab("dashboard");
    } else if (id === "media") {
      onSelectTab("home");
    } else if (id === "stats") {
      onSelectTab("stats");
    } else if (id === "shelf") {
      onSelectTab("shelf");
    } else if (id === "controls") {
      onSelectTab("control");
    } else if (id === "network") {
      onSelectNetworkView("monitor");
    }
  };

  const openFullModule = (mod: ModuleId) => {
    onClearSpecial();
    setModuleOverride(mod);
    onSelectTab(mod);
  };

  const unreadNotifs = data.notifs.filter((n) => !n.read).length;

  const renderMainContent = () => {
    if (specialPage === "settings") {
      return (
        <QuickSettingsView
          initialSection={settingsSection}
          monitors={monitors}
          onRefreshMonitors={onRefreshMonitors}
          onUpdateDisplayConfig={onUpdateDisplayConfig}
          onOpenSpecial={(p) => onOpenSpecial(p)}
          onCloseSettings={onClearSpecial}
          onCloseNotch={onCloseNotch}
          holdOpen={holdOpen}
          releaseHold={releaseHold}
        />
      );
    }
    if (specialPage === "notifs") {
      return <NotifsView onBack={onClearSpecial} />;
    }
    if (specialPage === "support") {
      return <SupportView onBack={onClearSpecial} />;
    }
    if (specialPage === "drop") {
      return <DropView onBack={onClearSpecial} />;
    }
    if (specialPage === "snap") {
      return <SnapView onBack={onClearSpecial} />;
    }

    if (moduleOverride) {
      const def = TAB_BY_ID[moduleOverride];
      if (def) {
        const TabComponent = def.Component;
        return (
          <div className="h-full flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2 pb-1 flex-none">
              <button
                type="button"
                onClick={() => setModuleOverride(null)}
                className="h-6 px-2 rounded-notch-input bg-notch-faint hover:bg-notch-fg/15 inline-flex items-center gap-1 text-notch-xs font-semibold"
              >
                <ChevronLeft className="size-3.5" />
                <span>Back</span>
              </button>
              <span className="text-notch-base font-bold">{def.title}</span>
              <div className="w-14" />
            </div>
            <div className="flex-1 min-h-0">
              <TabComponent
                onOpenTab={openFullModule}
                onOpenSettings={(sec) => onOpenSpecial("settings", sec)}
                onCloseNotch={onCloseNotch}
                holdOpen={holdOpen}
                releaseHold={releaseHold}
              />
            </div>
          </div>
        );
      }
    }

    switch (railTab) {
      case "overview":
        return (
          <BentoOverview
            subView={overviewSub}
            onChangeSubView={setOverviewSub}
            onNavigateTab={(tab) => handleRailSelect(tab)}
            onOpenFullModule={openFullModule}
          />
        );
      case "media":
        return <BentoMediaView />;
      case "stats":
        return <BentoStatsView />;
      case "network":
        return (
          <BentoNetworkView
            subView={networkSub}
            onChangeSubView={onSelectNetworkView}
          />
        );
      case "shelf":
        return (
          <BentoShelfView onOpenFullShelf={() => openFullModule("shelf")} />
        );
      case "controls":
        return (
          <BentoControlsView
            onOpenSettings={() => onOpenSpecial("settings")}
            onOpenModule={openFullModule}
            onOpenSnap={() => onOpenSpecial("snap")}
          />
        );
    }
  };

  return (
    <div className="h-full w-full flex items-stretch gap-2.5 min-h-0">
      {/* Left Vertical Navigation Rail */}
      <aside className="w-[42px] flex-none border-r border-notch-fg/8 pr-1.5 flex flex-col items-center justify-between py-0.5 relative z-20">
        <div className="flex flex-col items-center gap-1 w-full">
          {RAIL_ITEMS.map((item) => {
            const active =
              specialPage === null &&
              moduleOverride === null &&
              railTab === item.id;
            const showTip = hoveredRail === item.id;
            return (
              <div key={item.id} className="relative flex items-center justify-center w-full">
                {active && (
                  <span className="absolute -left-1 w-1 h-4 rounded-full bg-notch-blue" />
                )}
                <button
                  type="button"
                  onMouseDown={(e) => {
                    if (e.button === 0) e.preventDefault();
                  }}
                  onMouseEnter={() => setHoveredRail(item.id)}
                  onMouseLeave={() =>
                    setHoveredRail((cur) => (cur === item.id ? null : cur))
                  }
                  onClick={() => handleRailSelect(item.id)}
                  aria-label={item.label}
                  aria-current={active ? "page" : undefined}
                  className={`notch-nav-button size-9 rounded-full grid place-items-center transition-colors relative ${
                    active
                      ? "bg-notch-blue/20 text-notch-blue"
                      : "text-notch-dim hover:bg-notch-faint hover:text-notch-text"
                  }`}
                >
                  {item.icon}
                  {item.id === "shelf" && data.shelf.length > 0 && (
                    <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-notch-blue" />
                  )}
                </button>

                {showTip && (
                  <div className="pointer-events-none absolute left-[38px] top-1/2 -translate-y-1/2 z-40 px-2.5 py-1 rounded-full bg-notch-bg border border-notch-fg/18 shadow-lg text-notch-caption font-semibold text-notch-text whitespace-nowrap flex items-center gap-1.5">
                    <span className="size-1.5 rounded-full bg-notch-blue" />
                    <span>{item.label}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom Compact Rail Utilities (Notifs / Pin / Settings) */}
        <div className="flex flex-col items-center gap-1 w-full pt-1 border-t border-notch-fg/8">
          {settings.notifEnabled && unreadNotifs > 0 && (
            <button
              type="button"
              onClick={() => onOpenSpecial("notifs")}
              title={`Notifications (${unreadNotifs} unread)`}
              className={`notch-nav-button relative w-8 h-7 rounded-notch-control grid place-items-center transition-colors ${
                specialPage === "notifs"
                  ? "bg-notch-faint text-notch-text"
                  : "text-notch-dim hover:bg-notch-faint hover:text-notch-text"
              }`}
            >
              <Bell className="size-3" />
              <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-notch-red" />
            </button>
          )}

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={onTogglePinned}
              title={pinned ? "Unpin notch" : "Pin notch open"}
              className={`notch-nav-button size-6 rounded-notch-micro grid place-items-center transition-colors ${
                pinned
                  ? "text-notch-blue bg-notch-blue/18"
                  : "text-notch-dim hover:text-notch-text"
              }`}
            >
              {pinned ? (
                <Pin className="size-2.5" />
              ) : (
                <PinOff className="size-2.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onOpenSpecial("settings")}
              title="Quick Settings"
              className={`notch-nav-button size-6 rounded-notch-micro grid place-items-center transition-colors ${
                specialPage === "settings"
                  ? "text-notch-blue bg-notch-faint"
                  : "text-notch-dim hover:text-notch-text"
              }`}
            >
              <Settings className="size-2.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Right Main Bento Canvas */}
      <main className="flex-1 min-w-0 min-h-0 h-full overflow-hidden">
        {renderMainContent()}
      </main>
    </div>
  );
}
