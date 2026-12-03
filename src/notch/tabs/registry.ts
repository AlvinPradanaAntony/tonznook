import type { ComponentType } from "react";
import AiUsageView from "../../features/modules/AiUsageView";
import BluetoothView from "../../features/modules/BluetoothView";
import BookmarksView from "../../features/modules/BookmarksView";
import CalendarView from "../../features/modules/CalendarView";
import ChatView from "../../features/modules/ChatView";
import ControlView from "../../features/modules/ControlView";
import DashboardView from "../../features/modules/DashboardView";
import DayProgressView from "../../features/modules/DayProgressView";
import GithubView from "../../features/modules/GithubView";
import HealthView from "../../features/modules/HealthView";
import HomeView from "../../features/modules/HomeView";
import NotesView from "../../features/modules/NotesView";
import PomodoroView from "../../features/modules/PomodoroView";
import PrayerView from "../../features/modules/PrayerView";
import RadioView from "../../features/modules/RadioView";
import ScreenTimeView from "../../features/modules/ScreenTimeView";
import ShelfView from "../../features/modules/ShelfView";
import StatsView from "../../features/modules/StatsView";
import TeleprompterView from "../../features/modules/TeleprompterView";
import TodoView from "../../features/modules/TodoView";
import TranslateView from "../../features/modules/TranslateView";
import WeatherView from "../../features/modules/WeatherView";
import WorldClockView from "../../features/modules/WorldClockView";
import type { ModuleId, TonznookSettings } from "../../settings/store";
import type { ActivePageId, SpecialPageId } from "../../shell/useNotchState";

export interface ModuleViewProps {
  onOpenTab: (tab: ModuleId) => void;
  onOpenSettings: (
    section?: "position" | "look" | "modules" | "pomodoro" | "display",
  ) => void;
  onCloseNotch: () => void;
  holdOpen: (id: string) => void;
  releaseHold: (id: string) => void;
}

export interface NotchTabDef {
  id: ModuleId;
  title: string;
  shortTitle: string;
  tall: boolean;
  Component: ComponentType<ModuleViewProps>;
}

export const NOTCH_TABS: readonly NotchTabDef[] = [
  { id: "home", title: "Home", shortTitle: "Home", tall: false, Component: HomeView },
  { id: "dashboard", title: "Dashboard", shortTitle: "Dashboard", tall: false, Component: DashboardView },
  { id: "control", title: "Control", shortTitle: "Control", tall: true, Component: ControlView },
  { id: "calendar", title: "Calendar", shortTitle: "Calendar", tall: true, Component: CalendarView },
  { id: "prayer", title: "Prayer Times", shortTitle: "Prayer", tall: false, Component: PrayerView },
  { id: "shelf", title: "Shelf", shortTitle: "Shelf", tall: false, Component: ShelfView },
  { id: "todo", title: "Todo", shortTitle: "Todo", tall: true, Component: TodoView },
  { id: "notes", title: "Notes", shortTitle: "Notes", tall: true, Component: NotesView },
  { id: "pomodoro", title: "Pomodoro", shortTitle: "Pomodoro", tall: false, Component: PomodoroView },
  { id: "weather", title: "Weather", shortTitle: "Weather", tall: true, Component: WeatherView },
  { id: "health", title: "Health", shortTitle: "Health", tall: true, Component: HealthView },
  { id: "screentime", title: "Screen Time", shortTitle: "Screen Time", tall: true, Component: ScreenTimeView },
  { id: "dayprogress", title: "Day Progress", shortTitle: "Day", tall: true, Component: DayProgressView },
  { id: "bluetooth", title: "Bluetooth & Wi-Fi", shortTitle: "Bluetooth", tall: true, Component: BluetoothView },
  { id: "stats", title: "System", shortTitle: "System", tall: false, Component: StatsView },
  { id: "translate", title: "Translate", shortTitle: "Translate", tall: true, Component: TranslateView },
  { id: "chat", title: "AI Chat", shortTitle: "AI Chat", tall: true, Component: ChatView },
  { id: "github", title: "GitHub", shortTitle: "GitHub", tall: true, Component: GithubView },
  { id: "radio", title: "Radio", shortTitle: "Radio", tall: true, Component: RadioView },
  { id: "bookmarks", title: "Bookmarks", shortTitle: "Bookmarks", tall: true, Component: BookmarksView },
  { id: "aiusage", title: "AI usage", shortTitle: "AI usage", tall: true, Component: AiUsageView },
  { id: "worldclock", title: "World clock", shortTitle: "World clock", tall: true, Component: WorldClockView },
  { id: "teleprompter", title: "Teleprompter", shortTitle: "Prompter", tall: true, Component: TeleprompterView },
];

export const TAB_BY_ID: Record<ModuleId, NotchTabDef> = Object.fromEntries(
  NOTCH_TABS.map((t) => [t.id, t]),
) as Record<ModuleId, NotchTabDef>;

export const SPECIAL_PAGE_META: Record<
  SpecialPageId,
  { title: string; tall: boolean }
> = {
  notifs: { title: "Notifications", tall: true },
  support: { title: "Support", tall: true },
  settings: { title: "Quick Settings", tall: true },
  drop: { title: "Drop Actions", tall: false },
  snap: { title: "Snap Zones", tall: false },
};

export function isModuleEnabled(
  id: ModuleId,
  settings: TonznookSettings,
): boolean {
  if (id === "shelf" && !settings.shelfEnabled) return false;
  if (id === "stats" && !settings.statsEnabled) return false;
  if (id === "prayer" && !settings.prayerEnabled) return false;
  if (
    id === "aiusage" &&
    !(settings.aiUsageClaude || settings.aiUsageCodex)
  ) {
    return false;
  }
  const entry = settings.modules.find((m) => m.id === id);
  return Boolean(entry?.on && TAB_BY_ID[id]);
}

export function getEnabledTabs(settings: TonznookSettings): NotchTabDef[] {
  const result: NotchTabDef[] = [];
  for (const cfg of settings.modules) {
    if (isModuleEnabled(cfg.id, settings)) {
      result.push(TAB_BY_ID[cfg.id]);
    }
  }
  return result.length > 0 ? result : [TAB_BY_ID.home];
}

export function isPageTall(page: ActivePageId): boolean {
  if (page in SPECIAL_PAGE_META) {
    return SPECIAL_PAGE_META[page as SpecialPageId].tall;
  }
  return TAB_BY_ID[page as ModuleId]?.tall ?? false;
}

export function getPageTitle(page: ActivePageId): string {
  if (page in SPECIAL_PAGE_META) {
    return SPECIAL_PAGE_META[page as SpecialPageId].title;
  }
  return TAB_BY_ID[page as ModuleId]?.title ?? "Tonznook";
}
