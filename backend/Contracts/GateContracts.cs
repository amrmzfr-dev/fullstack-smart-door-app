using System.Text.Json.Serialization;
using SmartDoor.Api.Models;

namespace SmartDoor.Api.Contracts;

// ---- Device settings (stored in Redis, sent to the devices as retained MQTT config) ----

// Buzzer pattern on the receiver. Defaults match the firmware's built-in fallback.
public sealed class GateReceiverConfig
{
    public int BeepOnMs { get; init; } = 1000;
    public int BeepGapMs { get; init; } = 1000;
    public int PauseMs { get; init; } = 2000;
    public int BeepsPerCycle { get; init; } = 5;
    public int AlertWindowMs { get; init; } = 7000;

    // Default silence time for the "Silence" button. Server-side only; the
    // firmware gets the concrete value in the command and ignores this key.
    public int AcknowledgeCooldownMs { get; init; } = 30000;
}

// Transmitter timing. PingIntervalMs must stay under the receiver's AlertWindowMs.
public sealed class GateTransmitterConfig
{
    public int PingIntervalMs { get; init; } = 5000;
    public int DebounceMs { get; init; } = 50;
}

// Calibration for the AS5600 gate-position sensor. RawClosed / RawOpen are raw
// readings (0-4095) at each end; OpenTicksSpan is the signed distance from
// closed to open. OpenTicksSpan 0 means "not calibrated yet".
public sealed class GatePositionConfig
{
    public int RawClosed { get; init; } = -1;
    public int RawOpen { get; init; } = -1;
    public int OpenTicksSpan { get; init; }
    public int PollIntervalMs { get; init; } = 250;

    // The sensor's cumulative tick count when "closed" was recorded. Needed to
    // work out OpenTicksSpan when "open" is recorded. Only valid if the sensor
    // did not restart between the two steps. The firmware ignores this key.
    public int? ClosedCumulativeTicksAtCalibration { get; init; }
}

public sealed record GateDeviceConfigResponse(
    GateReceiverConfig Receiver,
    GateTransmitterConfig Transmitter,
    GatePositionConfig Position);

// ---- Live state ----

public sealed class GateDeviceStatus
{
    public required string Device { get; init; }
    public required bool Online { get; init; }
    public DateTimeOffset? LastSeenAt { get; init; }
    public string? FirmwareVersion { get; init; }
    public string? IpAddress { get; init; }
}

public sealed class GatePositionSnapshot
{
    public required int PercentOpen { get; init; }
    public required bool PositionKnown { get; init; }
    public int? RawAngle { get; init; }
    public int? CumulativeTicks { get; init; }
    public bool? MagnetOk { get; init; }
    public DateTimeOffset? UpdatedAt { get; init; }
}

// Everything the Gates page needs in one call.
// Primary: false while the old gate app is still running the alarm chain. Then
// device settings, calibration and firmware are read-only here.
public sealed record GateOverviewResponse(
    bool Enabled,
    bool Primary,
    bool AlertActive,
    DateTimeOffset? AlertUpdatedAt,
    GatePositionSnapshot Position,
    IReadOnlyList<GateDeviceStatus> Devices);

// What a person with gate access sees on their Unlock page.
// Online = the transmitter (gate controller) is online; ReceiverOnline = the buzzer.
public sealed record MemberGateResponse(
    bool Enabled,
    bool Online,
    bool ReceiverOnline,
    bool AlertActive,
    GatePositionSnapshot Position);

public sealed record GateEventResponse(
    Guid Id,
    string Event,
    DateTime Timestamp,
    DateTime? RelayedAt,
    DateTime? ReceiverConfirmedAt)
{
    public static GateEventResponse From(GateEvent e) =>
        new(e.Id, e.Event, e.Timestamp, e.RelayedAt, e.ReceiverConfirmedAt);
}

public sealed record GateControlEventResponse(
    Guid Id,
    string Username,
    string? Name,
    DateTime FirstPressedAt,
    DateTime LastPressedAt,
    int PressCount)
{
    public static GateControlEventResponse From(GateControlEvent e) =>
        new(e.Id, e.Username, e.Name, e.FirstPressedAt, e.LastPressedAt, e.PressCount);
}

// ---- Requests ----

public sealed record GatePressRequest(int? PulseMs);
public sealed record GateSilenceRequest(int? CooldownMs);
public sealed record SetMemberGateAccessRequest(bool GateAccess);

// ---- Firmware (OTA) ----

public sealed record GateFirmwareManifest(
    [property: JsonPropertyName("version")] string Version,
    [property: JsonPropertyName("url")] string Url,
    [property: JsonPropertyName("md5")] string Md5);

public sealed record GateDeviceFirmwareStatus(
    [property: JsonPropertyName("device")] string Device,
    [property: JsonPropertyName("manifest")] GateFirmwareManifest? Manifest);

public sealed class GateFirmwareUploadRequest
{
    public required IFormFile File { get; init; }
    public required string Version { get; init; }
}
