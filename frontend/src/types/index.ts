// Enum strings match the backend's snake_case JSON enums.

export type AccessEventType =
  | "granted"
  | "denied"
  | "forced_open"
  | "left_open"
  | "door_opened"
  | "door_closed"
  | "sign_in"
  | "sign_in_failed";

export type AccessMethod =
  | "none"
  | "keypad"
  | "fingerprint"
  | "exit_button"
  | "remote"
  | "app_pin"
  | "phone_fingerprint"
  | "account";

export type CommandType = "unlock" | "enroll_fingerprint" | "delete_fingerprint";

export type CommandStatus =
  | "pending"
  | "sent"
  | "in_progress"
  | "succeeded"
  | "failed"
  | "expired"
  | "cancelled";

// Reported by the firmware while enrolling (see enrollSetStep in main.cpp).
export type EnrollStep = "place_finger" | "remove_finger" | "place_again" | "saving";

// The signed-in admin. passwordHint is e.g. "sh*******26" (null until their
// next sign-in on accounts that predate hints).
export interface Me {
  username: string;
  passwordHint: string | null;
}

export interface LoginResponse {
  token: string;
  username: string;
}

// Weekly open hours: the door stays unlocked from..until ("HH:mm", door's
// local time) on these days (0 = Monday ... 6 = Sunday).
export interface DoorSchedule {
  enabled: boolean;
  from: string;
  until: string;
  days: number[];
  utcOffsetMinutes: number;
  // Locked again inside the open hours on these days (e.g. Friday 13:00 - 14:15).
  breakEnabled: boolean;
  breakFrom: string;
  breakUntil: string;
  breakDays: number[];
}

// A door (one controller) as the admin sees it. Live state is null while the
// door is offline or has never connected. Never the PIN or key itself.
export interface Door {
  id: string;
  name: string;
  online: boolean;
  lastSeenAt: string | null;
  doorOpen: boolean | null;
  locked: boolean | null;
  fingerprintReady: boolean | null;
  templateCount: number | null;
  firmwareVersion: string | null;
  ipAddress: string | null;
  rssi: number | null;
  pinSet: boolean;
  pinUpdatedAt: string | null;
  createdAt: string;
  schedule: DoorSchedule;
  // On: a signed-in person types the PIN to open this door from their account.
  // Off: they just press Unlock.
  pinRequired: boolean;
  geofence: DoorGeofence;
}

// The circle around a door a phone must be inside to unlock it from an account.
export interface DoorGeofence {
  enabled: boolean;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
}

// What goes into a door controller's secrets.h — shown once.
export interface DoorSetup {
  door: Door;
  deviceKey: string;
  mqttHost: string | null;
  mqttPort: number | null;
  mqttPassword: string | null;
}

// Stored on one door's sensor, so it only works on that door.
export interface Fingerprint {
  id: string;
  doorId: string;
  slot: number;
  label: string;
  enrolledAt: string;
}

export interface PhoneKey {
  id: string;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface Member {
  id: string;
  name: string;
  enabled: boolean;
  // Doors this person may open.
  doorIds: string[];
  fingerprints: Fingerprint[];
  phones: PhoneKey[];
  createdAt: string;
  // Sign-in for the /account page (null username = no account yet).
  username: string | null;
  passwordHint: string | null;
  accountCreatedAt: string | null;
  lastLoginAt: string | null;
  // Can also open the admin panel from their account page.
  isAdmin: boolean;
  // Can press the gate from their Unlock page (off by default).
  gateAccess: boolean;
}

export interface DeviceCommand {
  id: string;
  type: CommandType;
  status: CommandStatus;
  slot: number | null;
  step: string | null;
  message: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccessEvent {
  id: string;
  type: AccessEventType;
  method: AccessMethod;
  memberId: string | null;
  memberName: string | null;
  doorId: string | null;
  doorName: string | null;
  username: string | null;
  fingerprintSlot: number | null;
  occurredAt: string;
}

// ---- Public keypad app ----

// A door in the keypad app's picker. doorOpen / locked are null while it's
// offline.
export interface PublicDoor {
  id: string;
  name: string;
  online: boolean;
  doorOpen: boolean | null;
  locked: boolean | null;
}

// Deliberately no name: the keypad app never says who opened the door.
export interface UnlockProgress {
  id: string;
  status: CommandStatus;
  message: string | null;
}

// `options` is WebAuthn JSON (binary fields base64url) — see lib/webauthn.ts.
export interface WebAuthnChallenge<TOptions> {
  flowId: string;
  options: TOptions;
}

export interface PhoneSetupResult {
  id: string;
  label: string;
}

// ---- Phone fingerprint setup (one-time link) ----

export interface PhoneInvite {
  token: string;
  expiresAt: string;
}

// What the phone shows before scanning.
export interface PhoneInviteInfo {
  memberName: string;
  expiresAt: string;
}

// ---- Admin overview numbers ----

export interface DayStat {
  date: string;
  granted: number;
  denied: number;
  alarms: number;
}

export interface MethodStat {
  method: AccessMethod;
  count: number;
}

export interface DoorStat {
  doorId: string | null;
  name: string;
  granted: number;
  denied: number;
}

export interface PersonStat {
  memberId: string;
  name: string;
  count: number;
  lastAt: string;
}

export interface HourStat {
  hour: number;
  count: number;
}

export interface Stats {
  members: number;
  membersEnabled: number;
  membersWithAccount: number;
  membersWithPhone: number;
  membersWithFingerprint: number;
  doors: number;
  doorsOnline: number;
  doorsPinRequired: number;
  doorsWithOpenHours: number;
  grantedToday: number;
  deniedToday: number;
  alarmsToday: number;
  signInsToday: number;
  activePeopleToday: number;
  days: DayStat[];
  methods: MethodStat[];
  perDoor: DoorStat[];
  topPeople: PersonStat[];
  hours: HourStat[];
}

// ---- A person's own account (/account) ----

export interface MemberLoginResponse {
  token: string;
  name: string;
  username: string;
}

export interface MemberDoor {
  id: string;
  name: string;
  online: boolean;
  doorOpen: boolean | null;
  locked: boolean | null;
  pinRequired: boolean;
  pinSet: boolean;
  schedule: DoorSchedule;
  // On: the phone's location is checked when unlocking.
  geofenceEnabled: boolean;
}

export interface MemberProfile {
  id: string;
  name: string;
  username: string;
  passwordHint: string | null;
  lastLoginAt: string | null;
  isAdmin: boolean;
  gateAccess: boolean;
  phones: number;
  fingerprints: number;
  doors: MemberDoor[];
}

// ---- Gate ----

export type GateDevice = "transmitter" | "receiver" | "position";

export interface GateDeviceStatus {
  device: GateDevice;
  online: boolean;
  lastSeenAt: string | null;
  firmwareVersion: string | null;
  ipAddress: string | null;
}

export interface GatePosition {
  // 0-100, or -1 when unknown.
  percentOpen: number;
  positionKnown: boolean;
  rawAngle: number | null;
  cumulativeTicks: number | null;
  magnetOk: boolean | null;
  updatedAt: string | null;
}

export interface GateOverview {
  enabled: boolean;
  // false while the old gate app is still running: settings and firmware are read-only here.
  primary: boolean;
  alertActive: boolean;
  alertUpdatedAt: string | null;
  position: GatePosition;
  devices: GateDeviceStatus[];
}

export interface MemberGate {
  enabled: boolean;
  // The transmitter (gate controller).
  online: boolean;
  // The receiver (buzzer).
  receiverOnline: boolean;
  alertActive: boolean;
  position: GatePosition;
}

export interface GateEvent {
  id: string;
  event: "on" | "off";
  timestamp: string;
  relayedAt: string | null;
  receiverConfirmedAt: string | null;
}

export interface GatePress {
  id: string;
  username: string;
  name: string | null;
  firstPressedAt: string;
  lastPressedAt: string;
  pressCount: number;
}

export interface GateReceiverConfig {
  beepOnMs: number;
  beepGapMs: number;
  pauseMs: number;
  beepsPerCycle: number;
  alertWindowMs: number;
  acknowledgeCooldownMs: number;
}

export interface GateTransmitterConfig {
  pingIntervalMs: number;
  debounceMs: number;
}

export interface GatePositionConfig {
  rawClosed: number;
  rawOpen: number;
  openTicksSpan: number;
  pollIntervalMs: number;
  closedCumulativeTicksAtCalibration: number | null;
}

export interface GateSettings {
  receiver: GateReceiverConfig;
  transmitter: GateTransmitterConfig;
  position: GatePositionConfig;
}

export interface GateFirmwareManifest {
  version: string;
  url: string;
  md5: string;
}

export interface GateFirmwareStatus {
  device: GateDevice;
  manifest: GateFirmwareManifest | null;
}
