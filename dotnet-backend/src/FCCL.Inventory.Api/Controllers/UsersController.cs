using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Persistence;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Text.Json.Nodes;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Admin")]
public class UsersController : ControllerBase
{
    private static readonly HashSet<string> AllowedRoles = new(StringComparer.OrdinalIgnoreCase)
    {
        "Admin",
        "Employee",
        "Auditor"
    };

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

    private static string? NormalizeAllowedRole(string? role)
    {
        if (string.IsNullOrWhiteSpace(role)) return null;
        return AllowedRoles.FirstOrDefault(r => r.Equals(role.Trim(), StringComparison.OrdinalIgnoreCase));
    }

    private async Task<JsonObject> SanitizeUserAsync(ApplicationUser u)
    {
        var roles = await _userManager.GetRolesAsync(u);
        var primaryRole = roles.FirstOrDefault(r => r == "Admin")
            ?? roles.FirstOrDefault(r => r == "Auditor")
            ?? "Employee";

        bool isLocked = u.LockedUntil.HasValue && u.LockedUntil.Value > DateTime.UtcNow;
        bool isOnline = u.IsLoggedIn && (!u.LastActivityAt.HasValue || u.LastActivityAt.Value > DateTime.UtcNow.AddMinutes(-30));
        bool isAdminRole = roles.Contains("Admin");
        var permsMap = isAdminRole
            ? EndpointPermissionCatalog.BuildAllAllowed()
            : EndpointPermissionCatalog.ParsePermissions(u.EndpointPermissionsJson);
        var permsJson = new JsonObject();
        foreach (var kvp in permsMap)
        {
            permsJson[kvp.Key] = kvp.Value;
        }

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
            ["lastActivityAt"] = u.LastActivityAt?.ToString("O"),
            ["isAdmin"] = isAdminRole,
            ["endpointPermissions"] = permsJson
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

        var totalCount = await users.CountAsync();
        int effectivePageSize = pageSize ?? 25;
        int effectivePage = page ?? 1;
        var pagedUsers = await users
            .OrderByDescending(u => u.IsLoggedIn)
            .ThenByDescending(u => u.LastLoginAt)
            .Skip((effectivePage - 1) * effectivePageSize)
            .Take(effectivePageSize)
            .ToListAsync();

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
        var activeUsers = await _userManager.Users
            .Where(u => u.IsLoggedIn && (u.LastActivityAt == null || u.LastActivityAt > cutoff))
            .OrderByDescending(u => u.LastActivityAt ?? u.LastLoginAt)
            .ToListAsync();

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

        var normalizedRole = NormalizeAllowedRole(request.Role);
        if (normalizedRole == null)
            return BadRequest(new { error = "Role must be Admin, Employee, or Auditor." });

        var generatedUserId = string.IsNullOrWhiteSpace(request.Username)
            ? await GenerateNextUserIdAsync()
            : request.Username.Trim();

        if (await _userManager.FindByNameAsync(generatedUserId) != null)
            return BadRequest(new { error = $"User ID '{generatedUserId}' already exists." });

        var initialPin = !string.IsNullOrWhiteSpace(request.Pin) && request.Pin.Length == 6 && request.Pin.All(char.IsDigit)
            ? request.Pin
            : PinSecurityHelper.GenerateRandomPin();

        var (salt, hashesJson) = PinSecurityHelper.CreatePinHashes(initialPin);
        var initialPerms = request.EndpointPermissions != null
            ? EndpointPermissionCatalog.SerializePermissions(request.EndpointPermissions)
            : EndpointPermissionCatalog.SerializePermissions(EndpointPermissionCatalog.BuildDefaultsForRole(normalizedRole));

        var user = new ApplicationUser
        {
            UserName = generatedUserId,
            FullName = request.FullName.Trim(),
            Designation = request.Designation.Trim(),
            Department = string.IsNullOrWhiteSpace(request.Department) ? "IT Infrastructure" : request.Department.Trim(),
            PlantId = string.IsNullOrWhiteSpace(request.PlantId) ? "plant-1" : request.PlantId.Trim(),
            PinSalt = salt,
            PinDigitHashes = hashesJson,
            EndpointPermissionsJson = initialPerms,
            IsActive = request.Status != "Inactive"
        };

        var empPlantGuid = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser, null, user.PlantId);
        if (empPlantGuid == Guid.Empty)
        {
            return BadRequest(new { error = "Unable to resolve a valid Plant for the new user/employee record." });
        }

        await using var transaction = await _context.Database.BeginTransactionAsync();
        try
        {
            var result = await _userManager.CreateAsync(user);
            if (!result.Succeeded)
            {
                await transaction.RollbackAsync();
                return BadRequest(new { error = string.Join("; ", result.Errors.Select(e => e.Description)) });
            }

            if (!await _roleManager.RoleExistsAsync(normalizedRole))
                await _roleManager.CreateAsync(new IdentityRole(normalizedRole));

            await _userManager.AddToRoleAsync(user, normalizedRole);

            var existingEmployee = await _context.Employees
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(e => e.EmployeeNumber == generatedUserId);

            Employee employeeRecord;
            if (existingEmployee != null)
            {
                existingEmployee.Name = user.FullName;
                existingEmployee.Department = user.Department;
                existingEmployee.JobTitle = user.Designation;
                existingEmployee.Role = normalizedRole;
                existingEmployee.PlantId = empPlantGuid;
                existingEmployee.IsActive = user.IsActive;
                employeeRecord = existingEmployee;
            }
            else
            {
                employeeRecord = new Employee
                {
                    EmployeeNumber = generatedUserId,
                    Name = user.FullName,
                    Department = user.Department,
                    JobTitle = user.Designation,
                    Role = normalizedRole,
                    ContactDetails = string.Empty,
                    PlantId = empPlantGuid,
                    IsActive = user.IsActive
                };
                _context.Employees.Add(employeeRecord);
            }

            await _context.SaveChangesAsync();

            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                "Created User Account", "User", employeeRecord.Id, empPlantGuid,
                $"Created {normalizedRole} user {generatedUserId} ({user.FullName}) with linked Employee #{employeeRecord.Id} for {user.PlantId}");
            await _context.SaveChangesAsync();

            await transaction.CommitAsync();

            var sanitized = await SanitizeUserAsync(user);
            return StatusCode(StatusCodes.Status201Created, new
            {
                user = sanitized,
                generatedUserId,
                initialPin,
                employeeId = employeeRecord.Id
            });
        }
        catch (Exception ex)
        {
            await transaction.RollbackAsync();
            return StatusCode(StatusCodes.Status500InternalServerError, new
            {
                error = $"Failed to create user and linked employee atomically: {ex.InnerException?.Message ?? ex.Message}"
            });
        }
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(string id, [FromBody] UpdateUserRequest request)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound();

        string? normalizedRole = null;
        if (!string.IsNullOrWhiteSpace(request.Role))
        {
            normalizedRole = NormalizeAllowedRole(request.Role);
            if (normalizedRole == null)
                return BadRequest(new { error = "Role must be Admin, Employee, or Auditor." });
        }

        bool securityScopeChanged = false;
        if (!string.IsNullOrWhiteSpace(request.FullName))
            user.FullName = request.FullName.Trim();
        if (request.Designation != null)
            user.Designation = request.Designation.Trim();
        if (request.Department != null)
            user.Department = request.Department.Trim();
        if (request.PlantId != null && !user.PlantId.Equals(request.PlantId.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            user.PlantId = request.PlantId.Trim();
            securityScopeChanged = true;
        }
        if (!string.IsNullOrWhiteSpace(request.Status))
        {
            user.IsActive = request.Status == "Active";
            if (!user.IsActive)
            {
                user.IsLoggedIn = false;
                securityScopeChanged = true;
            }
        }

        if (!string.IsNullOrWhiteSpace(request.Pin) && request.Pin.Length == 6 && request.Pin.All(char.IsDigit))
        {
            var (salt, hashesJson) = PinSecurityHelper.CreatePinHashes(request.Pin);
            user.PinSalt = salt;
            user.PinDigitHashes = hashesJson;
            securityScopeChanged = true;
        }

        if (normalizedRole != null)
        {
            var currentRoles = await _userManager.GetRolesAsync(user);
            if (!currentRoles.Contains(normalizedRole))
            {
                await _userManager.RemoveFromRolesAsync(user, currentRoles);
                if (!await _roleManager.RoleExistsAsync(normalizedRole))
                    await _roleManager.CreateAsync(new IdentityRole(normalizedRole));
                await _userManager.AddToRoleAsync(user, normalizedRole);
                securityScopeChanged = true;
            }
        }

        if (securityScopeChanged)
            await _userManager.UpdateSecurityStampAsync(user);

        await _userManager.UpdateAsync(user);

        var currentUserRoles = await _userManager.GetRolesAsync(user);
        var effectiveRole = currentUserRoles.FirstOrDefault(r => r == "Admin")
            ?? currentUserRoles.FirstOrDefault(r => r == "Auditor")
            ?? "Employee";

        var empPlantGuid = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser, null, user.PlantId);
        var linkedEmployee = await _context.Employees
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(e => e.EmployeeNumber == user.UserName);
        if (linkedEmployee != null)
        {
            linkedEmployee.Name = user.FullName;
            linkedEmployee.Department = user.Department;
            linkedEmployee.JobTitle = user.Designation;
            linkedEmployee.Role = effectiveRole;
            if (empPlantGuid != Guid.Empty)
                linkedEmployee.PlantId = empPlantGuid;
            linkedEmployee.IsActive = user.IsActive;
        }

        if (empPlantGuid != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                "Updated User Account", "User", linkedEmployee?.Id ?? 0, empPlantGuid,
                $"Updated user {user.UserName} ({user.FullName}, Role: {effectiveRole}, Active: {user.IsActive})");
        }
        await _context.SaveChangesAsync();

        return Ok(await SanitizeUserAsync(user));
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteUser(string id)
    {
        var user = await _userManager.FindByIdAsync(id)
            ?? await _userManager.FindByNameAsync(id);
        if (user == null)
            return NotFound(new { error = $"User '{id}' not found." });

        if (_currentUser.UserId != Guid.Empty && user.Id.Equals(_currentUser.UserId.ToString(), StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { error = "You cannot delete your own active admin account." });

        var username = user.UserName ?? user.Id;
        var fullName = user.FullName;

        var linkedEmployee = await _context.Employees
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(e => e.EmployeeNumber == username);

        var result = await _userManager.DeleteAsync(user);
        if (!result.Succeeded)
            return BadRequest(new { error = string.Join("; ", result.Errors.Select(e => e.Description)) });

        if (linkedEmployee != null)
        {
            bool hasAssignedAssets = await _context.Assets
                .IgnoreQueryFilters()
                .AnyAsync(a => a.AssignedEmployeeId == linkedEmployee.Id);
            if (hasAssignedAssets)
                linkedEmployee.IsActive = false;
            else
                _context.Employees.Remove(linkedEmployee);
        }

        var plantGuid = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser);
        if (plantGuid != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                "Deleted User Account", "User", linkedEmployee?.Id ?? 0, plantGuid,
                $"Deleted user account {username} ({fullName})");
        }
        await _context.SaveChangesAsync();

        return NoContent();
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
            {
                user.IsLoggedIn = false;
                await _userManager.UpdateSecurityStampAsync(user);
            }
        }

        await _userManager.UpdateAsync(user);

        var linkedEmployee = await _context.Employees
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(e => e.EmployeeNumber == user.UserName);
        if (linkedEmployee != null && request["status"] != null)
        {
            linkedEmployee.IsActive = user.IsActive;
        }

        var plantGuid = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser, null, user.PlantId);
        if (plantGuid != Guid.Empty)
        {
            var actionLabel = unlock ? "Unlocked User Account" : "Updated User Status";
            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                actionLabel, "User", linkedEmployee?.Id ?? 0, plantGuid,
                $"{actionLabel} for {user.UserName} (Active: {user.IsActive})");
        }
        await _context.SaveChangesAsync();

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
        user.IsLoggedIn = false;
        await _userManager.UpdateSecurityStampAsync(user);
        await _userManager.UpdateAsync(user);

        var plantGuid = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser, null, user.PlantId);
        if (plantGuid != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                "Reset User PIN", "User", 0, plantGuid,
                $"Reset 6-digit login PIN for user {user.UserName}");
            await _context.SaveChangesAsync();
        }

        return Ok(new
        {
            generatedUserId = user.UserName,
            initialPin = newPin,
            user = await SanitizeUserAsync(user)
        });
    }

    [HttpGet("permissions/catalog")]
    public IActionResult GetPermissionCatalog()
    {
        return Ok(EndpointPermissionCatalog.All.Select(d => new
        {
            key = d.Key,
            label = d.Label,
            route = d.Route,
            description = d.Description
        }));
    }

    [HttpGet("permissions")]
    public async Task<IActionResult> GetAllUserPermissions()
    {
        var allUsers = await _userManager.Users
            .OrderBy(u => u.UserName)
            .ToListAsync();

        var items = new List<JsonObject>();
        foreach (var u in allUsers)
        {
            items.Add(await SanitizeUserAsync(u));
        }

        return Ok(new
        {
            catalog = EndpointPermissionCatalog.All.Select(d => new
            {
                key = d.Key,
                label = d.Label,
                route = d.Route,
                description = d.Description
            }),
            users = items
        });
    }

    [HttpPut("{id}/permissions")]
    public async Task<IActionResult> UpdateUserPermissions(string id, [FromBody] UpdatePermissionsRequest request)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound();

        var roles = await _userManager.GetRolesAsync(user);
        if (roles.Contains("Admin"))
        {
            return BadRequest(new { error = "Admin accounts always have full access." });
        }

        var normalized = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
        foreach (var def in EndpointPermissionCatalog.All)
        {
            normalized[def.Key] = request.Permissions != null
                && request.Permissions.TryGetValue(def.Key, out var allowed)
                && allowed;
        }

        user.EndpointPermissionsJson = EndpointPermissionCatalog.SerializePermissions(normalized);
        await _userManager.UpdateAsync(user);

        var plantGuid = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser, null, user.PlantId);
        if (plantGuid != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                "Updated User Permissions", "User", 0, plantGuid,
                $"Updated endpoint permissions for user {user.UserName}");
            await _context.SaveChangesAsync();
        }

        return Ok(await SanitizeUserAsync(user));
    }

    [HttpPatch("{id}/permissions/{endpointKey}")]
    public async Task<IActionResult> ToggleUserPermission(string id, string endpointKey, [FromBody] TogglePermissionRequest request)
    {
        if (!EndpointPermissionCatalog.ValidKeys.Contains(endpointKey))
            return BadRequest(new { error = $"Unknown endpoint key '{endpointKey}'." });

        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound();

        var roles = await _userManager.GetRolesAsync(user);
        if (roles.Contains("Admin"))
        {
            return BadRequest(new { error = "Admin accounts always have full access." });
        }

        var perms = EndpointPermissionCatalog.ParsePermissions(user.EndpointPermissionsJson);
        perms[endpointKey.ToLowerInvariant()] = request.Allowed;
        user.EndpointPermissionsJson = EndpointPermissionCatalog.SerializePermissions(perms);
        await _userManager.UpdateAsync(user);

        var plantGuid = await ControllerHelpers.ResolvePlantIdAsync(_context, _currentUser, null, user.PlantId);
        if (plantGuid != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _context, _currentUser,
                "Toggled Endpoint Permission", "User", 0, plantGuid,
                $"{(request.Allowed ? "Allowed" : "Revoked")} '{endpointKey}' permission for user {user.UserName}");
            await _context.SaveChangesAsync();
        }

        return Ok(await SanitizeUserAsync(user));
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
    string? Status = null,
    Dictionary<string, bool>? EndpointPermissions = null);

public record UpdateUserRequest(
    string? FullName = null,
    string? Designation = null,
    string? Role = null,
    string? Department = null,
    string? PlantId = null,
    string? Status = null,
    string? Pin = null);

public record UpdatePermissionsRequest(Dictionary<string, bool> Permissions);
public record TogglePermissionRequest(bool Allowed);
