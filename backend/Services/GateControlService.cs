using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SmartDoor.Api.Data;
using SmartDoor.Api.Models;
using SmartDoor.Api.Mqtt;

namespace SmartDoor.Api.Services;

public interface IGateControlService
{
    // One press of the gate button. The gate motor goes open -> stop -> close
    // on each press by itself, so a press has no direction.
    Task PressAsync(string username, string? name, int pulseMs, CancellationToken cancellationToken);

    // Quiet the buzzer for a while.
    Task SilenceAsync(int cooldownMs, CancellationToken cancellationToken);
}

public sealed class GateControlService(
    AppDbContext dbContext,
    IGateMqttPublisher publisher) : IGateControlService
{
    // Repeated presses by the same person within this window become one log row.
    private static readonly TimeSpan GroupingWindow = TimeSpan.FromMinutes(5);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task PressAsync(string username, string? name, int pulseMs, CancellationToken cancellationToken)
    {
        await publisher.PublishAsync(
            GateMqttTopics.TransmitterCommand,
            JsonSerializer.Serialize(new { action = "pulse", pulseMs }, Json),
            retain: false,
            cancellationToken);

        var now = DateTime.UtcNow;
        var windowStart = now - GroupingWindow;
        var current = await dbContext.GateControlEvents
            .Where(e => e.Username == username && e.LastPressedAt >= windowStart)
            .OrderByDescending(e => e.LastPressedAt)
            .FirstOrDefaultAsync(cancellationToken);

        if (current is not null)
        {
            current.LastPressedAt = now;
            current.PressCount += 1;
        }
        else
        {
            dbContext.GateControlEvents.Add(new GateControlEvent
            {
                Id = Guid.NewGuid(),
                Username = username.Length > 64 ? username[..64] : username,
                Name = name is { Length: > 64 } ? name[..64] : name,
                FirstPressedAt = now,
                LastPressedAt = now,
                PressCount = 1,
            });
        }

        await dbContext.SaveChangesAsync(cancellationToken);
    }

    public Task SilenceAsync(int cooldownMs, CancellationToken cancellationToken) =>
        publisher.PublishAsync(
            GateMqttTopics.ReceiverCommand,
            JsonSerializer.Serialize(new { action = "silence", cooldownMs }, Json),
            retain: false,
            cancellationToken);
}
