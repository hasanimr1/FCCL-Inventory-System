using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class WorkOrdersController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public WorkOrdersController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet]
    public IActionResult GetWorkOrders([FromQuery] string? plantId)
    {
        var orders = _db.GetCollection("workOrders");
        var result = new JsonArray();

        foreach (var node in orders)
        {
            if (node is not JsonObject wo) continue;

            if (!string.IsNullOrWhiteSpace(plantId) && !plantId.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                var pId = wo["plantId"]?.ToString();
                if (!string.Equals(pId, plantId, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
            }

            result.Add(JsonNode.Parse(wo.ToJsonString()));
        }

        return Ok(result);
    }

    [HttpGet("{id}")]
    public IActionResult GetWorkOrder(string id)
    {
        var order = _db.GetItem("workOrders", w =>
            string.Equals(w["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(w["workOrderNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (order == null)
        {
            return NotFound(new { error = $"Work order with id '{id}' not found." });
        }

        return Ok(order);
    }

    [HttpPost]
    public IActionResult CreateWorkOrder([FromBody] JsonObject workOrder)
    {
        if (workOrder["id"] == null || string.IsNullOrWhiteSpace(workOrder["id"]?.ToString()))
        {
            workOrder["id"] = $"wo-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        }

        if (workOrder["workOrderNumber"] == null || string.IsNullOrWhiteSpace(workOrder["workOrderNumber"]?.ToString()))
        {
            workOrder["workOrderNumber"] = $"WO-HTR-{DateTime.UtcNow.Year}-{new Random().Next(100, 999)}";
        }

        if (workOrder["createdAt"] == null)
        {
            workOrder["createdAt"] = DateTime.UtcNow.ToString("o");
        }

        var added = _db.AddItem("workOrders", workOrder);
        return CreatedAtAction(nameof(GetWorkOrder), new { id = added["id"]?.ToString() }, added);
    }

    [HttpPut("{id}")]
    public IActionResult UpdateWorkOrder(string id, [FromBody] JsonObject updatedFields)
    {
        bool success = _db.UpdateItem("workOrders",
            w => string.Equals(w["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(w["workOrderNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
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
            return NotFound(new { error = $"Work order with id '{id}' not found." });
        }

        var order = _db.GetItem("workOrders", w =>
            string.Equals(w["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(w["workOrderNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        return Ok(order);
    }
}
