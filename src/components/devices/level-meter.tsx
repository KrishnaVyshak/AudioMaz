import { useEffect, useRef } from "react";
import { readLevels, toMeter } from "@/lib/levels";
import { cn } from "@/lib/utils";

const LABELS: Record<number, string[]> = {
  1: ["M"],
  2: ["L", "R"],
};

export function LevelMeter({
  splitId,
  target,
  channels,
  className,
}: {
  splitId: string;
  target: string | null;
  channels: number;
  className?: string;
}) {
  const bars = Math.max(1, Math.min(channels, 2));
  const fills = useRef<(HTMLDivElement | null)[]>([]);
  const holds = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const shown = new Array(bars).fill(0);
    const hold = new Array(bars).fill(0);
    const holdAge = new Array(bars).fill(0);
    let raf = 0;

    const tick = () => {
      const peaks = readLevels(splitId, target);
      for (let ch = 0; ch < bars; ch++) {
        const v = toMeter(peaks?.[ch] ?? 0);
        shown[ch] = v > shown[ch] ? v : shown[ch] * 0.9 + v * 0.1;
        if (shown[ch] >= hold[ch]) {
          hold[ch] = shown[ch];
          holdAge[ch] = 0;
        } else if (++holdAge[ch] > 50) {
          hold[ch] = Math.max(0, hold[ch] - 0.01);
        }
        const fill = fills.current[ch];
        if (fill) fill.style.clipPath = `inset(0 ${(1 - shown[ch]) * 100}% 0 0)`;
        const mark = holds.current[ch];
        if (mark) {
          mark.style.left = `${hold[ch] * 100}%`;
          mark.style.opacity = hold[ch] > 0.02 ? "1" : "0";
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [splitId, target, bars]);

  const labels = LABELS[bars];

  return (
    <div role="img" aria-label="Signal level" className={cn("flex flex-col gap-1", className)}>
      {labels.map((label, ch) => (
        <div key={label} className="flex items-center gap-2">
          <span className="w-3 shrink-0 font-mono text-[0.625rem] leading-none text-muted-foreground">
            {label}
          </span>
          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div
              ref={(el) => {
                fills.current[ch] = el;
              }}
              className="absolute inset-0 rounded-full bg-linear-to-r from-tide-500 via-volt-400 via-80% to-danger"
              style={{ clipPath: "inset(0 100% 0 0)" }}
            />
            <div
              ref={(el) => {
                holds.current[ch] = el;
              }}
              className="absolute inset-y-0 w-0.5 bg-foreground/70 opacity-0"
            />
          </div>
        </div>
      ))}
    </div>
  );
}
