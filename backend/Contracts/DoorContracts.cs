using SmartDoor.Api.Models;
using SmartDoor.Api.Services;

namespace SmartDoor.Api.Contracts;

public sealed record CreateDoorRequest(string Name);
public sealed record RenameDoorRequest(string Name);

// Weekly open hours. From / Until are "HH:mm" in the door's local time; Days
// are 0 = Monday ... 6 = Sunday. The break locks the door again inside the
// open hours on its own days (e.g. Friday 13:00 - 14:15).
public sealed record DoorSchedule(
    bool Enabled,
    string From,
    string Until,
    IReadOnlyList<int> Days,
    int UtcOffsetMinutes,
    bool BreakEnabled,
    string BreakFrom,
    string BreakUntil,
    IReadOnlyList<int> BreakDays);
public sealed record UpdateDoorSecurityRequest(bool PinRequired);

// The circle (centre + radius in metres) a phone must be inside to unlock.
public sealed record DoorGeofence(bool Enabled, double? Latitude, double? Longitude, int RadiusMeters)
{
    public static DoorGeofence From(Door door) =>
        new(door.GeofenceEnabled, door.GeofenceLatitude, door.GeofenceLongitude, door.GeofenceRadiusMeters);
}
public sealed record UpdateDoorGeofenceRequest(bool Enabled, double? Latitude, double? Longitude, int RadiusMeters);
public sealed record UpdateDoorScheduleRequest(
    bool Enabled,
    string From,
    string Until,
    IReadOnlyList<int> Days,
    bool BreakEnabled,
    string? BreakFrom,
    string? BreakUntil,
    IReadOnlyList<int>? BreakDays);

// Admin view of a door: live state (null while offline / never seen) + PIN
// state. Never the PIN or key itself.
public sealed record DoorResponse(
    Guid Id,
    string Name,
    bool Online,
    DateTimeOffset? LastSeenAt,
    bool? DoorOpen,
    bool? Locked,
    bool? FingerprintReady,
    int? TemplateCount,
    string? FirmwareVersion,
    string? IpAddress,
    int? Rssi,
    bool PinSet,
    DateTimeOffset? PinUpdatedAt,
    DateTimeOffset CreatedAt,
    DoorSchedule Schedule,
    bool PinRequired,
    DoorGeofence Geofence)
{
    public static DoorResponse From(Door door, DoorStatusSnapshot? snapshot, bool online) =>
        new(
            door.Id,
            door.Name,
            online,
            snapshot?.LastSeenAt,
            snapshot?.DoorOpen,
            snapshot?.Locked,
            snapshot?.FingerprintReady,
            snapshot?.TemplateCount,
            snapshot?.FirmwareVersion,
            snapshot?.IpAddress,
            snapshot?.Rssi,
            door.PinHash is not null,
            door.PinUpdatedAt,
            door.CreatedAt,
            DoorScheduleRules.ToDto(door),
            door.PinRequired,
            DoorGeofence.From(door));
}

// What goes into a door controller's secrets.h. Shown once, when the door is
// added (or its key is reset) — the key isn't stored and can't be shown again.
public sealed record DoorSetupResponse(
    DoorResponse Door,
    string DeviceKey,
    string? MqttHost,
    int? MqttPort,
    string? MqttPassword);

// Keypad app (public): just enough to pick a door and show its lock.
public sealed record PublicDoorResponse(Guid Id, string Name, bool Online, bool? DoorOpen, bool? Locked);
