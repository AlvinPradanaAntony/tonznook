import { useMemo, useState } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { Pause, Play, Radio, Search, Star, Volume2 } from "../../ui/icons";
import { Badge, ScrollArea } from "../../ui/primitives";

export default function RadioView(_props: ModuleViewProps) {
  const { data } = useDemoStore();
  const [query, setQuery] = useState("");
  const [favsOnly, setFavsOnly] = useState(false);

  const currentStation =
    data.stations.find((s) => s.id === data.radio.stationId) ??
    data.stations[0];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.stations.filter((s) => {
      if (favsOnly && !data.radio.favs.includes(s.id)) return false;
      if (data.radio.country !== "ALL" && s.countrycode !== data.radio.country) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.tags.toLowerCase().includes(q) ||
        s.country.toLowerCase().includes(q)
      );
    });
  }, [data.radio.country, data.radio.favs, data.stations, favsOnly, query]);

  const isFav = currentStation
    ? data.radio.favs.includes(currentStation.id)
    : false;

  return (
    <div className="h-full flex gap-3 pt-2">
      {/* Now Playing Card */}
      <div className="w-[178px] flex-none rounded-notch-card bg-notch-card p-3 flex flex-col items-center justify-center text-center gap-1 relative">
        {data.radio.playing && (
          <Badge
            variant="pill"
            tone="red"
            className="absolute top-2.5 right-2.5 text-[8.5px] font-extrabold tracking-wider"
          >
            LIVE
          </Badge>
        )}
        <div
          className={`size-[56px] rounded-notch-card bg-notch-faint grid place-items-center mb-1 transition-shadow ${
            data.radio.playing
              ? "ring-2 ring-notch-accent shadow-[0_4px_16px_rgba(255,255,255,0.18)]"
              : ""
          }`}
        >
          <Radio className="size-6 text-notch-dim" />
        </div>
        <div className="bidi-plain text-base font-bold truncate max-w-full">
          {currentStation?.name ?? "Select a station"}
        </div>
        <div className="text-notch-xs text-notch-dim truncate max-w-full">
          {currentStation
            ? `${currentStation.country} · ${currentStation.codec} ${currentStation.bitrate}`
            : ""}
        </div>

        <div className="w-full flex items-center gap-1.5 mt-2">
          <button
            type="button"
            onClick={() => demoActions.toggleRadioPlay()}
            className="size-8 rounded-full bg-notch-text text-notch-bg grid place-items-center flex-none active:scale-90 transition"
          >
            {data.radio.playing ? (
              <Pause className="size-3.5 fill-current" />
            ) : (
              <Play className="size-3.5 fill-current ml-0.5" />
            )}
          </button>
          <Volume2 className="size-3.5 text-notch-dim flex-none" />
          <input
            type="range"
            min={0}
            max={100}
            value={data.radio.volume}
            onChange={(e) =>
              demoActions.setRadioVolume(Number(e.target.value))
            }
            className="flex-1 min-w-0 accent-notch-accent"
          />
          {currentStation && (
            <button
              type="button"
              onClick={() => demoActions.toggleFavStation(currentStation.id)}
              className={`size-6 rounded-full grid place-items-center flex-none ${
                isFav ? "text-notch-yellow" : "text-notch-dim"
              }`}
            >
              <Star className={`size-3.5 ${isFav ? "fill-current" : ""}`} />
            </button>
          )}
        </div>
      </div>

      {/* Stations List */}
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <select
            value={data.radio.country}
            onChange={(e) => demoActions.setRadioCountry(e.target.value)}
            className="h-8 px-2 rounded-notch-input bg-notch-faint text-notch-xs font-semibold outline-none"
          >
            <option value="ALL" className="text-black">
              All
            </option>
            <option value="ID" className="text-black">
              ID
            </option>
            <option value="GB" className="text-black">
              GB
            </option>
            <option value="US" className="text-black">
              US
            </option>
            <option value="JP" className="text-black">
              JP
            </option>
          </select>

          <button
            type="button"
            onClick={() => setFavsOnly((v) => !v)}
            className={`h-8 px-2.5 rounded-notch-input text-notch-xs font-semibold inline-flex items-center gap-1 ${
              favsOnly
                ? "bg-notch-yellow/20 text-notch-yellow"
                : "bg-notch-faint text-notch-dim"
            }`}
          >
            <Star className="size-3" /> Favs
          </button>

          <div className="flex-1 flex items-center gap-1.5 h-8 px-2.5 rounded-notch-input bg-notch-faint">
            <Search className="size-3 text-notch-dim" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search stations…"
              className="flex-1 min-w-0 bg-transparent outline-none text-notch-base placeholder:text-notch-dim"
            />
          </div>
        </div>

        <ScrollArea className="flex-1 min-h-0 grid grid-cols-2 gap-1.5 content-start pr-1">
          {filtered.map((st) => {
            const on =
              data.radio.stationId === st.id && data.radio.playing;
            const fav = data.radio.favs.includes(st.id);
            return (
              <div
                key={st.id}
                onClick={() => demoActions.playStation(st.id)}
                className={`group h-[40px] px-2 rounded-notch-input flex items-center gap-2 cursor-pointer transition-colors ${
                  on
                    ? "bg-notch-fg/15"
                    : "bg-notch-fg/5 hover:bg-notch-fg/10"
                }`}
              >
                <div className="size-8 rounded-notch-control bg-notch-faint grid place-items-center flex-none">
                  <Radio className="size-3.5 text-notch-dim" />
                </div>
                <div className="flex-1 min-w-0">
                  <b className="bidi-plain block text-notch-sm font-semibold truncate">
                    {st.name}
                  </b>
                  <small className="block text-notch-2xs text-notch-dim truncate">
                    {st.tags}
                  </small>
                </div>
                {on && (
                  <div className="flex items-end gap-0.5 h-3">
                    <i className="w-0.5 h-full bg-notch-accent anim-rd-eq" />
                    <i
                      className="w-0.5 h-full bg-notch-accent anim-rd-eq"
                      style={{ animationDelay: "-0.45s" }}
                    />
                    <i
                      className="w-0.5 h-full bg-notch-accent anim-rd-eq"
                      style={{ animationDelay: "-0.2s" }}
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    demoActions.toggleFavStation(st.id);
                  }}
                  className={`size-5 rounded-full grid place-items-center ${
                    fav
                      ? "text-notch-yellow"
                      : "opacity-0 group-hover:opacity-100 text-notch-dim"
                  }`}
                >
                  <Star className={`size-3 ${fav ? "fill-current" : ""}`} />
                </button>
              </div>
            );
          })}
        </ScrollArea>
      </div>
    </div>
  );
}
