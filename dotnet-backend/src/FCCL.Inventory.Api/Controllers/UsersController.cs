using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Infrastructure.Persistence;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using System.Text.Json.Nodes;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "System Admin,Admin")]
public class UsersController : ControllerBase
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly RoleManager<IdentityRole> _roleManager;
    private readonly INotificationService _notifications;
    private readonly ApplicationDbContext _context;

    public UsersController(
        UserManager<ApplicationUser> userManager,
        RoleManager<IdentityRole> roleManager,
        INotificationService notifications,
        ApplicationDbContext context)
    {
        _userManager = userManager;
        _roleManager = roleManager;
        _notifications = notifications;
        _context = context;
    }

    private async Task<JsonObject> SanitizeUserAsync(ApplicationUser u)
    {
        var roles = await _userManager.GetRolesAsync(u);
        var primaryRole = roles.FirstOrDefault(r => r == "System Admin")
            ?? roles.FirstOrDefault()
            ?? "Employee";

        bool isLocked = u.LockedUntil.HasValue && u.LockedUntil.Value > DateTime.UtcNow;
        bool isOnline = u.IsLoggedIn && (!u.LastActivityAt.HasValue || u.LastActivityAt.Value > DateTime.UtcNow.AddMinutes(-30));

        return new JsonObject
        {
            ["id"] = u.Id,
            ["username"] = u.UserName,
            ["fullName"] = u.FullName,
            ["designation"] = u.Designation,
            ["role"] = primaryRole,
            ["department"] = u.Department,
            ["plantId"] = u.PlantId,
            ["status"] = u.IsActive ? "Active" : "Inactive",
            ["failedAttempts"] = u.FailedAttempts,
            ["isLocked"] = isLocked,
            ["lockedUntil"] = u.LockedUntil?.ToString("O"),
            ["isLoggedIn"] = isOnline,
            ["lastLoginAt"] = u.LastLoginAt?.ToString("O"),
            ["lastActivityAt"] = u.LastActivityAt?.ToString("O")
        };
    }

    private async Task<string> GenerateNextUserIdAsync()
    {
        var existing = _userManager.Users
            .Select(u => u.UserName)
            .Where(n => n != null && n.StartsWith("FCCL-"))
            .ToList();

        int maxNum = 1000;
        foreach (var name in existing)
        {
            if (int.TryParse(name!.Substring(5), out int num) && num >= maxNum)
            {
                maxNum = num;
            }
        }

        string candidate;
        do
        {
            maxNum++;
            candidate = $"FCCL-{maxNum}";
        } while (await _userManager.FindByNameAsync(candidate) != null);

        return candidate;
    }

    [HttpGet]
    public async Task<IActionResult> GetUsers(
        [FromQuery] string? search,
        [FromQuery] string? role,
        [FromQuery] string? status,
        [FromQuery] bool? loggedInOnly,
        [FromQuery] int? page,
        [FromQuery] int? pageSize)
    {
        var users = _userManager.Users.AsQueryable();

        if (!string.IsNullOrWhiteSpace(role) && !role.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            var roleUsers = await _userManager.GetUsersInRoleAsync(role);
            var ids = roleUsers.Select(ru => ru.Id).ToHashSet();
            users = users.Where(u => ids.Contains(u.Id));
        }

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            bool isActive = status.Equals("Active", StringComparison.OrdinalIgnoreCase);
            users = users.Where(u => u.IsActive == isActive);
        }

        if (loggedInOnly == true)
        {
            var cutoff = DateTime.UtcNow.AddMinutes(-30);
            users = users.Where(u => u.IsLoggedIn && (u.LastActivityAt == null || u.LastActivityAt > cutoff));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            users = users.Where(u =>
                (u.UserName != null && u.UserName.Contains(search)) ||
                u.FullName.Contains(search) ||
                u.Designation.Contains(search) ||
                u.Department.Contains(search));
        }

        var totalCount = users.Count();
        int effectivePageSize = pageSize ?? 25;
        int effectivePage = page ?? 1;
        var pagedUsers = users
            .OrderByDescending(u => u.IsLoggedIn)
            .ThenByDescending(u => u.LastLoginAt)
            .Skip((effectivePage - 1) * effectivePageSize)
            .Take(effectivePageSize)
            .ToList();

        var sanitized = new List<JsonObject>();
        foreach (var u in pagedUsers)
        {
            sanitized.Add(await SanitizeUserAsync(u));
        }

        return Ok(new
        {
            Items = sanitized,
            TotalCount = totalCount,
            TotalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)effectivePageSize))
        });
    }

    [HttpGet("logged-in")]
    public async Task<IActionResult> GetLoggedInUsers()
    {
        var cutoff = DateTime.UtcNow.AddMinutes(-30);
        var activeUsers = _userManager.Users
            .Where(u => u.IsLoggedIn && (u.LastActivityAt == null || u.LastActivityAt > cutoff))
            .OrderByDescending(u => u.LastActivityAt ?? u.LastLoginAt)
            .ToList();

        var list = new List<JsonObject>();
        foreach (var u in activeUsers)
        {
            list.Add(await SanitizeUserAsync(u));
        }

        return Ok(new { items = list, count = list.Count });
    }

    [HttpPost]
    public async Task<IActionResult> CreateUser([FromBody] CreateUserRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.FullName))
            return BadRequest(new { error = "Employee Name is required." });
        if (string.IsNullOrWhiteSpace(request.Designation))
            return BadRequest(new { error = "Designation is required." });
        if (string.IsNullOrWhiteSpace(request.Role))
            return BadRequest(new { error = "Role is required." });

        var generatedUserId = string.IsNullOrWhiteSpace(request.Username)
            ? await GenerateNextUserIdAsync()
            : request.Username.Trim();

        if (await _userManager.FindByNameAsync(generatedUserId) != null)
            return BadRequest(new { error = $"User ID '{generatedUserId}' already exists." });

        var initialPin = !string.IsNullOrWhiteSpace(request.Pin) && request.Pin.Length == 6 && request.Pin.All(char.IsDigit)
            ? request.Pin
            : PinSecurityHelper.GenerateRandomPin();

        var (salt, hashesJson) = PinSecurityHelper.CreatePinHashes(initialPin);

        var user = new ApplicationUser
        {
            UserName = generatedUserId,
            FullName = request.FullName.Trim(),
            Designation = request.Designation.Trim(),
            Department = string.IsNullOrWhiteSpace(request.Department) ? "IT Infrastructure" : request.Department.Trim(),
            PlantId = string.IsNullOrWhiteSpace(request.PlantId) ? "plant-1" : request.PlantId.Trim(),
            PinSalt = salt,
            PinDigitHashes = hashesJson,
            IsActive = request.Status != "Inactive"
        };

        var result = await _userManager.CreateAsync(user);
        if (!result.Succeeded)
            return BadRequest(new { error = string.Join("; ", result.Errors.Select(e => e.Description)) });

        if (!await _roleManager.RoleExistsAsync(request.Role))
            await _roleManager.CreateAsync(new IdentityRole(request.Role));

        await _userManager.AddToRoleAsync(user, request.Role);

        var sanitized = await SanitizeUserAsync(user);
        return StatusCode(StatusCodes.Status201Created, new
        {
            user = sanitized,
            generatedUserId,
            initialPin
        });
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(string id, [FromBody] UpdateUserRequest request)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound();

        if (!string.IsNullOrWhiteSpace(request.FullName))
            user.FullName = request.FullName.Trim();
        if (request.Designation != null)
            user.Designation = request.Designation.Trim();
        if (request.Department != null)
            user.Department = request.Department.Trim();
        if (request.PlantId != null)
            user.PlantId = request.PlantId.Trim();
        if (!string.IsNullOrWhiteSpace(request.Status))
            user.IsActive = request.Status == "Active";

        if (!string.IsNullOrWhiteSpace(request.Pin) && request.Pin.Length == 6 && request.Pin.All(char.IsDigit))
        {
            var (salt, hashesJson) = PinSecurityHelper.CreatePinHashes(request.Pin);
            user.PinSalt = salt;
            user.PinDigitHashes = hashesJson;
        }

        await _userManager.UpdateAsync(user);

        if (!string.IsNullOrWhiteSpace(request.Role))
        {
            var currentRoles = await _userManager.GetRolesAsync(user);
            if (!currentRoles.Contains(request.Role))
            {
                await _userManager.RemoveFromRolesAsync(user, currentRoles);
                if (!await _roleManager.RoleExistsAsync(request.Role))
                    await _roleManager.CreateAsync(new IdentityRole(request.Role));
                await _userManager.AddToRoleAsync(user, request.Role);
            }
        }

        return Ok(await SanitizeUserAsync(user));
    }

    [HttpPatch("{id}/status")]
    public async Task<IActionResult> UpdateUserStatus(string id, [FromBody] JsonObject request)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound();

        bool unlock = request["unlock"]?.GetValue<bool>() == true;
        if (unlock)
        {
            user.LockedUntil = null;
            user.FailedAttempts = 0;
        }

        if (request["status"] != null)
        {
            user.IsActive = request["status"]!.ToString() == "Active";
            if (!user.IsActive)
                user.IsLoggedIn = false;
        }

        await _userManager.UpdateAsync(user);
        return Ok(await SanitizeUserAsync(user));
    }

    [HttpPost("{id}/reset-pin")]
    public async Task<IActionResult> ResetPin(string id)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound();

        var newPin = PinSecurityHelper.GenerateRandomPin();
        var (salt, hashesJson) = PinSecurityHelper.CreatePinHashes(newPin);
        user.PinSalt = salt;
        user.PinDigitHashes = hashesJson;
        user.LockedUntil = null;
        user.FailedAttempts = 0;
        await _userManager.UpdateAsync(user);

        return Ok(new
        {
            generatedUserId = user.UserName,
            initialPin = newPin,
            user = await SanitizeUserAsync(user)
        });
    }

    [HttpGet("notifications")]
    public IActionResult GetRecentNotifications()
    {
        return Ok(_notifications.GetRecentDeliveries());
    }
}

public record CreateUserRequest(
    string FullName,
    string Designation,
    string Role,
    string? Username = null,
    string? Department = null,
    string? PlantId = null,
    string? Pin = null,
    string? Status = null);

public record UpdateUserRequest(
    string? FullName = null,
    string? Designation = null,
    string? Role = null,
    string? Department = null,
    string? PlantId = null,
    string? Status = null,
    string? Pin = null);
