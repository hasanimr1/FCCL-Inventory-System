using FCCL.Inventory.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[RequireEndpointPermission("workorders")]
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
        // Validate required fields
        if (string.IsNullOrWhiteSpace(workOrder.Description))
        {
            return BadRequest(new { error = "Work order description is required." });
        }
        if (workOrder.Description.Length > 500)
        {
            return BadRequest(new { error = "Work order description cannot exceed 500 characters." });
        }

        if (string.IsNullOrWhiteSpace(workOrder.WorkOrderNumber))
        {
            workOrder.WorkOrderNumber = $"WO-HTR-{DateTime.UtcNow.Year}-{Random.Shared.Next(100, 999)}";
        }
        if (workOrder.WorkOrderNumber.Length > 30)
        {
            return BadRequest(new { error = "Work order number cannot exceed 30 characters." });
        }

        if (!Enum.IsDefined(typeof(WorkOrderPriority), workOrder.Priority))
        {
            return BadRequest(new { error = "Invalid priority value." });
        }

        if (!Enum.IsDefined(typeof(WorkOrderStatus), workOrder.Status))
        {
            return BadRequest(new { error = "Invalid status value." });
        }

        workOrder.DateReported = DateTime.UtcNow;
        workOrder.PlantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, workOrder.PlantId);

        if (workOrder.AssetId.HasValue &&
            (workOrder.AssetId.Value <= 0 || !await _db.Assets.AnyAsync(a => a.Id == workOrder.AssetId.Value)))
        {
            workOrder.AssetId = null;
        }

        _db.WorkOrders.Add(workOrder);
        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Created Work Order", "WorkOrder", workOrder.Id, workOrder.PlantId,
            $"Created work order {workOrder.WorkOrderNumber}: \"{workOrder.Description}\" (Status: {workOrder.Status})");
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

        if (!string.IsNullOrWhiteSpace(updatedWorkOrder.Description))
            existingOrder.Description = updatedWorkOrder.Description;
        existingOrder.Status = updatedWorkOrder.Status;
        existingOrder.Priority = updatedWorkOrder.Priority;
        if (updatedWorkOrder.WorkPerformed != null)
            existingOrder.WorkPerformed = updatedWorkOrder.WorkPerformed;
        if (updatedWorkOrder.PartsUsed != null)
            existingOrder.PartsUsed = updatedWorkOrder.PartsUsed;

        // Handle automated asset spec updates upon approval
        if (updatedWorkOrder.Status == WorkOrderStatus.Approved &&
            existingOrder.Status != WorkOrderStatus.Approved &&
            !string.IsNullOrWhiteSpace(updatedWorkOrder.PlannedChangesJson))
        {
            await ApplyAssetSpecChangesAsync(existingOrder, updatedWorkOrder.PlannedChangesJson);
        }

        existingOrder.TimeSpent = updatedWorkOrder.TimeSpent;
        existingOrder.Cost = updatedWorkOrder.Cost;

        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Updated Work Order", "WorkOrder", existingOrder.Id, existingOrder.PlantId,
            $"Updated work order {existingOrder.WorkOrderNumber} (Status: {existingOrder.Status})");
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

    private async Task ApplyAssetSpecChangesAsync(WorkOrder workOrder, string changesJson)
    {
        if (!workOrder.AssetId.HasValue) return;

        var asset = await _db.Assets.FindAsync(workOrder.AssetId.Value);
        if (asset == null) return;

        var changes = System.Text.Json.JsonSerializer.Deserialize<List<HardwareChange>>(changesJson);
        if (changes == null || changes.Count == 0) return;

        var currentSpecs = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, string>>(asset.CustomSpecifications ?? "{}") ?? new();

        foreach (var change in changes)
        {
            if (currentSpecs.GetValueOrDefault(change.Component) != change.OldValue)
            {
                throw new InvalidOperationException($"Conflict: Asset spec for {change.Component} changed.");
            }
            currentSpecs[change.Component] = change.NewValue;
        }

        asset.CustomSpecifications = System.Text.Json.JsonSerializer.Serialize(currentSpecs);
        workOrder.PlannedChangesJson = changesJson;

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Automated Spec Update", "Asset", asset.Id, asset.PlantId,
            $"Automated update to asset {asset.AssetTag} specs based on WO {workOrder.WorkOrderNumber}");
    }
}
