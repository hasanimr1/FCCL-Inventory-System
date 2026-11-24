using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/audit-logs")]
public class AuditTrailController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public AuditTrailController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet]
    public IActionResult GetAuditLogs([FromQuery] string? entityId, [FromQuery] string? actor)
    {
        var logs = _db.GetCollection("auditLogs");
        var result = new JsonArray();

        foreach (var node in logs)
        {
            if (node is not JsonObject log) continue;

            if (!string.IsNullOrWhiteSpace(entityId))
            {
                if (!string.Equals(log["entityId"]?.ToString(), entityId, StringComparison.OrdinalIgnoreCase))
                    continue;
            }

            if (!string.IsNullOrWhiteSpace(actor))
            {
                if (!string.Equals(log["actor"]?.ToString(), actor, StringComparison.OrdinalIgnoreCase))
                    continue;
            }

            result.Add(JsonNode.Parse(log.ToJsonString()));
        }

        return Ok(result);
    }

    [HttpPost]
    public IActionResult AddAuditLog([FromBody] JsonObject log)
    {
        if (log["id"] == null)
        {
            log["id"] = $"log-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        }
        if (log["timestampUtc"] == null)
        {
            log["timestampUtc"] = DateTime.UtcNow.ToString("o");
        }

        var added = _db.AddItem("auditLogs", log);
        return StatusCode(StatusCodes.Status201Created, added);
    }
}
