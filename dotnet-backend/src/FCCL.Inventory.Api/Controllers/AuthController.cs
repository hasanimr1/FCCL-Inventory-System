using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.Tokens;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly JsonDatabaseService _db;
    private readonly IConfiguration _configuration;

    public AuthController(JsonDatabaseService db, IConfiguration configuration)
    {
        _db = db;
        _configuration = configuration;
    }

    [HttpPost("challenge")]
    public IActionResult CreateChallenge([FromBody] JsonObject request)
    {
        string? username = request["username"]?.ToString();
        if (string.IsNullOrWhiteSpace(username))
        {
            return BadRequest(new { error = "Username or email is required." });
        }

        var (success, error, token, session, user) = _db.CreateChallenge(username);
        if (!success)
        {
            if (user != null && user["lockedUntil"] != null)
            {
                return StatusCode(StatusCodes.Status423Locked, new { locked = true, message = error });
            }
            return NotFound(new { error });
        }

        return Ok(new
        {
            challengeToken = token,
            positions = session?.Positions,
            userFullName = user?["fullName"]?.ToString(),
            role = user?["role"]?.ToString(),
            department = user?["department"]?.ToString()
        });
    }

    [HttpGet("challenge")]
    public IActionResult GetChallenge([FromQuery] string? username)
    {
        string targetUser = string.IsNullOrWhiteSpace(username) ? "admin@fccl.com.pk" : username;
        var (success, error, token, session, user) = _db.CreateChallenge(targetUser);
        if (!success)
        {
            return NotFound(new { error, hint = "Provide a valid username, e.g. /api/auth/challenge?username=admin@fccl.com.pk" });
        }

        return Ok(new
        {
            challengeToken = token,
            positions = session?.Positions,
            userFullName = user?["fullName"]?.ToString(),
            role = user?["role"]?.ToString(),
            department = user?["department"]?.ToString(),
            info = "Generated via GET request. Frontend/API clients should use HTTP POST."
        });
    }

    [HttpPost("login")]
    public IActionResult Login([FromBody] JsonObject request)
    {
        string? challengeToken = request["challengeToken"]?.ToString();
        string? username = request["username"]?.ToString();
        var digitsNode = request["submittedDigits"]?.AsObject();

        if (string.IsNullOrWhiteSpace(challengeToken) || string.IsNullOrWhiteSpace(username) || digitsNode == null)
        {
            return BadRequest(new { error = "challengeToken, username, and submittedDigits are required." });
        }

        var digits = new Dictionary<int, string>();
        foreach (var kvp in digitsNode)
        {
            if (int.TryParse(kvp.Key, out int pos) && kvp.Value != null)
            {
                digits[pos] = kvp.Value.ToString();
            }
        }

        var (success, message, locked, remainingSeconds, attemptsRemaining, user) = _db.VerifyLogin(challengeToken, username, digits);

        if (!success)
        {
            int statusCode = locked ? StatusCodes.Status423Locked : StatusCodes.Status401Unauthorized;
            return StatusCode(statusCode, new
            {
                success = false,
                locked,
                remainingSeconds,
                attemptsRemaining,
                message
            });
        }

        string token = GenerateJwtToken(user!);

        return Ok(new
        {
            success = true,
            user = new
            {
                id = user?["id"]?.ToString(),
                username = user?["username"]?.ToString(),
                fullName = user?["fullName"]?.ToString(),
                role = user?["role"]?.ToString(),
                department = user?["department"]?.ToString(),
                plantId = user?["plantId"]?.ToString()
            },
            token
        });
    }

    private string GenerateJwtToken(JsonObject user)
    {
        string secretKey = _configuration["Jwt:Key"] ?? "FCCLDefaultSecretKeyForJwtAuthenticationDevOnly";
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secretKey));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, user["id"]?.ToString() ?? "unknown"),
            new Claim(ClaimTypes.Name, user["username"]?.ToString() ?? ""),
            new Claim(ClaimTypes.Role, user["role"]?.ToString() ?? "Employee"),
            new Claim("plantId", user["plantId"]?.ToString() ?? "all")
        };

        var token = new JwtSecurityToken(
            issuer: _configuration["Jwt:Issuer"] ?? "FCCL.Inventory",
            audience: _configuration["Jwt:Audience"] ?? "FCCL.Inventory.App",
            claims: claims,
            expires: DateTime.UtcNow.AddHours(8),
            signingCredentials: creds
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
