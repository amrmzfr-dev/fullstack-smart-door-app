using System.Globalization;
using SmartDoor.Api.Contracts;
using SmartDoor.Api.Models;

namespace SmartDoor.Api.Services;

// Turns the admin's "07:00" / [0..4] into what is stored (minutes / bit mask)
// and back. Monday = day 0 ... Sunday = day 6.
public static class DoorScheduleRules
{
    private const int AllDays = 0b1111111;

    public static DoorSchedule ToDto(Door door) =>
        new(
            door.ScheduleEnabled,
            FormatTime(door.ScheduleFromMinutes),
            FormatTime(door.ScheduleUntilMinutes),
            DaysFromMask(door.ScheduleDays),
            door.ScheduleUtcOffsetMinutes,
            door.ScheduleBreakEnabled,
            FormatTime(door.ScheduleBreakFromMinutes),
            FormatTime(door.ScheduleBreakUntilMinutes),
            DaysFromMask(door.ScheduleBreakDays));

    // Returns an error message, or null when the schedule was applied.
    public static string? Apply(Door door, UpdateDoorScheduleRequest request)
    {
        if (!TryParseTime(request.From, out var from) || !TryParseTime(request.Until, out var until))
        {
            return "Times must look like 07:00.";
        }

        if (from >= until)
        {
            return "The door must lock after it unlocks (Until is later than From, same day).";
        }

        if (!TryParseDays(request.Days, out var days))
        {
            return "Days must be 0 (Monday) to 6 (Sunday).";
        }

        if (request.Enabled && days == 0)
        {
            return "Pick at least one day.";
        }

        // The break: when it is left out (older app), keep the saved one.
        var breakFrom = door.ScheduleBreakFromMinutes;
        var breakUntil = door.ScheduleBreakUntilMinutes;
        var breakDays = door.ScheduleBreakDays;
        if (request.BreakFrom is not null || request.BreakUntil is not null || request.BreakDays is not null)
        {
            if (!TryParseTime(request.BreakFrom, out breakFrom) || !TryParseTime(request.BreakUntil, out breakUntil))
            {
                return "Break times must look like 13:00.";
            }

            if (breakFrom >= breakUntil)
            {
                return "The break must end after it starts.";
            }

            if (!TryParseDays(request.BreakDays, out breakDays))
            {
                return "Break days must be 0 (Monday) to 6 (Sunday).";
            }

            if (request.BreakEnabled && breakDays == 0)
            {
                return "Pick at least one day for the break.";
            }

            door.ScheduleBreakEnabled = request.BreakEnabled;
        }

        door.ScheduleEnabled = request.Enabled;
        door.ScheduleFromMinutes = from;
        door.ScheduleUntilMinutes = until;
        door.ScheduleDays = days;
        door.ScheduleBreakFromMinutes = breakFrom;
        door.ScheduleBreakUntilMinutes = breakUntil;
        door.ScheduleBreakDays = breakDays;
        return null;
    }

    private static List<int> DaysFromMask(int mask) =>
        Enumerable.Range(0, 7).Where(day => (mask & (1 << day)) != 0).ToList();

    private static bool TryParseDays(IReadOnlyList<int>? list, out int mask)
    {
        mask = 0;
        foreach (var day in list ?? [])
        {
            if (day is < 0 or > 6)
            {
                return false;
            }

            mask |= 1 << day;
        }

        mask &= AllDays;
        return true;
    }

    private static string FormatTime(int minutes) => $"{minutes / 60:00}:{minutes % 60:00}";

    private static bool TryParseTime(string? text, out int minutes)
    {
        minutes = 0;
        if (!TimeOnly.TryParseExact(text, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var time))
        {
            return false;
        }

        minutes = time.Hour * 60 + time.Minute;
        return true;
    }
}
