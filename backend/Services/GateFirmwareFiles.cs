using System.Security.Cryptography;
using System.Text.Json;
using SmartDoor.Api.Contracts;

namespace SmartDoor.Api.Services;

// Gate device firmware files, kept in their own folder (gate-firmware/<device>/)
// so they never mix with the door firmware. Each device has one firmware.bin
// and a manifest.json (version, download address, checksum) that the devices
// read over MQTT to know when to update.
public sealed class GateFirmwareFiles(IWebHostEnvironment environment, IConfiguration configuration)
{
    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };

    private readonly string root = Path.GetFullPath(
        configuration["Gate:FirmwareDirectory"] ?? "gate-firmware",
        environment.ContentRootPath);

    public static bool IsKnownDevice(string device) => RedisGateStateStore.Devices.Contains(device);

    public string BinPath(string device) => Path.Combine(root, device, "firmware.bin");

    private string ManifestPath(string device) => Path.Combine(root, device, "manifest.json");

    public async Task<string?> ReadManifestJsonAsync(string device, CancellationToken ct)
    {
        var path = ManifestPath(device);
        return File.Exists(path) ? await File.ReadAllTextAsync(path, ct) : null;
    }

    public async Task<GateFirmwareManifest?> ReadManifestAsync(string device, CancellationToken ct)
    {
        var json = await ReadManifestJsonAsync(device, ct);
        return json is null ? null : JsonSerializer.Deserialize<GateFirmwareManifest>(json, Json);
    }

    public async Task<GateFirmwareManifest> SaveAsync(
        string device, IFormFile file, string version, string publicBaseUrl, CancellationToken ct)
    {
        Directory.CreateDirectory(Path.Combine(root, device));

        var temp = Path.Combine(root, device, $"{Guid.NewGuid():N}.tmp");
        await using (var output = new FileStream(temp, FileMode.Create))
        {
            await file.CopyToAsync(output, ct);
        }

        string md5;
        await using (var input = File.OpenRead(temp))
        {
            md5 = Convert.ToHexString(await MD5.HashDataAsync(input, ct)).ToLowerInvariant();
        }

        File.Move(temp, BinPath(device), overwrite: true);

        var manifest = new GateFirmwareManifest(
            version.Trim(),
            $"{publicBaseUrl.TrimEnd('/')}/api/gate-firmware/{device}/firmware.bin",
            md5);
        await File.WriteAllTextAsync(ManifestPath(device), JsonSerializer.Serialize(manifest), ct);
        return manifest;
    }
}
