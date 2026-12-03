import { useMemo, useState } from "react";
import { demoActions } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { Copy, RotateCw } from "../../ui/icons";
import { PillButton } from "../../ui/primitives";

const LANGS = [
  { code: "en", name: "English" },
  { code: "id", name: "Indonesian" },
  { code: "ja", name: "Japanese" },
  { code: "es", name: "Spanish" },
] as const;

const SAMPLE_DICT: Record<string, Record<string, string>> = {
  "small details make a big difference.": {
    id: "Detail kecil membuat perbedaan besar.",
    ja: "小さなこだわりが大きな違いを生みます。",
    es: "Los pequeños detalles marcan una gran diferencia.",
  },
  "a little space for your day.": {
    id: "Ruang kecil untuk harimu.",
    ja: "一日のための小さなスペース。",
    es: "Un pequeño espacio para tu día.",
  },
};

export default function TranslateView(_props: ModuleViewProps) {
  const [fromLang, setFromLang] = useState("en");
  const [toLang, setToLang] = useState("id");
  const [sourceText, setSourceText] = useState(
    "Small details make a big difference.",
  );

  const translated = useMemo(() => {
    const trimmed = sourceText.trim();
    if (!trimmed) return "";
    if (fromLang === toLang) return trimmed;
    const hit = SAMPLE_DICT[trimmed.toLowerCase()]?.[toLang];
    if (hit) return hit;
    const targetName =
      LANGS.find((l) => l.code === toLang)?.name ?? toLang.toUpperCase();
    return `[${targetName} demo] ${trimmed}`;
  }, [fromLang, sourceText, toLang]);

  return (
    <div className="h-full flex flex-col gap-2 pt-2">
      <div className="flex items-center gap-2">
        <select
          value={fromLang}
          onChange={(e) => setFromLang(e.target.value)}
          className="h-7 px-2.5 rounded-notch-input bg-notch-faint text-notch-sm font-semibold outline-none"
        >
          {LANGS.map((l) => (
            <option key={l.code} value={l.code} className="text-black">
              {l.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => {
            setFromLang(toLang);
            setToLang(fromLang);
          }}
          title="Swap languages"
          className="size-7 rounded-full bg-notch-faint hover:bg-notch-fg/15 grid place-items-center"
        >
          <RotateCw className="size-3.5" />
        </button>

        <select
          value={toLang}
          onChange={(e) => setToLang(e.target.value)}
          className="h-7 px-2.5 rounded-notch-input bg-notch-faint text-notch-sm font-semibold outline-none"
        >
          {LANGS.map((l) => (
            <option key={l.code} value={l.code} className="text-black">
              {l.name}
            </option>
          ))}
        </select>

        <div className="ml-auto">
          <PillButton
            disabled={!translated}
            onClick={() => {
              void navigator.clipboard?.writeText(translated);
              demoActions.showToast("Copied translation", undefined, "#30d158");
            }}
          >
            <Copy className="size-3" /> Copy
          </PillButton>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex gap-2.5">
        <textarea
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          placeholder="Type or paste text to translate…"
          className="bidi-plain flex-1 resize-none rounded-notch-panel bg-notch-card border border-transparent focus:border-notch-blue/70 p-2.5 text-notch-base leading-relaxed outline-none thin-scrollbar"
        />
        <div className="bidi-plain flex-1 rounded-notch-panel bg-notch-card p-2.5 text-notch-base leading-relaxed overflow-y-auto thin-scrollbar">
          {translated || (
            <span className="text-notch-dim">
              Translation appears here…
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
