import { useState } from "react";
import { ExternalLink, Plus, RefreshCw, Split as SplitIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { SplitCard } from "@/components/split-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api, inDesktopApp } from "@/lib/api";
import type { Split } from "@/lib/types";
import { useStore } from "@/state/store";
import { toast } from "sonner";

export function SplitterPage() {
  const { splits, devices, devicesLoading, refreshDevices, addSplit, removeSplit } = useStore();
  const [removing, setRemoving] = useState<Split | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const outputCount = devices.filter((d) => d.kind === "output").length;

  const refresh = async () => {
    setRefreshing(true);
    await refreshDevices();
    setRefreshing(false);
  };

  const actions = (
    <>
      <Button onClick={addSplit}>
        <Plus />
        New split
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          api
            .openSoundSettings()
            .catch((e: Error) => toast.info("Couldn't open Sound settings", { description: e.message }))
        }
      >
        <ExternalLink />
        Sound settings
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Refresh devices"
        title="Refresh devices"
        loading={refreshing}
        onClick={refresh}
      >
        {!refreshing && <RefreshCw />}
      </Button>
    </>
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-5xl">
        <PageHeader
          title="Splitter"
          description="Play one audio source on several outputs at once, each with its own volume and delay."
          actions={actions}
          actionsPosition="below"
        />

        <div className="flex flex-col gap-5 px-8 pb-10">
          {!inDesktopApp && (
            <Alert tone="warning" title="Running in a browser">
              Audio devices are only available in the desktop app. Start it with{" "}
              <code className="font-mono text-foreground">npm run tauri dev</code>.
            </Alert>
          )}

          {inDesktopApp && !devicesLoading && outputCount < 2 && (
            <Alert tone="info" title="Only one playback device found">
              To split to two outputs, connect another one: headphones, a USB or Bluetooth headset, or a
              monitor with speakers. Then refresh.
            </Alert>
          )}

          {devicesLoading && inDesktopApp ? (
            <Skeleton className="h-72 rounded-3xl" />
          ) : splits.length === 0 ? (
            <EmptyState
              icon={SplitIcon}
              title="No splits yet"
              description="A split takes one source, such as everything playing on a device, and plays it on as many outputs as you like."
              action={
                <Button onClick={addSplit}>
                  <Plus />
                  Create a split
                </Button>
              }
            />
          ) : (
            splits.map((s) => <SplitCard key={s.id} split={s} onRemove={() => setRemoving(s)} />)
          )}
        </div>
      </div>

      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Delete ${removing?.name ?? "split"}?`}
        description="It stops playing to its outputs and its settings are removed."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (removing) removeSplit(removing.id);
                setRemoving(null);
              }}
            >
              Delete split
            </Button>
          </>
        }
      />
    </div>
  );
}
