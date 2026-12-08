import { useCallback, useEffect, useState } from "react";
import { Check, LayoutGrid, LoaderCircle, Lock, LockOpen, WifiOff } from "lucide-react";

import { ADMIN_SECTIONS, AdminSections, type AdminSection } from "@/components/AdminSections";
import { AppShell, type NavItem } from "@/components/AppShell";
import { GateCard } from "@/components/GateCard";
import { GateDoorSlider } from "@/components/GateDoorSlider";
import { PressButton } from "@/components/PressButton";
import { UnlockPinDialog } from "@/components/UnlockPinDialog";
import { isFinished, useCommandTracker } from "@/hooks/useCommandTracker";
import { useMemberAuth } from "@/hooks/useMemberAuth";
import { useNow } from "@/hooks/useNow";
import { usePolling } from "@/hooks/usePolling";
import { errorMessage } from "@/lib/api";
import { fetchMyGate, pressMyGate, silenceMyGate } from "@/lib/gate";
import { clearSession, setSession } from "@/lib/auth";
import { METHOD_LABELS } from "@/lib/events";
import { formatClockTime, initials } from "@/lib/format";
import { fetchMyActivity, fetchMyAdminToken, fetchMyProfile, fetchMyUnlock, unlockMyDoor } from "@/lib/member";
import { formatClock, isInsideOpenHours, nextLockTime } from "@/lib/schedule";
import type { Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { LoginPage } from "@/pages/LoginPage";
import type { AccessEvent, MemberDoor, MemberProfile } from "@/types";

const PROFILE_POLL_MS = 1500;
const ACTIVITY_POLL_MS = 20000;
const RESULT_SHOWN_MS = 5000;
const RECENT_COUNT = 3;
// The admin sign-in lasts a day; ask for a fresh one every hour.
const ADMIN_TOKEN_REFRESH_MS = 3_600_000;
const PICKED_DOOR_KEY = "smart-door-picked-door";

// "unlock" is the person's own page (door, and the gate if they have it); the rest are admin pages.
type View = "unlock" | AdminSection;

const NAV_ITEMS: ReadonlyArray<NavItem<View>> = [{ key: "unlock", label: "Unlock", icon: LockOpen }, ...ADMIN_SECTIONS];


function readPickedDoor(): string | null {
  try {
    return localStorage.getItem(PICKED_DOOR_KEY);
  } catch {
    return null;
  }
}

function savePickedDoor(id: string): void {
  try {
    localStorage.setItem(PICKED_DOOR_KEY, id);
  } catch {
    // Private mode — it just won't be remembered.
  }
}

interface UnlockPageProps {
  theme: Theme;
  onToggleTheme: () => void;
}

// "/" — the simple page: sign in once, see whether the door is locked, press
// Unlock. Doors that need a PIN ask for it first. The old PIN keypad lives at
// /keypad. People with admin access also get the admin pages in the bottom bar.
export function UnlockPage({ theme, onToggleTheme }: UnlockPageProps) {
  const { isAuthenticated, login, logout } = useMemberAuth();

  if (!isAuthenticated) {
    return (
      <LoginPage
        onLogin={login}
        theme={theme}
        onToggleTheme={onToggleTheme}
        subtitle="Sign in to unlock your door"
      />
    );
  }

  return <UnlockHome onLogout={() => {
    clearSession();
    logout();
  }} theme={theme} onToggleTheme={onToggleTheme} />;
}

function UnlockHome({
  onLogout,
  theme,
  onToggleTheme,
}: {
  onLogout: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const now = useNow(15000);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [activity, setActivity] = useState<AccessEvent[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(readPickedDoor);
  const [pinOpen, setPinOpen] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  // "unlock" = this page; otherwise an admin page (only for people with admin access).
  const [view, setView] = useState<View>("unlock");
  const [adminReady, setAdminReady] = useState(false);
  const { command, track, reset } = useCommandTracker(fetchMyUnlock, { pollMs: 0 });

  const loadProfile = useCallback(async () => {
    try {
      setProfile(await fetchMyProfile());
      setLoadError(null);
    } catch {
      setLoadError("Couldn't reach the server");
    }
  }, []);
  usePolling(loadProfile, PROFILE_POLL_MS);

  const loadActivity = useCallback(async () => {
    try {
      setActivity(await fetchMyActivity(40));
    } catch {
      // Keep the last list.
    }
  }, []);
  usePolling(loadActivity, ACTIVITY_POLL_MS);

  const isAdmin = profile?.isAdmin === true;
  const refreshAdminToken = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const { token, username } = await fetchMyAdminToken();
      setSession(token, username);
      setAdminReady(true);
    } catch {
      // Keep whatever sign-in we had; the admin pages show the error.
    }
  }, [isAdmin]);
  usePolling(refreshAdminToken, ADMIN_TOKEN_REFRESH_MS);

  // Admin access taken away: drop the admin sign-in and go back to Unlock.
  useEffect(() => {
    if (profile !== null && !profile.isAdmin && adminReady) {
      clearSession();
      setAdminReady(false);
      setView("unlock");
    }
  }, [profile, adminReady]);

  useEffect(() => {
    if (command === null || !isFinished(command.status)) return;
    const timer = window.setTimeout(() => {
      reset();
      void loadActivity();
    }, RESULT_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [command, reset, loadActivity]);

  useEffect(() => {
    if (requestError === null) return;
    const timer = window.setTimeout(() => setRequestError(null), RESULT_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [requestError]);

  const doors = profile?.doors ?? [];
  const door: MemberDoor | null = doors.find((candidate) => candidate.id === pickedId) ?? doors[0] ?? null;

  const opening = command !== null && !isFinished(command.status);
  const unlockConfirmed =
    command?.status === "sent" || command?.status === "in_progress" || command?.status === "succeeded";
  const failed = command !== null && isFinished(command.status) && !unlockConfirmed;

  const offline = door !== null && !door.online;
  const doorOpen = door?.online === true && door.doorOpen === true;
  const unlocked = door?.online === true && door.locked === false;
  const isOpen = doorOpen || unlocked || unlockConfirmed;

  // Unlocked because it is working hours (the door's weekly open hours), not
  // because someone just pressed Unlock: nothing to press until it locks again.
  const workingHours = door !== null && !offline && isOpen && !opening && isInsideOpenHours(door.schedule, now);

  const stateText =
    door === null ? "" : offline ? "Offline" : workingHours ? "Working hours" : doorOpen ? "Door open" : isOpen ? "Unlocked" : "Locked";
  const blocked = door === null || offline || (door.pinRequired && !door.pinSet);

  const startUnlock = useCallback(
    async (target: MemberDoor, pin?: string): Promise<string | null> => {
      setRequestError(null);
      try {
        track(await unlockMyDoor(target, pin));
        return null;
      } catch (err) {
        const text = errorMessage(err, "Couldn't reach the door. Try again.");
        setRequestError(text);
        return text;
      }
    },
    [track],
  );

  const press = () => {
    if (door === null) return;
    if (door.pinRequired) setPinOpen(true);
    else void startUnlock(door);
  };

  const pick = (id: string) => {
    savePickedDoor(id);
    setPickedId(id);
    reset();
    setRequestError(null);
  };

  const lockAt = door ? formatClock(nextLockTime(door.schedule, now)) : "";
  const recent = door ? activity.filter((event) => event.type === "granted" && event.doorId === door.id).slice(0, RECENT_COUNT) : [];

  const HeroIcon = offline ? WifiOff : isOpen ? LockOpen : Lock;

  const gateAccess = profile?.gateAccess === true;
  // Gate on top: you reach the gate before the door.
  const gateBlock = gateAccess ? <GateCard load={fetchMyGate} press={pressMyGate} silence={silenceMyGate} /> : null;
  const chips = (
    <>
          {doors.length > 1 && (
            <div className="flex flex-col gap-2">
              {doors.map((candidate) => {
                const on = candidate.id === door?.id;
                const candidateOpen = candidate.online && candidate.locked === false;
                const ChipIcon = !candidate.online ? WifiOff : candidateOpen ? LockOpen : Lock;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => pick(candidate.id)}
                    className={cn(
                      "flex h-[46px] w-full items-center justify-between gap-2 rounded-full py-0 pr-1.5 pl-4 text-left text-[13px] transition-colors",
                      on
                        ? "bg-primary font-medium text-primary-foreground"
                        : "border border-border bg-card text-muted-foreground",
                    )}
                  >
                    <span className="min-w-0 truncate">{candidate.name}</span>
                    <span
                      className={cn(
                        "flex size-[34px] flex-none items-center justify-center rounded-full",
                        on ? "bg-white text-primary" : "bg-secondary",
                      )}
                    >
                      <ChipIcon className="size-3.5" strokeWidth={2} />
                    </span>
                  </button>
                );
              })}
            </div>
          )}

    </>
  );

  return (
    <AppShell
      name={profile?.name ?? "there"}
      theme={theme}
      onToggleTheme={onToggleTheme}
      onLogout={onLogout}
      nav={isAdmin ? { items: NAV_ITEMS, active: view, onGo: setView } : undefined}
    >
      {view !== "unlock" ? (
        isAdmin && adminReady ? (
          <AdminSections section={view} onGo={setView} />
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">Opening the admin panel…</p>
        )
      ) : profile === null ? (
        <p className="py-16 text-center text-sm text-muted-foreground">{loadError ?? "Loading…"}</p>
      ) : door === null ? (
        gateBlock ?? (
          <p className="mx-auto max-w-xs py-16 text-center text-sm text-muted-foreground">
            You can't open any door yet. Ask your admin to switch one on for you.
          </p>
        )
      ) : (
        <div className="flex flex-col gap-[18px]">
          <GateDoorSlider gate={gateBlock}>
          <div className="flex flex-col gap-[18px]">
          {/* Slim status strip, same size as the gate's, so both buttons sit in the same place */}
          <div className="rounded-[20px] bg-primary px-3.5 py-3 text-primary-foreground">
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  "flex size-9 flex-none items-center justify-center rounded-full bg-white",
                  offline ? "text-slate-400" : isOpen ? "text-success" : "text-primary",
                )}
              >
                {opening ? (
                  <LoaderCircle className="size-[18px] animate-spin" strokeWidth={2} />
                ) : (
                  <HeroIcon className="size-[18px]" strokeWidth={2} />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{door.name}</span>
              <span className="text-sm font-semibold whitespace-nowrap">{opening ? "Opening…" : stateText}</span>
            </div>
          </div>

          {/* The one button: always in the same place. Greyed out while already unlocked. */}
          <div className="flex flex-col gap-2">
            <PressButton
              tone="door"
              label="Unlock"
              hint="Open door"
              icon={<LockOpen className="size-7" strokeWidth={1.8} />}
              busy={opening}
              success={command !== null && !failed}
              disabled={blocked || (isOpen && !opening)}
              onPress={press}
            />
            {workingHours ? (
              <p className="flex items-center justify-center gap-1.5 text-center text-xs font-medium text-success">
                <Check className="size-3.5" strokeWidth={2.5} />
                Unlocked until {lockAt}
              </p>
            ) : isOpen && !opening && !offline ? (
              <p className="flex items-center justify-center gap-1.5 text-center text-xs font-medium text-success">
                <Check className="size-3.5" strokeWidth={2.5} />
                {doorOpen ? "Door is open" : "Unlocked. Push the door within 5 seconds."}
              </p>
            ) : null}
            {failed && <p className="text-center text-xs text-destructive">{command?.message ?? "The door didn't respond."}</p>}
            {requestError && <p className="text-center text-xs text-destructive">{requestError}</p>}
            {loadError && <p className="text-center text-xs text-destructive">{loadError}</p>}
          </div>

          {chips}

          </div>
          </GateDoorSlider>

          {/* Their own recent opens at this door */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold">Your recent opens</span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setView("log")}
                  className="flex items-center gap-1 text-[13px] text-muted-foreground"
                >
                  <LayoutGrid className="size-3.5" />
                  See all
                </button>
              )}
            </div>
            {recent.length === 0 ? (
              <p className="rounded-[20px] border border-border bg-card px-4 py-5 text-center text-sm text-muted-foreground">
                Nothing yet. Your opens at this door show up here.
              </p>
            ) : (
              recent.map((event) => (
                <div key={event.id} className="flex items-center gap-3 rounded-[20px] border border-border bg-card px-3.5 py-3">
                  <span className="flex size-[42px] flex-none items-center justify-center rounded-full bg-accent text-[13px] font-semibold text-accent-foreground">
                    {initials(event.memberName ?? profile.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{event.memberName ?? profile.name}</div>
                    <div className="truncate text-xs text-muted-foreground">Opened via {METHOD_LABELS[event.method].toLowerCase()}</div>
                  </div>
                  <span className="flex-none rounded-full bg-secondary px-2.5 py-1.5 text-[11px] whitespace-nowrap text-muted-foreground">
                    {formatClockTime(event.occurredAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {pinOpen && door && (
        <UnlockPinDialog
          door={door}
          onClose={() => setPinOpen(false)}
          onSubmit={async (pin) => {
            const problem = await startUnlock(door, pin);
            if (problem === null) setPinOpen(false);
            return problem;
          }}
        />
      )}
    </AppShell>
  );
}
