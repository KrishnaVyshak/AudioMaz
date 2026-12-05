  import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api, inDesktopApp } from "@/lib/api";
import { useStore } from "@/state/store";

const LATENCIES = [
  { ms: 20, label: "20 ms: tightest sync" },
  { ms: 40, label: "40 ms: balanced" },
  { ms: 80, label: "80 ms: safe" },
  { ms: 150, label: "150 ms: busy or slow PCs" },
];

export function SettingsPage() {
  const { settings, updateSettings } = useStore();
  const [launchAtLogin, setLaunchAtLogin] = useState(false);
  useEffect(() => {
    api.launchAtLogin().then(setLaunchAtLogin, () => {});
  }, []);

  const toggleLaunchAtLogin = async (on: boolean) => {
    setLaunchAtLogin(on);
    try {
      await api.setLaunchAtLogin(on);
    } catch (e) {
      setLaunchAtLogin(!on);
      toast.error("Couldn't change the startup setting", { description: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <PageHeader title="Settings" />
      <div className="flex max-w-3xl flex-col gap-8 px-8 pb-10">
        <Group title="Playback">
          <Row
            label="Buffer"
            hint="How much audio each output holds in reserve. Raise it if you hear crackles or dropouts; lower it to stay closer in time to the source. Applies immediately."
          >
            <Select
              aria-label="Buffer"
              className="w-56"
              value={settings.latencyMs}
              onChange={(e) => updateSettings({ latencyMs: Number(e.currentTarget.value) })}
            >
              {LATENCIES.map((l) => (
                <option key={l.ms} value={l.ms}>
                  {l.label}
                </option>
              ))}
            </Select>
          </Row>
          <Row
            label="Resume splits on launch"
            hint="Splits that were on when AudioMaz closed start again when it opens, including when it starts with Windows."
          >
            <Switch
              aria-label="Resume splits on launch"
              checked={settings.autoStart}
              onCheckedChange={(autoStart) => updateSettings({ autoStart })}
            />
          </Row>
        </Group>

        <Group title="Startup">
          <Row
            label="Launch at sign-in"
            hint="Start AudioMaz in the tray when you sign in to Windows. With “Resume splits on launch” on, your splits start playing without opening the window."
          >
            <Switch
              aria-label="Launch at sign-in"
              checked={launchAtLogin}
              disabled={!inDesktopApp}
              onCheckedChange={(on) => void toggleLaunchAtLogin(on)}
            />
          </Row>
          <Row
            label="Keep running in the tray"
            hint="Closing the window hides it to the tray and splits keep playing. Use Quit in the tray menu to exit."
          >
            <Switch
              aria-label="Keep running in the tray"
              checked={settings.closeToTray}
              onCheckedChange={(closeToTray) => updateSettings({ closeToTray })}
            />
          </Row>
        </Group>

        <Group title="Appearance">
          <Row label="Theme">
            <ThemeToggle />
          </Row>
        </Group>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="type-overline mb-2.5 text-muted-foreground">{title}</h2>
      <Card className="divide-y">{children}</Card>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="mt-0.5 max-w-md text-sm text-muted-foreground">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
