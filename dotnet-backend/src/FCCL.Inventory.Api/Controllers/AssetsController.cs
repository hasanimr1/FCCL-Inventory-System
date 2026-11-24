using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AssetsController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public AssetsController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet]
    public IActionResult GetAssets([FromQuery] string? plantId, [FromQuery] string? search)
    {
        var assets = _db.GetCollection("assets");
        var result = new JsonArray();

        foreach (var node in assets)
        {
            if (node is not JsonObject asset) continue;

            if (!string.IsNullOrWhiteSpace(plantId) && !plantId.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                var pId = asset["plantId"]?.ToString();
                if (!string.Equals(pId, plantId, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                string tag = asset["assetTag"]?.ToString() ?? "";
                string model = asset["model"]?.ToString() ?? "";
                string serial = asset["serialNumber"]?.ToString() ?? "";
                string assigned = asset["assignedTo"]?.ToString() ?? "";

                if (!tag.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !model.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !serial.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !assigned.Contains(search, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
            }

            result.Add(JsonNode.Parse(asset.ToJsonString()));
        }

        return Ok(result);
    }

    [HttpGet("{id}")]
    public IActionResult GetAsset(string id)
    {
        var asset = _db.GetItem("assets", a =>
            string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (asset == null)
        {
            return NotFound(new { error = $"Asset with id or tag '{id}' not found." });
        }

        return Ok(asset);
    }

    [HttpPost]
    public IActionResult CreateAsset([FromBody] JsonObject asset)
    {
        if (asset["id"] == null || string.IsNullOrWhiteSpace(asset["id"]?.ToString()))
        {
            asset["id"] = $"ast-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        }

        if (asset["assetTag"] == null || string.IsNullOrWhiteSpace(asset["assetTag"]?.ToString()))
        {
            asset["assetTag"] = $"AST-{DateTime.UtcNow.Year}-{new Random().Next(1000, 9999)}";
        }

        if (asset["liveStatus"] == null)
        {
            asset["liveStatus"] = "Online";
        }

        var added = _db.AddItem("assets", asset);
        return CreatedAtAction(nameof(GetAsset), new { id = added["id"]?.ToString() }, added);
    }

    [HttpPut("{id}")]
    public IActionResult UpdateAsset(string id, [FromBody] JsonObject updatedFields)
    {
        bool success = _db.UpdateItem("assets",
            a => string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
            existing =>
            {
                foreach (var kvp in updatedFields)
                {
                    if (kvp.Key.Equals("id", StringComparison.OrdinalIgnoreCase)) continue;
                    existing[kvp.Key] = kvp.Value != null ? JsonNode.Parse(kvp.Value.ToJsonString()) : null;
                }
            });

        if (!success)
        {
            return NotFound(new { error = $"Asset with id '{id}' not found." });
        }

        var asset = _db.GetItem("assets", a =>
            string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        return Ok(asset);
    }

    [HttpPost("{id}/issue")]
    public IActionResult IssueDevice(string id, [FromBody] JsonObject request)
    {
        string? employeeId = request["employeeId"]?.ToString();
        string? employeeName = request["employeeName"]?.ToString();
        string? department = request["department"]?.ToString();
        string? notes = request["notes"]?.ToString();
        string? issuedBy = request["issuedBy"]?.ToString() ?? "System Admin";

        // Find employee
        JsonObject? targetEmp = null;
        if (!string.IsNullOrWhiteSpace(employeeId))
        {
            targetEmp = _db.GetItem("employees", e =>
                string.Equals(e["id"]?.ToString(), employeeId, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(e["employeeNumber"]?.ToString(), employeeId, StringComparison.OrdinalIgnoreCase));
        }

        string empDisplayName = targetEmp?["name"]?.ToString() ?? employeeName ?? "Designated Employee";
        string empDept = targetEmp?["department"]?.ToString() ?? department ?? "Operations";

        string assignedAssetTag = "";

        // Update Asset
        bool assetUpdated = _db.UpdateItem("assets",
            a => string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
            asset =>
            {
                assignedAssetTag = asset["assetTag"]?.ToString() ?? id;
                asset["assignedTo"] = empDisplayName;
                asset["department"] = empDept;
                asset["status"] = "In Use";
                asset["custodyStatus"] = "Assigned";
                asset["lastIssuedAt"] = DateTime.UtcNow.ToString("o");
                asset["issuedBy"] = issuedBy;
                if (!string.IsNullOrWhiteSpace(notes))
                {
                    asset["issuanceNotes"] = notes;
                }
            });

        if (!assetUpdated)
        {
            return NotFound(new { error = $"Asset '{id}' not found." });
        }

        // Update Employee's assignedAssetTags if employee exists
        if (targetEmp != null)
        {
            _db.UpdateItem("employees",
                e => string.Equals(e["id"]?.ToString(), targetEmp["id"]?.ToString(), StringComparison.OrdinalIgnoreCase),
                emp =>
                {
                    if (emp["assignedAssetTags"] is not JsonArray tags)
                    {
                        tags = new JsonArray();
                        emp["assignedAssetTags"] = tags;
                    }

                    bool alreadyHas = tags.Any(t => string.Equals(t?.ToString(), assignedAssetTag, StringComparison.OrdinalIgnoreCase));
                    if (!alreadyHas && !string.IsNullOrWhiteSpace(assignedAssetTag))
                    {
                        tags.Add(assignedAssetTag);
                    }
                });
        }

        // Add Audit Log
        var log = new JsonObject
        {
            ["id"] = $"log-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}",
            ["timestampUtc"] = DateTime.UtcNow.ToString("o"),
            ["actor"] = issuedBy,
            ["actorRole"] = "Administrator",
            ["action"] = "Device Issued",
            ["entityType"] = "Asset",
            ["entityId"] = assignedAssetTag,
            ["changesSummary"] = $"Device {assignedAssetTag} issued to {empDisplayName} ({empDept}). Notes: {notes ?? "N/A"}"
        };
        _db.AddItem("auditLogs", log);

        var updatedAsset = _db.GetItem("assets", a =>
            string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        return Ok(new
        {
            success = true,
            message = $"Device {assignedAssetTag} successfully issued to {empDisplayName}.",
            asset = updatedAsset
        });
    }
}
