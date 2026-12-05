import {
  createContext,
  useContext,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

const listVariants = {
  segmented: "inline-flex items-center gap-0.5 rounded-full bg-muted p-1",
  underline: "flex items-center gap-6 border-b",
};

const triggerVariants = {
  segmented:
    "h-8 rounded-full px-3.5 aria-selected:bg-card aria-selected:text-foreground aria-selected:shadow-xs dark:aria-selected:bg-secondary-hover",
  underline:
    "-mb-px h-11 border-b-2 border-transparent aria-selected:border-foreground aria-selected:text-foreground",
};

type TabsVariant = keyof typeof listVariants;
type TabsState = { current: string | undefined; select: (v: string) => void; baseId: string };

const TabsContext = createContext<TabsState | null>(null);
const VariantContext = createContext<TabsVariant>("segmented");

function useTabs() {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error("Tabs components must be used inside <Tabs>");
  return ctx;
}

export function Tabs({
  value,
  defaultValue,
  onValueChange,
  className,
  children,
}: {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  className?: string;
  children?: ReactNode;
}) {
  const [internal, setInternal] = useState(defaultValue);
  const baseId = useId();
  const current = value ?? internal;
  const select = (next: string) => {
    if (value === undefined) setInternal(next);
    onValueChange?.(next);
  };
  return (
    <TabsContext.Provider value={{ current, select, baseId }}>
      <div className={className}>{children}</div>
    </TabsContext.Provider>
  );
}

export function TabsList({
  variant = "segmented",
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { variant?: TabsVariant }) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const tabs = [
      ...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:not(:disabled)'),
    ];
    const i = tabs.indexOf(document.activeElement as HTMLElement);
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
    next?.focus();
    next?.click();
  };
  return (
    <VariantContext.Provider value={variant}>
      <div
        role="tablist"
        onKeyDown={onKeyDown}
        className={cn(listVariants[variant], className)}
        {...props}
      >
        {children}
      </div>
    </VariantContext.Provider>
  );
}

export function TabsTrigger({
  value,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { value: string }) {
  const { current, select, baseId } = useTabs();
  const variant = useContext(VariantContext);
  const selected = current === value;
  return (
    <button
      type="button"
      role="tab"
      id={`${baseId}-tab-${value}`}
      aria-selected={selected}
      aria-controls={`${baseId}-panel-${value}`}
      tabIndex={selected ? 0 : -1}
      onClick={() => select(value)}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
        triggerVariants[variant],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function TabsContent({
  value,
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { value: string }) {
  const { current, baseId } = useTabs();
  if (current !== value) return null;
  return (
    <div
      role="tabpanel"
      id={`${baseId}-panel-${value}`}
      aria-labelledby={`${baseId}-tab-${value}`}
      className={cn("animate-fade-in outline-none", className)}
      {...props}
    >
      {children}
    </div>
  );
}
