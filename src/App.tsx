import { useEffect, useMemo } from "react";
import "./App.css";
import { CatFreeApp } from "./features/buddy/CatFreeApp";
import { getWindowLabel, isNative } from "./platform/windowBridge";
import { PlaybackProvider } from "./features/music/Playback";
import { NotchShell } from "./shell/NotchShell";

function App() {
  const windowLabel = useMemo(() => getWindowLabel(), []);

  useEffect(() => {
    if (!isNative) return;

    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        Boolean(target?.isContentEditable);
      if (!isEditable) {
        e.preventDefault();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (
        e.key === "F5" ||
        e.key === "F12" ||
        ((e.ctrlKey || e.metaKey) && key === "r")
      ) {
        e.preventDefault();
      }
    };

    window.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("contextmenu", handleContextMenu);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  if (windowLabel === "cat") {
    return <CatFreeApp />;
  }

  return <PlaybackProvider><NotchShell /></PlaybackProvider>;
}

export default App;
