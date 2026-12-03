import { useState } from "react";
import { isNative } from "../../platform/windowBridge";
import { updateSettings, useSettings } from "../../settings/store";
import { LYRIC_SOURCES, LYRIC_SOURCE_DETAILS, type LyricSource } from "./lyrics";
import { usePlayback } from "./Playback";

export function LyricsSourceSettings() {
  const { lyricSources } = useSettings();
  const { dictionary, changeDictionary } = usePlayback();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const toggleSource = (source: LyricSource) => {
    const enabled = new Set(lyricSources);
    if (enabled.has(source)) enabled.delete(source);
    else enabled.add(source);
    updateSettings({ lyricSources: LYRIC_SOURCES.filter((item) => enabled.has(item)) });
  };

  const updateDictionary = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await changeDictionary(dictionary !== true);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <legend className="mb-1 text-notch-dim">Lyrics sources in lookup order</legend>
        {LYRIC_SOURCES.map((source) => (
          <label key={source} className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={lyricSources.includes(source)} onChange={() => toggleSource(source)} />
            {LYRIC_SOURCE_DETAILS[source].name}
          </label>
        ))}
      </fieldset>
      {isNative && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            className="rounded-md bg-notch-faint px-2.5 py-1.5 disabled:opacity-50"
            disabled={busy}
            onClick={() => void updateDictionary()}
          >
            {busy ? "Updating Japanese readings…" : dictionary ? "Remove Japanese readings" : "Install Japanese readings"}
          </button>
          {dictionary && <span className="text-notch-dim">Installed</span>}
          {error && <span role="alert" className="text-notch-dim">{error}</span>}
        </div>
      )}
    </div>
  );
}
