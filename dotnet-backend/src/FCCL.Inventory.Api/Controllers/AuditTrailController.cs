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
    public IActionResult GetAuditLogs(
        [FromQuery] string? entityId,
        [FromQuery] string? actor,
        [FromQuery] string? entityTypes,
        [FromQuery] string? action,
        [FromQuery] string? search,
        [FromQuery] int? page,
        [FromQuery] int? pageSize)
    {
        var logs = _db.GetCollection("auditLogs");
        var result = new JsonArray();

        HashSet<string>? allowedTypes = null;
        if (!string.IsNullOrWhiteSpace(entityTypes))
        {
            allowedTypes = new HashSet<string>(
                entityTypes.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries),
                StringComparer.OrdinalIgnoreCase);
        }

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

            if (allowedTypes != null && allowedTypes.Count > 0)
            {
                string et = log["entityType"]?.ToString() ?? "";
                if (!allowedTypes.Contains(et))
                    continue;
            }

            if (!string.IsNullOrWhiteSpace(action))
            {
                string act = log["action"]?.ToString() ?? "";
                if (!act.Contains(action, StringComparison.OrdinalIgnoreCase))
                    continue;
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                string actStr = log["actor"]?.ToString() ?? "";
                string actionStr = log["action"]?.ToString() ?? "";
                string entIdStr = log["entityId"]?.ToString() ?? "";
                string sumStr = log["changesSummary"]?.ToString() ?? "";
                if (!actStr.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !actionStr.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !entIdStr.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !sumStr.Contains(search, StringComparison.OrdinalIgnoreCase))
                    continue;
            }

            result.Add(JsonNode.Parse(log.ToJsonString()));
        }

        return Ok(JsonDatabaseService.Paginate(result, page, pageSize));
    }

    [HttpPost]
    public IActionResult AddAuditLog([FromBody] JsonObject log)
    {
        string actor = log["actor"]?.ToString() ?? "System Administrator";
        string actorRole = log["actorRole"]?.ToString() ?? "System Admin";
        string action = log["action"]?.ToString() ?? "System Action";
        string entityType = log["entityType"]?.ToString() ?? "Asset";
        string entityId = log["entityId"]?.ToString() ?? "SYSTEM";
        string changesSummary = log["changesSummary"]?.ToString() ?? "";

        var added = _db.AppendAuditLog(actor, actorRole, action, entityType, entityId, changesSummary);
        return StatusCode(StatusCodes.Status201Created, added);
    }
}
