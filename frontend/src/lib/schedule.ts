import type { DoorSchedule } from "@/types";

// Day numbers match the backend: 0 = Monday ... 6 = Sunday.
export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function formatClock(value: string): string {
  const [hours, minutes] = value.split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  const twelve = hours % 12 === 0 ? 12 : hours % 12;
  return `${twelve}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

export function describeDays(days: number[]): string {
  if (days.length === 7) return "every day";
  if (days.join() === "0,1,2,3,4") return "Monday to Friday";
  if (days.length === 0) return "no days";
  return days.map((day) => DAY_NAMES[day]).join(", ");
}

// "Locked 1:00 PM – 2:15 PM on Fri" (null when there is no break).
export function describeBreak(schedule: DoorSchedule): string | null {
  if (!schedule.breakEnabled || schedule.breakDays.length === 0) return null;
  return `Locked ${formatClock(schedule.breakFrom)} – ${formatClock(schedule.breakUntil)} on ${describeDays(schedule.breakDays)}`;
}

// One plain sentence for a door's open hours.
export function describeSchedule(schedule: DoorSchedule): string {
  if (!schedule.enabled) return "No open hours — opens only with a PIN, fingerprint or phone";
  const hours = `Unlocked ${formatClock(schedule.from)} – ${formatClock(schedule.until)}, ${describeDays(schedule.days)}`;
  const pause = describeBreak(schedule);
  return pause ? `${hours}. ${pause}` : hours;
}

function toMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

// Day (0 = Monday) and minutes since midnight in the door's own time zone.
function localNow(schedule: DoorSchedule, nowMs: number): { day: number; minutes: number } {
  const local = new Date(nowMs + schedule.utcOffsetMinutes * 60_000);
  // getUTCDay: 0 = Sunday, so shift to 0 = Monday.
  return { day: (local.getUTCDay() + 6) % 7, minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

function breakToday(schedule: DoorSchedule, day: number): boolean {
  return schedule.breakEnabled && schedule.breakDays.includes(day);
}

// Is it the break right now (inside the open hours, but locked)?
export function isInsideBreak(schedule: DoorSchedule, nowMs: number): boolean {
  if (!schedule.enabled) return false;
  const { day, minutes } = localNow(schedule, nowMs);
  if (!schedule.days.includes(day) || !breakToday(schedule, day)) return false;
  return minutes >= toMinutes(schedule.breakFrom) && minutes < toMinutes(schedule.breakUntil);
}

// Is the door inside its open hours right now (in the door's own time zone)?
export function isInsideOpenHours(schedule: DoorSchedule, nowMs: number): boolean {
  if (!schedule.enabled) return false;
  const { day, minutes } = localNow(schedule, nowMs);
  if (!schedule.days.includes(day)) return false;
  if (minutes < toMinutes(schedule.from) || minutes >= toMinutes(schedule.until)) return false;
  return !isInsideBreak(schedule, nowMs);
}

// When the door next locks today: the start of today's break if it is still
// ahead, otherwise the end of the open hours. "HH:mm".
export function nextLockTime(schedule: DoorSchedule, nowMs: number): string {
  const { day, minutes } = localNow(schedule, nowMs);
  const breakFrom = toMinutes(schedule.breakFrom);
  if (breakToday(schedule, day) && minutes < breakFrom && breakFrom < toMinutes(schedule.until)) {
    return schedule.breakFrom;
  }
  return schedule.until;
}

export interface OpenHoursProgress {
  // 0-100: how far through today's open hours we are.
  percent: number;
  // "6h 18m left"
  remaining: string;
}

// How far through today's open hours the door is (null outside them).
export function openHoursProgress(schedule: DoorSchedule, nowMs: number): OpenHoursProgress | null {
  if (!isInsideOpenHours(schedule, nowMs)) return null;
  const { minutes } = localNow(schedule, nowMs);
  const from = toMinutes(schedule.from);
  const until = toMinutes(schedule.until);
  const left = toMinutes(nextLockTime(schedule, nowMs)) - minutes;
  return {
    percent: Math.min(100, Math.max(0, ((minutes - from) / (until - from)) * 100)),
    remaining: left >= 60 ? `${Math.floor(left / 60)}h ${left % 60}m left` : `${left}m left`,
  };
}
