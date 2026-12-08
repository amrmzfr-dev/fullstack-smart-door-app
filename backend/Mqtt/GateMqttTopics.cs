using System.Text.Json.Serialization;

namespace SmartDoor.Api.Mqtt;

// Topics on the gate devices' broker. Same names the gate firmware already uses,
// so no device needs changing.
public static class GateMqttTopics
{
    public const string Trigger = "gate/trigger";
    public const string Buzzer = "gate/buzzer";
    public const string ReceiverAck = "gate/receiver/ack";
    public const string DeviceStatusWildcard = "gate/+/status";
    public const string ReceiverCommand = "gate/receiver/command";
    public const string TransmitterCommand = "gate/transmitter/command";
    public const string PositionTelemetry = "gate/position/telemetry";

    public static string FirmwareLatest(string device) => $"firmware/{device}/latest";
    public static string DeviceConfig(string device) => $"gate/{device}/config";

    public static string? DeviceFromStatusTopic(string topic)
    {
        var parts = topic.Split('/');
        return parts is ["gate", var device, "status"] && device.Length > 0 ? device : null;
    }
}

public sealed record GateTriggerPayload(
    [property: JsonPropertyName("event")] string Event);

public sealed record GateBuzzerPayload(
    [property: JsonPropertyName("on")] bool On,
    [property: JsonPropertyName("eventId")] Guid EventId);

public sealed record GateReceiverAckPayload(
    [property: JsonPropertyName("on")] bool On,
    [property: JsonPropertyName("eventId")] Guid EventId);

public sealed record GateDeviceStatusPayload(
    [property: JsonPropertyName("online")] bool Online,
    [property: JsonPropertyName("version")] string? Version,
    [property: JsonPropertyName("ip")] string? Ip);

public sealed record GatePositionTelemetryPayload(
    [property: JsonPropertyName("rawAngle")] int RawAngle,
    [property: JsonPropertyName("cumulativeTicks")] int CumulativeTicks,
    [property: JsonPropertyName("percentOpen")] int PercentOpen,
    [property: JsonPropertyName("positionKnown")] bool PositionKnown,
    [property: JsonPropertyName("magnetOk")] bool MagnetOk);
