import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BellRing, CircleCheck, Info, LoaderCircle, Upload, Volume2 } from "lucide-react";

import { PanelHeading, SectionHeading } from "@/components/SectionLabel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePolling } from "@/hooks/usePolling";
import { errorMessage } from "@/lib/api";
import { formatAgo, formatTime } from "@/lib/format";
import {
  GATE_DEVICE_LABELS,
  fetchGateEvents,
  fetchGateFirmware,
  fetchGateOverview,
  fetchGatePresses,
  fetchGateSettings,
  saveReceiverConfig,
  saveTransmitterConfig,
  testBuzzer,
  uploadGateFirmware,
} from "@/lib/gate";
import { cn } from "@/lib/utils";
import type {
  GateDevice,
  GateEvent,
  GateFirmwareStatus,
  GateOverview,
  GatePress,
  GateReceiverConfig,
  GateSettings,
  GateTransmitterConfig,
} from "@/types";

const OVERVIEW_POLL_MS = 3000;
const LOG_POLL_MS = 15000;
const NOTICE_MS = 4000;

type Notice = { tone: "success" | "error"; text: string };

const CARD = "rounded-[24px] border border-border bg-card p-4";

// Admin page for the gate (pressing it is on the Gate tab): watch the devices, see who pressed it and
// when the alarm went off, change device settings and upload firmware.
// While the old gate app still runs (overview.primary = false), settings and
// firmware are view-only here because the old app still owns them.
export function GateTab() {
  const [overview, setOverview] = useState<GateOverview | null>(null);
  const [presses, setPresses] = useState<GatePress[]>([]);
  const [events, setEvents] = useState<GateEvent[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      setOverview(await fetchGateOverview());
      setLoadError(null);
    } catch {
      setLoadError("Couldn't reach the server");
    }
  }, []);
  usePolling(loadOverview, OVERVIEW_POLL_MS);

  const loadLogs = useCallback(async () => {
    try {
      const [p, e] = await Promise.all([fetchGatePresses(30), fetchGateEvents(30)]);
      setPresses(p);
      setEvents(e);
    } catch {
      // Keep the last lists.
    }
  }, []);
  usePolling(loadLogs, LOG_POLL_MS);

  useEffect(() => {
    if (notice === null) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const primary = overview?.primary === true;

  return (
    <div className="flex flex-col gap-5">
      <SectionHeading label="Gate" title="Gate setup" />

      {loadError && <p className="rounded-[12px] bg-destructive/10 px-3 py-2 text-sm text-destructive">{loadError}</p>}
      {notice && (
        <p
          className={cn(
            "rounded-[12px] px-3 py-2 text-sm",
            notice.tone === "success" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
          )}
        >
          {notice.text}
        </p>
      )}

      {overview !== null && overview.enabled && !primary && (
        <div className="flex gap-2.5 rounded-[16px] border border-border bg-secondary/60 px-3.5 py-3 text-sm">
          <Info className="mt-0.5 size-4 flex-none text-muted-foreground" />
          <p className="text-muted-foreground">
            The old gate app is still running the alarm. Here you can watch the gate and press it. Device settings
            and firmware stay view-only until the old app is switched off.
          </p>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          {overview !== null && <DevicesPanel overview={overview} />}
          <PressesPanel presses={presses} />
          <AlarmPanel events={events} />
        </div>
        <div className="flex flex-col gap-5">
          <SettingsPanel primary={primary} enabled={overview?.enabled === true} onNotice={setNotice} />
          <FirmwarePanel primary={primary} onNotice={setNotice} />
        </div>
      </div>
    </div>
  );
}

function DevicesPanel({ overview }: { overview: GateOverview }) {
  return (
    <div className={CARD}>
      <PanelHeading title="Devices" />
      <div className="mt-3 flex flex-col divide-y divide-border">
        {overview.devices.filter((d) => d.device !== "position").map((d) => (
          <div key={d.device} className="flex items-center gap-3 py-2.5">
            <span className={cn("size-2.5 flex-none rounded-full", d.online ? "bg-success" : "bg-muted-foreground/40")} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{GATE_DEVICE_LABELS[d.device]}</div>
              <div className="truncate text-xs text-muted-foreground">
                {d.online ? "Online" : "Offline"}
                {d.firmwareVersion ? ` · v${d.firmwareVersion}` : ""}
                {d.lastSeenAt ? ` · seen ${formatAgo(d.lastSeenAt)}` : ""}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PressesPanel({ presses }: { presses: GatePress[] }) {
  return (
    <div className={CARD}>
      <PanelHeading title="All gate presses" />
      {presses.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nobody yet.</p>
      ) : (
        <div className="mt-3 flex flex-col divide-y divide-border">
          {presses.map((p) => (
            <div key={p.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{p.name ?? p.username}</div>
                <div className="text-xs text-muted-foreground">
                  {p.pressCount > 1 ? `${p.pressCount} presses` : "1 press"}
                </div>
              </div>
              <span className="flex-none rounded-full bg-secondary px-2.5 py-1.5 text-[11px] whitespace-nowrap text-muted-foreground">
                {formatTime(p.lastPressedAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AlarmPanel({ events }: { events: GateEvent[] }) {
  return (
    <div className={CARD}>
      <PanelHeading title="Alarm history" />
      {events.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No alarms yet.</p>
      ) : (
        <div className="mt-3 flex flex-col divide-y divide-border">
          {events.map((e) => (
            <div key={e.id} className="flex items-center gap-3 py-2.5">
              {e.event === "on" ? (
                <BellRing className="size-4 flex-none text-destructive" />
              ) : (
                <CircleCheck className="size-4 flex-none text-success" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{e.event === "on" ? "Alarm started" : "Alarm cleared"}</div>
                <div className="text-xs text-muted-foreground">
                  {e.receiverConfirmedAt ? "Buzzer confirmed" : "Buzzer did not confirm"}
                </div>
              </div>
              <span className="flex-none rounded-full bg-secondary px-2.5 py-1.5 text-[11px] whitespace-nowrap text-muted-foreground">
                {formatTime(e.timestamp)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  hint: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}

function NumberField({ label, hint, value, disabled, onChange }: NumberFieldProps) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium">{label}</span>
      <Input
        type="number"
        inputMode="numeric"
        value={Number.isFinite(value) ? value : ""}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="text-[11px] text-muted-foreground">{hint}</span>
    </label>
  );
}

interface SettingsPanelProps {
  primary: boolean;
  enabled: boolean;
  onNotice: (notice: Notice) => void;
}

function SettingsPanel({ primary, enabled, onNotice }: SettingsPanelProps) {
  const [settings, setSettings] = useState<GateSettings | null>(null);
  const [receiver, setReceiver] = useState<GateReceiverConfig | null>(null);
  const [transmitter, setTransmitter] = useState<GateTransmitterConfig | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await fetchGateSettings();
      setSettings(s);
      setReceiver(s.receiver);
      setTransmitter(s.transmitter);
    } catch {
      // Panel shows "Loading…" until it works.
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await action();
      onNotice({ tone: "success", text: success });
      await load();
    } catch (err) {
      onNotice({ tone: "error", text: errorMessage(err, "Couldn't save. Try again.") });
    } finally {
      setBusy(false);
    }
  };

  if (settings === null || receiver === null || transmitter === null) {
    return (
      <div className={CARD}>
        <PanelHeading title="Device settings" />
        <p className="mt-3 text-sm text-muted-foreground">Loading…</p>
      </div>
    );
  }

  const locked = !primary || busy;
  const setR = (key: keyof GateReceiverConfig) => (value: number) => setReceiver({ ...receiver, [key]: value });
  const setT = (key: keyof GateTransmitterConfig) => (value: number) => setTransmitter({ ...transmitter, [key]: value });

  const saveReceiver = (event: FormEvent) => {
    event.preventDefault();
    void run(() => saveReceiverConfig(receiver), "Buzzer settings saved. It plays the new pattern once.");
  };
  const saveTransmitter = (event: FormEvent) => {
    event.preventDefault();
    void run(() => saveTransmitterConfig(transmitter), "Gate sensor settings saved");
  };

  return (
    <div className={CARD}>
      <PanelHeading title="Device settings">
        <Button
          variant="outline"
          size="sm"
          disabled={!enabled || busy}
          onClick={() => void run(testBuzzer, "Buzzer test sent")}
        >
          <Volume2 />
          Test buzzer
        </Button>
      </PanelHeading>

      <form onSubmit={saveReceiver} className="mt-4 flex flex-col gap-3">
        <div className="text-sm font-semibold">Buzzer pattern</div>
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Beep length (ms)" hint="50–60000" value={receiver.beepOnMs} disabled={locked} onChange={setR("beepOnMs")} />
          <NumberField label="Gap between beeps (ms)" hint="0–60000" value={receiver.beepGapMs} disabled={locked} onChange={setR("beepGapMs")} />
          <NumberField label="Beeps per round" hint="1–50" value={receiver.beepsPerCycle} disabled={locked} onChange={setR("beepsPerCycle")} />
          <NumberField label="Pause between rounds (ms)" hint="0–60000" value={receiver.pauseMs} disabled={locked} onChange={setR("pauseMs")} />
          <NumberField
            label="Alarm keeps going for (ms)"
            hint="Must be longer than the sensor's ping"
            value={receiver.alertWindowMs}
            disabled={locked}
            onChange={setR("alertWindowMs")}
          />
          <NumberField
            label="Silence lasts (ms)"
            hint="0–3600000"
            value={receiver.acknowledgeCooldownMs}
            disabled={locked}
            onChange={setR("acknowledgeCooldownMs")}
          />
        </div>
        {primary && (
          <Button type="submit" disabled={busy} className="self-start">
            Save buzzer
          </Button>
        )}
      </form>

      <form onSubmit={saveTransmitter} className="mt-5 flex flex-col gap-3 border-t border-border pt-4">
        <div className="text-sm font-semibold">Gate sensor</div>
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Ping every (ms)" hint="500–6500" value={transmitter.pingIntervalMs} disabled={locked} onChange={setT("pingIntervalMs")} />
          <NumberField label="Ignore bounces under (ms)" hint="0–2000" value={transmitter.debounceMs} disabled={locked} onChange={setT("debounceMs")} />
        </div>
        {primary && (
          <Button type="submit" disabled={busy} className="self-start">
            Save gate sensor
          </Button>
        )}
      </form>
    </div>
  );
}

function FirmwarePanel({ primary, onNotice }: { primary: boolean; onNotice: (notice: Notice) => void }) {
  const [list, setList] = useState<GateFirmwareStatus[]>([]);
  const [device, setDevice] = useState<GateDevice>("transmitter");
  const [version, setVersion] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    try {
      setList(await fetchGateFirmware());
    } catch {
      // Keep the last list.
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const upload = async (event: FormEvent) => {
    event.preventDefault();
    if (file === null || version.trim() === "") return;
    setUploading(true);
    try {
      await uploadGateFirmware(device, file, version.trim());
      onNotice({ tone: "success", text: `${GATE_DEVICE_LABELS[device]} firmware ${version.trim()} sent. It updates by itself.` });
      setVersion("");
      setFile(null);
      await load();
    } catch (err) {
      onNotice({ tone: "error", text: errorMessage(err, "Upload failed. Try again.") });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className={CARD}>
      <PanelHeading title="Firmware" />
      <div className="mt-3 flex flex-col divide-y divide-border">
        {list.filter((f) => f.device !== "position").map((f) => (
          <div key={f.device} className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-sm font-medium">{GATE_DEVICE_LABELS[f.device]}</span>
            <span className="text-xs text-muted-foreground">{f.manifest ? `v${f.manifest.version}` : "None uploaded here"}</span>
          </div>
        ))}
      </div>

      {primary ? (
        <form onSubmit={(event) => void upload(event)} className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium">Device</span>
              <select
                value={device}
                onChange={(event) => setDevice(event.target.value as GateDevice)}
                className="h-9 rounded-[10px] border border-input bg-transparent px-2.5 text-sm dark:bg-input/30"
              >
                {(["transmitter", "receiver"] as GateDevice[]).map((d) => (
                  <option key={d} value={d}>
                    {GATE_DEVICE_LABELS[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium">Version</span>
              <Input value={version} placeholder="e.g. 1.4.0" onChange={(event) => setVersion(event.target.value)} />
            </label>
          </div>
          <Input type="file" accept=".bin" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <Button type="submit" disabled={uploading || file === null || version.trim() === ""} className="self-start">
            {uploading ? <LoaderCircle className="animate-spin" /> : <Upload />}
            Upload
          </Button>
        </form>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">Firmware updates still go through the old gate app for now.</p>
      )}
    </div>
  );
}
