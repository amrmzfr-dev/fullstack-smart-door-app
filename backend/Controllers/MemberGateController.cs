using System.IdentityModel.Tokens.Jwt;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SmartDoor.Api.Contracts;
using SmartDoor.Api.Data;
using SmartDoor.Api.Models;
using SmartDoor.Api.Services;

namespace SmartDoor.Api.Controllers;

// The gate on a person's own Unlock page. Only people with gate access
// (switched on by an admin) get anything here; everyone else gets 403.
[ApiController]
[Route("api/member/gate")]
[Authorize(Policy = MemberPolicy.Name)]
public class MemberGateController(
    AppDbContext dbContext,
    IGateStateStore state,
    IGateControlService gateControl,
    IOptions<GateOptions> options) : ControllerBase
{
    private const string NoAccess = "You don't have gate access.";

    [HttpGet]
    public async Task<ActionResult<MemberGateResponse>> GetAsync(CancellationToken cancellationToken)
    {
        var member = await CurrentMemberAsync(cancellationToken);
        if (member is null) return Unauthorized();
        if (!member.GateAccess) return StatusCode(StatusCodes.Status403Forbidden, NoAccess);

        var devices = await state.GetDeviceStatusesAsync();
        var (alertActive, _) = await state.GetAlertAsync();
        return Ok(new MemberGateResponse(
            options.Value.Enabled,
            devices.Any(d => d.Device == "transmitter" && d.Online),
            devices.Any(d => d.Device == "receiver" && d.Online),
            alertActive,
            await state.GetPositionAsync()));
    }

    // This person's own recent presses (newest first).
    [HttpGet("presses")]
    public async Task<ActionResult<IReadOnlyList<GateControlEventResponse>>> PressesAsync(
        [FromQuery] int limit,
        CancellationToken cancellationToken)
    {
        var member = await CurrentMemberAsync(cancellationToken);
        if (member is null) return Unauthorized();
        if (!member.GateAccess) return StatusCode(StatusCodes.Status403Forbidden, NoAccess);

        var take = limit is > 0 and <= 50 ? limit : 10;
        var rows = await dbContext.GateControlEvents
            .AsNoTracking()
            .Where(e => e.Username == member.Username)
            .OrderByDescending(e => e.LastPressedAt)
            .Take(take)
            .ToListAsync(cancellationToken);
        return Ok(rows.Select(GateControlEventResponse.From).ToList());
    }

    [HttpPost("press")]
    public async Task<IActionResult> PressAsync(CancellationToken cancellationToken)
    {
        var member = await CurrentMemberAsync(cancellationToken);
        if (member is null) return Unauthorized();
        if (!member.GateAccess) return StatusCode(StatusCodes.Status403Forbidden, NoAccess);
        if (!options.Value.Enabled) return BadRequest("The gate is not set up.");

        await gateControl.PressAsync(member.Username!, member.Name, 600, cancellationToken);
        return Ok(new { pressed = true });
    }

    [HttpPost("silence")]
    public async Task<IActionResult> SilenceAsync(CancellationToken cancellationToken)
    {
        var member = await CurrentMemberAsync(cancellationToken);
        if (member is null) return Unauthorized();
        if (!member.GateAccess) return StatusCode(StatusCodes.Status403Forbidden, NoAccess);
        if (!options.Value.Enabled) return BadRequest("The gate is not set up.");

        var cooldownMs = (await state.GetReceiverConfigAsync()).AcknowledgeCooldownMs;
        await gateControl.SilenceAsync(cooldownMs, cancellationToken);
        return Ok(new { cooldownMs });
    }

    private async Task<Member?> CurrentMemberAsync(CancellationToken cancellationToken)
    {
        var sub = User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;
        if (!Guid.TryParse(sub, out var id)) return null;

        var member = await dbContext.Members.FirstOrDefaultAsync(m => m.Id == id, cancellationToken);
        return member is { Username: not null } && member.Enabled ? member : null;
    }
}
