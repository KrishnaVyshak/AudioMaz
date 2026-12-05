import {
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ElementType,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { cn } from "@/lib/utils";
import { Spinner } from "./spinner";

const base =
  "relative isolate inline-flex shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full font-medium whitespace-nowrap " +
  "transition-[color,background-color,border-color,box-shadow,filter] duration-300 ease-glide select-none outline-none " +
  "active:shadow-press active:brightness-[0.96] active:duration-75 " +
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
  "disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45 " +
  "[&_svg]:pointer-events-none [&_svg]:shrink-0";

const sizes = {
  sm: "h-8 gap-1.5 px-3.5 text-xs [&_svg]:size-3.5",
  md: "h-10 gap-2 px-5 text-sm [&_svg]:size-4",
  lg: "h-12 gap-2.5 px-6 text-[0.9375rem] [&_svg]:size-[1.125rem]",
  icon: "size-10 [&_svg]:size-4",
  "icon-sm": "size-8 [&_svg]:size-3.5",
};

const variants = {
  primary: "bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover",
  accent:
    "bg-highlight text-highlight-foreground shadow-xs hover:shadow-glow hover:brightness-[1.03]",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
  outline:
    "border border-input bg-card text-foreground shadow-xs hover:border-foreground/30 hover:bg-muted",
  ghost: "text-foreground hover:bg-muted",
  danger: "bg-danger text-danger-foreground shadow-xs hover:bg-danger-hover",
  link: "h-auto overflow-visible rounded-none px-0 text-link underline-offset-4 hover:underline active:shadow-none active:brightness-100",
};

const RIPPLE_MS = 700;

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

type Ripple = { id: number; x: number; y: number; size: number };

function useLoopRipple(enabled: boolean) {
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const nextId = useRef(0);

  const spawn = (el: HTMLElement, x?: number, y?: number) => {
    if (!enabled || prefersReducedMotion()) return;
    const rect = el.getBoundingClientRect();
    const size = Math.hypot(rect.width, rect.height) * 1.6;
    const id = nextId.current++;
    setRipples((rs) => [...rs, { id, x: x ?? rect.width / 2, y: y ?? rect.height / 2, size }]);
    setTimeout(() => setRipples((rs) => rs.filter((r) => r.id !== id)), RIPPLE_MS);
  };

  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      spawn(e.currentTarget, e.clientX - rect.left, e.clientY - rect.top);
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      if (e.detail === 0) spawn(e.currentTarget);
    },
  };

  const layer = ripples.map(({ id, x, y, size }) => (
    <span
      key={id}
      aria-hidden="true"
      className="pointer-events-none absolute -z-10 -translate-x-1/2 -translate-y-1/2"
      style={{ left: x, top: y, width: size, height: size }}
    >
      <span className="absolute inset-0 animate-loop-glow rounded-full bg-current opacity-0" />
      <svg
        viewBox="0 0 40 40"
        fill="none"
        className="absolute inset-0 animate-loop-ripple opacity-0"
        style={{ width: "100%", height: "100%" }}
      >
        <circle
          cx="20"
          cy="20"
          r="18"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          pathLength="100"
          strokeDasharray="74 26"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  ));

  return { handlers, layer };
}

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

type ButtonOwnProps<C extends ElementType> = {
  as?: C;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
};

export type ButtonProps<C extends ElementType = "button"> = ButtonOwnProps<C> &
  Omit<ComponentPropsWithoutRef<C>, keyof ButtonOwnProps<C>>;

export function Button<C extends ElementType = "button">({
  as,
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  type,
  onPointerDown,
  onClick,
  className,
  children,
  ...props
}: ButtonProps<C>) {
  const Comp: ElementType = as ?? "button";
  const isButton = Comp === "button";
  const ripple = useLoopRipple(variant !== "link");

  return (
    <Comp
      type={isButton ? (type ?? "button") : undefined}
      disabled={isButton ? disabled || loading : undefined}
      aria-disabled={!isButton && disabled ? true : undefined}
      aria-busy={loading || undefined}
      className={cn(base, sizes[size], variants[variant], className)}
      onPointerDown={(e: PointerEvent<HTMLElement>) => {
        ripple.handlers.onPointerDown(e);
        onPointerDown?.(e);
      }}
      onClick={(e: MouseEvent<HTMLElement>) => {
        ripple.handlers.onClick(e);
        onClick?.(e);
      }}
      {...props}
    >
      {ripple.layer}
      {loading && <Spinner label="" />}
      {children}
    </Comp>
  );
}
