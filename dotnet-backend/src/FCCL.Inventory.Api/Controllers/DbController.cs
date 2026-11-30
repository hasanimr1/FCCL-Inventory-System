using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class DbController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public DbController(JsonDatabaseService db)
    {
        _db = db;
    }

    private static void SanitizeUsers(JsonArray? users)
    {
        if (users == null) return;
        foreach (var node in users)
        {
            if (node is JsonObject user)
            {
                user.Remove("salt");
                user.Remove("digitHashes");
            }
        }
    }

    [HttpGet]
    public IActionResult GetFullDatabase()
    {
        var db = _db.GetFullDatabase();
        if (db.TryGetPropertyValue("users", out var usersNode) && usersNode is JsonArray usersArr)
        {
            SanitizeUsers(usersArr);
        }
        return Ok(db);
    }

    [HttpGet("{collectionName}")]
    public IActionResult GetCollection(string collectionName)
    {
        var col = _db.GetCollection(collectionName);
        if (string.Equals(collectionName, "users", StringComparison.OrdinalIgnoreCase))
        {
            SanitizeUsers(col);
        }
        return Ok(col);
    }
}
