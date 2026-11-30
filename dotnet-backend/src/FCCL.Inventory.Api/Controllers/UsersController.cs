using System.Security.Cryptography;
using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class UsersController : ControllerBase
{
    private readonly JsonDatabaseService _db;
    private readonly INotificationService _notifications;

    private static readonly HashSet<string> ValidRoles = new(StringComparer.OrdinalIgnoreCase)
    {
        "System Admin",
        "Admin",
        "Employee",
        "Auditor",
        "Operator",
        "Procurement Officer"
    };

    public UsersController(JsonDatabaseService db, INotificationService notifications)
    {
        _db = db;
        _notifications = notifications;
    }

    private static JsonObject SanitizeUser(JsonObject u)
    {
        var clone = JsonNode.Parse(u.ToJsonString())!.AsObject();
        clone.Remove("salt");
        clone.Remove("digitHashes");
        if (clone["status"] == null) clone["status"] = "Active";
        return clone;
    }

    private static string GenerateSalt()
    {
        byte[] bytes = RandomNumberGenerator.GetBytes(16);
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    private static JsonArray BuildDigitHashes(string salt, string pin)
    {
        var arr = new JsonArray();
        for (int i = 0; i < pin.Length; i++)
        {
            arr.Add(JsonDatabaseService.HashDigit(salt, i + 1, pin[i].ToString()));
        }
        return arr;
    }

    [HttpGet]
    public IActionResult GetUsers(
        [FromQuery] string? search,
        [FromQuery] string? role,
        [FromQuery] string? status,
        [FromQuery] int? page,
        [FromQuery] int? pageSize)
    {
        var users = _db.GetCollection("users");
        var filtered = new JsonArray();

        foreach (var node in users)
        {
            if (node is not JsonObject u) continue;

            string uRole = u["role"]?.ToString() ?? "";
            string uStatus = u["status"]?.ToString() ?? "Active";

            if (!string.IsNullOrWhiteSpace(role) && !role.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                if (!string.Equals(uRole, role, StringComparison.OrdinalIgnoreCase)) continue;
            }

            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                if (!string.Equals(uStatus, status, StringComparison.OrdinalIgnoreCase)) continue;
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                string uname = u["username"]?.ToString() ?? "";
                string fname = u["fullName"]?.ToString() ?? "";
                string dept = u["department"]?.ToString() ?? "";
                if (!uname.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !fname.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !dept.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !uRole.Contains(search, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
            }

            filtered.Add(SanitizeUser(u));
        }

        return Ok(JsonDatabaseService.Paginate(filtered, page, pageSize));
    }

    [HttpPost]
    public IActionResult CreateUser([FromBody] JsonObject request)
    {
        string? username = request["username"]?.ToString()?.Trim();
        string? fullName = request["fullName"]?.ToString()?.Trim();
        string? role = request["role"]?.ToString()?.Trim();
        string? department = request["department"]?.ToString()?.Trim() ?? "IT Infrastructure";
        string? plantId = request["plantId"]?.ToString()?.Trim() ?? "plant-1";
        string? pin = request["pin"]?.ToString()?.Trim();
        string status = request["status"]?.ToString()?.Trim() ?? "Active";

        if (string.IsNullOrWhiteSpace(username))
            return BadRequest(new { error = "Username / email is required." });
        if (string.IsNullOrWhiteSpace(fullName))
            return BadRequest(new { error = "Full Name is required." });
        if (string.IsNullOrWhiteSpace(role) || !ValidRoles.Contains(role))
            return BadRequest(new { error = "Valid role is required (System Admin, Admin, Operator, Procurement Officer, Auditor)." });
        if (string.IsNullOrWhiteSpace(pin) || pin.Length < 6 || !pin.All(char.IsDigit))
            return BadRequest(new { error = "Numeric PIN of at least 6 digits is required." });

        var existing = _db.GetItem("users", u =>
            string.Equals(u["username"]?.ToString(), username, StringComparison.OrdinalIgnoreCase));
        if (existing != null)
            return Conflict(new { error = $"User '{username}' already exists." });

        string salt = GenerateSalt();
        var userObj = new JsonObject
        {
            ["id"] = _db.GenerateUniqueId("usr"),
            ["username"] = username,
            ["fullName"] = fullName,
            ["role"] = role,
            ["department"] = department,
            ["plantId"] = plantId,
            ["status"] = status,
            ["salt"] = salt,
            ["digitHashes"] = BuildDigitHashes(salt, pin),
            ["failedAttempts"] = 0,
            ["lockedUntil"] = null,
            ["createdAt"] = DateTime.UtcNow.ToString("o")
        };

        var created = _db.ExecuteTransaction(ctx =>
        {
            var added = ctx.AddItem("users", userObj);
            ctx.AppendAuditLog(
                User?.Identity?.Name ?? "System Administrator",
                "System Admin",
                "Created User Account",
                "User",
                username,
                $"Created user \"{fullName}\" ({username}) with role {role} in {department}");
            return added;
        });

        _notifications.NotifyEvent(
            "USER_CREATED",
            $"User Created: {username}",
            $"User account {fullName} ({username}) was created with role {role}.",
            new { username, fullName, role, department });

        return StatusCode(StatusCodes.Status201Created, SanitizeUser(created));
    }

    [HttpPut("{id}")]
    public IActionResult UpdateUser(string id, [FromBody] JsonObject request)
    {
        string? fullName = request["fullName"]?.ToString()?.Trim();
        string? role = request["role"]?.ToString()?.Trim();
        string? department = request["department"]?.ToString()?.Trim();
        string? plantId = request["plantId"]?.ToString()?.Trim();
        string? status = request["status"]?.ToString()?.Trim();
        string? pin = request["pin"]?.ToString()?.Trim();

        if (!string.IsNullOrWhiteSpace(role) && !ValidRoles.Contains(role))
            return BadRequest(new { error = "Invalid role specified." });

        if (!string.IsNullOrEmpty(pin) && (pin.Length < 6 || !pin.All(char.IsDigit)))
            return BadRequest(new { error = "If resetting PIN, numeric PIN of at least 6 digits is required." });

        JsonObject? updatedUser = _db.ExecuteTransaction(ctx =>
        {
            JsonObject? target = null;
            bool ok = ctx.UpdateItem("users",
                u => string.Equals(u["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(u["username"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
                u =>
                {
                    if (!string.IsNullOrWhiteSpace(fullName)) u["fullName"] = fullName;
                    if (!string.IsNullOrWhiteSpace(role)) u["role"] = role;
                    if (!string.IsNullOrWhiteSpace(department)) u["department"] = department;
                    if (!string.IsNullOrWhiteSpace(plantId)) u["plantId"] = plantId;
                    if (!string.IsNullOrWhiteSpace(status)) u["status"] = status;
                    if (!string.IsNullOrEmpty(pin))
                    {
                        string newSalt = GenerateSalt();
                        u["salt"] = newSalt;
                        u["digitHashes"] = BuildDigitHashes(newSalt, pin);
                        u["failedAttempts"] = 0;
                        u["lockedUntil"] = null;
                    }
                    target = (JsonObject)JsonNode.Parse(u.ToJsonString())!;
                });

            if (!ok || target == null) return null;

            string uname = target["username"]?.ToString() ?? id;
            ctx.AppendAuditLog(
                User?.Identity?.Name ?? "System Administrator",
                "System Admin",
                "Updated User Account",
                "User",
                uname,
                $"Updated user \"{target["fullName"]}\" ({uname}) — Role: {target["role"]}, Status: {target["status"] ?? "Active"}");
            return target;
        });

        if (updatedUser == null)
            return NotFound(new { error = $"User '{id}' not found." });

        _notifications.NotifyEvent(
            "USER_UPDATED",
            $"User Updated: {updatedUser["username"]}",
            $"User {updatedUser["fullName"]} ({updatedUser["username"]}) was updated (Role: {updatedUser["role"]}, Status: {updatedUser["status"]}).",
            new { id, username = updatedUser["username"]?.ToString(), role = updatedUser["role"]?.ToString(), status = updatedUser["status"]?.ToString() });

        return Ok(SanitizeUser(updatedUser));
    }

    [HttpPatch("{id}/status")]
    public IActionResult UpdateUserStatus(string id, [FromBody] JsonObject request)
    {
        string? status = request["status"]?.ToString()?.Trim();
        bool unlock = request["unlock"]?.GetValue<bool>() ?? false;

        if (!string.IsNullOrWhiteSpace(status) &&
            !status.Equals("Active", StringComparison.OrdinalIgnoreCase) &&
            !status.Equals("Inactive", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { error = "Status must be 'Active' or 'Inactive'." });
        }

        JsonObject? updated = _db.ExecuteTransaction(ctx =>
        {
            JsonObject? target = null;
            bool ok = ctx.UpdateItem("users",
                u => string.Equals(u["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(u["username"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
                u =>
                {
                    if (!string.IsNullOrWhiteSpace(status)) u["status"] = status;
                    if (unlock)
                    {
                        u["failedAttempts"] = 0;
                        u["lockedUntil"] = null;
                    }
                    target = (JsonObject)JsonNode.Parse(u.ToJsonString())!;
                });

            if (!ok || target == null) return null;

            string uname = target["username"]?.ToString() ?? id;
            ctx.AppendAuditLog(
                User?.Identity?.Name ?? "System Administrator",
                "System Admin",
                unlock ? "Unlocked User Account" : "Changed User Status",
                "User",
                uname,
                $"User {uname} status set to {target["status"] ?? "Active"}{(unlock ? " (account unlocked)" : "")}");
            return target;
        });

        if (updated == null)
            return NotFound(new { error = $"User '{id}' not found." });

        return Ok(SanitizeUser(updated));
    }

    [HttpGet("notifications")]
    public IActionResult GetRecentNotifications()
    {
        return Ok(_notifications.GetRecentDeliveries());
    }
}
