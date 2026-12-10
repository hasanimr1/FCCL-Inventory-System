using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Persistence;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class UsersController : ControllerBase
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly RoleManager<IdentityRole> _roleManager;
    private readonly INotificationService _notifications;
    private readonly ApplicationDbContext _context;
    private readonly ICurrentUser _currentUser;

    public UsersController(
        UserManager<ApplicationUser> userManager,
        RoleManager<IdentityRole> roleManager,
        INotificationService notifications,
        ApplicationDbContext context,
        ICurrentUser currentUser)
    {
        _userManager = userManager;
        _roleManager = roleManager;
        _notifications = notifications;
        _context = context;
        _currentUser = currentUser;
    }

    private async Task<object> SanitizeUserAsync(ApplicationUser u)
    {
        var roles = await _userManager.GetRolesAsync(u);
        return new
        {
            id = u.Id,
            username = u.UserName ?? string.Empty,
            fullName = u.FullName,
            role = roles.FirstOrDefault() ?? "Employee",
            department = u.Department,
            plantId = string.IsNullOrWhiteSpace(u.PlantId) ? "plant-1" : u.PlantId,
            status = u.IsActive ? "Active" : "Inactive",
            failedAttempts = u.FailedAttempts,
            lockedUntil = u.LockedUntil,
        };
    }

    [HttpGet]
    public async Task<IActionResult> GetUsers(
        [FromQuery] string? search,
        [FromQuery] string? role,
        [FromQuery] string? status,
        [FromQuery] int? page,
        [FromQuery] int? pageSize)
    {
        var usersQuery = _userManager.Users.AsQueryable();

        if (!string.IsNullOrWhiteSpace(role) && !role.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            var roleUsers = await _userManager.GetUsersInRoleAsync(role);
            var roleUserIds = roleUsers.Select(ru => ru.Id).ToHashSet();
            usersQuery = usersQuery.Where(u => roleUserIds.Contains(u.Id));
        }

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            bool isActive = status.Equals("Active", StringComparison.OrdinalIgnoreCase);
            usersQuery = usersQuery.Where(u => u.IsActive == isActive);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            usersQuery = usersQuery.Where(u =>
                (u.UserName != null && u.UserName.Contains(term)) ||
                u.FullName.Contains(term) ||
                u.Department.Contains(term));
        }

        int currentPage = Math.Max(1, page ?? 1);
        int size = Math.Clamp(pageSize ?? 25, 1, 200);
        int totalCount = await usersQuery.CountAsync();
        int totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)size));

        var pagedUsers = await usersQuery
            .OrderBy(u => u.UserName)
            .Skip((currentPage - 1) * size)
            .Take(size)
            .ToListAsync();

        var items = new List<object>(pagedUsers.Count);
        foreach (var u in pagedUsers)
        {
            items.Add(await SanitizeUserAsync(u));
        }

        return Ok(new
        {
            items,
            page = currentPage,
            pageSize = size,
            totalCount,
            totalPages,
            hasNextPage = currentPage < totalPages,
            hasPreviousPage = currentPage > 1,
        });
    }

    [HttpPost]
    public async Task<IActionResult> CreateUser([FromBody] CreateUserRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Username))
            return BadRequest(new { error = "Username / email is required." });
        if (string.IsNullOrWhiteSpace(request.FullName))
            return BadRequest(new { error = "Full Name is required." });
        if (string.IsNullOrWhiteSpace(request.Pin) || request.Pin.Trim().Length < 6 || !request.Pin.Trim().All(char.IsDigit))
            return BadRequest(new { error = "PIN must be at least 6 numeric digits." });

        var username = request.Username.Trim();
        if (await _userManager.FindByNameAsync(username) != null)
            return Conflict(new { error = $"User '{username}' already exists." });

        var pin = request.Pin.Trim();
        var (salt, hashesJson) = PinCredentialHelper.CreatePartialCredential(pin);

        var resolvedPlantId = Guid.TryParse(request.PlantId, out var parsedPlant)
            ? parsedPlant.ToString()
            : (await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser)).ToString();

        var user = new ApplicationUser
        {
            UserName = username,
            Email = username.Contains('@') ? username : $"{username}@fccl.com.pk",
            FullName = request.FullName.Trim(),
            Department = string.IsNullOrWhiteSpace(request.Department) ? "IT Infrastructure" : request.Department.Trim(),
            PlantId = string.IsNullOrWhiteSpace(request.PlantId) || request.PlantId == "all"
                ? resolvedPlantId
                : (Guid.TryParse(request.PlantId, out _) ? request.PlantId : resolvedPlantId),
            IsActive = !string.Equals(request.Status, "Inactive", StringComparison.OrdinalIgnoreCase),
            PinSalt = salt,
            PinDigitHashesJson = hashesJson,
        };

        var createRes = await _userManager.CreateAsync(user, PinCredentialHelper.ToIdentityPassword(pin));
        if (!createRes.Succeeded)
        {
            return BadRequest(new { error = string.Join("; ", createRes.Errors.Select(e => e.Description)) });
        }

        var roleName = string.IsNullOrWhiteSpace(request.Role) ? "Employee" : request.Role.Trim();
        if (!await _roleManager.RoleExistsAsync(roleName))
        {
            await _roleManager.CreateAsync(new IdentityRole(roleName));
        }
        await _userManager.AddToRoleAsync(user, roleName);

        var auditPlantId = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser);
        if (auditPlantId != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                "Created User", "User", 0, auditPlantId,
                $"Created user {user.UserName} ({user.FullName}) with role {roleName}");
            await _context.SaveChangesAsync();
        }

        return StatusCode(StatusCodes.Status201Created, await SanitizeUserAsync(user));
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(string id, [FromBody] UpdateUserRequest request)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound(new { error = "User not found." });

        if (!string.IsNullOrWhiteSpace(request.FullName))
            user.FullName = request.FullName.Trim();
        if (!string.IsNullOrWhiteSpace(request.Department))
            user.Department = request.Department.Trim();
        if (!string.IsNullOrWhiteSpace(request.PlantId))
        {
            user.PlantId = Guid.TryParse(request.PlantId, out _)
                ? request.PlantId
                : (await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser)).ToString();
        }
        if (!string.IsNullOrWhiteSpace(request.Status))
            user.IsActive = !string.Equals(request.Status, "Inactive", StringComparison.OrdinalIgnoreCase);

        if (!string.IsNullOrWhiteSpace(request.Pin))
        {
            var pin = request.Pin.Trim();
            if (pin.Length < 6 || !pin.All(char.IsDigit))
                return BadRequest(new { error = "PIN must be at least 6 numeric digits." });

            var (salt, hashesJson) = PinCredentialHelper.CreatePartialCredential(pin);
            user.PinSalt = salt;
            user.PinDigitHashesJson = hashesJson;

            var resetToken = await _userManager.GeneratePasswordResetTokenAsync(user);
            await _userManager.ResetPasswordAsync(user, resetToken, PinCredentialHelper.ToIdentityPassword(pin));
        }

        var updateRes = await _userManager.UpdateAsync(user);
        if (!updateRes.Succeeded)
            return BadRequest(new { error = string.Join("; ", updateRes.Errors.Select(e => e.Description)) });

        if (!string.IsNullOrWhiteSpace(request.Role))
        {
            var roleName = request.Role.Trim();
            if (!await _roleManager.RoleExistsAsync(roleName))
                await _roleManager.CreateAsync(new IdentityRole(roleName));

            var currentRoles = await _userManager.GetRolesAsync(user);
            if (!currentRoles.Contains(roleName) || currentRoles.Count != 1)
            {
                if (currentRoles.Count > 0)
                    await _userManager.RemoveFromRolesAsync(user, currentRoles);
                await _userManager.AddToRoleAsync(user, roleName);
            }
        }

        var auditPlantId = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser);
        if (auditPlantId != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                "Updated User", "User", 0, auditPlantId,
                $"Updated user {user.UserName} ({user.FullName})");
            await _context.SaveChangesAsync();
        }

        return Ok(await SanitizeUserAsync(user));
    }

    [HttpPatch("{id}/status")]
    public async Task<IActionResult> UpdateUserStatus(string id, [FromBody] UpdateUserStatusRequest request)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound(new { error = "User not found." });

        if (!string.IsNullOrWhiteSpace(request.Status))
            user.IsActive = string.Equals(request.Status, "Active", StringComparison.OrdinalIgnoreCase);

        if (request.Unlock)
        {
            user.FailedAttempts = 0;
            user.LockedUntil = null;
        }

        await _userManager.UpdateAsync(user);

        var auditPlantId = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser);
        if (auditPlantId != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                request.Unlock ? "Unlocked User" : "Updated User Status", "User", 0, auditPlantId,
                request.Unlock
                    ? $"Unlocked user account {user.UserName}"
                    : $"Set user {user.UserName} status to {(user.IsActive ? "Active" : "Inactive")}");
            await _context.SaveChangesAsync();
        }

        return Ok(await SanitizeUserAsync(user));
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteUser(string id)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound(new { error = "User not found." });

        if (_currentUser.UserId != Guid.Empty &&
            string.Equals(user.Id, _currentUser.UserId.ToString(), StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { error = "You cannot delete your own active account." });
        }

        var res = await _userManager.DeleteAsync(user);
        if (!res.Succeeded)
            return BadRequest(new { error = string.Join("; ", res.Errors.Select(e => e.Description)) });

        var auditPlantId = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser);
        if (auditPlantId != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                "Deleted User", "User", 0, auditPlantId,
                $"Deleted user account {user.UserName}");
            await _context.SaveChangesAsync();
        }

        return NoContent();
    }

    [HttpGet("notifications")]
    public IActionResult GetRecentNotifications()
    {
        return Ok(_notifications.GetRecentDeliveries());
    }
}

public record CreateUserRequest(
    string Username,
    string FullName,
    string? Role,
    string? Department,
    string? PlantId,
    string Pin,
    string? Status);

public record UpdateUserRequest(
    string? FullName,
    string? Role,
    string? Department,
    string? PlantId,
    string? Status,
    string? Pin);

public record UpdateUserStatusRequest(string? Status, bool Unlock = false);
