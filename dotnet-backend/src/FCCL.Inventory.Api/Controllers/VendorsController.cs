using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class VendorsController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public VendorsController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet]
    public IActionResult GetAll([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var vendors = _db.GetCollection("vendors");
        return Ok(JsonDatabaseService.Paginate(vendors, page, pageSize));
    }

    [HttpGet("{id}")]
    public IActionResult GetById(string id)
    {
        var vendor = _db.GetItem("vendors", v =>
            string.Equals(v["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(v["code"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (vendor == null)
        {
            return NotFound(new { error = $"Vendor with id '{id}' not found." });
        }

        return Ok(vendor);
    }

    [HttpPost]
    public IActionResult Create([FromBody] JsonObject vendor)
    {
        string? name = vendor["name"]?.ToString()?.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new { error = "Vendor name is required." });
        }

        if (vendor["id"] == null || string.IsNullOrWhiteSpace(vendor["id"]?.ToString()))
        {
            vendor["id"] = _db.GenerateUniqueId("ven");
        }

        var added = _db.AddItem("vendors", vendor);
        string vCode = added["code"]?.ToString() ?? added["id"]?.ToString() ?? "";
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Registered Vendor",
            "Vendor",
            vCode,
            $"Registered vendor \"{name}\" ({vCode})");
        return StatusCode(StatusCodes.Status201Created, added);
    }

    [HttpPut("{id}")]
    public IActionResult Update(string id, [FromBody] JsonObject updatedFields)
    {
        bool success = _db.UpdateItem("vendors",
            v => string.Equals(v["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(v["code"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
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
            return NotFound(new { error = $"Vendor with id '{id}' not found." });
        }

        var vendor = _db.GetItem("vendors", v =>
            string.Equals(v["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(v["code"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        string vCode = vendor?["code"]?.ToString() ?? id;
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Updated Vendor",
            "Vendor",
            vCode,
            $"Updated vendor \"{vendor?["name"]?.ToString() ?? vCode}\" ({vCode})");
        return Ok(vendor);
    }

    [HttpDelete("{id}")]
    public IActionResult Delete(string id)
    {
        bool deleted = _db.DeleteItem("vendors", v =>
            string.Equals(v["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(v["code"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (!deleted)
        {
            return NotFound(new { error = $"Vendor with id '{id}' not found." });
        }

        return NoContent();
    }
}
