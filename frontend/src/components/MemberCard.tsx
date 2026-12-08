import { useState } from "react";
import { ChevronDown, DoorClosed, FingerprintPattern, History, KeyRound, Plus, Smartphone, Trash2, UserRound, X } from "lucide-react";

import { ShareButtons } from "@/components/ShareButtons";
import { Switch } from "@/components/Switch";
import { Button } from "@/components/ui/button";
import { formatAgo, initials } from "@/lib/format";
import { buildShareMessage } from "@/lib/share";
import { cn } from "@/lib/utils";
import type { Door, Fingerprint, Member, PhoneKey } from "@/types";

interface MemberCardProps {
  member: Member;
  doors: Door[];
  busy: boolean;
  onToggleEnabled: (enabled: boolean) => void;
  onToggleDoor: (door: Door, allowed: boolean) => void;
  onAddFingerprint: (door: Door) => void;
  onDeleteFingerprint: (fingerprint: Fingerprint) => void;
  onSetUpPhone: () => void;
  onDeletePhone: (phone: PhoneKey) => void;
  onDelete: () => void;
  onManageAccount: () => void;
  onRemoveAccount: () => void;
  onToggleAdmin: (isAdmin: boolean) => void;
  onToggleGate: (gateAccess: boolean) => void;
  onHistory: () => void;
}

export function MemberCard({
  member,
  doors,
  busy,
  onToggleEnabled,
  onToggleDoor,
  onAddFingerprint,
  onDeleteFingerprint,
  onSetUpPhone,
  onDeletePhone,
  onDelete,
  onManageAccount,
  onRemoveAccount,
  onToggleAdmin,
  onToggleGate,
  onHistory,
}: MemberCardProps) {
  const allowedDoors = doors.filter((door) => member.doorIds.includes(door.id));
  // Dropdown style: each person is one tidy row; tap to open the details.
  const [open, setOpen] = useState(false);

  return (
    <div className={cn("border-b border-border transition-opacity last:border-b-0", !member.enabled && "opacity-70")}>
      <div className="flex items-center gap-3 px-4 py-3.5">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Show"} details for ${member.name}`}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <div className="flex size-10 flex-none items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
            {initials(member.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{member.name}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {!member.enabled
                ? "Disabled — can't open any door"
                : `${member.username ? `@${member.username} · ` : "No sign-in · "}${allowedDoors.length} of ${doors.length} ${doors.length === 1 ? "door" : "doors"}`}
            </p>
          </div>
          <span
            className={cn(
              "flex-none rounded-md px-2 py-[3px] text-[11px] font-medium",
              member.isAdmin ? "bg-accent text-accent-foreground" : "bg-secondary text-muted-foreground",
            )}
          >
            {member.isAdmin ? "Admin" : "Member"}
          </span>
          <ChevronDown
            className={cn("size-[18px] flex-none text-muted-foreground transition-transform", open && "rotate-180")}
          />
        </button>
        <Switch
          checked={member.enabled}
          disabled={busy}
          onChange={onToggleEnabled}
          label={member.enabled ? `Disable ${member.name}` : `Enable ${member.name}`}
        />
      </div>

      {open && (
        <div className="space-y-3 px-4 pb-4">
      {/* Their sign-in for the /account page */}
      <div className="space-y-2 rounded-[14px] border border-border bg-soft p-3">
        <div className="flex items-center gap-3">
          <UserRound className="size-4 flex-none text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Account</p>
            <p className="truncate text-xs text-muted-foreground">
              {member.username === null
                ? "No sign-in — they can't use the account page"
                : member.lastLoginAt
                  ? `${member.username} · last signed in ${formatAgo(member.lastLoginAt)}`
                  : `${member.username} · never signed in yet`}
            </p>
          </div>
          <Button variant="outline" size="sm" disabled={busy} onClick={onManageAccount}>
            {member.username === null ? <Plus /> : <KeyRound />}
            {member.username === null ? "Create" : "Change"}
          </Button>
        </div>
        {member.username !== null && (
          <div className="flex flex-wrap items-center gap-2 pl-7">
            {member.passwordHint && (
              <span className="font-mono text-xs text-muted-foreground">Password: {member.passwordHint}</span>
            )}
            <Button variant="ghost" size="xs" disabled={busy} onClick={onRemoveAccount}>
              Remove sign-in
            </Button>
          </div>
        )}
        {member.username !== null && (
          <div className="flex flex-wrap items-center gap-2 pl-7">
            <span className="text-xs text-muted-foreground">Send sign-in:</span>
            <ShareButtons
              size="small"
              message={buildShareMessage(member.name, member.username, null, member.isAdmin)}
            />
          </div>
        )}
        {member.username !== null && (
          <div className="flex items-center gap-3 pl-7">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Admin panel</p>
              <p className="text-xs text-muted-foreground">
                {member.isAdmin
                  ? "On — they see the admin bar under Unlock on their phone."
                  : "Off — they can only unlock doors."}
              </p>
            </div>
            <Switch
              checked={member.isAdmin}
              disabled={busy}
              label={`Let ${member.name} use the admin panel`}
              onChange={onToggleAdmin}
            />
          </div>
        )}
        {member.username !== null && (
          <div className="flex items-center gap-3 pl-7">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Gate</p>
              <p className="text-xs text-muted-foreground">
                {member.gateAccess
                  ? "On — they can open and close the gate from their phone."
                  : "Off — no gate button for them."}
              </p>
            </div>
            <Switch
              checked={member.gateAccess}
              disabled={busy}
              label={`Let ${member.name} use the gate`}
              onChange={onToggleGate}
            />
          </div>
        )}
      </div>

      {/* Which doors this person may open */}
      <div className="space-y-2 rounded-[14px] border border-border bg-soft p-3">
        <div className="flex items-center gap-3">
          <DoorClosed className="size-4 flex-none text-muted-foreground" />
          <p className="text-sm font-semibold">Doors</p>
        </div>
        <div className="space-y-1.5 pl-7">
          {doors.map((door) => {
            const allowed = member.doorIds.includes(door.id);
            return (
              <div key={door.id} className="flex items-center gap-2">
                <span className={cn("min-w-0 flex-1 truncate text-sm", !allowed && "text-muted-foreground")}>
                  {door.name}
                </span>
                <Switch
                  checked={allowed}
                  disabled={busy}
                  onChange={(next) => onToggleDoor(door, next)}
                  label={allowed ? `Stop ${member.name} opening ${door.name}` : `Let ${member.name} open ${door.name}`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Fingerprints — each one lives on one door's sensor */}
      <div className="space-y-2 rounded-[14px] border border-border bg-soft p-3">
        <div className="flex items-center gap-3">
          <FingerprintPattern className="size-4 flex-none text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Fingerprints</p>
            <p className="text-xs text-muted-foreground">Scanned on each door's own sensor</p>
          </div>
        </div>
        {allowedDoors.length === 0 ? (
          <p className="pl-7 text-xs text-muted-foreground">Switch on a door above to add fingerprints for it.</p>
        ) : (
          <div className="space-y-2 pl-7">
            {allowedDoors.map((door) => {
              const onThisDoor = member.fingerprints.filter((fingerprint) => fingerprint.doorId === door.id);
              return (
                <div key={door.id} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
                      {door.name}
                    </span>
                    <Button variant="outline" size="xs" disabled={busy} onClick={() => onAddFingerprint(door)}>
                      <Plus />
                      Add
                    </Button>
                  </div>
                  {onThisDoor.length === 0 ? (
                    <p className="text-xs text-muted-foreground">None yet</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {onThisDoor.map((fingerprint) => (
                        <span
                          key={fingerprint.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card py-1 pr-1 pl-2.5 text-xs font-semibold"
                        >
                          {fingerprint.label}
                          <span className="font-mono text-[10px] text-muted-foreground">#{fingerprint.slot}</span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onDeleteFingerprint(fingerprint)}
                            aria-label={`Remove ${fingerprint.label}`}
                            className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/15 hover:text-destructive disabled:opacity-50"
                          >
                            <X className="size-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Phones (their own fingerprint / face unlock) — work on every door above */}
      <div className="space-y-2 rounded-[14px] border border-border bg-soft p-3">
        <div className="flex items-center gap-3">
          <Smartphone className="size-4 flex-none text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Phones</p>
            <p className="text-xs text-muted-foreground">
              {member.phones.length === 0
                ? "None set up"
                : `${member.phones.length} set up — opens any door switched on above`}
            </p>
          </div>
          <Button variant="outline" size="sm" disabled={busy} onClick={onSetUpPhone}>
            <Plus />
            Set up
          </Button>
        </div>
        {member.phones.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pl-7">
            {member.phones.map((phone) => (
              <span
                key={phone.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card py-1 pr-1 pl-2.5 text-xs font-semibold"
              >
                {phone.label}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDeletePhone(phone)}
                  aria-label={`Remove ${phone.label}`}
                  className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/15 hover:text-destructive disabled:opacity-50"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onHistory}>
          <History />
          History
        </Button>
        <Button variant="destructive" size="sm" disabled={busy} onClick={onDelete}>
          <Trash2 />
          Delete person
        </Button>
      </div>
        </div>
      )}
    </div>
  );
}
