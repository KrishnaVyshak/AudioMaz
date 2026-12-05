import { useEffect, useState, type ReactNode } from "react";
import { AppWindow, ArrowRight, ExternalLink, Headphones, Mic, Plus, Speaker, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { LevelMeter } from "@/components/devices/level-meter";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { PROGRAM_PREFIX, type AudioDevice, type AudioProgram, type Split, type SplitOutput } from "@/lib/types";
import { cn } from "@/lib/utils";
import { startProblem, useStore } from "@/state/store";

export function SplitCard({ split, onRemove }: { split: Split; onRemove: () => void }) {
  const { devices, runs, setRunning, setSource, addOutput, renameSplit } = useStore();
  const run = runs[split.id] ?? { state: "stopped" };
  const source = devices.find((d) => d.id === split.sourceId) ?? null;
  const running = run.state === "running";
  const problem = startProblem(split);
  const usedOutputs = new Set(split.outputs.map((o) => o.deviceId).filter(Boolean));

  return (
    <section
      aria-label={split.name}
      className={cn(
        "rounded-3xl border bg-card shadow-card transition-shadow",
        running && "border-primary/35 shadow-lifted",
      )}
    >
      <div className="flex items-center gap-3 border-b px-5 py-3.5">
        <NameField value={split.name} onCommit={(name) => renameSplit(split.id, name)} />
        <StatusBadge state={run.state} />
        {running && (
          <span className="hidden font-mono text-xs text-muted-foreground sm:inline">
            {(run.format.source.sampleRate / 1000).toFixed(1).replace(/\.0$/, "")} kHz · {run.format.source.channels}ch
          </span>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <label
            className={cn(
              "flex items-center gap-2.5 rounded-full py-1 pr-1 pl-3 text-sm font-medium",
              problem && !split.enabled ? "text-muted-foreground" : "text-foreground",
            )}
            title={problem ?? undefined}
          >
            {split.enabled ? "On" : "Off"}
            <Switch
              checked={split.enabled}
              disabled={!split.enabled && !!problem}
              onCheckedChange={(on) => void setRunning(split.id, on)}
              aria-label={split.enabled ? `Stop ${split.name}` : `Start ${split.name}`}
            />
          </label>
          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${split.name}`} title="Delete split" onClick={onRemove}>
            <Trash2 />
          </Button>
        </div>
      </div>

      {run.state === "error" && (
        <div className="px-5 pt-4">
          <Alert
            tone="danger"
            title="The split stopped"
            action={
              <Button size="sm" variant="outline" onClick={() => void setRunning(split.id, true)}>
                Try again
              </Button>
            }
          >
            {run.message}
          </Alert>
        </div>
      )}

      <div className="grid gap-x-2 gap-y-4 p-5 md:grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1.45fr)]">
        <div className="flex flex-col gap-3">
          <h3 className="type-overline text-muted-foreground">Source</h3>
          <SourcePicker
            value={split.sourceId}
            onChange={(id) => setSource(split.id, id)}
            meter={
              <div className="rounded-2xl bg-muted/50 px-3.5 py-3">
                <LevelMeter splitId={split.id} target={null} channels={running ? run.format.source.channels : (source?.channels ?? 2)} />
              </div>
            }
          />
        </div>

        <div className="hidden items-start justify-center pt-9 md:flex" aria-hidden="true">
          <span
            className={cn(
              "grid size-8 place-items-center rounded-full border bg-card text-muted-foreground transition-colors",
              running && "border-primary/40 bg-brand-soft text-brand-soft-foreground",
            )}
          >
            <ArrowRight className="size-4" />
          </span>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="type-overline text-muted-foreground">
            Outputs <span className="tabular-nums">· {split.outputs.filter((o) => o.deviceId).length}</span>
          </h3>
          <ul className="flex flex-col gap-2.5">
            {split.outputs.map((o, i) => (
              <OutputRow
                key={o.key}
                split={split}
                output={o}
                index={i}
                running={running}
                channels={running ? (run.format.outputs[o.key]?.channels ?? 2) : (devices.find((d) => d.id === o.deviceId)?.channels ?? 2)}
                unavailable={new Set([split.sourceId, ...usedOutputs].filter((x): x is string => !!x && x !== o.deviceId))}
              />
            ))}
          </ul>
          <Button variant="outline" size="sm" className="self-start" onClick={() => addOutput(split.id)}>
            <Plus />
            Add output
          </Button>
        </div>
      </div>
    </section>
  );
}

function OutputRow({
  split,
  output: o,
  index,
  running,
  channels,
  unavailable,
}: {
  split: Split;
  output: SplitOutput;
  index: number;
  running: boolean;
  channels: number;
  unavailable: Set<string>;
}) {
  const { devices, setOutputDevice, setOutputParams, removeOutput } = useStore();
  const [delay, setDelay] = useState(String(o.delayMs));
  useEffect(() => setDelay(String(o.delayMs)), [o.delayMs]);

  const commitDelay = () => {
    const ms = Math.max(0, Math.min(2000, Math.round(Number(delay) || 0)));
    setDelay(String(ms));
    if (ms !== o.delayMs) setOutputParams(split.id, o.key, { delayMs: ms });
  };

  return (
    <li className="rounded-2xl border bg-background/60 p-3">
      <div className="flex items-center gap-2">
        <DevicePicker
          label={`Output ${index + 1}`}
          value={o.deviceId}
          devices={devices}
          disabledIds={unavailable}
          onChange={(id) => setOutputDevice(split.id, o.key, id)}
          className="min-w-0 flex-1"
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove output ${index + 1}`}
          title="Remove output"
          onClick={() => removeOutput(split.id, o.key)}
        >
          <X />
        </Button>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <Button
          variant={o.muted ? "secondary" : "ghost"}
          size="icon-sm"
          aria-label={o.muted ? "Unmute" : "Mute"}
          aria-pressed={o.muted}
          onClick={() => setOutputParams(split.id, o.key, { muted: !o.muted })}
        >
          {o.muted ? <VolumeX /> : <Volume2 />}
        </Button>
        <Slider
          aria-label={`Output ${index + 1} volume`}
          value={o.volume}
          onValueChange={(volume) => setOutputParams(split.id, o.key, { volume, muted: false })}
          className="flex-1"
        />
        <span className="w-9 text-right font-mono text-xs tabular-nums text-muted-foreground">
          {o.muted ? "—" : `${o.volume}%`}
        </span>
        <Input
          aria-label={`Output ${index + 1} delay in milliseconds`}
          title="Delay this output to line it up with a slower one (for example Bluetooth)"
          type="number"
          min={0}
          max={2000}
          step={10}
          value={delay}
          onChange={(e) => setDelay(e.currentTarget.value)}
          onBlur={commitDelay}
          onKeyDown={(e) => e.key === "Enter" && commitDelay()}
          trailing="ms"
          className="w-24 [&_input]:h-8 [&_input]:pr-9 [&_input]:pl-2.5 [&_input]:text-xs"
        />
      </div>

      <div className="mt-2.5 pl-11">
        <LevelMeter splitId={split.id} target={running && o.deviceId ? o.key : "__none__"} channels={channels} />
      </div>
    </li>
  );
}

type SourceMode = "device" | "program";

const modeOf = (id: string | null): SourceMode => (id?.startsWith(PROGRAM_PREFIX) ? "program" : "device");

function SourcePicker({
  value,
  onChange,
  meter,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  meter: ReactNode;
}) {
  const { devices, programs, refreshPrograms } = useStore();
  const [mode, setMode] = useState<SourceMode>(modeOf(value));
  useEffect(() => setMode(modeOf(value)), [value]);

  const device = devices.find((d) => d.id === value) ?? null;
  const program = programs.find((p) => p.id === value) ?? null;
  const exe = value?.startsWith(PROGRAM_PREFIX) ? value.slice(PROGRAM_PREFIX.length) : null;

  return (
    <div className="flex flex-col gap-3">
      <Tabs value={mode} onValueChange={(m) => setMode(m as SourceMode)}>
        <TabsList aria-label="Source type" className="grid w-full grid-cols-2">
          <TabsTrigger value="device" className="justify-center">
            <Speaker />
            Device
          </TabsTrigger>
          <TabsTrigger value="program" className="justify-center">
            <AppWindow />
            Program
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {mode === "device" ? (
        <DevicePicker
          label="Source device"
          value={modeOf(value) === "device" ? value : null}
          devices={devices}
          includeInputs
          onChange={onChange}
        />
      ) : (
        <ProgramPicker
          value={modeOf(value) === "program" ? value : null}
          programs={programs}
          onOpen={() => void refreshPrograms()}
          onChange={onChange}
        />
      )}

      {meter}

      <p className="text-xs leading-5 text-muted-foreground">
        {mode === "program" ? (
          exe && !program ? (
            <>
              <span className="font-medium text-foreground">{exe}</span> isn't running or hasn't made a sound yet.
              Start it, play something, then turn the split on.
            </>
          ) : value && modeOf(value) === "program" ? (
            <>
              Captures only this program, wherever it plays. You still hear it on its usual output; to hear it only
              through the splitter, set its output to a device you don't listen to in the{" "}
              <button
                type="button"
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-link underline-offset-4 hover:underline"
                onClick={() => void api.openVolumeMixer().catch(() => {})}
              >
                volume mixer
                <ExternalLink className="size-3" aria-hidden="true" />
              </button>
              .
            </>
          ) : (
            "Pick a program to split only its audio. Programs appear here once they've made a sound."
          )
        ) : device?.kind === "input" ? (
          "Records this input and plays it on every output."
        ) : device ? (
          "Copies everything playing on this device. You also still hear it on the device itself, so pick one you don't listen to directly, such as a virtual device."
        ) : (
          "Pick a playback device (captures everything it plays) or a microphone or line-in."
        )}
      </p>
    </div>
  );
}

function ProgramPicker({
  value,
  programs,
  onOpen,
  onChange,
}: {
  value: string | null;
  programs: AudioProgram[];
  onOpen: () => void;
  onChange: (id: string | null) => void;
}) {
  const playing = programs.filter((p) => p.playing);
  const quiet = programs.filter((p) => !p.playing);
  const missing = value !== null && !programs.some((p) => p.id === value);
  const option = (p: AudioProgram) => (
    <option key={p.id} value={p.id}>
      {p.name}
    </option>
  );

  return (
    <div className="relative">
      <AppWindow
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Select
        aria-label="Source program"
        value={value ?? ""}
        onFocus={onOpen}
        onChange={(e) => onChange(e.currentTarget.value || null)}
        className="[&_select]:pl-10"
      >
        <option value="">{programs.length ? "Choose a program…" : "No programs are using audio"}</option>
        {missing && (
          <option value={value ?? ""} disabled>
            {value?.slice(PROGRAM_PREFIX.length)} (not running)
          </option>
        )}
        {playing.length > 0 && <optgroup label="Playing now">{playing.map(option)}</optgroup>}
        {quiet.length > 0 && <optgroup label="Open, not playing">{quiet.map(option)}</optgroup>}
      </Select>
    </div>
  );
}

function DevicePicker({
  label,
  value,
  devices,
  includeInputs = false,
  disabledIds,
  onChange,
  className,
}: {
  label: string;
  value: string | null;
  devices: AudioDevice[];
  includeInputs?: boolean;
  disabledIds?: Set<string>;
  onChange: (id: string | null) => void;
  className?: string;
}) {
  const outputs = devices.filter((d) => d.kind === "output");
  const inputs = devices.filter((d) => d.kind === "input");
  const missing = value !== null && !devices.some((d) => d.id === value);
  const Icon = devices.find((d) => d.id === value)?.kind === "input" ? Mic : Headphones;

  const option = (d: AudioDevice) => (
    <option key={d.id} value={d.id} disabled={disabledIds?.has(d.id)}>
      {d.name}
      {d.isDefault ? " (default)" : ""}
    </option>
  );

  return (
    <div className={cn("relative", className)}>
      <Icon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
      <Select
        aria-label={label}
        value={value ?? ""}
        onChange={(e) => onChange(e.currentTarget.value || null)}
        className="[&_select]:pl-10"
      >
        <option value="">Choose a device…</option>
        {missing && (
          <option value={value ?? ""} disabled>
            Disconnected device
          </option>
        )}
        {includeInputs ? (
          <>
            <optgroup label="Playback devices (what they play)">{outputs.map(option)}</optgroup>
            {inputs.length > 0 && <optgroup label="Recording devices">{inputs.map(option)}</optgroup>}
          </>
        ) : (
          outputs.map(option)
        )}
      </Select>
    </div>
  );
}

function StatusBadge({ state }: { state: "stopped" | "starting" | "running" | "error" }) {
  switch (state) {
    case "running":
      return (
        <Badge tone="success" dot>
          Running
        </Badge>
      );
    case "starting":
      return <Badge tone="info">Starting…</Badge>;
    case "error":
      return (
        <Badge tone="danger" dot>
          Stopped
        </Badge>
      );
    default:
      return <Badge>Off</Badge>;
  }
}

function NameField({ value, onCommit }: { value: string; onCommit: (name: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const name = draft.trim();
    if (name && name !== value) onCommit(name);
    else setDraft(value);
  };
  return (
    <input
      aria-label="Split name"
      value={draft}
      maxLength={48}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      size={Math.max(6, draft.length)}
      className="-mx-1.5 min-w-0 rounded-lg bg-transparent px-1.5 py-0.5 type-h3 outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
    />
  );
}
