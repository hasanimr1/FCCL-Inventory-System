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
    public IActionResult GetAll()
    {
        var items = _db.GetCollection("stockItems");
        return Ok(items);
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
        if (part["id"] == null || string.IsNullOrWhiteSpace(part["id"]?.ToString()))
        {
            part["id"] = $"stk-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        }

        if (part["lastRestocked"] == null)
        {
            part["lastRestocked"] = DateTime.UtcNow.ToString("yyyy-MM-dd");
        }

        int current = part["currentStock"]?.GetValue<int>() ?? 0;
        int min = part["minThreshold"]?.GetValue<int>() ?? 3;
        int reorder = part["reorderPoint"]?.GetValue<int>() ?? 5;

        part["status"] = current <= min ? "Critical" : (current <= reorder ? "Low Stock" : "Optimal");

        var added = _db.AddItem("stockItems", part);
        return StatusCode(StatusCodes.Status201Created, added);
    }

    [HttpPost("{id}/restock")]
    public IActionResult Restock(string id, [FromBody] JsonObject request)
    {
        int quantity = request["quantity"]?.GetValue<int>() ?? 0;
        string? poNumber = request["poNumber"]?.ToString() ?? "PO-DIRECT";
        int? newThreshold = request["minThreshold"]?.GetValue<int>();

        bool updated = _db.UpdateItem("stockItems",
            s => string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
            item =>
            {
                int current = item["currentStock"]?.GetValue<int>() ?? 0;
                int min = newThreshold ?? item["minThreshold"]?.GetValue<int>() ?? 3;
                int reorder = item["reorderPoint"]?.GetValue<int>() ?? 5;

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
        int quantity = request["quantity"]?.GetValue<int>() ?? 1;
        string? assetTag = request["assetTag"]?.ToString() ?? "GENERAL";
        string? reason = request["reason"]?.ToString() ?? "Maintenance replacement";

        bool updated = _db.UpdateItem("stockItems",
            s => string.Equals(s["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(s["sku"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
            item =>
            {
                int current = item["currentStock"]?.GetValue<int>() ?? 0;
                int min = item["minThreshold"]?.GetValue<int>() ?? 3;
                int reorder = item["reorderPoint"]?.GetValue<int>() ?? 5;

                int updatedStock = Math.Max(0, current - quantity);
                item["currentStock"] = updatedStock;
                item["status"] = updatedStock <= min ? "Critical" : (updatedStock <= reorder ? "Low Stock" : "Optimal");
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
}
