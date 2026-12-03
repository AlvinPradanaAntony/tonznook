import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  Ref,
} from "react";

const CARD_PADDING = {
  sm: "p-2.5",
  md: "px-3 py-2.5",
} as const;

const CARD_RADIUS = {
  panel: "rounded-notch-panel",
  card: "rounded-notch-card",
} as const;

/** Surface container card with optional interactive hover state. */
export function Card({
  className = "",
  children,
  onClick,
  title,
  padding = "md",
  radius = "card",
}: {
  className?: string;
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  padding?: keyof typeof CARD_PADDING;
  radius?: keyof typeof CARD_RADIUS;
}) {
  return (
    <div
      onClick={onClick}
      title={title}
      className={`${CARD_RADIUS[radius]} bg-notch-card ${CARD_PADDING[padding]} min-w-0 relative overflow-hidden ${onClick ? "cursor-pointer hover:bg-notch-fg/10 transition-colors" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

/** Uppercase section eyebrow / card header label. */
export function CardTitle({
  icon,
  children,
  weight = "semibold",
  className = "",
}: {
  icon?: ReactNode;
  children: ReactNode;
  weight?: "semibold" | "bold";
  className?: string;
}) {
  return (
    <div
      className={`text-notch-caption ${weight === "bold" ? "font-bold" : "font-semibold"} uppercase tracking-[0.04em] text-notch-dim flex items-center gap-1.5 ${className}`}
    >
      {icon}
      <span className="truncate">{children}</span>
    </div>
  );
}

const PILL_BTN_SIZES = {
  sm: "h-[24px] px-2 text-notch-xs gap-1",
  md: "h-8 px-2.5 text-notch-sm gap-1.5",
  lg: "h-[30px] px-3.5 text-notch-sm gap-1.5",
} as const;

const PILL_BTN_SHAPES = {
  pill: "rounded-full",
  control: "rounded-notch-control",
} as const;

export function PillButton({
  variant = "default",
  size = "md",
  shape = "pill",
  active = false,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "danger" | "ghost";
  size?: keyof typeof PILL_BTN_SIZES;
  shape?: keyof typeof PILL_BTN_SHAPES;
  active?: boolean;
}) {
  const variantCls =
    variant === "primary"
      ? "bg-notch-blue text-white hover:brightness-110"
      : variant === "danger"
        ? "bg-notch-red/15 text-notch-red hover:bg-notch-red/25"
        : variant === "ghost"
          ? "bg-transparent text-notch-dim hover:bg-notch-faint hover:text-notch-text"
          : active
            ? "bg-notch-fg/18 text-notch-text"
            : "bg-notch-faint text-notch-text hover:bg-notch-fg/15";

  return (
    <button
      type="button"
      {...rest}
      className={`${PILL_BTN_SIZES[size]} ${PILL_BTN_SHAPES[shape]} font-semibold inline-flex items-center whitespace-nowrap transition active:scale-95 disabled:opacity-40 disabled:pointer-events-none ${variantCls} ${className}`}
    >
      {children}
    </button>
  );
}

export function RoundButton({
  size = "md",
  active = false,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  size?: "sm" | "md" | "lg";
  active?: boolean;
}) {
  const sizeCls =
    size === "lg"
      ? "size-10 text-base"
      : size === "sm"
        ? "size-6 text-notch-xs"
        : "size-[30px] text-notch-base";
  const bgCls = active
    ? "bg-notch-blue text-white"
    : "bg-notch-faint text-notch-text hover:bg-notch-fg/15";

  return (
    <button
      type="button"
      {...rest}
      className={`${sizeCls} rounded-full grid place-items-center flex-none transition active:scale-90 disabled:opacity-35 disabled:pointer-events-none ${bgCls} ${className}`}
    >
      {children}
    </button>
  );
}

const ICON_BTN_SIZES = {
  xs: "size-[20px] rounded-notch-control",
  chip: "size-[22px] rounded-notch-control",
  sm: "size-6 rounded-notch-control",
  md: "size-8 rounded-notch-input",
} as const;

const ICON_BTN_TONES = {
  ghost: "text-notch-dim hover:bg-notch-faint hover:text-notch-text",
  faint: "bg-notch-faint text-notch-text hover:bg-notch-fg/15",
  active: "bg-notch-blue/20 text-notch-blue",
  danger: "text-notch-dim hover:bg-notch-red/15 hover:text-notch-red",
} as const;

/** Square icon action button with standardized size and adaptive tone variants. */
export function IconButton({
  size = "md",
  tone = "ghost",
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  size?: keyof typeof ICON_BTN_SIZES;
  tone?: keyof typeof ICON_BTN_TONES;
}) {
  return (
    <button
      type="button"
      {...rest}
      className={`${ICON_BTN_SIZES[size]} ${ICON_BTN_TONES[tone]} grid place-items-center flex-none notch-focus-ring transition-colors disabled:opacity-30 disabled:pointer-events-none ${className}`}
    >
      {children}
    </button>
  );
}

const BADGE_TONES = {
  neutral: "bg-notch-fg/10 text-notch-text",
  accent: "bg-notch-accent text-notch-bg",
  blue: "bg-notch-blue/15 text-notch-blue",
  red: "bg-notch-red text-white",
  orange: "bg-notch-orange/15 text-notch-orange",
  green: "bg-notch-green/15 text-notch-green",
} as const;

/** Compact counter or status pill badge. */
export function Badge({
  variant = "pill",
  tone = "neutral",
  className = "",
  children,
}: {
  variant?: "counter" | "pill";
  tone?: keyof typeof BADGE_TONES;
  className?: string;
  children: ReactNode;
}) {
  const variantCls =
    variant === "counter"
      ? "min-w-4 h-4 px-1 rounded-full text-[8.5px] font-extrabold leading-4 text-center tabular-nums"
      : "px-1.5 py-0.5 rounded-notch-micro text-notch-micro font-semibold inline-flex items-center gap-1 whitespace-nowrap";

  return (
    <span className={`${variantCls} ${BADGE_TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = "",
}: {
  options: ReadonlyArray<{ id: T; label: ReactNode; title?: string }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role={ariaLabel ? "group" : undefined}
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-0.5 rounded-notch-input bg-notch-faint p-0.5 ${className}`}
    >
      {options.map((opt) => {
        const on = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            title={opt.title}
            onClick={() => onChange(opt.id)}
            className={`px-2.5 py-1 rounded-notch-control text-notch-xs font-semibold transition-colors whitespace-nowrap ${
              on
                ? "bg-notch-fg/15 text-notch-text"
                : "text-notch-dim hover:text-notch-text"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-2 text-left group"
    >
      {(label || hint) && (
        <span className="min-w-0 flex-1">
          {label && (
            <span className="block text-notch-sm font-medium text-notch-text truncate">
              {label}
            </span>
          )}
          {hint && (
            <span className="block text-notch-2xs text-notch-dim truncate">
              {hint}
            </span>
          )}
        </span>
      )}
      <span
        className={`relative inline-flex h-[20px] w-[36px] flex-none items-center rounded-full transition-colors duration-200 ${
          checked ? "bg-notch-green" : "bg-notch-fg/18"
        }`}
      >
        <span
          className={`inline-block size-4 rounded-full bg-white shadow-notch-thumb transition-transform duration-200 ease-bounce ${
            checked ? "translate-x-[18px]" : "translate-x-[2px]"
          }`}
        />
      </span>
    </button>
  );
}

const FIELD_SIZES = {
  xs: "h-[24px] px-1.5 rounded-notch-control text-notch-xs",
  sm: "h-8 px-2 rounded-notch-control text-notch-xs",
  md: "rounded-notch-input px-2.5 py-1.5 text-notch-base",
  lg: "h-[30px] px-2.5 rounded-notch-input text-notch-base",
} as const;

export function Field({
  uiSize = "md",
  className = "",
  ref,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  uiSize?: keyof typeof FIELD_SIZES;
  ref?: Ref<HTMLInputElement>;
}) {
  return (
    <input
      ref={ref}
      {...rest}
      className={`bidi-plain bg-notch-faint border border-transparent focus:border-notch-blue/80 focus:bg-notch-fg/10 text-notch-text placeholder:text-notch-dim outline-none transition-colors ${FIELD_SIZES[uiSize]} ${className}`}
    />
  );
}

export function BarTrack({
  percent,
  color = "var(--notch-blue)",
  size = "default",
  heightClass,
  className = "",
}: {
  percent: number;
  color?: string;
  size?: "thin" | "default";
  heightClass?: string;
  className?: string;
}) {
  const safePct = Math.max(0, Math.min(100, percent));
  const trackH = heightClass ?? (size === "thin" ? "h-[3px]" : "h-[5px]");
  return (
    <div
      className={`${trackH} rounded-full bg-notch-fg/10 overflow-hidden ${className}`}
    >
      <div
        className="h-full rounded-full transition-[width] duration-300"
        style={{ width: `${safePct}%`, backgroundColor: color }}
      />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  subtitle,
  action,
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-1.5 text-center px-4 text-notch-dim">
      <div className="text-notch-dim opacity-70">{icon}</div>
      <div className="text-notch-base font-semibold text-notch-text">
        {title}
      </div>
      {subtitle && <div className="text-notch-xs max-w-[280px]">{subtitle}</div>}
      {action && <div className="mt-1.5">{action}</div>}
    </div>
  );
}

export function ScrollArea({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`overflow-y-auto thin-scrollbar ${className}`}>
      {children}
    </div>
  );
}
