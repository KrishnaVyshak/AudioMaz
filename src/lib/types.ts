export type DeviceKind = "output" | "input";

export interface AudioDevice {
  id: string;
  name: string;
  kind: DeviceKind;
  isDefault: boolean;
  channels: number;
  sampleRate: number;
}

export interface AudioProgram {
  id: string;
  name: string;
  exe: string;
  playing: boolean;
}

export const PROGRAM_PREFIX = "app:";

export interface StreamFormat {
  channels: number;
  sampleRate: number;
}

export interface SplitStarted {
  source: StreamFormat;
  outputs: Record<string, StreamFormat>;
}

export interface SplitLevels {
  source: number[];
  outputs: Record<string, number[]>;
  error: string | null;
}

export interface SplitOutput {
  key: string;
  deviceId: string | null;
  volume: number;
  muted: boolean;
  delayMs: number;
}

export interface Split {
  id: string;
  name: string;
  sourceId: string | null;
  outputs: SplitOutput[];
  enabled: boolean;
}

export type RunState =
  | { state: "stopped" }
  | { state: "starting" }
  | { state: "running"; format: SplitStarted }
  | { state: "error"; message: string };

export interface Settings {
  latencyMs: number;
  autoStart: boolean;
  closeToTray: boolean;
}
