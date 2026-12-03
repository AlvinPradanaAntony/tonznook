import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type { DemoState } from "../demo/fixtures";
import type { NotchTabDef } from "../notch/tabs/registry";
import {
  NEW_MODULES,
  type ModuleId,
  type TonznookSettings,
} from "../settings/store";
import {
  Bell,
  Coffee,
  EyeOff,
  ModuleIcon,
  Pin,
  PinOff,
  Settings,
} from "../ui/icons";
import { Badge, IconButton } from "../ui/primitives";
import type { ActivePageId, SpecialPageId } from "./useNotchState";

interface NotchHeaderProps {
  tabs: NotchTabDef[];
  activePage: ActivePageId;
  isOpen: boolean;
  dockVisible: boolean;
  onDockFocusChange: (focused: boolean) => void;
  reducedMotion: boolean;
  settings: TonznookSettings;
  demo: DemoState;
  pinned: boolean;
  onSelectTab: (tab: ModuleId) => void;
  onOpenSpecial: (page: SpecialPageId) => void;
  onTogglePinned: () => void;
  onToggleTucked: () => void;
  className?: string;
  onContextMenu?: (e: ReactMouseEvent<HTMLDivElement>) => void;
}

export function NotchHeader({
  tabs,
  activePage,
  isOpen,
  dockVisible,
  onDockFocusChange,
  reducedMotion,
  settings,
  demo,
  pinned,
  onSelectTab,
  onOpenSpecial,
  onTogglePinned,
  onToggleTucked,
  className = "",
  onContextMenu,
}: NotchHeaderProps) {
  const tabsRef = useRef<HTMLElement | null>(null);
  const pillRef = useRef<HTMLElement | null>(null);
  const pillPlacedRef = useRef(false);

  const [fadeClass, setFadeClass] = useState("");
  const [pillCanGlide, setPillCanGlide] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    scrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, scrollLeft: 0, moved: false });

  const syncFade = useCallback(() => {
    const el = tabsRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const fromLeft =
      getComputedStyle(el).direction === "rtl"
        ? max + el.scrollLeft
        : el.scrollLeft;
    const left = max > 1 && fromLeft > 1;
    const right = max > 1 && fromLeft < max - 1;
    const next =
      left && right
        ? "tabs-fade-lr"
        : left
          ? "tabs-fade-l"
          : right
            ? "tabs-fade-r"
            : "";
    setFadeClass((prev) => (prev === next ? prev : next));
  }, []);

  // Keep the focused or active tab inside view with clearance for fade masks.
  const revealTab = useCallback(
    (smooth: boolean) => {
      const nav = tabsRef.current;
      if (!nav) return;
      const visibleTab = nav.querySelector<HTMLButtonElement>(".tab:focus-visible")
        ?? nav.querySelector<HTMLButtonElement>(".tab.active");
      if (visibleTab && nav.scrollWidth > nav.clientWidth) {
        const room = 26;
        const n = nav.getBoundingClientRect();
        const t = visibleTab.getBoundingClientRect();
        let dx = 0;
        if (t.left - room < n.left) dx = t.left - room - n.left;
        else if (t.right + room > n.right) dx = t.right + room - n.right;
        if (reducedMotion) {
          // The dock can be scaled, while scrollBy uses unscaled pixels.
          const scrollDelta = n.width > 0 ? dx * (nav.offsetWidth / n.width) : 0;
          nav.scrollBy({ left: scrollDelta, behavior: "instant" });
        } else if (Math.abs(dx) > 1) {
          nav.scrollBy({ left: dx, behavior: smooth ? "smooth" : "auto" });
        }
      }
      syncFade();
    },
    [reducedMotion, syncFade],
  );

  // Measure active tab pill's settled position/width so it glides in one spring curve.
  const placePill = useCallback(() => {
    const nav = tabsRef.current;
    const pill = pillRef.current;
    if (!nav || !pill) return;

    if (!settings.fxTabSlide) {
      pill.style.opacity = "0";
      setPillCanGlide(false);
      pillPlacedRef.current = false;
      return;
    }

    const activeBtn = nav.querySelector<HTMLButtonElement>(
      `button[data-tab="${activePage}"]`,
    );
    if (!activeBtn) {
      pill.style.opacity = "0";
      return;
    }

    const probe = nav.cloneNode(true) as HTMLElement;
    probe.classList.add("tabs-probe");
    const probePill = probe.querySelector("i");
    if (probePill) probePill.remove();
    nav.after(probe);

    const target = probe.querySelector<HTMLButtonElement>(
      `button[data-tab="${activePage}"]`,
    );
    const w = target ? target.offsetWidth : activeBtn.offsetWidth;
    const x = target
      ? getComputedStyle(nav).direction === "rtl"
        ? target.offsetLeft + w - probe.offsetWidth
        : target.offsetLeft
      : activeBtn.offsetLeft;
    probe.remove();

    const shouldGlide = isOpen && pillPlacedRef.current;
    setPillCanGlide(shouldGlide);
    pillPlacedRef.current = true;

    pill.style.opacity = "1";
    pill.style.width = `${w}px`;
    pill.style.transform = `translateX(${x}px)`;
  }, [activePage, isOpen, settings.fxTabSlide]);

  useLayoutEffect(() => {
    placePill();
    revealTab(isOpen && dockVisible);
  }, [activePage, dockVisible, isOpen, placePill, revealTab, tabs.length]);

  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts) return;
    const onDone = () => placePill();
    fonts.addEventListener("loadingdone", onDone);
    return () => fonts.removeEventListener("loadingdone", onDone);
  }, [placePill]);

  // Re-reveal after `.tab-name` max-width transition or `#tabs` resize.
  useEffect(() => {
    const nav = tabsRef.current;
    if (!nav) return;

    const onTransitionEnd = (e: TransitionEvent) => {
      if (e.propertyName === "max-width") {
        revealTab(true);
      }
    };
    const ro = new ResizeObserver(() => {
      revealTab(false);
    });
    ro.observe(nav);
    nav.addEventListener("transitionend", onTransitionEnd);

    return () => {
      ro.disconnect();
      nav.removeEventListener("transitionend", onTransitionEnd);
    };
  }, [revealTab]);

  const shelfCount = demo.shelf.length;
  const unreadNotifs = demo.notifs.filter((n) => !n.read).length;
  const shown = isOpen && dockVisible;

  return (
    <div
      id="tonznook-dock"
      inert={!isOpen}
      data-keyboard-available={isOpen || undefined}
      onFocusCapture={() => onDockFocusChange(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onDockFocusChange(false);
      }}
      className={`flex items-center justify-between gap-4 select-none ${
        shown ? "pointer-events-auto" : "pointer-events-none"
      } ${className}`}
    >
      {/* Part 1 (Left Floating Pill): Module Navigation Bar */}
      <div
        className={`tonznook-dock-pill tonznook-dock-left min-w-0 flex-initial h-[36px] p-1 rounded-notch-card flex items-center ${
          shown ? "pointer-events-auto" : "pointer-events-none"
        }`}
        onContextMenu={onContextMenu}
      >
        <nav
          id="tabs"
          ref={tabsRef}
          onScroll={syncFade}
          onFocus={() => revealTab(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
            }
          }}
          onPointerDown={(e) => {
            const el = tabsRef.current;
            if (
              !el ||
              e.pointerType === "touch" ||
              e.button !== 0 ||
              el.scrollWidth <= el.clientWidth
            ) {
              return;
            }
            dragRef.current = {
              active: true,
              startX: e.clientX,
              scrollLeft: el.scrollLeft,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const el = tabsRef.current;
            if (!el || !dragRef.current.active) return;
            const dx = e.clientX - dragRef.current.startX;
            if (Math.abs(dx) > 5) dragRef.current.moved = true;
            if (dragRef.current.moved) {
              el.scrollLeft = dragRef.current.scrollLeft - dx;
            }
          }}
          onPointerUp={() => {
            window.setTimeout(() => {
              dragRef.current.active = false;
              dragRef.current.moved = false;
            }, 0);
          }}
          className={`relative flex items-center gap-0.5 p-0.5 rounded-notch-input overflow-x-auto no-scrollbar max-w-full ${
            settings.fxTabSlide ? "pill" : ""
          } ${fadeClass}`}
        >
          {settings.fxTabSlide && (
            <i
              ref={pillRef}
              aria-hidden="true"
              className={`tab-pill show ${pillCanGlide ? "glide" : ""}`}
            />
          )}

          {tabs.map((tab) => {
            const isActive = activePage === tab.id;
            const isNew =
              NEW_MODULES.includes(tab.id) &&
              !settings.seenModules.includes(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                data-tab={tab.id}
                aria-label={tab.title}
                aria-current={isActive ? "page" : undefined}
                title={isNew ? `${tab.title} · New` : tab.title}
                onMouseDown={(e) => {
                  if (e.button === 0) e.preventDefault();
                }}
                onClick={() => {
                  if (dragRef.current.moved) return;
                  onSelectTab(tab.id);
                }}
                className={`tab notch-nav-button relative z-1 h-[24px] flex-none rounded-notch-input flex items-center justify-center transition-[background,color,padding] duration-250 ease-[ease,ease,var(--smooth)] ${
                  isActive
                    ? "active text-notch-text pl-2.5 pr-3"
                    : "min-w-[28px] text-notch-dim hover:text-notch-text"
                }`}
              >
                <ModuleIcon id={tab.id} className="size-3.5 flex-none" />
                <span
                  className={`tab-name overflow-hidden whitespace-nowrap text-notch-xs font-semibold transition-[max-width,opacity,margin] duration-250 ease-[var(--smooth),ease,var(--smooth)] ${
                    isActive
                      ? "max-w-[96px] opacity-100 ms-1.5"
                      : "max-w-0 opacity-0 ms-0"
                  }`}
                >
                  {tab.shortTitle}
                </span>
                {tab.id === "shelf" && shelfCount > 0 && (
                  <Badge
                    variant="counter"
                    tone="accent"
                    className="shelf-badge absolute -top-0.5 -right-0.5 text-black"
                  >
                    {shelfCount}
                  </Badge>
                )}
                {isNew && !isActive && (
                  <span className="absolute top-1 right-1 size-2 rounded-full bg-notch-blue ring-[1.5px] ring-notch-ring" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Part 2 (Right Floating Pill): Quick Action Controls */}
      <div
        className={`tonznook-dock-pill tonznook-dock-right flex-none h-[36px] px-2 py-1 rounded-notch-card flex items-center gap-1 ${
          shown ? "pointer-events-auto" : "pointer-events-none"
        }`}
        onContextMenu={onContextMenu}
      >
        {settings.hideButton && (
          <IconButton
            size="md"
            tone="ghost"
            onClick={onToggleTucked}
            title="Hide Tonznook (click top handle to restore)"
            className="duration-200"
          >
            <EyeOff className="size-3.5" />
          </IconButton>
        )}

        {settings.supportButton && (
          <IconButton
            size="md"
            onClick={() => onOpenSpecial("support")}
            title="Support & Credits"
            className={`duration-200 ${
              activePage === "support"
                ? "bg-notch-orange/16 text-notch-orange"
                : "text-notch-orange hover:bg-notch-orange/16 hover:text-notch-orange"
            }`}
          >
            <Coffee className="size-3.5" />
          </IconButton>
        )}

        {settings.notifEnabled && (
          <IconButton
            size="md"
            tone={activePage === "notifs" ? "faint" : "ghost"}
            onClick={() => onOpenSpecial("notifs")}
            title="Notifications"
            className="relative duration-200"
          >
            <Bell className="size-3.5" />
            {unreadNotifs > 0 && (
              <Badge
                variant="counter"
                tone="red"
                className="absolute top-0 -right-px rounded-notch-control ring-2 ring-notch-ring"
              >
                {unreadNotifs > 9 ? "9+" : unreadNotifs}
              </Badge>
            )}
          </IconButton>
        )}

        <IconButton
          size="md"
          tone={pinned ? "active" : "ghost"}
          onClick={onTogglePinned}
          title={pinned ? "Unpin notch" : "Pin notch open"}
          className="duration-200"
        >
          {pinned ? (
            <Pin className="size-3.5" />
          ) : (
            <PinOff className="size-3.5" />
          )}
        </IconButton>

        <IconButton
          size="md"
          tone={activePage === "settings" ? "faint" : "ghost"}
          onClick={() => onOpenSpecial("settings")}
          title="Quick Settings"
          className="duration-200"
        >
          <Settings className="size-3.5" />
        </IconButton>
      </div>
    </div>
  );
}
