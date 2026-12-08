import { useCallback, useEffect, useState } from "react";
import { BellOff, BellRing, Check, Fence, Wifi, WifiOff } from "lucide-react";

import { PressButton } from "@/components/PressButton";
import { usePolling } from "@/hooks/usePolling";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { GatePosition } from "@/types";

const RESULT_SHOWN_MS = 5000;

export interface GateCardState {
  enabled: boolean;
  // Transmitter (gate controller).
  online: boolean;
  // Receiver (buzzer).
  receiverOnline: boolean;
  alertActive: boolean;
  position: GatePosition;
}

interface GateCardProps {
  load: () => Promise<GateCardState>;
  press: () => Promise<unknown>;
  silence: () => Promise<unknown>;
  pollMs?: number;
}

// The gate on the Unlock page: a slim orange status strip and the covered
// round button, which is the main thing. The gate motor goes
// open -> stop -> close on each press by itself, so the button has no direction.
export function GateCard({ load, press, silence, pollMs = 1500 }: GateCardProps) {
  const [gate, setGate] = useState<GateCardState | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setGate(await load());
    } catch {
      // Keep the last state.
    }
  }, [load]);
  usePolling(refresh, pollMs);

  useEffect(() => {
    if (notice === null && error === null) return;
    const timer = window.setTimeout(() => {
      setNotice(null);
      setError(null);
    }, RESULT_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [notice, error]);

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setNotice(success);
      await refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't reach the gate. Try again."));
    } finally {
      setBusy(false);
    }
  };

  if (gate === null) {
    return <p className="py-6 text-center text-sm text-muted-foreground">Loading the gate…</p>;
  }

  if (!gate.enabled) {
    return <p className="py-6 text-center text-sm text-muted-foreground">The gate is not set up yet.</p>;
  }

  const offline = !gate.online;
  const StripIcon = offline ? WifiOff : gate.alertActive ? BellRing : Fence;

  return (
    <div className="flex flex-col gap-[18px]">
      {/* Slim status strip. No position sensor is fitted, so no open % here. */}
      <div className="rounded-[20px] bg-gate px-3.5 py-3 text-gate-foreground">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "flex size-9 flex-none items-center justify-center rounded-full bg-white",
              offline ? "text-slate-400" : gate.alertActive ? "text-destructive" : "text-gate",
            )}
          >
            <StripIcon className="size-[18px]" strokeWidth={2} />
          </span>
          <span className="flex-1 text-sm font-semibold">Main gate</span>
          {gate.alertActive ? (
            <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-destructive">Alarm</span>
          ) : (
            <span className="text-sm font-semibold">{offline ? "Offline" : "Online"}</span>
          )}
        </div>
      </div>

      {/* The button: the main thing */}
      <PressButton
        tone="gate"
        label="Press"
        hint="Open · Stop · Close"
        icon={<Fence className="size-7" strokeWidth={1.8} />}
        busy={busy}
        success={notice === "Gate button pressed"}
        disabled={offline}
        onPress={() => void run(press, "Gate button pressed")}
      />

      {/* Device status, same shape as the door buttons (status only, not tappable) */}
      <div className="flex flex-col gap-2">
        <DeviceStatus name="Transmitter" online={gate.online} />
        <DeviceStatus name="Receiver" online={gate.receiverOnline} />
      </div>

      {gate.alertActive && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(silence, "Buzzer silenced")}
          className="flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-card text-sm font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
        >
          <BellOff className="size-4" strokeWidth={1.8} />
          Silence buzzer
        </button>
      )}

      {notice && (
        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-success">
          <Check className="size-3.5" />
          {notice}
        </p>
      )}
      {error && <p className="text-center text-xs text-destructive">{error}</p>}
    </div>
  );
}

function DeviceStatus({ name, online }: { name: string; online: boolean }) {
  const Icon = online ? Wifi : WifiOff;
  return (
    <div className="flex h-[46px] w-full items-center justify-between gap-2 rounded-full border border-border bg-card py-0 pr-1.5 pl-4 text-[13px]">
      <span className="min-w-0 truncate font-medium">{name}</span>
      <span className="flex items-center gap-2">
        <span className={cn("text-xs", online ? "text-success" : "text-muted-foreground")}>{online ? "Online" : "Offline"}</span>
        <span
          className={cn(
            "flex size-[34px] flex-none items-center justify-center rounded-full",
            online ? "bg-success/15 text-success" : "bg-secondary text-muted-foreground",
          )}
        >
          <Icon className="size-3.5" strokeWidth={2} />
        </span>
      </span>
    </div>
  );
}
