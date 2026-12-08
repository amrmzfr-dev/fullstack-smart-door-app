using Microsoft.EntityFrameworkCore;
using SmartDoor.Api.Services;

namespace SmartDoor.Api.Data;

// Switches gate access ON for the members named in Gate:AccessUsernames
// (comma-separated). It never switches anyone off, so turning someone off in
// the People page sticks; remove them from the setting too.
// Names with no matching member yet are skipped (logged), and picked up on a
// later start once that person's sign-in exists.
public static class GateAccessSeeder
{
    public static async Task SeedAsync(AppDbContext dbContext, GateOptions options, ILogger logger)
    {
        var usernames = (options.AccessUsernames ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(u => u.ToLowerInvariant())
            .Distinct()
            .ToList();
        if (usernames.Count == 0)
        {
            return;
        }

        var members = await dbContext.Members
            .Where(m => m.Username != null && usernames.Contains(m.Username))
            .ToListAsync();

        foreach (var member in members.Where(m => !m.GateAccess))
        {
            member.GateAccess = true;
            logger.LogInformation("Gate: access switched on for {Username}", member.Username);
        }

        await dbContext.SaveChangesAsync();

        var missing = usernames.Except(members.Select(m => m.Username!)).ToList();
        if (missing.Count > 0)
        {
            logger.LogWarning("Gate: no member sign-in yet for {Usernames}", string.Join(", ", missing));
        }
    }
}
