using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Persistence;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly IConfiguration _configuration;
    private readonly IWebHostEnvironment _env;
    private readonly IApplicationDbContext _db;

    private sealed record PinChallenge(string UserId, int[] Positions, DateTime ExpiresAt);
    private static readonly ConcurrentDictionary<string, PinChallenge> _challenges = new();

    public AuthController(
        UserManager<ApplicationUser> userManager,
        IConfiguration configuration,
        IWebHostEnvironment env,
        IApplicationDbContext db)
    {
        _userManager = userManager;
        _configuration = configuration;
        _env = env;
        _db = db;
    }

    private async Task RecordAuthAuditAsync(ApplicationUser user, string role, string action, string summary)
    {
        try
        {
            var plantId = await ResolveUserPlantGuidAsync(user);
            if (plantId == Guid.Empty)
            {
                var fallback = await _db.Plants.IgnoreQueryFilters().FirstOrDefaultAsync();
                plantId = fallback?.Id ?? Guid.Empty;
            }
            if (plantId == Guid.Empty) return;

            _db.AuditLogs.Add(new AuditLog
            {
                ActorId = user.Id,
                ActorRole = string.IsNullOrWhiteSpace(role) ? "System" : role,
                Timestamp = DateTime.UtcNow,
                Action = action,
                EntityType = "Authentication",
                EntityId = 0,
                PlantId = plantId,
                ChangeSummary = summary
            });
            await _db.SaveChangesAsync();
        }
        catch
        {
            // Authentication responses must not fail if audit log write encounters an error
        }
    }

    private async Task<Guid> ResolveUserPlantGuidAsync(ApplicationUser user)
    {
        if (Guid.TryParse(user.PlantId, out var parsed) && parsed != Guid.Empty &&
            await _db.Plants.IgnoreQueryFilters().AnyAsync(p => p.Id == parsed))
        {
            return parsed;
        }

        var def = PlantCatalog.FindDefinition(user.PlantId);
        if (def != null)
        {
            var matched = await _db.Plants.IgnoreQueryFilters()
                .FirstOrDefaultAsync(p => p.Code == def.Code || p.Id == def.DefaultId)
                ?? (def.Slug == "plant-1" ? await _db.Plants.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.Code == "MAIN") : null);
            if (matched != null) return matched.Id;
        }

        var first = await _db.Plants.IgnoreQueryFilters().FirstOrDefaultAsync();
        return first?.Id ?? Guid.Empty;
    }

    private async Task<ApplicationUser?> FindUserByIdentifierAsync(string identifier)
    {
        if (string.IsNullOrWhiteSpace(identifier)) return null;
        var trimmed = identifier.Trim();
        return await _userManager.FindByNameAsync(trimmed)
            ?? await _userManager.FindByEmailAsync(trimmed);
    }

    [HttpGet("lookup")]
    [AllowAnonymous]
    public async Task<IActionResult> LookupUser([FromQuery] string userId)
    {
        var user = await FindUserByIdentifierAsync(userId);
        if (user == null || !user.IsActive)
            return Ok(new { found = false });

        var isLocked = user.LockedUntil.HasValue && user.LockedUntil.Value > DateTime.UtcNow;

        // Expose only minimal non-sensitive identity confirmation prior to login
        return Ok(new
        {
            found = true,
            userId = user.UserName,
            fullName = user.FullName,
            isActive = user.IsActive,
            isLocked
        });
    }

    [HttpPost("challenge")]
    [AllowAnonymous]
    public async Task<IActionResult> RequestChallenge([FromBody] ChallengeRequest request)
    {
        var user = await FindUserByIdentifierAsync(request.Username);
        if (user == null)
            return NotFound(new { error = "User ID not found. Contact your System Admin." });

        if (!user.IsActive)
            return StatusCode(StatusCodes.Status403Forbidden, new { error = "This account is deactivated. Contact your System Admin." });

        if (user.LockedUntil.HasValue)
        {
            if (user.LockedUntil.Value > DateTime.UtcNow)
            {
                var remainingSec = (int)Math.Ceiling((user.LockedUntil.Value - DateTime.UtcNow).TotalSeconds);
                return StatusCode(423, new
                {
                    locked = true,
                    remainingSeconds = remainingSec,
                    message = "This account is locked for 15 minutes. A System Admin can unlock it sooner."
                });
            }
            user.LockedUntil = null;
            user.FailedAttempts = 0;
            await _userManager.UpdateAsync(user);
        }

        var positions = PickThreePositions();
        var token = Guid.NewGuid().ToString("N");
        var expiresAt = DateTime.UtcNow.AddMinutes(5);
        _challenges[token] = new PinChallenge(user.Id, positions, expiresAt);

        // Opportunistic cleanup of expired challenges
        foreach (var kvp in _challenges)
        {
            if (kvp.Value.ExpiresAt < DateTime.UtcNow)
                _challenges.TryRemove(kvp.Key, out _);
        }

        return Ok(new
        {
            challengeToken = token,
            positions,
            expiresAt
        });
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<IActionResult> Login([FromBody] PartialLoginRequest request)
    {
        var user = await FindUserByIdentifierAsync(request.Username);
        if (user == null)
            return Unauthorized(new { success = false, message = "User ID not found." });

        if (!user.IsActive)
            return StatusCode(StatusCodes.Status403Forbidden, new { success = false, message = "This account is deactivated." });

        if (user.LockedUntil.HasValue && user.LockedUntil.Value > DateTime.UtcNow)
        {
            var remainingSec = (int)Math.Ceiling((user.LockedUntil.Value - DateTime.UtcNow).TotalSeconds);
            return StatusCode(423, new
            {
                success = false,
                locked = true,
                remainingSeconds = remainingSec,
                message = "Too many attempts. This account is locked for 15 minutes. A System Admin can unlock it sooner."
            });
        }

        if (string.IsNullOrWhiteSpace(request.ChallengeToken) ||
            !_challenges.TryRemove(request.ChallengeToken, out var challenge) ||
            challenge.UserId != user.Id ||
            challenge.ExpiresAt < DateTime.UtcNow)
        {
            return Unauthorized(new { success = false, expired = true, message = "This code has expired. Please request new digits." });
        }

        bool allMatched = request.SubmittedDigits != null;
        if (allMatched)
        {
            foreach (var pos in challenge.Positions)
            {
                if (!request.SubmittedDigits!.TryGetValue(pos, out var digit) ||
                    !PinSecurityHelper.VerifyDigit(user.PinSalt, user.PinDigitHashes, pos, digit))
                {
                    allMatched = false;
                    break;
                }
            }
        }

        if (!allMatched)
        {
            var failedRoles = await _userManager.GetRolesAsync(user);
            var failedRole = failedRoles.FirstOrDefault(r => r == "Admin")
                ?? failedRoles.FirstOrDefault(r => r == "Auditor")
                ?? "Employee";

            user.FailedAttempts += 1;
            if (user.FailedAttempts >= 3)
            {
                user.LockedUntil = DateTime.UtcNow.AddMinutes(15);
                await _userManager.UpdateAsync(user);
                await RecordAuthAuditAsync(user, failedRole, "Account Locked", $"Account {user.UserName} locked for 15 minutes after 3 failed PIN attempts");
                return StatusCode(423, new
                {
                    success = false,
                    locked = true,
                    remainingSeconds = 900,
                    message = "Too many attempts. This account is locked for 15 minutes. A System Admin can unlock it sooner."
                });
            }

            await _userManager.UpdateAsync(user);
            var remaining = 3 - user.FailedAttempts;
            await RecordAuthAuditAsync(user, failedRole, "Failed Login Attempt", $"Failed partial PIN login for {user.UserName} ({remaining} attempts remaining)");
            return Unauthorized(new
            {
                success = false,
                locked = false,
                attemptsRemaining = remaining,
                message = $"Those digits are not right. {remaining} {(remaining == 1 ? "attempt" : "attempts")} left before the account locks."
            });
        }

        // Success
        user.FailedAttempts = 0;
        user.LockedUntil = null;
        user.IsLoggedIn = true;
        user.LastLoginAt = DateTime.UtcNow;
        user.LastActivityAt = DateTime.UtcNow;
        await _userManager.UpdateAsync(user);

        var roles = await _userManager.GetRolesAsync(user);
        var primaryRole = roles.FirstOrDefault(r => r == "Admin")
            ?? roles.FirstOrDefault(r => r == "Auditor")
            ?? "Employee";

        await RecordAuthAuditAsync(user, primaryRole, "User Login", $"User {user.UserName} ({primaryRole}) signed in");

        var jwt = await GenerateJwtTokenAsync(user, roles);
        var isAdminRole = roles.Contains("Admin");
        var endpointPermissions = isAdminRole
            ? EndpointPermissionCatalog.BuildAllAllowed()
            : EndpointPermissionCatalog.ParsePermissions(user.EndpointPermissionsJson);

        return Ok(new
        {
            success = true,
            token = jwt,
            user = new
            {
                id = user.Id,
                username = user.UserName,
                fullName = user.FullName,
                designation = user.Designation,
                department = user.Department,
                role = primaryRole,
                plantId = user.PlantId,
                isAdmin = isAdminRole,
                endpointPermissions
            }
        });
    }

    [HttpPost("logout")]
    [Authorize]
    public async Task<IActionResult> Logout()
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
        if (!string.IsNullOrEmpty(userId))
        {
            var user = await _userManager.FindByIdAsync(userId);
            if (user != null)
            {
                user.IsLoggedIn = false;
                await _userManager.UpdateAsync(user);
                var roles = await _userManager.GetRolesAsync(user);
                var primaryRole = roles.FirstOrDefault(r => r == "Admin")
                    ?? roles.FirstOrDefault(r => r == "Auditor")
                    ?? "Employee";
                await RecordAuthAuditAsync(user, primaryRole, "User Logout", $"User {user.UserName} signed out");
            }
        }
        return Ok(new { success = true });
    }

    [HttpPost("heartbeat")]
    [Authorize]
    public async Task<IActionResult> Heartbeat()
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
        if (!string.IsNullOrEmpty(userId))
        {
            var user = await _userManager.FindByIdAsync(userId);
            if (user != null)
            {
                user.IsLoggedIn = true;
                user.LastActivityAt = DateTime.UtcNow;
                await _userManager.UpdateAsync(user);
            }
        }
        return Ok(new { ok = true });
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> GetMyProfile()
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
        if (string.IsNullOrEmpty(userId)) return Unauthorized();

        var user = await _userManager.FindByIdAsync(userId);
        if (user == null) return NotFound();

        var roles = await _userManager.GetRolesAsync(user);
        var primaryRole = roles.FirstOrDefault(r => r == "Admin")
            ?? roles.FirstOrDefault(r => r == "Auditor")
            ?? "Employee";

        var isAdminRole = roles.Contains("Admin");
        var endpointPermissions = isAdminRole
            ? EndpointPermissionCatalog.BuildAllAllowed()
            : EndpointPermissionCatalog.ParsePermissions(user.EndpointPermissionsJson);

        return Ok(new
        {
            id = user.Id,
            username = user.UserName,
            fullName = user.FullName,
            designation = user.Designation,
            department = user.Department,
            plantId = user.PlantId,
            role = primaryRole,
            isAdmin = isAdminRole,
            endpointPermissions
        });
    }

    [HttpPut("profile")]
    [Authorize]
    public async Task<IActionResult> UpdateMyProfile([FromBody] UpdateProfileRequest request)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
        if (string.IsNullOrEmpty(userId)) return Unauthorized();

        var user = await _userManager.FindByIdAsync(userId);
        if (user == null) return NotFound();

        if (request.Designation != null)
            user.Designation = request.Designation.Trim();
        if (!string.IsNullOrWhiteSpace(request.Location))
        {
            var trimmedLoc = request.Location.Trim();
            var def = PlantCatalog.FindDefinition(trimmedLoc);
            user.PlantId = def != null ? def.Slug : trimmedLoc;
        }
        if (request.Department != null)
            user.Department = request.Department.Trim();

        await _userManager.UpdateAsync(user);

        var roles = await _userManager.GetRolesAsync(user);
        var primaryRole = roles.FirstOrDefault(r => r == "Admin")
            ?? roles.FirstOrDefault(r => r == "Auditor")
            ?? "Employee";

        await RecordAuthAuditAsync(user, primaryRole, "Updated Profile", $"Updated profile for {user.UserName} (Plant: {user.PlantId}, Dept: {user.Department})");

        return Ok(new
        {
            success = true,
            user = new
            {
                id = user.Id,
                username = user.UserName,
                fullName = user.FullName,
                designation = user.Designation,
                department = user.Department,
                plantId = user.PlantId,
                role = primaryRole
            }
        });
    }

    [HttpPost("change-pin")]
    [Authorize]
    public async Task<IActionResult> ChangeMyPin([FromBody] ChangePinRequest request)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
        if (string.IsNullOrEmpty(userId)) return Unauthorized();

        var user = await _userManager.FindByIdAsync(userId);
        if (user == null) return NotFound();

        if (user.LockedUntil.HasValue && user.LockedUntil.Value > DateTime.UtcNow)
        {
            var remainingSec = (int)Math.Ceiling((user.LockedUntil.Value - DateTime.UtcNow).TotalSeconds);
            return StatusCode(423, new
            {
                error = "Account is temporarily locked due to repeated failed attempts.",
                locked = true,
                remainingSeconds = remainingSec
            });
        }

        if (string.IsNullOrWhiteSpace(user.PinDigitHashes))
            return BadRequest(new { error = "Current PIN is not initialized. Contact your System Admin." });

        if (string.IsNullOrWhiteSpace(request.CurrentPin) || request.CurrentPin.Length != 6 || !request.CurrentPin.All(char.IsDigit))
            return BadRequest(new { error = "Current PIN must be exactly 6 numeric digits." });

        if (string.IsNullOrWhiteSpace(request.NewPin) || request.NewPin.Length != 6 || !request.NewPin.All(char.IsDigit))
            return BadRequest(new { error = "New PIN must be exactly 6 numeric digits." });

        for (int pos = 1; pos <= 6; pos++)
        {
            if (!PinSecurityHelper.VerifyDigit(user.PinSalt, user.PinDigitHashes, pos, request.CurrentPin[pos - 1].ToString()))
            {
                user.FailedAttempts += 1;
                if (user.FailedAttempts >= 3)
                {
                    user.LockedUntil = DateTime.UtcNow.AddMinutes(15);
                    await _userManager.UpdateAsync(user);
                    return StatusCode(423, new
                    {
                        error = "Too many failed attempts. Account is locked for 15 minutes.",
                        locked = true,
                        remainingSeconds = 900
                    });
                }

                await _userManager.UpdateAsync(user);
                var remaining = 3 - user.FailedAttempts;
                return BadRequest(new
                {
                    error = $"Current PIN is incorrect. {remaining} {(remaining == 1 ? "attempt" : "attempts")} left before lock.",
                    attemptsRemaining = remaining
                });
            }
        }

        var (salt, hashesJson) = PinSecurityHelper.CreatePinHashes(request.NewPin);
        user.PinSalt = salt;
        user.PinDigitHashes = hashesJson;
        user.FailedAttempts = 0;
        user.LockedUntil = null;
        await _userManager.UpdateSecurityStampAsync(user);
        await _userManager.UpdateAsync(user);

        var roles = await _userManager.GetRolesAsync(user);
        var refreshedToken = await GenerateJwtTokenAsync(user, roles);
        var primaryRole = roles.FirstOrDefault(r => r == "Admin")
            ?? roles.FirstOrDefault(r => r == "Auditor")
            ?? "Employee";
        await RecordAuthAuditAsync(user, primaryRole, "Changed PIN", $"User {user.UserName} changed their 6-digit login PIN");

        return Ok(new
        {
            success = true,
            token = refreshedToken,
            message = "Your 6-digit PIN has been updated."
        });
    }

    private static int[] PickThreePositions()
    {
        var pool = new List<int> { 1, 2, 3, 4, 5, 6 };
        var selected = new int[3];
        for (int i = 0; i < 3; i++)
        {
            int idx = RandomNumberGenerator.GetInt32(0, pool.Count);
            selected[i] = pool[idx];
            pool.RemoveAt(idx);
        }
        Array.Sort(selected);
        return selected;
    }

    private async Task<string> GenerateJwtTokenAsync(ApplicationUser user, IList<string> roles)
    {
        var secretKey = _configuration["Jwt:Key"];
        if (string.IsNullOrWhiteSpace(secretKey) || secretKey.Length < 32)
        {
            if (_env.IsDevelopment())
                secretKey = "FCCLDefaultSecretKeyForJwtAuthenticationDevOnly";
            else
                throw new InvalidOperationException("Jwt:Key must be configured and at least 32 characters long in non-Development environments.");
        }

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secretKey));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var claims = new List<Claim>
        {
            new Claim(JwtRegisteredClaimNames.Sub, user.Id),
            new Claim(ClaimTypes.NameIdentifier, user.Id),
            new Claim(ClaimTypes.Name, user.UserName!),
            new Claim("plantSlug", user.PlantId),
            new Claim("security_stamp", user.SecurityStamp ?? string.Empty)
        };

        if (roles.Contains("Admin") || user.PlantId.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            claims.Add(new Claim("plantScope", "all"));
            claims.Add(new Claim("plantId", user.PlantId));
        }
        else
        {
            Guid resolvedPlantGuid = Guid.Empty;
            if (Guid.TryParse(user.PlantId, out var parsedGuid) && parsedGuid != Guid.Empty)
            {
                resolvedPlantGuid = parsedGuid;
            }
            else
            {
                var def = PlantCatalog.FindDefinition(user.PlantId);
                if (def != null)
                {
                    var dbPlant = await _db.Plants
                        .FirstOrDefaultAsync(p => p.Code == def.Code || p.Id == def.DefaultId)
                        ?? (def.Slug == "plant-1" ? await _db.Plants.FirstOrDefaultAsync(p => p.Code == "MAIN") : null);
                    resolvedPlantGuid = dbPlant?.Id ?? def.DefaultId;
                }
            }

            if (resolvedPlantGuid != Guid.Empty)
            {
                claims.Add(new Claim("plantId", resolvedPlantGuid.ToString()));
            }
        }

        foreach (var role in roles)
            claims.Add(new Claim(ClaimTypes.Role, role));

        var token = new JwtSecurityToken(
            issuer: _configuration["Jwt:Issuer"] ?? "FCCLInventory",
            audience: _configuration["Jwt:Audience"] ?? "FCCLInventoryUsers",
            claims: claims,
            expires: DateTime.UtcNow.AddHours(8),
            signingCredentials: creds
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}

public record ChallengeRequest(string Username);
public record PartialLoginRequest(string ChallengeToken, string Username, Dictionary<int, string> SubmittedDigits);
public record UpdateProfileRequest(string? Location, string? Designation, string? Department = null);
public record ChangePinRequest(string CurrentPin, string NewPin);
