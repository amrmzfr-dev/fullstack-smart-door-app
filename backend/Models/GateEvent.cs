namespace SmartDoor.Api.Models;

// One gate alarm signal from the transmitter: "on" when the gate sensor trips,
// "off" when it clears. RelayedAt is when the buzzer was told; ReceiverConfirmedAt
// is when the receiver (buzzer) confirmed it got the message.
public class GateEvent
{
    public Guid Id { get; set; }
    public string Event { get; set; } = string.Empty;
    public DateTime Timestamp { get; set; } = DateTime.UtcNow;
    public DateTime? RelayedAt { get; set; }
    public DateTime? ReceiverConfirmedAt { get; set; }
}
