import {
  Activity,
  AlignLeft,
  ArrowDown,
  ArrowUp,
  BarChart2,
  Bell,
  BellOff,
  Bluetooth,
  Bookmark,
  Calendar,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  Clock,
  Cloud,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  CloudSunRain,
  Coffee,
  Computer,
  Copy,
  Cpu,
  Droplet,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  Flag,
  Flame,
  FolderOpen,
  Gauge,
  Globe,
  HardDrive,
  Headphones,
  Heart,
  HeartPulse,
  Hourglass,
  Inbox,
  Keyboard,
  Landmark,
  Languages,
  Laptop,
  LayoutGrid,
  Lightbulb,
  Link,
  ListChecks,
  Lock,
  LogOut,
  MapPin,
  Maximize2,
  MemoryStick,
  Mic,
  MicOff,
  Minus,
  Monitor,
  Moon,
  Mouse,
  Music,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Pipette,
  Plane,
  Play,
  Plug,
  Plus,
  Power,
  Quote,
  Radar,
  Radio,
  Repeat,
  RotateCcw,
  RotateCw,
  Scale,
  ScrollText,
  Search,
  Send,
  Settings,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Star,
  StickyNote,
  Sun,
  Thermometer,
  Timer,
  Trash2,
  TrendingUp,
  Video,
  Volume1,
  Volume2,
  VolumeX,
  Watch,
  Wifi,
  WifiOff,
  Wind,
  Wrench,
  X,
  Zap,
  type LucideProps,
} from "lucide-react";
import type { ComponentType } from "react";
import type { ModuleId } from "../settings/store";

export type IconComponent = ComponentType<LucideProps>;

export function Github({
  className = "size-4",
  strokeWidth = 2,
  size,
  ...props
}: LucideProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65S8.93 17.38 9 18v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  );
}

export const MODULE_ICON_MAP: Record<ModuleId, IconComponent> = {
  home: Music,
  dashboard: LayoutGrid,
  control: SlidersHorizontal,
  calendar: CalendarDays,
  prayer: Landmark,
  shelf: Inbox,
  todo: ListChecks,
  notes: StickyNote,
  pomodoro: Timer,
  weather: CloudSun,
  health: HeartPulse,
  screentime: Hourglass,
  dayprogress: Clock,
  bluetooth: Bluetooth,
  stats: Gauge,
  translate: Languages,
  chat: Sparkles,
  github: Github,
  radio: Radio,
  bookmarks: Bookmark,
  aiusage: Cpu,
  worldclock: Globe,
  teleprompter: ScrollText,
};

export function ModuleIcon({
  id,
  className = "size-3.5",
}: {
  id: ModuleId;
  className?: string;
}) {
  const Icon = MODULE_ICON_MAP[id] ?? LayoutGrid;
  return <Icon className={className} strokeWidth={2} />;
}

export function WeatherIcon({
  code,
  day = true,
  className = "size-4",
}: {
  code: number;
  day?: boolean;
  className?: string;
}) {
  if (code === 0) {
    return day ? (
      <Sun className={className} />
    ) : (
      <Moon className={className} />
    );
  }
  if (code === 1 || code === 2) {
    return day ? (
      <CloudSun className={className} />
    ) : (
      <CloudMoon className={className} />
    );
  }
  if (code === 3 || code === 45 || code === 48) {
    return <Cloud className={className} />;
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return code >= 61 ? (
      <CloudRain className={className} />
    ) : (
      <CloudSunRain className={className} />
    );
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return <CloudSnow className={className} />;
  }
  if (code >= 95) {
    return <CloudLightning className={className} />;
  }
  return <Cloud className={className} />;
}

/**
 * Duotone filled weather badge matching the Bento Overview reference card
 * (filled sun/moon disc with crisp rays and a foreground cloud silhouette).
 */
export function BentoWeatherHeroIcon({
  code,
  day = true,
  className = "size-7",
}: {
  code: number;
  day?: boolean;
  className?: string;
}) {
  const isClear = code === 0;
  const isRain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82);
  const isStorm = code >= 95;

  if (isClear) {
    return (
      <svg
        viewBox="0 0 28 28"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        {day ? (
          <>
            <circle cx="14" cy="14" r="6" fill="currentColor" />
            <g stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
              <line x1="14" y1="3" x2="14" y2="5.2" />
              <line x1="14" y1="22.8" x2="14" y2="25" />
              <line x1="3" y1="14" x2="5.2" y2="14" />
              <line x1="22.8" y1="14" x2="25" y2="14" />
              <line x1="6.2" y1="6.2" x2="7.8" y2="7.8" />
              <line x1="20.2" y1="20.2" x2="21.8" y2="21.8" />
              <line x1="21.8" y1="6.2" x2="20.2" y2="7.8" />
              <line x1="7.8" y1="20.2" x2="6.2" y2="21.8" />
            </g>
          </>
        ) : (
          <path
            d="M20.5 17.6A7.8 7.8 0 0 1 10.4 7.5a7.9 7.9 0 1 0 10.1 10.1Z"
            fill="currentColor"
          />
        )}
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Sun rays & filled disc tucked behind the cloud */}
      <g
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        opacity={0.92}
      >
        <line x1="15" y1="3" x2="15" y2="5.2" />
        <line x1="22.8" y1="6.2" x2="21.1" y2="7.9" />
        <line x1="25.5" y1="14" x2="23.2" y2="14" />
        <line x1="22.8" y1="21.2" x2="21.1" y2="19.5" />
        <line x1="7.4" y1="6.2" x2="9.1" y2="7.9" />
      </g>
      <circle cx="15.2" cy="13.8" r="5.3" fill="currentColor" opacity={0.95} />

      {/* Foreground cloud with dark cutout outline so it separates cleanly from the sun */}
      <path
        d="M6.8 21.5h8.6a3.7 3.7 0 0 0 .5-7.36A5.1 5.1 0 0 0 6.2 13a3.9 3.9 0 0 0 .6 8.5Z"
        fill="currentColor"
        stroke="var(--notch-bg, #0d1117)"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />

      {isRain && (
        <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <line x1="8.5" y1="23.5" x2="7.6" y2="25.8" />
          <line x1="12.8" y1="23.5" x2="11.9" y2="25.8" />
        </g>
      )}
      {isStorm && (
        <path
          d="M12.5 22.2 10.4 25h2.1l-.8 2.3 3.1-3.2h-2l.7-1.9Z"
          fill="currentColor"
        />
      )}
    </svg>
  );
}

export function weatherLabel(code: number): string {
  const labels: Record<number, string> = {
    0: "Clear",
    1: "Mostly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Rime fog",
    51: "Light drizzle",
    53: "Drizzle",
    55: "Heavy drizzle",
    61: "Light rain",
    63: "Rain",
    65: "Heavy rain",
    71: "Light snow",
    73: "Snow",
    80: "Rain showers",
    95: "Thunderstorm",
  };
  return labels[code] ?? "Cloudy";
}

export function VolumeIcon({
  level,
  muted,
  className = "size-3.5",
}: {
  level: number;
  muted?: boolean;
  className?: string;
}) {
  if (muted || level <= 0) return <VolumeX className={className} />;
  if (level < 50) return <Volume1 className={className} />;
  return <Volume2 className={className} />;
}

export function DeviceIcon({
  kind,
  className = "size-4",
}: {
  kind: string;
  className?: string;
}) {
  switch (kind) {
    case "headphones":
    case "audio":
      return <Headphones className={className} />;
    case "speaker":
      return <Volume2 className={className} />;
    case "mouse":
      return <Mouse className={className} />;
    case "keyboard":
      return <Keyboard className={className} />;
    case "phone":
      return <Smartphone className={className} />;
    case "watch":
      return <Watch className={className} />;
    case "computer":
      return <Laptop className={className} />;
    default:
      return <Bluetooth className={className} />;
  }
}

export {
  Activity,
  AlignLeft,
  ArrowDown,
  ArrowUp,
  BarChart2,
  Bell,
  BellOff,
  Bluetooth,
  Bookmark,
  Calendar,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  Clock,
  Cloud,
  CloudSun,
  Coffee,
  Computer,
  Copy,
  Cpu,
  Droplet,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  Flag,
  Flame,
  FolderOpen,
  Gauge,
  Globe,
  HardDrive,
  Headphones,
  Heart,
  HeartPulse,
  Hourglass,
  Inbox,
  Keyboard,
  Landmark,
  Languages,
  Laptop,
  LayoutGrid,
  Lightbulb,
  Link,
  ListChecks,
  Lock,
  LogOut,
  MapPin,
  Maximize2,
  MemoryStick,
  Mic,
  MicOff,
  Minus,
  Monitor,
  Moon,
  Mouse,
  Music,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Pipette,
  Plane,
  Play,
  Plug,
  Plus,
  Power,
  Quote,
  Radar,
  Radio,
  Repeat,
  RotateCcw,
  RotateCw,
  Scale,
  ScrollText,
  Search,
  Send,
  Settings,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Star,
  StickyNote,
  Sun,
  Thermometer,
  Timer,
  Trash2,
  TrendingUp,
  Video,
  Volume1,
  Volume2,
  VolumeX,
  Watch,
  Wifi,
  WifiOff,
  Wind,
  Wrench,
  X,
  Zap,
};
