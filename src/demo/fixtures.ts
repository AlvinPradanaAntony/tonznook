import type { LyricLine, LyricPiece } from "../features/music/lyrics";

export function dayAt(hour: number, minute = 0, dayOffset = 0): number {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

export function isoDay(dayOffset = 0): string {
  const d = new Date(dayAt(12, 0, dayOffset));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function makeSvgIcon(text: string, bg = "#316de7"): string {
  return (
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="23" fill="${bg}"/><text x="48" y="63" text-anchor="middle" font-family="Segoe UI,Arial" font-size="45" font-weight="600" fill="white">${text}</text></svg>`,
    )
  );
}

export interface DemoTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  app: string;
  duration: number;
  artwork: string;
  accent: string;
  accent2: string;
  lyrics: LyricLine[];
}

export interface DemoMediaState {
  active: boolean;
  playing: boolean;
  trackIndex: number;
  position: number;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  appVolume: number;
  appMuted: boolean;
}

export interface DemoCalendarEvent {
  id: string;
  title: string;
  start: number;
  end: number;
  color: string;
  location?: string;
  description?: string;
  allDay: boolean;
  source?: string;
  attendees?: string[];
  joinUrl?: string;
}

export interface DemoShelfItem {
  id: string;
  kind: "file" | "link";
  name: string;
  path?: string;
  url?: string;
  thumb?: string;
  size?: number;
  ext?: string;
  fromPhone?: boolean;
}

export interface DemoClipItem {
  id: string;
  kind: "text" | "link" | "image" | "color";
  text?: string;
  url?: string;
  image?: string;
  at: number;
  pinned?: boolean;
}

export interface DemoTodoStep {
  id: string;
  text: string;
  done: boolean;
}

export type TodoPowerAction = "shutdown" | "sleep" | "restart";

export interface DemoTodoRepeat {
  days: number[];
  time: string;
}

export interface DemoTodoItem {
  id: string;
  text: string;
  done: boolean;
  created: number;
  due?: number;
  doneAt?: number;
  deletedAt?: number;
  priority?: "normal" | "high";
  desc?: string;
  steps?: DemoTodoStep[];
  repeat?: DemoTodoRepeat;
  noteId?: string;
  lateMin?: number | null;
  power?: TodoPowerAction;
  powerSkip?: "missed" | "cancelled";
  repeated?: boolean;
  autoDone?: boolean;
}

export interface DemoNoteStudy {
  got: number;
  of: number;
  at: number;
  shuffle?: boolean;
}

export interface DemoNote {
  id: string;
  title: string;
  body: string;
  updated: number;
  study?: DemoNoteStudy;
}

export interface DemoBluetoothDevice {
  id: string;
  name: string;
  kind: "headphones" | "mouse" | "speaker" | "keyboard";
  connected: boolean;
  battery: number;
}

export interface DemoWifiNetwork {
  ssid: string;
  connected: boolean;
  secure: boolean;
  saved: boolean;
  bars: number;
  quality: number;
  band: string;
}

export interface DemoNotif {
  id: string;
  app: string;
  title: string;
  body: string;
  time: number;
  read: boolean;
  heldDnd?: boolean;
  bannerUntil?: number;
}

export interface DemoGithubPr {
  id: number;
  number: number;
  title: string;
  repo: string;
  author: string;
  url: string;
  updatedAt: number;
  draft: boolean;
  kind: "review" | "mine";
}

export interface DemoRadioStation {
  id: string;
  name: string;
  country: string;
  countrycode: string;
  tags: string;
  codec: string;
  bitrate: number;
}

export interface DemoBookmark {
  id: string;
  url: string;
  title: string;
  cat: string;
  created: number;
}

export interface DemoScript {
  id: string;
  name: string;
  body: string;
  updated: number;
}

export interface DemoChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  at: number;
}

export interface DemoThread {
  id: string;
  title: string;
  messages: DemoChatMessage[];
  updatedAt: number;
}

function fixtureLyric(timeMs: number, pieces: LyricPiece[]): LyricLine {
  return { id: timeMs, timeMs, text: pieces.map((piece) => piece.text).join(""), pieces };
}

export const DEMO_TRACKS: DemoTrack[] = [
  {
    id: "midnight-city",
    title: "Midnight City",
    artist: "M83",
    album: "Hurry Up, We're Dreaming",
    app: "Spotify",
    duration: 243,
    artwork: "/assets/album.svg",
    accent: "#eb9475",
    accent2: "#7d68c8",
    lyrics: [
      { id: 0, timeMs: 0, text: "Waiting in a car" },
      { id: 6000, timeMs: 6000, text: "Waiting for a ride in the dark" },
      { id: 12000, timeMs: 12000, text: "The night city grows" },
      { id: 18000, timeMs: 18000, text: "Look and see her eyes, they glow" },
      { id: 25000, timeMs: 25000, text: "Waiting in a car, waiting for the right time" },
      { id: 32000, timeMs: 32000, text: "Waiting in a car, waiting for the bright lights" },
      { id: 40000, timeMs: 40000, text: "The city is my church, it wraps me in its blinding twilight" },
      { id: 48000, timeMs: 48000, text: "Waiting in a car, fading into neon twilight" },
      { id: 56000, timeMs: 56000, text: "Waiting in a car" },
      { id: 62000, timeMs: 62000, text: "The night city grows, and the neon lights start to glow" },
      { id: 70000, timeMs: 70000, text: "Waiting for a ride in the dark" },
      { id: 78000, timeMs: 78000, text: "Look and see her eyes, they glow" },
      { id: 85000, timeMs: 85000, text: "The city is my church, it wraps me in its blinding twilight" },
      { id: 95000, timeMs: 95000, text: "Waiting in a car, waiting for the right time" },
      { id: 105000, timeMs: 105000, text: "Underneath the bridge, the stars ignite" },
    ],
  },
  {
    id: "new-beginning",
    title: "A New Beginning",
    artist: "Tonznook Studio",
    album: "Quiet Windows",
    app: "Apple Music",
    duration: 198,
    artwork: "/assets/album-alt.svg",
    accent: "#56c7b8",
    accent2: "#288fb4",
    lyrics: [
      { id: 0, timeMs: 0, text: "A little space for your day" },
      { id: 5000, timeMs: 5000, text: "Keep the things you love close by" },
      { id: 11000, timeMs: 11000, text: "Watch the quiet moments softly glow" },
      { id: 18000, timeMs: 18000, text: "There is time to breathe and take it slow" },
      { id: 26000, timeMs: 26000, text: "A little light, a little room to grow" },
      { id: 34000, timeMs: 34000, text: "Something wonderful is coming very soon" },
    ],
  },
  {
    id: "readings-demo",
    title: "Under the Same Sky",
    artist: "Tonznook Studio",
    album: "Readings Demo",
    app: "Browser Fixture",
    duration: 45,
    artwork: "/assets/album-alt.svg",
    accent: "#56c7b8",
    accent2: "#288fb4",
    lyrics: [
      fixtureLyric(0, [{ text: "你好", roman: "nǐ hǎo" }]),
      fixtureLyric(5000, [
        { text: "我们一起", roman: "wǒ men yì qǐ" },
        { text: " ", roman: "" },
        { text: "走过长长的街道，", roman: "zǒu guò cháng cháng de jiē dào" },
        { text: " ", roman: "" },
        { text: "看见远方的灯火", roman: "kàn jiàn yuǎn fāng de dēng huǒ" },
        { text: " ", roman: "" },
        { text: "慢慢照亮安静的夜空", roman: "màn màn zhào liàng ān jìng de yè kōng" },
      ]),
      fixtureLyric(12000, [{ text: "晚安", roman: "wǎn ān" }]),
      fixtureLyric(18000, [{ text: "ありがとう", roman: "arigatou" }]),
      fixtureLyric(24000, [{ text: "고마워", roman: "gomawo" }]),
    ],
  },
];

export const DROP_ACTIONS = [
  { id: "shelf", label: "Shelf", color: "#0a84ff" },
  { id: "share", label: "Share", color: "#64d2ff" },
  { id: "zip", label: "Compress", color: "#ffd60a" },
  { id: "unzip", label: "Extract", color: "#ffd60a" },
  { id: "convert", label: "Convert", color: "#bf5af2" },
  { id: "copy", label: "Copy to…", color: "#ff9f0a" },
  { id: "move", label: "Move to…", color: "#ff9f0a" },
  { id: "onedrive", label: "OneDrive", color: "#3b9cff" },
  { id: "openwith", label: "Open with", color: "#f5f5f7" },
  { id: "trash", label: "Recycle Bin", color: "#ff453a" },
] as const;

export const SNAP_LAYOUTS = [
  {
    id: "left-half",
    label: "Left Half",
    rects: [{ left: "4%", top: "6%", width: "44%", height: "88%" }],
  },
  {
    id: "right-half",
    label: "Right Half",
    rects: [{ left: "52%", top: "6%", width: "44%", height: "88%" }],
  },
  {
    id: "center-third",
    label: "Center Focus",
    rects: [{ left: "22%", top: "6%", width: "56%", height: "88%" }],
  },
  {
    id: "two-thirds",
    label: "2/3 + 1/3",
    rects: [
      { left: "4%", top: "6%", width: "60%", height: "88%" },
      { left: "67%", top: "6%", width: "29%", height: "88%" },
    ],
  },
  {
    id: "quad",
    label: "4-Grid",
    rects: [
      { left: "4%", top: "6%", width: "44%", height: "41%" },
      { left: "52%", top: "6%", width: "44%", height: "41%" },
      { left: "4%", top: "53%", width: "44%", height: "41%" },
      { left: "52%", top: "53%", width: "44%", height: "41%" },
    ],
  },
  {
    id: "maximize",
    label: "Maximize",
    rects: [{ left: "4%", top: "6%", width: "92%", height: "88%" }],
  },
] as const;

export function createInitialDemoState() {
  const now = Date.now();
  return {
    media: {
      active: true,
      playing: true,
      trackIndex: 0,
      position: 61,
      shuffle: false,
      repeat: "off",
      appVolume: 68,
      appMuted: false,
    } as DemoMediaState,
    volume: { level: 42, muted: false, device: "Speakers" },
    outputs: [
      { id: "speakers", name: "Speakers (Realtek)", active: true },
      { id: "airpods", name: "AirPods Pro", active: false },
      { id: "hdmi", name: "Studio Display Audio", active: false },
    ],
    inputs: [
      { id: "mic-array", name: "Studio Array Mic", active: true },
      { id: "airpods-mic", name: "AirPods Hands-Free", active: false },
    ],
    brightness: { level: 76 },
    mic: { muted: false },
    touchpad: { enabled: true },
    darkTheme: true,
    keepAwake: false,
    lockKeys: { caps: false, num: true, scroll: false },
    inputLang: { code: "ENG", name: "English (United States)", count: 2 },
    power: { hasBattery: true, level: 84, pluggedIn: true, charging: true, saver: false },
    radios: { wifi: true, bluetooth: true, airplane: false },
      bluetooth: [
      { id: "buds", name: "AirPods Pro", kind: "headphones", connected: true, battery: 82 },
      { id: "mouse", name: "MX Master 3", kind: "mouse", connected: true, battery: 64 },
      { id: "speaker", name: "JBL Flip 6", kind: "speaker", connected: false, battery: 57 },
      { id: "keyb", name: "Keychron K2", kind: "keyboard", connected: true, battery: 91 },
    ] as DemoBluetoothDevice[],
    wifiNetworks: [
      { ssid: "Studio 5G", connected: true, secure: true, saved: true, bars: 4, quality: 94, band: "5 GHz" },
      { ssid: "Guest", connected: false, secure: true, saved: false, bars: 3, quality: 77, band: "2.4 GHz" },
      { ssid: "Coffee Corner", connected: false, secure: false, saved: false, bars: 2, quality: 60, band: "2.4 GHz" },
      { ssid: "Tonznook Lab", connected: false, secure: true, saved: true, bars: 4, quality: 88, band: "5 GHz" },
    ] as DemoWifiNetwork[],
    speedtest: {
      ping: 12,
      down: 142.8,
      up: 48.6,
      colo: "SIN",
      updatedAt: now - 1800_000,
    },
    stats: {
      cpu: 24,
      cpuHistory: [18, 22, 27, 21, 25, 29, 24, 22, 26, 24],
      cores: 8,
      cpuName: "Ryzen 7 Mobile",
      memPct: 43,
      memUsedGb: 6.8,
      memTotalGb: 16,
      memHistory: [41, 41, 42, 42, 43, 44, 43, 42, 43, 43],
      rxMbps: 9.6,
      txMbps: 1.3,
      netHistory: [4.2, 6.8, 12.1, 8.4, 5.2, 11.0, 9.6, 7.3, 8.9, 9.6],
      netUploadHistory: [0.8, 1.1, 1.4, 2.2, 1.9, 1.6, 2.8, 2.2, 1.7, 1.3],
      diskPct: 53,
      diskFreeGb: 240,
      diskTotalGb: 512,
      diskHistory: [53, 53, 53, 53, 53, 53, 53, 53, 53, 53],
      tempC: 52,
      tempHistory: [49, 50, 51, 52, 52, 51, 52, 53, 52, 52],
      fps: 75,
      wifiSsid: "Studio 5G",
      wifiQuality: 94,
    },
    weather: {
      updatedAt: now,
      location: { name: "Bandung", country: "Indonesia" },
      current: {
        temp: 24,
        feels: 25,
        code: 2,
        day: true,
        humidity: 71,
        wind: 9,
        pressure: 1014,
        uv: 4,
      },
      hourly: Array.from({ length: 12 }, (_, i) => ({
        time: now + i * 3600_000,
        temp: Math.round(24 + Math.sin(i / 2) * 3),
        code: i > 4 ? 3 : 2,
        day: i < 8,
        pop: i > 3 ? 35 : 10,
      })),
      daily: Array.from({ length: 7 }, (_, i) => ({
        date: isoDay(i),
        min: 19 + (i % 3),
        max: 27 + (i % 2),
        code: [2, 1, 3, 61, 2, 1, 0][i],
        sunrise: dayAt(5, 25, i),
        sunset: dayAt(17, 50, i),
      })),
    },
    health: {
      today: { breaks: 3, water: 5, mindful: 4 },
      goals: { breaks: 8, water: 8, mindful: 10 },
      lastBreakAt: now - 24 * 60_000,
      streak: 7,
    },
    events: [
      {
        id: "design-review",
        title: "Design review",
        start: dayAt(11, 0),
        end: dayAt(12, 0),
        color: "#0a84ff",
        location: "Studio",
        description: "Review the notch, parametric Bézier motion and 3D Buddy.",
        allDay: false,
        source: "Personal",
        attendees: ["Alex", "Maya", "Rafi"],
        joinUrl: "https://meet.example.com/tonznook",
      },
      {
        id: "focus-session",
        title: "Build something good",
        start: dayAt(14, 0),
        end: dayAt(15, 30),
        color: "#bf5af2",
        location: "Desk",
        allDay: false,
        source: "Work",
      },
      {
        id: "tomorrow",
        title: "Weekly planning",
        start: dayAt(10, 0, 1),
        end: dayAt(11, 0, 1),
        color: "#30d158",
        allDay: false,
        source: "Personal",
      },
    ] as DemoCalendarEvent[],
    prayer: {
      place: "Bandung",
      source: "Kemenag RI",
      names: {
        fajr: "Subuh",
        sunrise: "Terbit",
        dhuhr: "Dzuhur",
        asr: "Ashar",
        maghrib: "Maghrib",
        isha: "Isya",
      },
    },
    shelf: [
      {
        id: "file-1",
        kind: "file",
        name: "Design notes.pdf",
        path: "Demo/Design notes.pdf",
        size: 245_760,
        ext: "pdf",
      },
      {
        id: "file-2",
        kind: "file",
        name: "Moodboard.png",
        path: "Demo/Moodboard.png",
        thumb: "/assets/album.svg",
        size: 1_048_576,
        ext: "png",
      },
      {
        id: "link-1",
        kind: "link",
        name: "Tonznook Repo",
        url: "https://github.com",
      },
    ] as DemoShelfItem[],
    clips: [
      {
        id: "clip-1",
        kind: "text",
        text: "Small details make a big difference.",
        at: now - 60_000,
        pinned: true,
      },
      {
        id: "clip-2",
        kind: "link",
        text: "https://tauri.app/v2/",
        url: "https://tauri.app/v2/",
        at: now - 120_000,
      },
      {
        id: "clip-3",
        kind: "color",
        text: "#0a84ff",
        at: now - 220_000,
      },
      {
        id: "clip-4",
        kind: "image",
        image: "/assets/album.svg",
        at: now - 300_000,
      },
    ] as DemoClipItem[],
    phoneShare: {
      on: false,
      folder: "Demo/Phone",
      url: "http://192.168.1.24:9410/share",
    },
    todo: [
      {
        id: "t1",
        text: "Review the new notch animation",
        done: false,
        created: now - 3600_000,
        due: dayAt(15, 0),
        priority: "high",
        desc: "Verify anchored, floating, and line morphs at 120fps.",
        steps: [
          { id: "s1", text: "Test anchored → floating delay", done: true },
          { id: "s2", text: "Check dark-ink look contrast", done: false },
        ],
      },
      {
        id: "t2",
        text: "Take a little break",
        done: false,
        created: now - 1800_000,
        repeat: { days: [1, 2, 3, 4, 5], time: "16:00" },
        due: dayAt(16, 0),
        priority: "normal",
      },
      {
        id: "t3",
        text: "Set up my workspace",
        done: true,
        created: now - 7200_000,
        doneAt: now - 3600_000,
      },
    ] as DemoTodoItem[],
    notes: [
      {
        id: "note-1",
        title: "A few ideas",
        body: "Make room for the things that matter.\n\n• A calm workspace\n• Thoughtful details\n• A little 3D companion",
        updated: now - 120_000,
      },
      {
        id: "note-2",
        title: "Shortcut notes",
        body: "Ctrl+Alt+Space :: Toggle Tonznook\nEsc :: Dismiss active island\nArrowLeft / ArrowRight :: Cycle tabs when opened via keyboard",
        updated: now - 3600_000,
      },
    ] as DemoNote[],
    pomo: {
      sessionId: null as string | null,
      sessionState: "idle" as "idle" | "active" | "waiting",
      running: false,
      phase: "work" as "work" | "short" | "long",
      remaining: 25 * 60_000,
      total: 25 * 60_000,
      endsAt: null as number | null,
      cycle: 2,
      cycles: 4,
      sessionsToday: 2,
      focusTodayMs: 45 * 60_000,
    },
    timer: {
      sessionId: null as string | null,
      active: false,
      running: false,
      total: 5 * 60_000,
      left: 5 * 60_000,
      endsAt: null as number | null,
      last: 5 * 60_000,
    },
    stopwatch: {
      sessionId: null as string | null,
      running: false,
      elapsed: 0,
      startedAt: null as number | null,
      laps: [] as number[],
    },
    notifs: [
      {
        id: "n1",
        app: "Calendar",
        title: "Design review",
        body: "Starts in 10 minutes · Studio",
        time: now - 60_000,
        read: false,
      },
      {
        id: "n2",
        app: "Messages",
        title: "Maya",
        body: "The new Bézier morph looks super smooth!",
        time: now - 600_000,
        read: true,
      },
    ] as DemoNotif[],
    dnd: false,
    quietPopups: false,
    github: [
      {
        id: 1,
        number: 42,
        title: "Polish parametric SVG notch transitions",
        repo: "tonzdev/tonznook",
        author: "Alex",
        url: "https://github.com",
        updatedAt: now - 3600_000,
        draft: false,
        kind: "review",
      },
      {
        id: 2,
        number: 38,
        title: "Add world clock meeting planner strips",
        repo: "tonzdev/tonznook",
        author: "Maya",
        url: "https://github.com",
        updatedAt: now - 7200_000,
        draft: false,
        kind: "mine",
      },
      {
        id: 3,
        number: 35,
        title: "WIP: Three.js owl buddy idle sway",
        repo: "tonzdev/tonznook",
        author: "Rafi",
        url: "https://github.com",
        updatedAt: now - 14400_000,
        draft: true,
        kind: "review",
      },
    ] as DemoGithubPr[],
    radio: {
      playing: false,
      volume: 65,
      favs: ["jazz"],
      country: "ALL",
      stationId: "jazz" as string | null,
    },
    stations: [
      {
        id: "jazz",
        name: "Evening Jazz",
        country: "Indonesia",
        countrycode: "ID",
        tags: "jazz, chill",
        codec: "MP3",
        bitrate: 128,
      },
      {
        id: "focus",
        name: "Focus FM",
        country: "United Kingdom",
        countrycode: "GB",
        tags: "ambient, focus",
        codec: "AAC",
        bitrate: 192,
      },
      {
        id: "indie",
        name: "Indie Waves",
        country: "United States",
        countrycode: "US",
        tags: "indie, alternative",
        codec: "MP3",
        bitrate: 192,
      },
      {
        id: "tokyo",
        name: "Shibuya Lo-Fi",
        country: "Japan",
        countrycode: "JP",
        tags: "lofi, beats",
        codec: "AAC",
        bitrate: 160,
      },
    ] as DemoRadioStation[],
    launchers: [
      { name: "Browser", icon: makeSvgIcon("B", "#316de7") },
      { name: "Files", icon: makeSvgIcon("F", "#dfaa35") },
      { name: "Code", icon: makeSvgIcon("⌘", "#188fca") },
      { name: "Notes", icon: makeSvgIcon("N", "#30d158") },
      { name: "Music", icon: makeSvgIcon("♫", "#f54269") },
      { name: "Terminal", icon: makeSvgIcon(">_", "#2c2c2e") },
    ],
    bookmarks: {
      cats: ["Design", "Docs", "Reading"],
      items: [
        {
          id: "b1",
          url: "https://tauri.app/v2/",
          title: "Tauri v2 Docs",
          cat: "Docs",
          created: now - 86400_000,
        },
        {
          id: "b2",
          url: "https://motion.dev",
          title: "Motion for React",
          cat: "Design",
          created: now - 43200_000,
        },
        {
          id: "b3",
          url: "https://tailwindcss.com",
          title: "Tailwind CSS v4",
          cat: "Docs",
          created: now - 20000_000,
        },
      ] as DemoBookmark[],
    },
    teleprompter: {
      activeId: "script-1",
      stripOpen: false,
      stripPlaying: false,
      speedWpm: 145,
      fontSize: 22,
      countdownSec: 3,
      scripts: [
        {
          id: "script-1",
          name: "Tonznook Intro",
          body: "Hello, and welcome.\n\n[pause]\n\nThis is Tonznook, a quiet island at the top of your screen for music, focus, and daily tools.\n\nLet's take a look around.",
          updated: now - 300_000,
        },
        {
          id: "script-2",
          name: "Demo Walkthrough",
          body: "First, notice how the notch morphs smoothly from anchored to floating or minimal line.\n\n[smile]\n\nEvery module stays responsive with zero background CPU waste.",
          updated: now - 3600_000,
        },
      ] as DemoScript[],
    },
    screentime: {
      totalSecs: 13_620,
      switches: 42,
      streak: 7,
      categories: [
        { name: "Development", secs: 7200, color: "#0a84ff" },
        { name: "Browsing", secs: 4200, color: "#bf5af2" },
        { name: "Creativity", secs: 2220, color: "#ff9f0a" },
      ],
      apps: [
        { name: "VS Code", secs: 7200, color: "#0a84ff", category: "Development" },
        { name: "Browser", secs: 4200, color: "#bf5af2", category: "Browsing" },
        { name: "Tonznook", secs: 2220, color: "#ff9f0a", category: "Creativity" },
      ],
      hours: Array.from({ length: 24 }, (_, i) =>
        i > 7 && i < 19 ? 540 + (i % 4) * 520 : 0,
      ),
    },
    aiUsage: {
      claude: {
        plan: "Pro",
        updatedAt: now - 120_000,
        rows: [
          { kind: "session" as const, hours: 5, pct: 37, resetsAt: now + 2.5 * 3600_000 },
          { kind: "weekly" as const, hours: 168, pct: 52, resetsAt: now + 4 * 86400_000 },
        ],
      },
      codex: {
        plan: "Plus",
        updatedAt: now - 180_000,
        rows: [
          { kind: "session" as const, hours: 5, pct: 24, resetsAt: now + 3.1 * 3600_000 },
          { kind: "weekly" as const, hours: 168, pct: 31, resetsAt: now + 5 * 86400_000 },
        ],
      },
    },
    chats: {
      activeThreadId: "thread-1",
      pending: false,
      threads: [
        {
          id: "thread-1",
          title: "Daily briefing",
          updatedAt: now - 600_000,
          messages: [] as DemoChatMessage[],
        },
      ] as DemoThread[],
    },
  };
}

export type DemoState = ReturnType<typeof createInitialDemoState>;
