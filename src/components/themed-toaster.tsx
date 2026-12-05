import type { ComponentProps, ComponentType, SVGProps } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { Toaster } from "sonner";
import { cn } from "@/lib/utils";
import { Spinner } from "./ui/spinner";

const DURATION_MS = 3000;

const chip = (Icon: ComponentType<SVGProps<SVGSVGElement>>, tone: string) => (
  <span className={cn("grid size-7 place-items-center rounded-full", tone)}>
    <Icon aria-hidden="true" className="size-4" />
  </span>
);

const icons = {
  success: chip(CircleCheck, "bg-highlight text-highlight-foreground"),
  error: chip(CircleAlert, "bg-danger-soft text-danger-soft-foreground"),
  warning: chip(TriangleAlert, "bg-warning-soft text-warning-soft-foreground"),
  info: chip(Info, "bg-info-soft text-info-soft-foreground"),
  loading: chip(Spinner, "bg-muted text-muted-foreground"),
};

const classNames = {
  toast:
    "flex w-(--width) items-start gap-3 rounded-2xl border bg-popover p-3 pr-3.5 font-sans text-popover-foreground shadow-overlay",
  icon: "shrink-0",
  content: "min-w-0 flex-1 pt-1",
  title: "text-sm leading-5 font-medium",
  description: "mt-0.5 text-[0.8125rem] leading-5 text-muted-foreground",
  actionButton:
    "h-7 shrink-0 cursor-pointer self-center rounded-full bg-highlight px-3 text-xs font-medium text-highlight-foreground outline-none hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring",
  cancelButton:
    "h-7 shrink-0 cursor-pointer self-center rounded-full px-3 text-xs font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
};

export function ThemedToaster(props: ComponentProps<typeof Toaster>) {
  return (
    <Toaster
      icons={icons}
      gap={10}
      toastOptions={{ unstyled: true, duration: DURATION_MS, classNames }}
      {...props}
    />
  );
}
