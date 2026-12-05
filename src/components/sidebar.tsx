import type { ComponentType, SVGProps } from "react";
import { Settings, Split } from "lucide-react";
import logo from "@/assets/logo.png";
import { LoopPattern } from "@/components/brand/loop-pattern";
import { cn } from "@/lib/utils";
import { useStore } from "@/state/store";

export type Page = "splitter" | "settings";

const ITEMS: { id: Page; label: string; icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { id: "splitter", label: "Splitter", icon: Split },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Sidebar({ page, onNavigate }: { page: Page; onNavigate: (p: Page) => void }) {
  const { runs, devices } = useStore();
  const running = Object.values(runs).filter((r) => r.state === "running").length;
  const failed = Object.values(runs).filter((r) => r.state === "error").length;
  const outputs = devices.filter((d) => d.kind === "output").length;

  return (
    <aside className="relative flex w-56 shrink-0 flex-col overflow-hidden bg-sidebar text-sidebar-foreground">
      <LoopPattern rings={6} className="absolute -top-44 -right-44 size-96 text-white/[0.05]" />

      <div data-tauri-drag-region className="relative flex select-none items-center gap-2.5 px-5 pt-6 pb-8">
        <img src={logo} alt="" aria-hidden="true" draggable={false} className="pointer-events-none size-8" />
        <span className="pointer-events-none text-[0.9375rem] font-semibold tracking-tight text-white">AudioMaz</span>
      </div>

      <nav aria-label="Main" className="relative flex flex-col gap-0.5 px-3">
        {ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            aria-current={page === id ? "page" : undefined}
            className={cn(
              "flex h-10 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors outline-none",
              "focus-visible:ring-2 focus-visible:ring-tide-300",
              page === id ? "bg-sidebar-muted text-white" : "hover:bg-sidebar-muted/60 hover:text-white",
            )}
          >
            <Icon aria-hidden="true" className={cn("size-4", page === id && "text-volt-300")} />
            <span className="flex-1 text-left">{label}</span>
            {id === "splitter" && running > 0 && (
              <span className="font-mono text-xs text-volt-300 tabular-nums">{running}</span>
            )}
          </button>
        ))}
      </nav>

      <div className="relative mt-auto px-3 pb-4">
        <div className="rounded-2xl border border-sidebar-border bg-sidebar-muted/50 p-3.5">
          <p className="flex items-center gap-2 text-xs font-medium text-white">
            <span
              aria-hidden="true"
              className={cn(
                "size-2 rounded-full",
                failed ? "bg-danger" : running ? "bg-success" : "bg-sidebar-foreground/40",
              )}
            />
            {failed
              ? `${failed} split${failed > 1 ? "s" : ""} stopped`
              : running
                ? `${running} split${running > 1 ? "s" : ""} running`
                : "Nothing running"}
          </p>
          <p className="mt-1.5 text-xs text-sidebar-foreground">
            {outputs} playback device{outputs === 1 ? "" : "s"} found
          </p>
        </div>
      </div>
    </aside>
  );
}
