using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SmartDoor.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class GateModule : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "GateAccess",
                table: "Members",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "GateControlEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Username = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Name = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    FirstPressedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    LastPressedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    PressCount = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GateControlEvents", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "GateEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Event = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    Timestamp = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    RelayedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    ReceiverConfirmedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GateEvents", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_GateControlEvents_Username_LastPressedAt",
                table: "GateControlEvents",
                columns: new[] { "Username", "LastPressedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_GateEvents_Timestamp",
                table: "GateEvents",
                column: "Timestamp");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "GateControlEvents");

            migrationBuilder.DropTable(
                name: "GateEvents");

            migrationBuilder.DropColumn(
                name: "GateAccess",
                table: "Members");
        }
    }
}
