import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

interface HeaderPortalContextValue {
  activeScope: string;
  slotEl: HTMLDivElement | null;
  setSlotEl: (el: HTMLDivElement | null) => void;
}

const HeaderPortalContext = createContext<HeaderPortalContextValue>({
  activeScope: "home",
  slotEl: null,
  setSlotEl: () => {},
});

export function HeaderPortalProvider({
  activeScope,
  children,
}: {
  activeScope: string;
  children: ReactNode;
}) {
  const [slotEl, setSlotEl] = useState<HTMLDivElement | null>(null);
  const stableSetSlotEl = useCallback((el: HTMLDivElement | null) => {
    setSlotEl(el);
  }, []);

  return (
    <HeaderPortalContext.Provider
      value={{ activeScope, slotEl, setSlotEl: stableSetSlotEl }}
    >
      {children}
    </HeaderPortalContext.Provider>
  );
}

export function HeaderActionsSlot({ className = "" }: { className?: string }) {
  const { setSlotEl } = useContext(HeaderPortalContext);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSlotEl(ref.current);
    return () => setSlotEl(null);
  }, [setSlotEl]);

  return (
    <div
      ref={ref}
      className={`flex items-center gap-1 empty:hidden ${className}`}
    />
  );
}

/**
 * Clean-room ToolScope-guarded HeaderActions portal:
 * renders into NotchHeader only while `scope === activeScope`, preventing stale exiting actions.
 */
export function HeaderActions({
  scope,
  children,
}: {
  scope: string;
  children: ReactNode;
}) {
  const { activeScope, slotEl } = useContext(HeaderPortalContext);
  if (!slotEl || activeScope !== scope) return null;
  return createPortal(children, slotEl);
}
