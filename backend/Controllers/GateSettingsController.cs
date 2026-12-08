using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using SmartDoor.Api.Contracts;
using SmartDoor.Api.Mqtt;
using SmartDoor.Api.Services;

namespace SmartDoor.Api.Controllers;

// Gate device settings (buzzer pattern, transmitter timing, position calibration).
// Changes are only allowed in primary mode: while the old gate app is still
// running, it owns the settings and would overwrite ours.
[ApiController]
[Route("api/gate/settings")]
public class GateSettingsController(
    IGateStateStore state,
    IGateMqttPublisher publisher,
    IOptions<GateOptions> options) : ControllerBase
{
    // The transmitter's re-ping must land before the receiver's alert window ends.
    private const int PingWindowMarginMs = 500;
    private const string ReadOnlyMessage =
        "Settings are read-only while the old gate app is still running. Change them there for now.";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [HttpGet]
    public async Task<ActionResult<GateDeviceConfigResponse>> GetAsync() =>
        Ok(new GateDeviceConfigResponse(
            await state.GetReceiverConfigAsync(),
            await state.GetTransmitterConfigAsync(),
            await state.GetPositionConfigAsync()));

    [HttpPut("receiver")]
    public async Task<ActionResult<GateReceiverConfig>> UpdateReceiverAsync(
        [FromBody] GateReceiverConfig config,
        CancellationToken cancellationToken)
    {
        if (!options.Value.Primary) return Conflict(ReadOnlyMessage);

        var error = ValidateReceiver(config);
        if (error is not null) return BadRequest(error);

        var transmitter = await state.GetTransmitterConfigAsync();
        if (transmitter.PingIntervalMs + PingWindowMarginMs > config.AlertWindowMs)
        {
            return BadRequest(
                $"alertWindowMs must be at least {transmitter.PingIntervalMs + PingWindowMarginMs} " +
                $"to stay above the transmitter's {transmitter.PingIntervalMs}ms re-ping interval.");
        }

        await state.SetReceiverConfigAsync(config);
        await PublishConfigAsync("receiver", config, cancellationToken);
        await TestBuzzerAsync(cancellationToken);
        return Ok(config);
    }

    // Play the current buzzer pattern briefly (no change). Fine in any mode.
    [HttpPost("receiver/test")]
    public async Task<IActionResult> TestReceiverAsync(CancellationToken cancellationToken)
    {
        if (!options.Value.Enabled) return BadRequest("The gate is not set up.");
        await TestBuzzerAsync(cancellationToken);
        return Ok(new { tested = true });
    }

    [HttpPut("transmitter")]
    public async Task<ActionResult<GateTransmitterConfig>> UpdateTransmitterAsync(
        [FromBody] GateTransmitterConfig config,
        CancellationToken cancellationToken)
    {
        if (!options.Value.Primary) return Conflict(ReadOnlyMessage);

        if (config.PingIntervalMs is < 500 or > 6500) return BadRequest("pingIntervalMs must be between 500 and 6500.");
        if (config.DebounceMs is < 0 or > 2000) return BadRequest("debounceMs must be between 0 and 2000.");

        var receiver = await state.GetReceiverConfigAsync();
        if (config.PingIntervalMs + PingWindowMarginMs > receiver.AlertWindowMs)
        {
            return BadRequest(
                $"pingIntervalMs must be at most {receiver.AlertWindowMs - PingWindowMarginMs} " +
                $"to stay under the receiver's {receiver.AlertWindowMs}ms alert window.");
        }

        await state.SetTransmitterConfigAsync(config);
        await PublishConfigAsync("transmitter", config, cancellationToken);
        return Ok(config);
    }

    // Step 1 of calibration: with the gate fully CLOSED. Step 2 (open) must be
    // done without the position sensor restarting in between.
    [HttpPost("position/closed")]
    public async Task<ActionResult<GatePositionConfig>> CalibrateClosedAsync(CancellationToken cancellationToken)
    {
        if (!options.Value.Primary) return Conflict(ReadOnlyMessage);

        var snapshot = await state.GetPositionAsync();
        if (snapshot.RawAngle is null || snapshot.CumulativeTicks is null)
        {
            return BadRequest("The position sensor has not sent any readings yet.");
        }

        var current = await state.GetPositionConfigAsync();
        var updated = new GatePositionConfig
        {
            RawClosed = snapshot.RawAngle.Value,
            RawOpen = current.RawOpen,
            OpenTicksSpan = 0,
            PollIntervalMs = current.PollIntervalMs,
            ClosedCumulativeTicksAtCalibration = snapshot.CumulativeTicks.Value,
        };

        await state.SetPositionConfigAsync(updated);
        await PublishConfigAsync("position", updated, cancellationToken);
        return Ok(updated);
    }

    // Step 2 of calibration: with the gate fully OPEN.
    [HttpPost("position/open")]
    public async Task<ActionResult<GatePositionConfig>> CalibrateOpenAsync(CancellationToken cancellationToken)
    {
        if (!options.Value.Primary) return Conflict(ReadOnlyMessage);

        var snapshot = await state.GetPositionAsync();
        if (snapshot.RawAngle is null || snapshot.CumulativeTicks is null)
        {
            return BadRequest("The position sensor has not sent any readings yet.");
        }

        var current = await state.GetPositionConfigAsync();
        if (current.RawClosed < 0 || current.ClosedCumulativeTicksAtCalibration is null)
        {
            return BadRequest("Record the closed position first.");
        }

        var span = snapshot.CumulativeTicks.Value - current.ClosedCumulativeTicksAtCalibration.Value;
        if (span == 0)
        {
            return BadRequest(
                "The open reading is the same as the closed one. The gate doesn't seem to have moved, " +
                "or the position sensor restarted since the closed step.");
        }

        var updated = new GatePositionConfig
        {
            RawClosed = current.RawClosed,
            RawOpen = snapshot.RawAngle.Value,
            OpenTicksSpan = span,
            PollIntervalMs = current.PollIntervalMs,
            ClosedCumulativeTicksAtCalibration = current.ClosedCumulativeTicksAtCalibration,
        };

        await state.SetPositionConfigAsync(updated);
        await PublishConfigAsync("position", updated, cancellationToken);
        return Ok(updated);
    }

    private Task PublishConfigAsync<T>(string device, T config, CancellationToken cancellationToken) =>
        publisher.PublishAsync(GateMqttTopics.DeviceConfig(device), JsonSerializer.Serialize(config, Json), true, cancellationToken);

    private Task TestBuzzerAsync(CancellationToken cancellationToken) =>
        publisher.PublishAsync(GateMqttTopics.ReceiverCommand, JsonSerializer.Serialize(new { action = "test" }, Json), false, cancellationToken);

    private static string? ValidateReceiver(GateReceiverConfig c)
    {
        if (c.BeepOnMs is < 50 or > 60000) return "beepOnMs must be between 50 and 60000.";
        if (c.BeepGapMs is < 0 or > 60000) return "beepGapMs must be between 0 and 60000.";
        if (c.PauseMs is < 0 or > 60000) return "pauseMs must be between 0 and 60000.";
        if (c.BeepsPerCycle is < 1 or > 50) return "beepsPerCycle must be between 1 and 50.";
        if (c.AlertWindowMs is < 1000 or > 600000) return "alertWindowMs must be between 1000 and 600000.";
        if (c.AcknowledgeCooldownMs is < 0 or > 3600000) return "acknowledgeCooldownMs must be between 0 and 3600000.";
        return null;
    }
}
