import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import * as autostart from "@tauri-apps/plugin-autostart";
import type { AudioDevice, AudioProgram, Split, SplitLevels, SplitStarted } from "./types";

export const inDesktopApp = isTauri();

function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!inDesktopApp) {
    return Promise.reject(new Error("Audio is only available in the desktop app (npm run tauri dev)."));
  }
  return invoke<T>(cmd, args).catch((e: unknown) => {
    throw new Error(typeof e === "string" ? e : e instanceof Error ? e.message : String(e));
  });
}

export const api = {
  listDevices: () => call<AudioDevice[]>("list_audio_devices"),

  listPrograms: () => call<AudioProgram[]>("list_audio_programs"),

  startSplit: (split: Split) =>
    call<SplitStarted>("start_split", {
      split: {
        id: split.id,
        sourceId: split.sourceId,
        outputs: split.outputs
          .filter((o) => o.deviceId)
          .map((o) => ({
            key: o.key,
            deviceId: o.deviceId,
            volume: o.volume,
            muted: o.muted,
            delayMs: o.delayMs,
          })),
      },
    }),

  stopSplit: (id: string) => call<void>("stop_split", { id }),

  setOutput: (splitId: string, key: string, volume: number, muted: boolean, delayMs: number) =>
    call<void>("set_output", { splitId, key, volume, muted, delayMs }),

  setLatency: (ms: number) => call<void>("set_latency", { ms }),

  setCloseToTray: (enabled: boolean) => call<void>("set_close_to_tray", { enabled }),

  launchAtLogin: (): Promise<boolean> => (inDesktopApp ? autostart.isEnabled() : Promise.resolve(false)),

  setLaunchAtLogin: (on: boolean): Promise<void> => {
    if (!inDesktopApp) return Promise.reject(new Error("Only available in the desktop app."));
    return on ? autostart.enable() : autostart.disable();
  },

  openSoundSettings: () => call<void>("open_sound_settings"),

  openVolumeMixer: () => call<void>("open_volume_mixer"),

  onLevels: (fn: (levels: Record<string, SplitLevels>) => void): Promise<UnlistenFn> =>
    inDesktopApp
      ? listen<Record<string, SplitLevels>>("levels", (e) => fn(e.payload))
      : Promise.resolve(() => {}),
};
