using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using SmartDoor.Api.Contracts;
using SmartDoor.Api.Mqtt;
using SmartDoor.Api.Services;

namespace SmartDoor.Api.Controllers;

// Over-the-air updates for the 3 gate devices. Uploading is primary-mode only:
// while the old gate app runs, the devices still follow its firmware notices.
[ApiController]
[Route("api/gate-firmware")]
public class GateFirmwareController(
    GateFirmwareFiles files,
    IGateMqttPublisher publisher,
    IOptions<GateOptions> options) : ControllerBase
{
    private const long MaxFirmwareBytes = 4 * 1024 * 1024;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<GateDeviceFirmwareStatus>>> ListAsync(CancellationToken cancellationToken)
    {
        var result = new List<GateDeviceFirmwareStatus>();
        foreach (var device in RedisGateStateStore.Devices)
        {
            result.Add(new GateDeviceFirmwareStatus(device, await files.ReadManifestAsync(device, cancellationToken)));
        }

        return Ok(result);
    }

    [HttpPost("{device}")]
    [RequestSizeLimit(MaxFirmwareBytes)]
    public async Task<ActionResult<GateFirmwareManifest>> UploadAsync(
        string device,
        [FromForm] GateFirmwareUploadRequest request,
        CancellationToken cancellationToken)
    {
        if (!options.Value.Primary)
        {
            return Conflict("Firmware updates still go through the old gate app for now.");
        }

        if (!GateFirmwareFiles.IsKnownDevice(device)) return BadRequest($"Unknown device '{device}'.");
        if (request.File.Length == 0) return BadRequest("The firmware file is empty.");
        if (!string.Equals(Path.GetExtension(request.File.FileName), ".bin", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest("The firmware file must be a .bin file.");
        }

        if (string.IsNullOrWhiteSpace(request.Version)) return BadRequest("Version is required.");

        var baseUrl = options.Value.OtaPublicBaseUrl;
        if (string.IsNullOrWhiteSpace(baseUrl))
        {
            return StatusCode(StatusCodes.Status500InternalServerError, "Gate:OtaPublicBaseUrl is not set.");
        }

        var manifest = await files.SaveAsync(device, request.File, request.Version, baseUrl, cancellationToken);
        var json = await files.ReadManifestJsonAsync(device, cancellationToken);
        await publisher.PublishAsync(GateMqttTopics.FirmwareLatest(device), json!, retain: true, cancellationToken);
        return Ok(manifest);
    }

    // The devices download from here. No sign-in: the devices have none, and the
    // file holds no secrets (the checksum in the notice guards against a bad copy).
    [HttpGet("{device}/firmware.bin")]
    [AllowAnonymous]
    public IActionResult Download(string device)
    {
        if (!GateFirmwareFiles.IsKnownDevice(device)) return NotFound();
        var path = files.BinPath(device);
        return System.IO.File.Exists(path)
            ? PhysicalFile(path, "application/octet-stream", "firmware.bin")
            : NotFound();
    }
}
