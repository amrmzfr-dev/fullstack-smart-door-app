namespace SmartDoor.Api.Models;

// Who pressed the gate button (open / stop / close). Repeated presses by the
// same person within 5 minutes collapse into one row, so the log stays short.
public class GateControlEvent
{
    public Guid Id { get; set; }
    public string Username { get; set; } = string.Empty;

    // The person's display name at the time, so the log still reads well if
    // the person is renamed or removed later.
    public string? Name { get; set; }
    public DateTime FirstPressedAt { get; set; } = DateTime.UtcNow;
    public DateTime LastPressedAt { get; set; } = DateTime.UtcNow;
    public int PressCount { get; set; } = 1;
}
