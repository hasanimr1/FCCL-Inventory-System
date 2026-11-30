using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class WorkOrdersController : ControllerBase
{
    private readonly JsonDatabaseService _db;
    private readonly INotificationService _notifications;

    public WorkOrdersController(JsonDatabaseService db, INotificationService notifications)
    {
        _db = db;
        _notifications = notifications;
    }

    [HttpGet]
    public IActionResult GetWorkOrders([FromQuery] string? plantId, [FromQuery] int? page, [FromQuery] int? pageSize)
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

        return Ok(JsonDatabaseService.Paginate(result, page, pageSize));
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
        string? title = workOrder["title"]?.ToString()?.Trim();
        if (string.IsNullOrWhiteSpace(title))
        {
            return BadRequest(new { error = "Work order title is required." });
        }

        if (workOrder["id"] == null || string.IsNullOrWhiteSpace(workOrder["id"]?.ToString()))
        {
            workOrder["id"] = _db.GenerateUniqueId("wo");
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
        string woNum = added["workOrderNumber"]?.ToString() ?? added["id"]?.ToString() ?? "";
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Created Work Order",
            "WorkOrder",
            woNum,
            $"Created work order {woNum}: \"{title}\" (Status: {added["status"]?.ToString() ?? "New"})");
        _notifications.NotifyEvent(
            "WORK_ORDER_CREATED",
            $"Work Order {woNum} Created",
            $"Work order \"{title}\" was created with status {added["status"]?.ToString() ?? "New"}.",
            new { workOrderNumber = woNum, title, status = added["status"]?.ToString() ?? "New" });
        return CreatedAtAction(nameof(GetWorkOrder), new { id = added["id"]?.ToString() }, added);
    }

    [HttpDelete("{id}")]
    public IActionResult DeleteWorkOrder(string id)
    {
        bool deleted = _db.DeleteItem("workOrders", w =>
            string.Equals(w["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(w["workOrderNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (!deleted)
        {
            return NotFound(new { error = $"Work order with id '{id}' not found." });
        }

        return NoContent();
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

        string woNum = order?["workOrderNumber"]?.ToString() ?? id;
        string woStatus = order?["status"]?.ToString() ?? "Updated";
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Updated Work Order",
            "WorkOrder",
            woNum,
            $"Updated work order {woNum} (Status: {woStatus})");
        _notifications.NotifyEvent(
            "WORK_ORDER_UPDATED",
            $"Work Order {woNum} {woStatus}",
            $"Work order {woNum} was updated to status '{woStatus}'.",
            new { workOrderNumber = woNum, status = woStatus });

        return Ok(order);
    }
}
