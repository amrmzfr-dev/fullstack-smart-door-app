namespace SmartDoor.Api.Services;

// Settings for the gate part of the app (config section "Gate").
//
// Gate:Mqtt:Host      the gate devices' MQTT broker. Empty = gate features off.
// Gate:Primary        false while the old gate app is still running. Then this
//                     app watches the gate and can press it, but does NOT run
//                     the alarm chain (trigger -> buzzer), and does not send
//                     device settings or firmware. Set true only after the old
//                     gate app is switched off.
// Gate:OtaPublicBaseUrl  public address of this API, for firmware downloads.
// Gate:AccessUsernames   comma-separated member usernames that get gate access
//                        at startup (only ever switches it on, never off).
public sealed class GateOptions
{
    public const string Section = "Gate";

    public GateMqttOptions Mqtt { get; init; } = new();
    public bool Primary { get; init; }
    public string? OtaPublicBaseUrl { get; init; }
    public string? AccessUsernames { get; init; }

    public bool Enabled => !string.IsNullOrWhiteSpace(Mqtt.Host);
}

public sealed class GateMqttOptions
{
    public string? Host { get; init; }
    public int Port { get; init; } = 1883;
    public string? Username { get; init; }
    public string? Password { get; init; }
    public string ClientId { get; init; } = "smart-door-gate";
}
