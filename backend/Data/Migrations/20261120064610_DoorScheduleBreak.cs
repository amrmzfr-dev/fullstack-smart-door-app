using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SmartDoor.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class DoorScheduleBreak : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Existing doors get the Friday break (13:00 - 14:15) straight away.
            migrationBuilder.AddColumn<int>(
                name: "ScheduleBreakDays",
                table: "Doors",
                type: "integer",
                nullable: false,
                defaultValue: 16);  // Friday

            migrationBuilder.AddColumn<bool>(
                name: "ScheduleBreakEnabled",
                table: "Doors",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<int>(
                name: "ScheduleBreakFromMinutes",
                table: "Doors",
                type: "integer",
                nullable: false,
                defaultValue: 780);  // 13:00

            migrationBuilder.AddColumn<int>(
                name: "ScheduleBreakUntilMinutes",
                table: "Doors",
                type: "integer",
                nullable: false,
                defaultValue: 855);  // 14:15
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ScheduleBreakDays",
                table: "Doors");

            migrationBuilder.DropColumn(
                name: "ScheduleBreakEnabled",
                table: "Doors");

            migrationBuilder.DropColumn(
                name: "ScheduleBreakFromMinutes",
                table: "Doors");

            migrationBuilder.DropColumn(
                name: "ScheduleBreakUntilMinutes",
                table: "Doors");
        }
    }
}
