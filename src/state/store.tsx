import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { api, inDesktopApp } from "@/lib/api";
import { pushLevels } from "@/lib/levels";
import type { AudioDevice, AudioProgram, RunState, Settings, Split, SplitOutput } from "@/lib/types";

const SPLITS_KEY = "audiomaz-splits-v1";
const SETTINGS_KEY = "audiomaz-settings-v2";
const DEFAULT_SETTINGS: Settings = { latencyMs: 40, autoStart: true, closeToTray: true };

const uid = () => crypto.randomUUID().slice(0, 8);

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
  }
  return fallback;
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
  }
}

export function newOutput(deviceId: string | null = null): SplitOutput {
  return { key: uid(), deviceId, volume: 100, muted: false, delayMs: 0 };
}

export function startProblem(split: Split): string | null {
  if (!split.sourceId) return "Choose a source.";
  if (!split.outputs.some((o) => o.deviceId)) return "Choose at least one output.";
  return null;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Store = {
  devices: AudioDevice[];
  devicesLoading: boolean;
  programs: AudioProgram[];
  refreshDevices: () => Promise<void>;
  refreshPrograms: () => Promise<void>;
  splits: Split[];
  runs: Record<string, RunState>;
  addSplit: () => void;
  removeSplit: (id: string) => void;
  renameSplit: (id: string, name: string) => void;
  setSource: (id: string, sourceId: string | null) => void;
  addOutput: (id: string) => void;
  removeOutput: (id: string, key: string) => void;
  setOutputDevice: (id: string, key: string, deviceId: string | null) => void;
  setOutputParams: (id: string, key: string, patch: Partial<Pick<SplitOutput, "volume" | "muted" | "delayMs">>) => void;
  setRunning: (id: string, on: boolean) => Promise<void>;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
};

const StoreContext = createContext<Store | null>(null);

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside <StoreProvider>");
  return ctx;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [devices, setDevices] = useState<AudioDevice[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(true);
  const [programs, setPrograms] = useState<AudioProgram[]>([]);
  const [splits, setSplits] = useState<Split[]>(() => load<Split[]>(SPLITS_KEY, []));
  const [runs, setRuns] = useState<Record<string, RunState>>({});
  const [settings, setSettings] = useState<Settings>(() => ({
    ...DEFAULT_SETTINGS,
    ...load<Partial<Settings>>(SETTINGS_KEY, {}),
  }));

  const splitsRef = useRef(splits);
  splitsRef.current = splits;
  const runsRef = useRef(runs);
  runsRef.current = runs;

  useEffect(() => save(SPLITS_KEY, splits), [splits]);

  const setRun = (id: string, run: RunState) => setRuns((r) => ({ ...r, [id]: run }));

  const refreshPrograms = useCallback(async () => {
    try {
      setPrograms(await api.listPrograms());
    } catch {
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    void refreshPrograms();
    try {
      setDevices(await api.listDevices());
    } catch (e) {
      if (inDesktopApp) toast.error("Couldn't list audio devices", { description: errorText(e) });
    } finally {
      setDevicesLoading(false);
    }
  }, []);

  const startSeq = useRef(new Map<string, number>());
  const bump = (id: string) => {
    const n = (startSeq.current.get(id) ?? 0) + 1;
    startSeq.current.set(id, n);
    return n;
  };

  const start = useCallback(async (split: Split) => {
    const problem = startProblem(split);
    if (problem) {
      setRun(split.id, { state: "error", message: problem });
      return false;
    }
    const seq = bump(split.id);
    setRun(split.id, { state: "starting" });
    try {
      const format = await api.startSplit(split);
      if (startSeq.current.get(split.id) === seq) setRun(split.id, { state: "running", format });
      return true;
    } catch (e) {
      if (startSeq.current.get(split.id) === seq) setRun(split.id, { state: "error", message: errorText(e) });
      return false;
    }
  }, []);

  const stop = useCallback(async (id: string) => {
    bump(id);
    setRun(id, { state: "stopped" });
    try {
      await api.stopSplit(id);
    } catch {
    }
  }, []);

  const changeSplit = useCallback(
    (id: string, fn: (s: Split) => Split, restart: boolean) => {
      const current = splitsRef.current.find((s) => s.id === id);
      if (!current) return;
      const next = fn(current);
      setSplits((ss) => ss.map((s) => (s.id === id ? next : s)));
      if (!restart || !next.enabled) return;
      if (startProblem(next)) {
        void stop(id);
        return;
      }
      void start(next);
    },
    [start, stop],
  );

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    (async () => {
      await refreshDevices();
      if (inDesktopApp) {
        await api.setLatency(settings.latencyMs).catch(() => {});
        await api.setCloseToTray(settings.closeToTray).catch(() => {});
      }
      unlisten = await api.onLevels((frame) => {
        pushLevels(frame);
        for (const [id, l] of Object.entries(frame)) {
          if (l.error && runsRef.current[id]?.state === "running") {
            setRun(id, { state: "error", message: l.error });
            void api.stopSplit(id).catch(() => {});
          }
        }
      });
      if (cancelled) unlisten();

      if (splitsRef.current.length === 0) {
        const list = await api.listDevices().catch(() => [] as AudioDevice[]);
        const source = list.find((d) => d.kind === "output" && d.isDefault) ?? null;
        const others = list.filter((d) => d.kind === "output" && d.id !== source?.id).slice(0, 2);
        setSplits([
          {
            id: uid(),
            name: "Split 1",
            sourceId: source?.id ?? null,
            outputs: others.length ? others.map((d) => newOutput(d.id)) : [newOutput()],
            enabled: false,
          },
        ]);
      } else if (settings.autoStart && inDesktopApp) {
        for (const s of splitsRef.current.filter((s) => s.enabled)) await start(s);
      }
    })();

    const onFocus = () => void refreshDevices();
    window.addEventListener("focus", onFocus);
    const poll = inDesktopApp ? window.setInterval(() => void refreshPrograms(), 4000) : 0;
    return () => {
      cancelled = true;
      unlisten?.();
      window.removeEventListener("focus", onFocus);
      window.clearInterval(poll);
    };
  }, []);

  const value: Store = {
    devices,
    devicesLoading,
    programs,
    refreshDevices,
    refreshPrograms,
    splits,
    runs,

    addSplit() {
      const n = splitsRef.current.length + 1;
      const split: Split = { id: uid(), name: `Split ${n}`, sourceId: null, outputs: [newOutput()], enabled: false };
      setSplits((ss) => [...ss, split]);
    },

    removeSplit(id) {
      void stop(id);
      setSplits((ss) => ss.filter((s) => s.id !== id));
      setRuns(({ [id]: _, ...rest }) => rest);
    },

    renameSplit(id, name) {
      changeSplit(id, (s) => ({ ...s, name }), false);
    },

    setSource(id, sourceId) {
      changeSplit(
        id,
        (s) => ({
          ...s,
          sourceId,
          outputs: s.outputs.map((o) => (o.deviceId === sourceId ? { ...o, deviceId: null } : o)),
        }),
        true,
      );
    },

    addOutput(id) {
      changeSplit(id, (s) => ({ ...s, outputs: [...s.outputs, newOutput()] }), false);
    },

    removeOutput(id, key) {
      changeSplit(
        id,
        (s) => {
          const outputs = s.outputs.filter((o) => o.key !== key);
          return { ...s, outputs: outputs.length ? outputs : [newOutput()] };
        },
        true,
      );
    },

    setOutputDevice(id, key, deviceId) {
      changeSplit(
        id,
        (s) => ({ ...s, outputs: s.outputs.map((o) => (o.key === key ? { ...o, deviceId } : o)) }),
        true,
      );
    },

    setOutputParams(id, key, patch) {
      const split = splitsRef.current.find((s) => s.id === id);
      const out = split?.outputs.find((o) => o.key === key);
      if (!split || !out) return;
      const next = { ...out, ...patch };
      changeSplit(id, (s) => ({ ...s, outputs: s.outputs.map((o) => (o.key === key ? next : o)) }), false);
      if (runsRef.current[id]?.state === "running" && next.deviceId) {
        void api.setOutput(id, key, next.volume, next.muted, next.delayMs).catch(() => {});
      }
    },

    async setRunning(id, on) {
      const split = splitsRef.current.find((s) => s.id === id);
      if (!split) return;
      const next = { ...split, enabled: on };
      setSplits((ss) => ss.map((s) => (s.id === id ? next : s)));
      if (!on) return stop(id);
      const ok = await start(next);
      if (!ok) setSplits((ss) => ss.map((s) => (s.id === id ? { ...s, enabled: false } : s)));
    },

    settings,
    updateSettings(patch) {
      setSettings((s) => {
        const next = { ...s, ...patch };
        save(SETTINGS_KEY, next);
        return next;
      });
      if (patch.latencyMs !== undefined) void api.setLatency(patch.latencyMs).catch(() => {});
      if (patch.closeToTray !== undefined) void api.setCloseToTray(patch.closeToTray).catch(() => {});
    },
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
