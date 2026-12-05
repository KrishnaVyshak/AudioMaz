import { useEffect, useState, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { inDesktopApp } from "@/lib/api";
import { cn } from "@/lib/utils";

const appWindow = inDesktopApp ? getCurrentWindow() : null;

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!appWindow) return;
    const sync = () => appWindow.isMaximized().then(setMaximized).catch(() => {});
    sync();
    const unlisten = appWindow.onResized(sync);
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  return (
    <div data-tauri-drag-region className="flex h-9 shrink-0 select-none items-stretch justify-end">
      {appWindow && (
        <div className="flex">
          <ControlButton label="Minimize" onClick={() => appWindow.minimize()}>
            <path d="M0.5 5.5h10" />
          </ControlButton>
          <ControlButton
            label={maximized ? "Restore" : "Maximize"}
            onClick={() => appWindow.toggleMaximize()}
          >
            {maximized ? (
              <>
                <rect x="0.5" y="2.5" width="8" height="8" />
                <path d="M2.5 2.5v-2h8v8h-2" />
              </>
            ) : (
              <rect x="0.5" y="0.5" width="10" height="10" />
            )}
          </ControlButton>
          <ControlButton label="Close" danger onClick={() => appWindow.close()}>
            <path d="M0.5 0.5l10 10M10.5 0.5l-10 10" />
          </ControlButton>
        </div>
      )}
    </div>
  );
}

function ControlButton({
  label,
  danger,
  onClick,
  children,
}: {
  label: string;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex w-11 items-center justify-center text-foreground/70 transition-colors outline-none",
        "focus-visible:bg-secondary focus-visible:text-foreground",
        danger
          ? "hover:bg-danger hover:text-danger-foreground active:bg-danger-hover"
          : "hover:bg-secondary hover:text-foreground active:bg-secondary-hover",
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 11 11"
        className="size-2.5 overflow-visible"
        fill="none"
        stroke="currentColor"
        strokeWidth={1}
      >
        {children}
      </svg>
    </button>
  );
}
