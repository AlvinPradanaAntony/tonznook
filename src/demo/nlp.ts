import type { DemoTodoRepeat, TodoPowerAction } from "./fixtures";

export interface TodoNlpResult {
  text: string;
  due?: number;
  mins?: number;
  repeat?: DemoTodoRepeat;
  power?: TodoPowerAction;
}

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;
const DATE_MASK = "\u0001";
const TIME_MASK = "\u0002";

const B = String.raw`(?<![\p{L}\p{N}'’])`;
const E = String.raw`(?![\p{L}\p{N}'’])`;
const NB = String.raw`(?<![\p{L}\p{N}.,:/])`;

const DAY_LONG: Record<string, number> = {
  minggu: 0,
  ahad: 0,
  senin: 1,
  selasa: 2,
  rabu: 3,
  kamis: 4,
  jumat: 5,
  jumaat: 5,
  sabtu: 6,
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const DAY_SHORT: Record<string, number> = {
  min: 0,
  sen: 1,
  sel: 2,
  rab: 3,
  kam: 4,
  jum: 5,
  sab: 6,
  sun: 0,
  mon: 1,
  tue: 2,
  tues: 2,
  wed: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  fri: 5,
  sat: 6,
};

const LONG_PAT =
  "minggu|ahad|senin|selasa|rabu|kamis|jum['’]?at|jumaat|sabtu|sunday|monday|tuesday|wednesday|thursday|friday|saturday";
const SHORT_PAT =
  "min|sen|sel|rab|kam|jum|sab|sun|mon|tues?|wed|thu(?:rs?)?|fri|sat";
const DAY_PAT = `(?:${LONG_PAT}|${SHORT_PAT})`;

function dayOf(word: string): number {
  const key = word.toLowerCase().replace(/['’]/g, "");
  return key in DAY_LONG ? DAY_LONG[key] : DAY_SHORT[key];
}

const MONTHS: string[][] = [
  ["januari", "january", "jan"],
  ["februari", "pebruari", "february", "feb", "peb"],
  ["maret", "march", "mar"],
  ["april", "apr"],
  ["mei", "may"],
  ["juni", "june", "jun"],
  ["juli", "july", "jul"],
  ["agustus", "august", "agu", "agt", "ags", "aug"],
  ["september", "sept", "sep"],
  ["oktober", "october", "okt", "oct"],
  ["november", "nopember", "nov", "nop"],
  ["desember", "december", "des", "dec"],
];
const MON_PAT = MONTHS.flat()
  .sort((a, b) => b.length - a.length)
  .join("|");

function monthOf(word: string): number {
  const low = word.toLowerCase();
  return MONTHS.findIndex((names) => names.includes(low));
}

const POD = "pagi|siang|sore|malam|morning|afternoon|evening|night";
const POD_ID = "pagi|siang|sore|malam";
const POD_MAP: Record<string, "pagi" | "siang" | "sore" | "malam"> = {
  pagi: "pagi",
  siang: "siang",
  sore: "sore",
  malam: "malam",
  morning: "pagi",
  afternoon: "sore",
  evening: "malam",
  night: "malam",
  tonight: "malam",
  tonite: "malam",
};
const POD_AT: Record<string, [number, number]> = {
  pagi: [9, 0],
  siang: [12, 0],
  sore: [15, 0],
  malam: [19, 0],
};

function podOf(w?: string | null): "pagi" | "siang" | "sore" | "malam" | null {
  if (!w) return null;
  return POD_MAP[w.toLowerCase()] ?? null;
}

const UNIT_M = "m|min|mins|minutes?|mnt|menit";
const UNIT_H = "h|hr|hrs|hours?|j|jam";
const DUR = `(?:(\\d{1,2})\\s*(?:${UNIT_H})(?:\\s*(\\d{1,2})\\s*(?:${UNIT_M}))?|(\\d{1,3})\\s*(?:${UNIT_M})|(setengah|half\\s+an?)\\s*(?:jam|hours?)|(?:se|an?|one|satu)\\s*(?:jam|hours?))${E}`;
const COUNT = "(?:se|an?|one|satu|\\d{1,2})";

function durMins(m: RegExpExecArray, idx: number): number {
  if (m[idx]) return Number(m[idx]) * 60 + Number(m[idx + 1] || 0);
  if (m[idx + 2]) return Number(m[idx + 2]);
  if (m[idx + 3]) return 30;
  return 60;
}

function countOf(w: string): number {
  return /^\d+$/.test(w) ? Number(w) : 1;
}

const EVERY = "(?:tiap|setiap|saban|every|each)";
const RANGE =
  "(?:\\s*(?:-|–|—|s\\/?d)\\s*|\\s+(?:sampai|sampe|hingga|to|thru|through|until|till|sd)\\s+)";
const LIST_SEP =
  "\\s*(?:,|&|\\/|\\+)\\s*(?:(?:dan|and)\\s+)?|\\s+(?:dan|and|&)\\s+|\\s+";
const DAY_ITEM = `${DAY_PAT}${E}(?:${RANGE}${DAY_PAT}${E})?`;
const ONE_DAY = new RegExp(`(${DAY_PAT})${E}(?:${RANGE}(${DAY_PAT})${E})?`, "giu");
const TIME_NEXT = "(?=\\s*(?:(?:at|jam|pukul)\\s*|@\\s*)?\\d)";
const NUM_CTX = new RegExp(
  `(?<![\\p{L}])(?:versi|version|ver|v|ke|to|bab|hal|halaman|page|pg|no|nomor|nmr|pasal|ayat|surat|surah|qs|step|langkah|chapter|ch|level|lvl|kelas|rp|harga|price|vol|rating|nilai|skor|score|rate)\\.?\\s*$`,
  "iu",
);
const QUARTER = /^(00|15|30|45)$/;

const TPRE = "((?:at|on|pada|pd|di|by|sebelum|before)\\s+|@\\s*)?";
const DPRE =
  "((?:on|by|for|pada|pd|di|untuk|buat|sebelum|before|mulai|this|coming|next)\\s+)?";
const MER = "(am|pm|a\\.m\\.|p\\.m\\.)";
const NOT_TIME = `(?!\\s*(?:${UNIT_M}|buah|biji|pcs|unit|kali|x|orang|lembar|bungkus|botol|kotak|pack|set|ribu|rb|k|rupiah|rp)${E})`;

type TimeToken = {
  kind: "time";
  h: number;
  m: number;
  mer: "am" | "pm" | null;
  pod: "pagi" | "siang" | "sore" | "malam" | null;
  lead0: boolean;
  today: boolean;
};

type DateResolver = (now: number, h: number, m: number) => Date | null;

type RuleMatch =
  | { kind: "rep"; days: Array<number | null>; pod: ReturnType<typeof podOf> }
  | TimeToken
  | { kind: "date"; at: DateResolver; pod: ReturnType<typeof podOf> }
  | { kind: "dur"; mins: number }
  | { kind: "bad" };

type RuleEntry = {
  kind: "rep" | "time" | "date" | "dur" | "bad";
  re: RegExp;
  fn: (m: RegExpExecArray, w: string) => RuleMatch | null;
};

function makeTime(
  h: number,
  m: number,
  mer?: "am" | "pm" | null,
  pod?: ReturnType<typeof podOf>,
  lead0 = false,
  today = false,
): TimeToken | null {
  if (
    h > 24 ||
    m > 59 ||
    (mer && (h < 1 || h > 12)) ||
    (h === 24 && m > 0)
  ) {
    return null;
  }
  return {
    kind: "time",
    h,
    m,
    mer: mer ?? null,
    pod: pod ?? null,
    lead0,
    today,
  };
}

function makeRep(
  days: Array<number | null>,
  pod?: ReturnType<typeof podOf>,
): RuleMatch {
  return { kind: "rep", days: Array.from(new Set(days)), pod: pod ?? null };
}

function makeDate(
  at: DateResolver,
  pod?: ReturnType<typeof podOf>,
): RuleMatch {
  return { kind: "date", at, pod: pod ?? null };
}

function startOfDay(now: number): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d;
}

function dayOffset(n: number): DateResolver {
  return (now, h, m) => {
    const d = startOfDay(now);
    d.setDate(d.getDate() + n);
    d.setHours(h, m, 0, 0);
    return d;
  };
}

function nextWeekday(wd: number, strict: boolean): DateResolver {
  return (now, h, m) => {
    for (let i = strict ? 1 : 0; i <= 8; i++) {
      const d = startOfDay(now);
      d.setDate(d.getDate() + i);
      if (d.getDay() !== wd) continue;
      d.setHours(h, m, 0, 0);
      if (d.getTime() > now) return d;
    }
    return null;
  };
}

function nextWeekDay(k: number): DateResolver {
  return (now, h, m) => {
    const d = startOfDay(now);
    d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7) + k);
    d.setHours(h, m, 0, 0);
    return d;
  };
}

function isRealDay(y: number, mo: number, d: number): boolean {
  return d >= 1 && new Date(y, mo, d).getDate() === d;
}

function nextMonthDay(n: number): DateResolver {
  return (now, h, m) => {
    const t = new Date(now);
    for (let k = 0; k < 13; k++) {
      if (!isRealDay(t.getFullYear(), t.getMonth() + k, n)) continue;
      const d = new Date(t.getFullYear(), t.getMonth() + k, n, h, m);
      if (d.getTime() > now) return d;
      if (k === 0 && n === t.getDate()) return null;
    }
    return null;
  };
}

function dayMonth(day: number, mo: number, year: number): DateResolver {
  return (now, h, m) => {
    if (year) {
      return isRealDay(year, mo, day) ? new Date(year, mo, day, h, m) : null;
    }
    const y = new Date(now).getFullYear();
    if (isRealDay(y, mo, day)) {
      const d = new Date(y, mo, day, h, m);
      if (d.getTime() > now) return d;
      if (startOfDay(now).getTime() - new Date(y, mo, day).getTime() <= 60 * DAY_MS) {
        return null;
      }
    }
    return isRealDay(y + 1, mo, day) ? new Date(y + 1, mo, day, h, m) : null;
  };
}

function merOf(w?: string): "am" | "pm" | null {
  if (!w) return null;
  return w[0]?.toLowerCase() === "p" ? "pm" : "am";
}

const RAW_RULES: Array<[RuleEntry["kind"], string, RuleEntry["fn"]]> = [
    [
      "rep",
      `${B}${EVERY}\\s+(hari\\s+)?(${DAY_ITEM}(?:(?:${LIST_SEP})${DAY_ITEM})*)(?:\\s+(${POD})${E})?`,
      (m) => {
        const list = m[2];
        if (!m[1] && /^minggu$/.test(list)) {
          return makeRep([null], podOf(m[3]));
        }
        const days: number[] = [];
        for (const x of list.matchAll(ONE_DAY)) {
          const a = dayOf(x[1]);
          const b = x[2] != null ? dayOf(x[2]) : a;
          for (let d = a; ; d = (d + 1) % 7) {
            days.push(d);
            if (d === b) break;
          }
        }
        return makeRep(days, podOf(m[3]));
      },
    ],
    [
      "rep",
      `${B}${EVERY}\\s+(?:hari\\s+kerja|weekdays?|workdays?|working\\s+days?)${E}|${B}(?:on\\s+)?weekdays${E}`,
      () => makeRep([1, 2, 3, 4, 5]),
    ],
    [
      "rep",
      `${B}${EVERY}\\s+(?:akhir\\s+(?:pekan|minggu)|weekends?)${E}|${B}(?:on\\s+)?weekends${E}`,
      () => makeRep([0, 6]),
    ],
    [
      "rep",
      `${B}(?:${EVERY}\\s+(?:hari|day)|everyday)${E}|${B}daily${E}${TIME_NEXT}`,
      () => makeRep([0, 1, 2, 3, 4, 5, 6]),
    ],
    [
      "rep",
      `${B}(?:${EVERY}\\s+(?:pekan|week)|seminggu\\s+sekali|once\\s+a\\s+week)${E}|${B}weekly${E}${TIME_NEXT}`,
      () => makeRep([null]),
    ],
    ["rep", `${B}${EVERY}\\s+(${POD})${E}`, (m) => makeRep([0, 1, 2, 3, 4, 5, 6], podOf(m[1]))],
    [
      "rep",
      `${B}(?:(?:on|pada)\\s+)?(?:hari\\s+)?(${DAY_PAT})(?:${RANGE})(${DAY_PAT})${E}(?:\\s+(${POD})${E})?`,
      (m) => {
        const days: number[] = [];
        const b = dayOf(m[2]);
        for (let d = dayOf(m[1]); ; d = (d + 1) % 7) {
          days.push(d);
          if (d === b) break;
        }
        return days.length > 1 ? makeRep(days, podOf(m[3])) : null;
      },
    ],
    [
      "date",
      `${B}(?:dalam|in|within)\\s+(${COUNT})\\s*(hari|days?|minggu|pekan|weeks?)${E}|${B}(${COUNT})\\s*(hari|days?|minggu|pekan|weeks?)\\s+(?:lagi|from\\s+now|later)${E}`,
      (m) => {
        const n = countOf(m[1] || m[3]);
        const unit = (m[2] || m[4]).toLowerCase();
        return n ? makeDate(dayOffset(/^(hari|days?)$/.test(unit) ? n : n * 7)) : null;
      },
    ],
    [
      "dur",
      `${B}(?:dalam|in|within)\\s+${DUR}`,
      (m) => ({ kind: "dur", mins: durMins(m, 1) }),
    ],
    [
      "dur",
      `${B}${DUR}\\s+(?:lagi|from\\s+now|later)${E}`,
      (m) => ({ kind: "dur", mins: durMins(m, 1) }),
    ],
    [
      "time",
      `${B}${TPRE}(?:jam|pukul|pkl\\.?|pk\\.?)\\s*(\\d{1,2})(?:[.:](\\d{2}))?(?:an)?(?:\\s*${MER})?(?:\\s+(${POD_ID})(\\s+ini)?)?(?![\\p{L}\\p{N}])${NOT_TIME}`,
      (m) =>
        makeTime(
          Number(m[2]),
          Number(m[3] || 0),
          merOf(m[4]),
          podOf(m[5]),
          m[2].length === 2 && m[2][0] === "0",
          Boolean(m[6]),
        ),
    ],
    [
      "time",
      `${NB}${TPRE}(\\d{1,2})(?:[.:](\\d{2}))?\\s*${MER}(?![\\p{L}\\p{N}])`,
      (m) => makeTime(Number(m[2]), Number(m[3] || 0), merOf(m[4])),
    ],
    [
      "time",
      `${NB}${TPRE}(\\d{1,2})([.:])(\\d{2})(?![\\p{N}]|[.,:/]\\d)(?:\\s+(${POD_ID})(\\s+ini)?)?${E}`,
      (m, w) => {
        if (
          !m[1] &&
          ((m[2].length === 1 && !QUARTER.test(m[4])) ||
            NUM_CTX.test(w.slice(0, m.index)))
        ) {
          return null;
        }
        return makeTime(
          Number(m[2]),
          Number(m[4]),
          null,
          podOf(m[5]),
          m[2].length === 2 && m[2][0] === "0",
          Boolean(m[6]),
        );
      },
    ],
    [
      "time",
      `${B}${TPRE}(noon|midday|midnight|tengah\\s+malam|tengah\\s+hari)${E}`,
      (m) =>
        /^(noon|midday|tengah\s+hari)$/i.test(m[2])
          ? makeTime(12, 0)
          : makeTime(24, 0),
    ],
    [
      "time",
      `${B}(at\\s+|@\\s*)(\\d{1,2})(?:\\s+(${POD_ID}))?(?=\\s*(?:$|[,;.!?)](?!\\d)|[\u0001\u0002]|(?:today|tomorrow|tonight|tonite|tmrw?|on|this|next|every|besok|lusa|hari|nanti|${LONG_PAT})${E}))`,
      (m) => makeTime(Number(m[2]), 0, null, podOf(m[3])),
    ],
    [
      "date",
      `${B}${DPRE}(?:hari\\s+)?(${DAY_PAT})\\s+(?:(?:minggu|pekan)\\s+(?:depan|dpn)|next\\s+week)${E}`,
      (m) => makeDate(nextWeekDay((dayOf(m[2]) + 6) % 7)),
    ],
    [
      "date",
      `${B}${DPRE}(?:(?:minggu|pekan)\\s+(?:depan|dpn)|next\\s+week)${E}`,
      () => makeDate(nextWeekDay(0)),
    ],
    [
      "date",
      `${B}${DPRE}(?:(hari\\s+ini|today)(?:\\s+(${POD}))?|(?:nanti|ntar|ntr|entar)\\s+(${POD_ID})|(${POD_ID})\\s+ini|this\\s+(morning|afternoon|evening)|(tonight|tonite))${E}`,
      (m) => makeDate(dayOffset(0), podOf(m[3] || m[4] || m[5] || m[6] || m[7])),
    ],
    [
      "date",
      `${B}${DPRE}(?:lusa|(?:the\\s+)?day\\s+after\\s+tomorrow)(?:\\s+(${POD}))?${E}`,
      (m) => makeDate(dayOffset(2), podOf(m[2])),
    ],
    [
      "date",
      `${B}${DPRE}(?:besok|bsk|esok|tomorrow|tmrw?|tomorow)(?:\\s+(${POD}))?${E}`,
      (m) => makeDate(dayOffset(1), podOf(m[2])),
    ],
    [
      "date",
      `${B}${DPRE}(?:(?:tanggal|tgl\\.?|tg\\.?)\\s*)?(?:the\\s+)?${NB}(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+(${MON_PAT})\\.?${E}(?:,?\\s+(\\d{4})${E})?`,
      (m) => {
        const d = Number(m[2]);
        return d >= 1 && d <= 31
          ? makeDate(dayMonth(d, monthOf(m[3]), m[4] ? Number(m[4]) : 0))
          : null;
      },
    ],
    [
      "date",
      `${B}${DPRE}(${MON_PAT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?![\\p{L}\\p{N}]|[.:/]\\d|\\s*(?:am|pm|a\\.m\\.|p\\.m\\.)(?![\\p{L}]))`,
      (m) => {
        const d = Number(m[3]);
        return d >= 1 && d <= 31
          ? makeDate(dayMonth(d, monthOf(m[2]), m[4] ? Number(m[4]) : 0))
          : null;
      },
    ],
    [
      "date",
      `${B}${DPRE}((?:tanggal|tgl\\.?|tg\\.?)\\s*)?${NB}(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2}))?(?![\\p{N}]|\\\/\\d|[.,]\\d)`,
      (m, w) => {
        const d = Number(m[3]);
        const mo = Number(m[4]);
        let y = m[5] ? Number(m[5]) : 0;
        if (y && y < 100) y += 2000;
        if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
        if (!m[2] && !y) {
          if ((d < mo && mo <= 4) || (d === 24 && mo === 7)) return null;
          if (NUM_CTX.test(w.slice(0, m.index))) return null;
          if (
            /^\s*(?:kg|g|gr|gram|ons|liter|ltr|l|ml|cup|cups|sdm|sdt|bagian|potong|lusin|porsi|lembar|buah|biji|%)(?![\p{L}])/iu.test(
              w.slice(m.index + m[0].length),
            )
          ) {
            return null;
          }
        }
        return makeDate(dayMonth(d, mo - 1, y));
      },
    ],
    [
      "date",
      `${B}${DPRE}(?:(?:tanggal|tgl\\.?|tg\\.?)\\s*(\\d{1,2})|the\\s+(\\d{1,2})(?:st|nd|rd|th))${E}(?![.:/]\\d)`,
      (m) => {
        const n = Number(m[2] || m[3]);
        return n >= 1 && n <= 31 ? makeDate(nextMonthDay(n)) : null;
      },
    ],
    [
      "bad",
      `${B}(?:hari\\s+)?${DAY_ITEM}(?:(?:${LIST_SEP})(?:hari\\s+)?${DAY_ITEM})+`,
      () => ({ kind: "bad" }),
    ],
    [
      "date",
      `${B}${DPRE}(?<!makan\\s+)malam\\s+(${LONG_PAT})${E}`,
      (m) => makeDate(nextWeekday((dayOf(m[2]) + 6) % 7, false), "malam"),
    ],
    [
      "date",
      `${B}${DPRE}(hari\\s+)?(${DAY_PAT})${E}(?:\\s+(depan|dpn|ini)${E})?(?:\\s+(${POD})${E})?`,
      (m, w) => {
        const word = m[3];
        const low = word.toLowerCase();
        const pre = (m[1] || "").trim().toLowerCase();
        const before = w.slice(0, m.index);
        const after = w.slice(m.index + m[0].length);
        if (low === "minggu" && !m[2]) {
          if (m[4]?.toLowerCase() === "ini") return null;
          if (
            /(?:\d|\b(?:akhir|per|dalam|tiap|setiap|se))\s*$/i.test(before) ||
            /^\s*(?:lalu|kemarin|kemaren|kmrn|yang|yg)(?![\p{L}])/iu.test(after)
          ) {
            return null;
          }
        }
        if (!(low.replace(/['’]/g, "") in DAY_LONG)) {
          const timeAfter =
            /^\s*\u0002/.test(after) &&
            word !== word.toUpperCase() &&
            !/^(rab|sel|min)$/.test(low);
          if (/\d\s*$/.test(before)) return null;
          if (
            !(
              m[2] ||
              /^(on|pada|pd|next|this|coming|by|sebelum|before)$/.test(pre) ||
              /^(depan|dpn)$/i.test(m[4] || "") ||
              timeAfter
            )
          ) {
            return null;
          }
        }
        return makeDate(
          nextWeekday(
            dayOf(word),
            pre === "next" || /^(depan|dpn)$/i.test(m[4] || ""),
          ),
          podOf(m[5]),
        );
      },
    ],
    [
      "dur",
      `(?<![\\p{L}\\p{N}])(?<!(?:selama|for|durasi|during|tiap|setiap|every|each|per)\\s+)${DUR}\\s*[.!]?\\s*$`,
      (m, w) => (w.slice(0, m.index).trim() ? { kind: "dur", mins: durMins(m, 1) } : null),
    ],
];

const RULES: RuleEntry[] = RAW_RULES.map(([kind, src, fn]) => ({
  kind,
  re: new RegExp(src, "giu"),
  fn,
}));

function resolveClock(t: TimeToken, dayPod: ReturnType<typeof podOf>): [number, number] {
  const { h, m } = t;
  if (t.mer) return [(h % 12) + (t.mer === "pm" ? 12 : 0), m];
  if (h === 0 || h > 12 || t.lead0) return [h, m];
  switch (t.pod || dayPod) {
    case "pagi":
      return [h % 12, m];
    case "siang":
      return [h >= 10 ? h : h + 12, m];
    case "sore":
      return [h === 12 ? 12 : h + 12, m];
    case "malam":
      return [h === 12 ? 24 : h >= 6 ? h + 12 : h, m];
    default:
      return [h <= 5 ? h + 12 : h, m];
  }
}

function hhmm(h: number, m: number): string {
  return `${String(h % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const PC =
  "(?:(?:the|this|my)\\s+)?(?:pc|laptop|komputer|computer|kompi)(?:nya|\\s+(?:ini|saya|aku|ku))?";
const POWER_RULES: Array<[TodoPowerAction, RegExp]> = [
  [
    "shutdown",
    new RegExp(
      `^(?:(?:matikan|matiin|mematikan|shut\\s*-?\\s*down|turn\\s+off|power\\s+off|switch\\s+off)\\s+${PC}|shut\\s*-?\\s*down|${PC}\\s+(?:off|mati))$`,
      "iu",
    ),
  ],
  [
    "restart",
    new RegExp(`^(?:(?:restart|reboot|nyalakan\\s+ulang|mulai\\s+ulang)(?:\\s+${PC})?)$`, "iu"),
  ],
  [
    "sleep",
    new RegExp(`^(?:(?:sleep|tidurkan|suspend)\\s+${PC}|put\\s+${PC}\\s+to\\s+sleep|${PC}\\s+sleep)$`, "iu"),
  ],
];

export function detectTodoPower(text: string): TodoPowerAction | null {
  const w = (text || "").trim().replace(/[.!]+$/, "").replace(/\s+/g, " ");
  const hit = POWER_RULES.find(([, re]) => re.test(w));
  return hit ? hit[0] : null;
}

export function parseTodoNlp(text: string, now = Date.now()): TodoNlpResult | null {
  if (!text || !text.trim()) return null;
  let w = text;
  const found: Array<RuleMatch & { start: number; end: number }> = [];

  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.re.exec(w))) {
      const v = rule.fn(m, w);
      if (!v) {
        rule.re.lastIndex = m.index + 1;
        continue;
      }
      const start = m.index;
      const end = start + m[0].length;
      found.push({ ...v, start, end });
      const maskChar = rule.kind === "time" ? TIME_MASK : DATE_MASK;
      w = w.slice(0, start) + maskChar.repeat(end - start) + w.slice(end);
    }
  }

  if (!found.length || found.some((f) => f.kind === "bad")) return null;
  const reps = found.filter((f): f is Extract<RuleMatch, { kind: "rep" }> & { start: number; end: number } => f.kind === "rep");
  const dates = found.filter((f): f is Extract<RuleMatch, { kind: "date" }> & { start: number; end: number } => f.kind === "date");
  const times = found.filter((f): f is TimeToken & { start: number; end: number } => f.kind === "time");
  const durs = found.filter((f): f is Extract<RuleMatch, { kind: "dur" }> & { start: number; end: number } => f.kind === "dur");

  if (reps.length > 1 || dates.length > 1 || times.length > 1 || durs.length > 1) return null;
  if (durs.length && found.length > 1) return null;
  if (reps.length && dates.length) return null;

  let rest = "";
  let at = 0;
  for (const f of [...found].sort((a, b) => a.start - b.start)) {
    rest += `${text.slice(at, f.start)} `;
    at = f.end;
  }
  rest = (rest + text.slice(at))
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
    .replace(/[,;:]+(?=[.!?])/g, "")
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "")
    .trim();

  if (!rest) return null;
  const pw = detectTodoPower(rest) ?? undefined;
  const t = times[0];

  if (durs.length) {
    return {
      text: rest,
      due: now + durs[0].mins * MIN_MS,
      mins: durs[0].mins,
      ...(pw ? { power: pw } : {}),
    };
  }

  if (reps.length) {
    const r = reps[0];
    const hm = t ? resolveClock(t, r.pod) : POD_AT[r.pod ?? ""] ?? [9, 0];
    const rawDays =
      r.days[0] === null
        ? [new Date(now).getDay()]
        : (r.days.filter((x): x is number => x !== null));
    const days = [...rawDays].sort((a, b) => a - b);
    return {
      text: rest,
      repeat: { days, time: hhmm(hm[0], hm[1]) },
      ...(pw ? { power: pw } : {}),
    };
  }

  const d = dates[0];
  if (d) {
    const [h, m] = t ? resolveClock(t, d.pod) : POD_AT[d.pod ?? ""] ?? [9, 0];
    const due = d.at(now, h, m);
    if (!due || due.getTime() <= now) return null;
    return {
      text: rest,
      due: due.getTime(),
      ...(pw ? { power: pw } : {}),
    };
  }

  if (!t) return null;
  const [h, m] = resolveClock(t, null);
  const due = new Date(now);
  due.setHours(h, m, 0, 0);
  if (due.getTime() <= now) {
    if (t.today) return null;
    due.setDate(due.getDate() + 1);
  }
  return {
    text: rest,
    due: due.getTime(),
    ...(pw ? { power: pw } : {}),
  };
}

export function nextRepeatDue(rep: DemoTodoRepeat, after = Date.now()): number | undefined {
  const [h, m] = (rep.time || "08:00").split(":").map(Number);
  for (let i = 0; i <= 7; i++) {
    const d = new Date(after);
    d.setDate(d.getDate() + i);
    d.setHours(Number.isFinite(h) ? h : 8, Number.isFinite(m) ? m : 0, 0, 0);
    if (rep.days.includes(d.getDay()) && d.getTime() > after) {
      return d.getTime();
    }
  }
  return undefined;
}

const SHORT_WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MO = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatRepeatLabel(rep: DemoTodoRepeat): string {
  const days = [...rep.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const key = [...rep.days].sort((a, b) => a - b).join(",");
  if (days.length === 7) return `Every day ${rep.time}`;
  if (key === "1,2,3,4,5") return `Weekdays ${rep.time}`;
  if (key === "0,6") return `Weekends ${rep.time}`;
  return `${days.map((d) => SHORT_WD[d]).join(", ")} ${rep.time}`;
}

export function formatNlpLabel(
  r: TodoNlpResult,
  now = Date.now(),
  h24 = true,
): string {
  if (r.repeat) return formatRepeatLabel(r.repeat);
  if (r.mins) {
    const h = Math.floor(r.mins / 60);
    const m = r.mins % 60;
    if (r.mins < 60) return `in ${r.mins}m`;
    return m ? `in ${h}h ${m}m` : `in ${h}h`;
  }
  if (!r.due) return "";
  const fmtHm = (t: number) =>
    new Date(t).toLocaleTimeString([], {
      hour: h24 ? "2-digit" : "numeric",
      minute: "2-digit",
      hour12: !h24,
    });
  const d = new Date(r.due);
  const days = Math.round(
    (startOfDay(r.due).getTime() - startOfDay(now).getTime()) / DAY_MS,
  );
  if (days === 0) return `Today ${fmtHm(r.due)}`;
  if (days === 1) return `Tomorrow ${fmtHm(r.due)}`;
  const dayStr =
    days < 7
      ? SHORT_WD[d.getDay()]
      : `${d.getDate()} ${SHORT_MO[d.getMonth()]}${d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : ""}`;
  return `${dayStr} ${fmtHm(r.due)}`;
}
