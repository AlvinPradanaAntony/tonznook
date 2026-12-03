import { useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { BarTrack } from "../../ui/primitives";

function fmtDur(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export default function ScreenTimeView(_props: ModuleViewProps) {
  const { data } = useDemoStore();
  const st = data.screentime;
  const maxHour = Math.max(1, ...st.hours);
  const maxApp = Math.max(1, ...st.apps.map((a) => a.secs));
  const curHour = new Date().getHours();

  const donutR = 38;
  const donutC = 2 * Math.PI * donutR;
  let offset = 0;

  return (
    <div className="h-full flex gap-4 pt-2.5">
      {/* Left Donut + Hourly Histogram */}
      <div className="w-[220px] flex-none flex flex-col justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="relative size-[96px] flex-none">
            <svg viewBox="0 0 96 96" className="size-full -rotate-90">
              <circle
                cx="48"
                cy="48"
                r={donutR}
                fill="none"
                stroke="rgba(var(--notch-fg), 0.1)"
                strokeWidth="10"
              />
              {st.categories.map((cat) => {
                const len = (cat.secs / Math.max(1, st.totalSecs)) * donutC;
                const seg = (
                  <circle
                    key={cat.name}
                    cx="48"
                    cy="48"
                    r={donutR}
                    fill="none"
                    stroke={cat.color}
                    strokeWidth="10"
                    strokeDasharray={`${len} ${donutC - len}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += len;
                return seg;
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <b className="text-notch-lg font-bold tabular-nums">
                {fmtDur(st.totalSecs)}
              </b>
              <small className="text-notch-micro text-notch-dim">
                Today
              </small>
            </div>
          </div>

          <div className="flex-1 min-w-0 flex flex-col gap-1 text-notch-caption">
            {st.categories.map((cat) => (
              <div key={cat.name} className="flex items-center gap-1.5 min-w-0">
                <i
                  className="size-2 rounded-[2px] flex-none"
                  style={{ backgroundColor: cat.color }}
                />
                <span className="truncate text-notch-dim flex-1">
                  {cat.name}
                </span>
                <b className="tabular-nums">{fmtDur(cat.secs)}</b>
              </div>
            ))}
          </div>
        </div>

        {/* Hourly bars */}
        <div className="flex flex-col gap-1">
          <div className="flex items-end gap-0.5 h-13.5">
            {st.hours.map((v, hr) => (
              <div
                key={hr}
                title={`${hr}:00 · ${fmtDur(v)}`}
                className={`flex-1 rounded-t-[2px] min-h-[2px] ${
                  hr === curHour ? "bg-notch-blue" : "bg-notch-blue/50"
                }`}
                style={{ height: `${Math.max(4, (v / maxHour) * 100)}%` }}
              />
            ))}
          </div>
          <div className="flex justify-between text-notch-micro text-notch-dim">
            <span>0:00</span>
            <span>12:00</span>
            <span>{st.switches} switches</span>
          </div>
        </div>
      </div>

      {/* Right App Breakdown */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-2.5 border-l border-notch-fg/8 pl-3.5">
        <div className="text-notch-xs font-semibold uppercase tracking-wider text-notch-dim">
          Top Apps Today
        </div>
        {st.apps.map((app) => (
          <div key={app.name} className="flex items-center gap-2.5">
            <span
              className="size-2.5 rounded-full flex-none"
              style={{ backgroundColor: app.color }}
            />
            <span className="w-[96px] flex-none text-notch-base font-medium truncate">
              {app.name}
            </span>
            <BarTrack
              percent={(app.secs / maxApp) * 100}
              color={app.color}
              className="flex-1"
            />
            <span className="w-12 text-right text-notch-xs text-notch-dim tabular-nums">
              {fmtDur(app.secs)}
            </span>
          </div>
        ))}
        <div className="mt-auto text-notch-xs text-notch-dim">
          Focus streak: <b className="text-notch-text">{st.streak} days</b>
        </div>
      </div>
    </div>
  );
}
