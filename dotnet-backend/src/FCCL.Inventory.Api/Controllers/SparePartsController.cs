using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/spare-parts")]
public class SparePartsController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public SparePartsController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet]
    public IActionResult GetAll([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var items = _db.GetCollection("stockItems");
        return Ok(JsonDatabaseService.Paginate(items, page, pageSize));
    }

    [HttpGet("{id}")]
    public IActionResult GetById(string id)
    {
        var item = _db.GetItem("stockItems", s =>
            string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (item == null)
        {
            return NotFound(new { error = $"Spare part with id or SKU '{id}' not found." });
        }

        return Ok(item);
    }

    [HttpPost]
    public IActionResult Create([FromBody] JsonObject part)
    {
        string? name = part["name"]?.ToString()?.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new { error = "Spare part name is required." });
        }

        int current = 0;
        if (part["currentStock"] != null && (!JsonDatabaseService.TryGetInt(part["currentStock"], out current) || current < 0))
        {
            return BadRequest(new { error = "currentStock must be a non-negative integer." });
        }

        int min = 3;
        if (part["minThreshold"] != null && (!JsonDatabaseService.TryGetInt(part["minThreshold"], out min) || min < 0))
        {
            return BadRequest(new { error = "minThreshold must be a non-negative integer." });
        }

        int reorder = 5;
        if (part["reorderPoint"] != null && (!JsonDatabaseService.TryGetInt(part["reorderPoint"], out reorder) || reorder < 0))
        {
            return BadRequest(new { error = "reorderPoint must be a non-negative integer." });
        }

        if (part["id"] == null || string.IsNullOrWhiteSpace(part["id"]?.ToString()))
        {
            part["id"] = _db.GenerateUniqueId("stk");
        }

        if (part["lastRestocked"] == null)
        {
            part["lastRestocked"] = DateTime.UtcNow.ToString("yyyy-MM-dd");
        }

        part["status"] = current <= min ? "Critical" : (current <= reorder ? "Low Stock" : "Optimal");

        var added = _db.AddItem("stockItems", part);
        string sku = added["sku"]?.ToString() ?? added["id"]?.ToString() ?? "";
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Registered Spare Part",
            "StockItem",
            sku,
            $"Registered spare part {name} ({sku}), initial stock: {current}");
        return StatusCode(StatusCodes.Status201Created, added);
    }

    [HttpPut("{id}")]
    public IActionResult Update(string id, [FromBody] JsonObject updatedFields)
    {
        bool success = _db.UpdateItem("stockItems",
            s => string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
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
            return NotFound(new { error = $"Spare part '{id}' not found." });
        }

        var part = _db.GetItem("stockItems",
            s => string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        string sku = part?["sku"]?.ToString() ?? id;
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Updated Spare Part",
            "StockItem",
            sku,
            $"Updated spare part {part?["name"]?.ToString() ?? sku} ({sku})");
        return Ok(part);
    }

    [HttpDelete("{id}")]
    public IActionResult Delete(string id)
    {
        bool deleted = _db.DeleteItem("stockItems", s =>
            string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));
        if (!deleted)
        {
            return NotFound(new { error = $"Spare part '{id}' not found." });
        }
        return NoContent();
    }

    [HttpPost("{id}/restock")]
    public IActionResult Restock(string id, [FromBody] JsonObject request)
    {
        if (!JsonDatabaseService.TryGetInt(request["quantity"], out int quantity) || quantity <= 0)
        {
            return BadRequest(new { error = "quantity must be a positive integer." });
        }

        int? newThreshold = null;
        if (request["minThreshold"] != null)
        {
            if (!JsonDatabaseService.TryGetInt(request["minThreshold"], out int parsedThresh) || parsedThresh < 0)
            {
                return BadRequest(new { error = "minThreshold must be a non-negative integer." });
            }
            newThreshold = parsedThresh;
        }

        bool updated = _db.UpdateItem("stockItems",
            s => string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
            item =>
            {
                JsonDatabaseService.TryGetInt(item["currentStock"], out int current);
                int min = newThreshold ?? (JsonDatabaseService.TryGetInt(item["minThreshold"], out int m) ? m : 3);
                int reorder = JsonDatabaseService.TryGetInt(item["reorderPoint"], out int r) ? r : 5;

                int updatedStock = current + quantity;
                item["currentStock"] = updatedStock;
                if (newThreshold.HasValue) item["minThreshold"] = newThreshold.Value;
                item["status"] = updatedStock <= min ? "Critical" : (updatedStock <= reorder ? "Low Stock" : "Optimal");
                item["lastRestocked"] = DateTime.UtcNow.ToString("yyyy-MM-dd");
            });

        if (!updated)
        {
            return NotFound(new { error = $"Spare part '{id}' not found." });
        }

        var part = _db.GetItem("stockItems",
            s => string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        return Ok(part);
    }

    [HttpPost("{id}/issue")]
    public IActionResult Issue(string id, [FromBody] JsonObject request)
    {
        int quantity = 1;
        if (request["quantity"] != null && (!JsonDatabaseService.TryGetInt(request["quantity"], out quantity) || quantity <= 0))
        {
            return BadRequest(new { error = "quantity must be a positive integer." });
        }

        var existingItem = _db.GetItem("stockItems",
            s => string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));
        if (existingItem == null)
        {
            return NotFound(new { error = $"Spare part '{id}' not found." });
        }

        JsonDatabaseService.TryGetInt(existingItem["currentStock"], out int existingStock);
        if (quantity > existingStock)
        {
            return BadRequest(new { error = $"Insufficient stock. Requested {quantity}, available {existingStock}." });
        }

        _db.UpdateItem("stockItems",
            s => string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
            item =>
            {
                JsonDatabaseService.TryGetInt(item["currentStock"], out int current);
                int min = JsonDatabaseService.TryGetInt(item["minThreshold"], out int m) ? m : 3;
                int reorder = JsonDatabaseService.TryGetInt(item["reorderPoint"], out int r) ? r : 5;

                int updatedStock = Math.Max(0, current - quantity);
                item["currentStock"] = updatedStock;
                item["status"] = updatedStock <= min ? "Critical" : (updatedStock <= reorder ? "Low Stock" : "Optimal");
            });

        var part = _db.GetItem("stockItems",
            s => string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        return Ok(part);
    }
}
