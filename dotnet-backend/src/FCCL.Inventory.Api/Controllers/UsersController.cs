using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Infrastructure.Persistence;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using System.Text.Json.Nodes;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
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

    private static JsonObject SanitizeUser(ApplicationUser u)
    {
        return new JsonObject
        {
            ["id"] = u.Id,
            ["username"] = u.UserName,
            ["fullName"] = u.FullName,
            ["department"] = u.Department,
            ["plantId"] = u.PlantId,
            ["status"] = u.IsActive ? "Active" : "Inactive"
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
        var users = _userManager.Users.AsQueryable();

        if (!string.IsNullOrWhiteSpace(role) && !role.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            var roleUsers = await _userManager.GetUsersInRoleAsync(role);
            users = users.Where(u => roleUsers.Select(ru => ru.Id).Contains(u.Id));
        }

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            bool isActive = status.Equals("Active", StringComparison.OrdinalIgnoreCase);
            users = users.Where(u => u.IsActive == isActive);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            users = users.Where(u =>
                u.UserName!.Contains(search) ||
                u.FullName.Contains(search) ||
                u.Department.Contains(search));
        }

        var totalCount = users.Count();
        var pagedUsers = users
            .Skip(((page ?? 1) - 1) * (pageSize ?? 10))
            .Take(pageSize ?? 10)
            .ToList();

        return Ok(new { Items = pagedUsers.Select(SanitizeUser), TotalCount = totalCount });
    }

    [HttpPost]
    public async Task<IActionResult> CreateUser([FromBody] ApplicationUser request, [FromQuery] string pin)
    {
        if (string.IsNullOrWhiteSpace(request.UserName))
            return BadRequest(new { error = "Username / email is required." });
        if (string.IsNullOrWhiteSpace(request.FullName))
            return BadRequest(new { error = "Full Name is required." });

        var result = await _userManager.CreateAsync(request);
        if (!result.Succeeded)
            return BadRequest(result.Errors);

        // Assign PIN/Password
        await _userManager.AddPasswordAsync(request, pin);

        return StatusCode(StatusCodes.Status201Created, SanitizeUser(request));
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(string id, [FromBody] ApplicationUser request)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound();

        user.FullName = request.FullName;
        user.Department = request.Department;
        user.PlantId = request.PlantId;
        user.IsActive = request.IsActive;

        await _userManager.UpdateAsync(user);
        return Ok(SanitizeUser(user));
    }

    [HttpPatch("{id}/status")]
    public async Task<IActionResult> UpdateUserStatus(string id, [FromBody] JsonObject request)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null) return NotFound();

        user.IsActive = request["status"]?.ToString() == "Active";
        await _userManager.UpdateAsync(user);
        return Ok(SanitizeUser(user));
    }

    [HttpGet("notifications")]
    public IActionResult GetRecentNotifications()
    {
        return Ok(_notifications.GetRecentDeliveries());
    }
}
