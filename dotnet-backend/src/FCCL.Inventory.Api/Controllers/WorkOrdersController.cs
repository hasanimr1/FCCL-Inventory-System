using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class WorkOrdersController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly INotificationService _notifications;
    private readonly ICurrentUser _currentUser;

    public WorkOrdersController(IApplicationDbContext db, INotificationService notifications, ICurrentUser currentUser)
    {
        _db = db;
        _notifications = notifications;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetWorkOrders([FromQuery] string? plantId, [FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var query = _db.WorkOrders.AsQueryable();

        if (!string.IsNullOrWhiteSpace(plantId) && !plantId.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            if (Guid.TryParse(plantId, out var pId))
            {
                query = query.Where(w => w.PlantId == pId);
            }
        }

        var totalCount = await query.CountAsync();

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var orders = await query
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        return Ok(new {
            TotalCount = totalCount,
            WorkOrders = orders
        });
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetWorkOrder(string id)
    {
        WorkOrder? order = null;
        if (int.TryParse(id, out int intId))
        {
            order = await _db.WorkOrders.FirstOrDefaultAsync(w => w.Id == intId);
        }

        if (order == null)
        {
            order = await _db.WorkOrders.FirstOrDefaultAsync(w => w.WorkOrderNumber == id);
        }

        if (order == null)
        {
            return NotFound(new { error = $"Work order with id or number '{id}' not found." });
        }

        return Ok(order);
    }

    [HttpPost]
    public async Task<IActionResult> CreateWorkOrder([FromBody] WorkOrder workOrder)
    {
        if (string.IsNullOrWhiteSpace(workOrder.Description))
        {
            return BadRequest(new { error = "Work order description is required." });
        }

        if (string.IsNullOrWhiteSpace(workOrder.WorkOrderNumber))
        {
            workOrder.WorkOrderNumber = $"WO-HTR-{DateTime.UtcNow.Year}-{new Random().Next(100, 999)}";
        }

        workOrder.DateReported = DateTime.UtcNow;

        _db.WorkOrders.Add(workOrder);
        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Created Work Order",
            EntityType = "WorkOrder",
            EntityId = workOrder.Id,
            PlantId = workOrder.PlantId,
            ChangeSummary = $"Created work order {workOrder.WorkOrderNumber}: \"{workOrder.Description}\" (Status: {workOrder.Status})"
        });
        await _db.SaveChangesAsync();

        _notifications.NotifyEvent(
            "WORK_ORDER_CREATED",
            $"Work Order {workOrder.WorkOrderNumber} Created",
            $"Work order \"{workOrder.Description}\" was created with status {workOrder.Status}.",
            new { workOrderNumber = workOrder.WorkOrderNumber, description = workOrder.Description, status = workOrder.Status });

        return CreatedAtAction(nameof(GetWorkOrder), new { id = workOrder.Id }, workOrder);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateWorkOrder(string id, [FromBody] WorkOrder updatedWorkOrder)
    {
        WorkOrder? existingOrder = null;
        if (int.TryParse(id, out int intId))
        {
            existingOrder = await _db.WorkOrders.FirstOrDefaultAsync(w => w.Id == intId);
        }

        if (existingOrder == null)
        {
            existingOrder = await _db.WorkOrders.FirstOrDefaultAsync(w => w.WorkOrderNumber == id);
        }

        if (existingOrder == null)
        {
            return NotFound(new { error = $"Work order with id or number '{id}' not found." });
        }

        // Apply updates
        existingOrder.Description = updatedWorkOrder.Description;
        existingOrder.Status = updatedWorkOrder.Status;
        existingOrder.Priority = updatedWorkOrder.Priority;
        existingOrder.WorkPerformed = updatedWorkOrder.WorkPerformed;
        existingOrder.PartsUsed = updatedWorkOrder.PartsUsed;
        existingOrder.TimeSpent = updatedWorkOrder.TimeSpent;
        existingOrder.Cost = updatedWorkOrder.Cost;

        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Updated Work Order",
            EntityType = "WorkOrder",
            EntityId = existingOrder.Id,
            PlantId = existingOrder.PlantId,
            ChangeSummary = $"Updated work order {existingOrder.WorkOrderNumber} (Status: {existingOrder.Status})"
        });
        await _db.SaveChangesAsync();

        _notifications.NotifyEvent(
            "WORK_ORDER_UPDATED",
            $"Work Order {existingOrder.WorkOrderNumber} {existingOrder.Status}",
            $"Work order {existingOrder.WorkOrderNumber} was updated to status '{existingOrder.Status}'.",
            new { workOrderNumber = existingOrder.WorkOrderNumber, status = existingOrder.Status });

        return Ok(existingOrder);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteWorkOrder(string id)
    {
        WorkOrder? order = null;
        if (int.TryParse(id, out int intId))
        {
            order = await _db.WorkOrders.FirstOrDefaultAsync(w => w.Id == intId);
        }

        if (order == null)
        {
            order = await _db.WorkOrders.FirstOrDefaultAsync(w => w.WorkOrderNumber == id);
        }

        if (order == null)
        {
            return NotFound(new { error = $"Work order with id or number '{id}' not found." });
        }

        _db.WorkOrders.Remove(order);
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
