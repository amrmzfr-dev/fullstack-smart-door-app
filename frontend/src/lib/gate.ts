import { apiGet, apiPost, apiPut, apiUpload } from "@/lib/api";
import type {
  GateDevice,
  GateEvent,
  GateFirmwareManifest,
  GateFirmwareStatus,
  GateOverview,
  GatePositionConfig,
  GatePress,
  GateReceiverConfig,
  GateSettings,
  GateTransmitterConfig,
  MemberGate,
} from "@/types";

export const GATE_DEVICE_LABELS: Record<GateDevice, string> = {
  transmitter: "Gate sensor",
  receiver: "Buzzer",
  position: "Position sensor",
};

// ---- A person with gate access (their own sign-in) ----

export function fetchMyGate(): Promise<MemberGate> {
  return apiGet<MemberGate>("/member/gate");
}

export function fetchMyGatePresses(limit = 10): Promise<GatePress[]> {
  return apiGet<GatePress[]>(`/member/gate/presses?limit=${limit}`);
}

export function pressMyGate(): Promise<unknown> {
  return apiPost("/member/gate/press");
}

export function silenceMyGate(): Promise<unknown> {
  return apiPost("/member/gate/silence");
}

// ---- Admin ----

export function fetchGateOverview(): Promise<GateOverview> {
  return apiGet<GateOverview>("/gate");
}

export function fetchGateEvents(limit = 50): Promise<GateEvent[]> {
  return apiGet<GateEvent[]>(`/gate/events?limit=${limit}`);
}

export function fetchGatePresses(limit = 50): Promise<GatePress[]> {
  return apiGet<GatePress[]>(`/gate/presses?limit=${limit}`);
}

export function pressGate(): Promise<unknown> {
  return apiPost("/gate/press");
}

export function silenceGate(): Promise<unknown> {
  return apiPost("/gate/silence");
}

export function testBuzzer(): Promise<unknown> {
  return apiPost("/gate/settings/receiver/test");
}

export function fetchGateSettings(): Promise<GateSettings> {
  return apiGet<GateSettings>("/gate/settings");
}

export function saveReceiverConfig(config: GateReceiverConfig): Promise<GateReceiverConfig> {
  return apiPut<GateReceiverConfig>("/gate/settings/receiver", config);
}

export function saveTransmitterConfig(config: GateTransmitterConfig): Promise<GateTransmitterConfig> {
  return apiPut<GateTransmitterConfig>("/gate/settings/transmitter", config);
}

export function calibrateGate(step: "closed" | "open"): Promise<GatePositionConfig> {
  return apiPost<GatePositionConfig>(`/gate/settings/position/${step}`);
}

export function fetchGateFirmware(): Promise<GateFirmwareStatus[]> {
  return apiGet<GateFirmwareStatus[]>("/gate-firmware");
}

export function uploadGateFirmware(device: GateDevice, file: File, version: string): Promise<GateFirmwareManifest> {
  const form = new FormData();
  form.append("file", file);
  form.append("version", version);
  return apiUpload<GateFirmwareManifest>(`/gate-firmware/${device}`, form);
}

// "Open 40%", "Closed", "Fully open", or "Position unknown".
export function describePosition(percentOpen: number, positionKnown: boolean): string {
  if (!positionKnown || percentOpen < 0) return "Position unknown";
  if (percentOpen <= 2) return "Closed";
  if (percentOpen >= 98) return "Fully open";
  return `Open ${percentOpen}%`;
}
