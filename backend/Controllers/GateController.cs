using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SmartDoor.Api.Contracts;
using SmartDoor.Api.Data;
using SmartDoor.Api.Services;

namespace SmartDoor.Api.Controllers;

// Admin view of the gate: live state, logs, press and silence.
[ApiController]
[Route("api/gate")]
public class GateController(
    AppDbContext dbContext,
    IGateStateStore state,
    IGateControlService gateControl,
    IOptions<GateOptions> options) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<GateOverviewResponse>> OverviewAsync()
    {
        var (alertActive, alertUpdatedAt) = await state.GetAlertAsync();
        return Ok(new GateOverviewResponse(
            options.Value.Enabled,
            options.Value.Primary,
            alertActive,
            alertUpdatedAt,
            await state.GetPositionAsync(),
            await state.GetDeviceStatusesAsync()));
    }

    // Alarm history (sensor tripped / cleared).
    [HttpGet("events")]
    public async Task<ActionResult<IReadOnlyList<GateEventResponse>>> EventsAsync(
        [FromQuery] int limit,
        CancellationToken cancellationToken)
    {
        var take = limit is > 0 and <= 500 ? limit : 100;
        var rows = await dbContext.GateEvents
            .AsNoTracking()
            .OrderByDescending(e => e.Timestamp)
            .Take(take)
            .ToListAsync(cancellationToken);
        return Ok(rows.Select(GateEventResponse.From).ToList());
    }

    // Who pressed the gate button.
    [HttpGet("presses")]
    public async Task<ActionResult<IReadOnlyList<GateControlEventResponse>>> PressesAsync(
        [FromQuery] int limit,
        CancellationToken cancellationToken)
    {
        var take = limit is > 0 and <= 500 ? limit : 100;
        var rows = await dbContext.GateControlEvents
            .AsNoTracking()
            .OrderByDescending(e => e.LastPressedAt)
            .Take(take)
            .ToListAsync(cancellationToken);
        return Ok(rows.Select(GateControlEventResponse.From).ToList());
    }

    [HttpPost("press")]
    public async Task<IActionResult> PressAsync([FromBody] GatePressRequest? request, CancellationToken cancellationToken)
    {
        if (!options.Value.Enabled)
        {
            return BadRequest("The gate is not set up.");
        }

        var pulseMs = request?.PulseMs ?? 600;
        if (pulseMs is < 100 or > 5000)
        {
            return BadRequest("pulseMs must be 100-5000.");
        }

        await gateControl.PressAsync(this.CurrentUsername(), null, pulseMs, cancellationToken);
        return Ok(new { pressed = true });
    }

    [HttpPost("silence")]
    public async Task<IActionResult> SilenceAsync([FromBody] GateSilenceRequest? request, CancellationToken cancellationToken)
    {
        if (!options.Value.Enabled)
        {
            return BadRequest("The gate is not set up.");
        }

        var cooldownMs = request?.CooldownMs ?? (await state.GetReceiverConfigAsync()).AcknowledgeCooldownMs;
        if (cooldownMs is < 0 or > 3600000)
        {
            return BadRequest("cooldownMs must be 0-3600000.");
        }

        await gateControl.SilenceAsync(cooldownMs, cancellationToken);
        return Ok(new { cooldownMs });
    }
}
