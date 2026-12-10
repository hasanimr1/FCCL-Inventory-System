using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;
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
    private readonly SignInManager<ApplicationUser> _signInManager;
    private readonly IConfiguration _configuration;
    private readonly IApplicationDbContext _db;

    private static readonly ConcurrentDictionary<string, ChallengeEntry> Challenges = new();

    private static readonly Dictionary<string, string> FallbackDemoPins =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["admin@fccl.com.pk"] = "841295",
            ["imran.ashraf@fccl.com.pk"] = "628149",
            ["tariq.m@fccl.com.pk"] = "491732",
            ["waqas.auditor@fccl.com.pk"] = "358214",
        };

    public AuthController(
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager,
        IConfiguration configuration,
        IApplicationDbContext db)
    {
        _userManager = userManager;
        _signInManager = signInManager;
        _configuration = configuration;
        _db = db;
    }

    [HttpGet("users")]
    public async Task<IActionResult> GetLoginUsers()
    {
        var activeUsers = await _userManager.Users
            .Where(u => u.IsActive && !string.IsNullOrWhiteSpace(u.PinDigitHashesJson))
            .OrderBy(u => u.UserName)
            .ToListAsync();

        var result = new List<object>(activeUsers.Count);
        foreach (var u in activeUsers)
        {
            var roles = await _userManager.GetRolesAsync(u);
            result.Add(new
            {
                id = u.Id,
                username = u.UserName,
                fullName = u.FullName,
                role = roles.FirstOrDefault() ?? "Employee",
                plantId = string.IsNullOrWhiteSpace(u.PlantId) ? "plant-1" : u.PlantId,
                department = u.Department,
                failedAttempts = u.FailedAttempts,
                lockedUntil = u.LockedUntil,
            });
        }

        return Ok(result);
    }

    [HttpPost("challenge")]
    public async Task<IActionResult> RequestChallenge([FromBody] ChallengeRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Username))
        {
            return BadRequest(new { error = "Username is required." });
        }

        var now = DateTime.UtcNow;
        foreach (var kvp in Challenges)
        {
            if (kvp.Value.ExpiresAtUtc < now)
            {
                Challenges.TryRemove(kvp.Key, out _);
            }
        }

        var user = await _userManager.FindByNameAsync(request.Username.Trim());
        int pinLen = 6;
        if (user != null && !string.IsNullOrWhiteSpace(user.PinDigitHashesJson))
        {
            try
            {
                var list = System.Text.Json.JsonSerializer.Deserialize<List<string>>(user.PinDigitHashesJson);
                if (list != null && list.Count >= 3) pinLen = list.Count;
            }
            catch
            {
                // Keep default 6
            }
        }

        var positions = Enumerable.Range(1, pinLen)
            .OrderBy(_ => RandomNumberGenerator.GetInt32(int.MaxValue))
            .Take(3)
            .OrderBy(p => p)
            .ToArray();

        var token = Guid.NewGuid().ToString("N");
        Challenges[token] = new ChallengeEntry(request.Username.Trim(), positions, now.AddMinutes(10));

        return Ok(new { challengeToken = token, positions });
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Username))
        {
            return BadRequest(new { error = "Username is required." });
        }

        var user = await _userManager.FindByNameAsync(request.Username.Trim());
        if (user == null)
        {
            return Unauthorized(new { error = "User account not found." });
        }

        if (!user.IsActive)
        {
            return Unauthorized(new { message = "User account is inactive. Contact System Admin." });
        }

        if (!string.IsNullOrWhiteSpace(request.Password))
        {
            var result = await _signInManager.CheckPasswordSignInAsync(user, request.Password, false);
            if (!result.Succeeded)
            {
                return Unauthorized(new { error = "Invalid username or password." });
            }

            var token = await GenerateJwtToken(user);
            return Ok(new { success = true, token, user = new { user.Id, user.UserName, user.FullName } });
        }

        if (string.IsNullOrWhiteSpace(request.ChallengeToken) || request.SubmittedDigits == null)
        {
            return BadRequest(new { error = "Password or partial-PIN challenge digits are required." });
        }

        if (user.LockedUntil.HasValue && user.LockedUntil.Value > DateTime.UtcNow)
        {
            var remaining = (int)Math.Ceiling((user.LockedUntil.Value - DateTime.UtcNow).TotalSeconds);
            return Unauthorized(new
            {
                locked = true,
                remainingSeconds = remaining,
                message = $"Account is locked. Try again in {Math.Ceiling(remaining / 60.0)} minute(s)."
            });
        }

        if (!Challenges.TryRemove(request.ChallengeToken, out var challenge) ||
            challenge.ExpiresAtUtc < DateTime.UtcNow ||
            !challenge.Username.Equals(request.Username.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return Unauthorized(new { message = "Challenge expired or invalid. Please retry." });
        }

        bool allMatched;
        if (!string.IsNullOrWhiteSpace(user.PinSalt) && !string.IsNullOrWhiteSpace(user.PinDigitHashesJson))
        {
            allMatched = PinCredentialHelper.VerifyPartialDigits(
                user.PinSalt,
                user.PinDigitHashesJson,
                challenge.Positions,
                request.SubmittedDigits);
        }
        else if (FallbackDemoPins.TryGetValue(user.UserName!, out var fallbackPin))
        {
            allMatched = challenge.Positions.All(pos =>
                request.SubmittedDigits.TryGetValue(pos, out var digit) &&
                pos >= 1 && pos <= fallbackPin.Length &&
                fallbackPin[pos - 1].ToString() == digit);
        }
        else
        {
            return Unauthorized(new { message = "Partial-PIN authentication is not configured for this user." });
        }

        if (!allMatched)
        {
            user.FailedAttempts += 1;
            const int maxAttempts = 5;
            if (user.FailedAttempts >= maxAttempts)
            {
                user.LockedUntil = DateTime.UtcNow.AddMinutes(15);
                await _userManager.UpdateAsync(user);
                return Unauthorized(new
                {
                    locked = true,
                    remainingSeconds = 900,
                    remainingAttempts = 0,
                    message = "Maximum login attempts exceeded (5). Account locked for 15 minutes."
                });
            }

            await _userManager.UpdateAsync(user);
            int left = maxAttempts - user.FailedAttempts;
            return Unauthorized(new
            {
                locked = false,
                remainingAttempts = left,
                message = $"Incorrect digits entered. {left} attempt{(left == 1 ? "" : "s")} remaining before security lockout."
            });
        }

        user.FailedAttempts = 0;
        user.LockedUntil = null;
        await _userManager.UpdateAsync(user);

        var jwt = await GenerateJwtToken(user);
        var roles = await _userManager.GetRolesAsync(user);
        return Ok(new
        {
            success = true,
            token = jwt,
            user = new
            {
                user.Id,
                username = user.UserName,
                user.FullName,
                role = roles.FirstOrDefault() ?? "Employee",
                user.Department,
                user.PlantId
            }
        });
    }

    private async Task<string> GenerateJwtToken(ApplicationUser user)
    {
        var secretKey = _configuration["Jwt:Key"] ?? "FCCLDefaultSecretKeyForJwtAuthenticationDevOnly";
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secretKey));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var claims = new List<Claim>
        {
            new Claim(JwtRegisteredClaimNames.Sub, user.Id),
            new Claim(ClaimTypes.NameIdentifier, user.Id),
            new Claim(ClaimTypes.Name, user.UserName!),
        };

        if (Guid.TryParse(user.PlantId, out _))
        {
            claims.Add(new Claim("PlantId", user.PlantId));
        }
        else
        {
            var plantIds = await _db.Plants.Select(p => p.Id).ToListAsync();
            foreach (var pid in plantIds)
            {
                claims.Add(new Claim("PlantId", pid.ToString()));
            }
        }

        var roles = await _userManager.GetRolesAsync(user);
        foreach (var role in roles)
        {
            claims.Add(new Claim(ClaimTypes.Role, role));
        }

        var token = new JwtSecurityToken(
            issuer: _configuration["Jwt:Issuer"] ?? "FCCLInventory",
            audience: _configuration["Jwt:Audience"] ?? "FCCLInventoryUsers",
            claims: claims,
            expires: DateTime.UtcNow.AddHours(8),
            signingCredentials: creds
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private sealed record ChallengeEntry(string Username, int[] Positions, DateTime ExpiresAtUtc);
}

public record ChallengeRequest(string Username);
public record LoginRequest(string Username, string? Password, string? ChallengeToken, Dictionary<int, string>? SubmittedDigits);
