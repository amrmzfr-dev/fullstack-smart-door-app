using System.Text.Json;
using SmartDoor.Api.Contracts;
using StackExchange.Redis;

namespace SmartDoor.Api.Services;

public interface IGateStateStore
{
    // Alarm (the gate sensor tripped and the buzzer should sound).
    Task SetAlertAsync(bool active);
    Task<(bool Active, DateTimeOffset? UpdatedAt)> GetAlertAsync();

    // Device liveness (transmitter, receiver, position).
    Task SetDeviceStatusAsync(string device, bool online, string? firmwareVersion, string? ipAddress);
    Task<IReadOnlyList<GateDeviceStatus>> GetDeviceStatusesAsync();

    // Live gate open percentage.
    Task SetPositionAsync(int rawAngle, int cumulativeTicks, int percentOpen, bool positionKnown, bool magnetOk);
    Task<GatePositionSnapshot> GetPositionAsync();

    // Device settings. Missing keys fall back to the firmware defaults.
    Task<GateReceiverConfig> GetReceiverConfigAsync();
    Task<GateTransmitterConfig> GetTransmitterConfigAsync();
    Task<GatePositionConfig> GetPositionConfigAsync();
    Task SetReceiverConfigAsync(GateReceiverConfig config);
    Task SetTransmitterConfigAsync(GateTransmitterConfig config);
    Task SetPositionConfigAsync(GatePositionConfig config);
}

// Everything the gate reports lives in Redis under "gate:*" keys, the same
// layout the old gate app uses.
public sealed class RedisGateStateStore(IConnectionMultiplexer redis) : IGateStateStore
{
    public static readonly string[] Devices = ["transmitter", "receiver", "position"];

    // Firmware heartbeat is 30 s; allow about 3 misses before calling a device offline.
    private static readonly TimeSpan StaleAfter = TimeSpan.FromSeconds(95);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private const string AlertKey = "gate:alert:active";
    private const string AlertUpdatedAtKey = "gate:alert:updated_at";
    private const string PositionKey = "gate:position:live";
    private const string ReceiverConfigKey = "gate:config:receiver";
    private const string TransmitterConfigKey = "gate:config:transmitter";
    private const string PositionConfigKey = "gate:config:position";
    private static string DeviceKey(string device) => $"gate:device:{device}:status";

    private IDatabase Db => redis.GetDatabase();

    public async Task SetAlertAsync(bool active)
    {
        var tx = Db.CreateTransaction();
        _ = tx.StringSetAsync(AlertKey, active ? "true" : "false");
        _ = tx.StringSetAsync(AlertUpdatedAtKey, DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString());
        await tx.ExecuteAsync();
    }

    public async Task<(bool Active, DateTimeOffset? UpdatedAt)> GetAlertAsync()
    {
        var active = await Db.StringGetAsync(AlertKey);
        var updated = await Db.StringGetAsync(AlertUpdatedAtKey);
        DateTimeOffset? updatedAt = updated.HasValue && long.TryParse(updated.ToString(), out var s)
            ? DateTimeOffset.FromUnixTimeSeconds(s)
            : null;
        return (active.HasValue && active.ToString() == "true", updatedAt);
    }

    public async Task SetDeviceStatusAsync(string device, bool online, string? firmwareVersion, string? ipAddress)
    {
        var entries = new List<HashEntry>
        {
            new("online", online ? "true" : "false"),
            new("lastSeen", DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString()),
        };
        if (!string.IsNullOrWhiteSpace(firmwareVersion)) entries.Add(new HashEntry("version", firmwareVersion));
        if (!string.IsNullOrWhiteSpace(ipAddress)) entries.Add(new HashEntry("ip", ipAddress));
        await Db.HashSetAsync(DeviceKey(device), entries.ToArray());
    }

    public async Task<IReadOnlyList<GateDeviceStatus>> GetDeviceStatusesAsync()
    {
        var result = new List<GateDeviceStatus>(Devices.Length);
        foreach (var device in Devices)
        {
            var entries = await Db.HashGetAllAsync(DeviceKey(device));
            if (entries.Length == 0)
            {
                result.Add(new GateDeviceStatus { Device = device, Online = false });
                continue;
            }

            var map = entries.ToDictionary(e => e.Name.ToString(), e => e.Value);
            DateTimeOffset? lastSeen = map.TryGetValue("lastSeen", out var ls) && long.TryParse(ls.ToString(), out var s)
                ? DateTimeOffset.FromUnixTimeSeconds(s)
                : null;
            var reportedOnline = map.TryGetValue("online", out var on) && on.ToString() == "true";
            var fresh = lastSeen is not null && DateTimeOffset.UtcNow - lastSeen.Value < StaleAfter;

            result.Add(new GateDeviceStatus
            {
                Device = device,
                Online = reportedOnline && fresh,
                LastSeenAt = lastSeen,
                FirmwareVersion = map.TryGetValue("version", out var v) ? v.ToString() : null,
                IpAddress = map.TryGetValue("ip", out var ip) ? ip.ToString() : null,
            });
        }

        return result;
    }

    public Task SetPositionAsync(int rawAngle, int cumulativeTicks, int percentOpen, bool positionKnown, bool magnetOk) =>
        Db.HashSetAsync(PositionKey,
        [
            new HashEntry("rawAngle", rawAngle),
            new HashEntry("cumulativeTicks", cumulativeTicks),
            new HashEntry("percentOpen", percentOpen),
            new HashEntry("positionKnown", positionKnown ? "true" : "false"),
            new HashEntry("magnetOk", magnetOk ? "true" : "false"),
            new HashEntry("updatedAt", DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString()),
        ]);

    public async Task<GatePositionSnapshot> GetPositionAsync()
    {
        var entries = await Db.HashGetAllAsync(PositionKey);
        if (entries.Length == 0)
        {
            return new GatePositionSnapshot { PercentOpen = -1, PositionKnown = false };
        }

        var map = entries.ToDictionary(e => e.Name.ToString(), e => e.Value);
        int? Int(string key) => map.TryGetValue(key, out var v) && v.TryParse(out int i) ? i : null;
        bool? Bool(string key) => map.TryGetValue(key, out var v) ? v.ToString() == "true" : null;

        return new GatePositionSnapshot
        {
            PercentOpen = Int("percentOpen") ?? -1,
            PositionKnown = Bool("positionKnown") ?? false,
            RawAngle = Int("rawAngle"),
            CumulativeTicks = Int("cumulativeTicks"),
            MagnetOk = Bool("magnetOk"),
            UpdatedAt = map.TryGetValue("updatedAt", out var u) && long.TryParse(u.ToString(), out var s)
                ? DateTimeOffset.FromUnixTimeSeconds(s)
                : null,
        };
    }

    public Task<GateReceiverConfig> GetReceiverConfigAsync() => GetJsonAsync<GateReceiverConfig>(ReceiverConfigKey);
    public Task<GateTransmitterConfig> GetTransmitterConfigAsync() => GetJsonAsync<GateTransmitterConfig>(TransmitterConfigKey);
    public Task<GatePositionConfig> GetPositionConfigAsync() => GetJsonAsync<GatePositionConfig>(PositionConfigKey);
    public Task SetReceiverConfigAsync(GateReceiverConfig config) => SetJsonAsync(ReceiverConfigKey, config);
    public Task SetTransmitterConfigAsync(GateTransmitterConfig config) => SetJsonAsync(TransmitterConfigKey, config);
    public Task SetPositionConfigAsync(GatePositionConfig config) => SetJsonAsync(PositionConfigKey, config);

    private async Task<T> GetJsonAsync<T>(string key) where T : new()
    {
        var value = await Db.StringGetAsync(key);
        return value.HasValue ? JsonSerializer.Deserialize<T>(value.ToString(), Json) ?? new T() : new T();
    }

    private Task SetJsonAsync<T>(string key, T value) =>
        Db.StringSetAsync(key, JsonSerializer.Serialize(value, Json));
}
