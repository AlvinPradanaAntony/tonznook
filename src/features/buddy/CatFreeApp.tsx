import { useCallback, useEffect, useState } from "react";
import {
  applyBuddyRelaySnapshot,
  type BuddyRelaySnapshot,
} from "../../demo/demoStore";
import {
  catFreeCmd,
  onCatPlace,
  onCatPoni,
  onFullscreenChanged,
  type CatPlacePayload,
} from "../../platform/windowBridge";
import { useSettings } from "../../settings/store";
import type { NotchMode } from "../../shell/geometry";
import { NotchBuddy } from "./NotchBuddy";

interface PoniRelayPayload {
  open?: boolean;
  snapshot?: BuddyRelaySnapshot;
}

const noopHold = () => {};

/**
 * Lightweight standalone host rendered inside the `"cat"` overlay window when
 * 3D Buddy runs in Free Mode (`catSide === "free"`).
 */
export function CatFreeApp() {
  const settings = useSettings();
  const [place, setPlace] = useState<CatPlacePayload | null>(null);
  const [notchMode, setNotchMode] = useState<NotchMode>("closed");
  const [fullscreenHidden, setFullscreenHidden] = useState(false);

  useEffect(() => {
    let active = true;
    const unlisteners: Array<() => void> = [];

    const bind = async () => {
      const fns = await Promise.all([
        onCatPlace((p) => {
          if (active) setPlace(p);
        }),
        onCatPoni((raw) => {
          if (!active || !raw || typeof raw !== "object") return;
          const data = raw as PoniRelayPayload;
          if (typeof data.open === "boolean") {
            setNotchMode(data.open ? "open" : "closed");
          }
          if (data.snapshot) {
            applyBuddyRelaySnapshot(data.snapshot);
          }
        }),
        onFullscreenChanged((hidden) => {
          if (active) setFullscreenHidden(hidden);
        }),
      ]);
      if (!active) {
        fns.forEach((fn) => fn());
        return;
      }
      unlisteners.push(...fns);

      const res = await catFreeCmd<{ place?: CatPlacePayload }>("ready");
      if (active && res?.place) {
        setPlace(res.place);
      }
    };

    void bind();

    return () => {
      active = false;
      for (const fn of unlisteners) fn();
    };
  }, []);

  const handleHitState = useCallback(
    (hit: { x: number; y: number; w: number; h: number } | null, vis: boolean) => {
      void catFreeCmd("hit", { hit, vis });
    },
    [],
  );

  return (
    <div className="fixed inset-0 pointer-events-none select-none overflow-hidden">
      <NotchBuddy
        free
        freePlace={place}
        settings={settings}
        mode={notchMode}
        tucked={false}
        isFullscreenHidden={fullscreenHidden}
        resting={false}
        onOpenChat={() => {
          void catFreeCmd("open", { tab: "chat" });
        }}
        holdOpen={noopHold}
        releaseHold={noopHold}
        onBuddyHitState={handleHitState}
      />
    </div>
  );
}
