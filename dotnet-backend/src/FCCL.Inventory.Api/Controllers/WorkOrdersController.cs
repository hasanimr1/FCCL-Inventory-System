using System.Text.Json;
using System.Text.Json.Nodes;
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
    public async Task<IActionResult> GetWorkOrders([FromQuery] string? plantId, [FromQuery] int? page, [FromQuery] int? pageSize, CancellationToken ct = default)
    {
        var query = _db.WorkOrders.AsQueryable();

        if (!string.IsNullOrWhiteSpace(plantId) && !plantId.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            if (Guid.TryParse(plantId, out var pId))
            {
                query = query.Where(w => w.PlantId == pId);
            }
        }

        var totalCount = await query.CountAsync(ct);

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var orders = await query
            .OrderByDescending(w => w.DateReported)
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync(ct);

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

        if (!_currentUser.IsSystemAdmin && workOrder.Status == WorkOrderStatus.Approved)
        {
            ControllerHelpers.QueueAuditLog(
                _db, _currentUser,
                "Unauthorized Approval Attempt", "WorkOrder", 0, workOrder.PlantId,
                $"Blocked non-Admin attempt to create pre-approved work order \"{workOrder.Description}\"");
            await _db.SaveChangesAsync();
            return StatusCode(StatusCodes.Status403Forbidden, new { error = "Only Admin users can authorize or approve work orders." });
        }

        if (!_currentUser.IsSystemAdmin)
        {
            workOrder.Status = WorkOrderStatus.New;
        }

        if (workOrder.AssetId.HasValue &&
            (workOrder.AssetId.Value <= 0 || !await _db.Assets.AnyAsync(a => a.Id == workOrder.AssetId.Value)))
        {
            workOrder.AssetId = null;
        }

        if (workOrder.Status == WorkOrderStatus.Approved &&
            !string.IsNullOrWhiteSpace(workOrder.PlannedChangesJson))
        {
            try
            {
                await ApplyAssetSpecChangesAsync(workOrder, workOrder.PlannedChangesJson);
            }
            catch (InvalidOperationException ex)
            {
                return Conflict(new { error = ex.Message });
            }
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

        var previousStatus = existingOrder.Status;
        if (updatedWorkOrder.Status == WorkOrderStatus.Approved &&
            previousStatus != WorkOrderStatus.Approved &&
            !_currentUser.IsSystemAdmin)
        {
            ControllerHelpers.QueueAuditLog(
                _db, _currentUser,
                "Unauthorized Approval Attempt", "WorkOrder", existingOrder.Id, existingOrder.PlantId,
                $"Blocked non-Admin attempt to approve work order {existingOrder.WorkOrderNumber}");
            await _db.SaveChangesAsync();
            return StatusCode(StatusCodes.Status403Forbidden, new { error = "Only Admin users can approve work orders." });
        }

        if (!string.IsNullOrWhiteSpace(updatedWorkOrder.Description))
            existingOrder.Description = updatedWorkOrder.Description;
        existingOrder.Status = updatedWorkOrder.Status;
        existingOrder.Priority = updatedWorkOrder.Priority;
        if (updatedWorkOrder.WorkPerformed != null)
            existingOrder.WorkPerformed = updatedWorkOrder.WorkPerformed;
        if (updatedWorkOrder.PartsUsed != null)
            existingOrder.PartsUsed = updatedWorkOrder.PartsUsed;
        if (updatedWorkOrder.PlannedChangesJson != null)
            existingOrder.PlannedChangesJson = updatedWorkOrder.PlannedChangesJson;

        var changesJson = !string.IsNullOrWhiteSpace(updatedWorkOrder.PlannedChangesJson)
            ? updatedWorkOrder.PlannedChangesJson
            : existingOrder.PlannedChangesJson;

        // Handle automated asset spec updates upon approval transition
        if (updatedWorkOrder.Status == WorkOrderStatus.Approved &&
            previousStatus != WorkOrderStatus.Approved &&
            !string.IsNullOrWhiteSpace(changesJson))
        {
            try
            {
                await ApplyAssetSpecChangesAsync(existingOrder, changesJson);
            }
            catch (InvalidOperationException ex)
            {
                return Conflict(new { error = ex.Message });
            }
        }

        existingOrder.TimeSpent = updatedWorkOrder.TimeSpent;

        await _db.SaveChangesAsync();

        var auditAction = updatedWorkOrder.Status == WorkOrderStatus.Approved && previousStatus != WorkOrderStatus.Approved
            ? "Approved Work Order"
            : "Updated Work Order";
        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            auditAction, "WorkOrder", existingOrder.Id, existingOrder.PlantId,
            $"{auditAction} {existingOrder.WorkOrderNumber} (Status: {existingOrder.Status})");
        await _db.SaveChangesAsync();

        _notifications.NotifyEvent(
            "WORK_ORDER_UPDATED",
            $"Work Order {existingOrder.WorkOrderNumber} {existingOrder.Status}",
            $"Work order {existingOrder.WorkOrderNumber} was updated to status '{existingOrder.Status}'.",
            new { workOrderNumber = existingOrder.WorkOrderNumber, status = existingOrder.Status });

        return Ok(existingOrder);
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "Admin")]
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

        var woId = order.Id;
        var woNumber = order.WorkOrderNumber;
        var plantId = order.PlantId;
        _db.WorkOrders.Remove(order);
        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Deleted Work Order", "WorkOrder", woId, plantId,
            $"Deleted work order {woNumber}");
        await _db.SaveChangesAsync();

        return NoContent();
    }

    private async Task ApplyAssetSpecChangesAsync(WorkOrder workOrder, string changesJson)
    {
        if (!workOrder.AssetId.HasValue) return;

        var asset = await _db.Assets.FindAsync(workOrder.AssetId.Value);
        if (asset == null) return;

        var jsonOptions = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
        var changes = new List<HardwareChange>();

        try
        {
            using var doc = JsonDocument.Parse(changesJson);
            if (doc.RootElement.ValueKind == JsonValueKind.Array)
            {
                changes = JsonSerializer.Deserialize<List<HardwareChange>>(changesJson, jsonOptions) ?? new();
            }
            else if (doc.RootElement.ValueKind == JsonValueKind.Object)
            {
                foreach (var prop in doc.RootElement.EnumerateObject())
                {
                    changes.Add(new HardwareChange
                    {
                        Component = prop.Name,
                        OldValue = string.Empty,
                        NewValue = prop.Value.ToString()
                    });
                }
            }
        }
        catch (JsonException)
        {
            return;
        }

        if (changes.Count == 0) return;

        JsonObject currentSpecs;
        try
        {
            currentSpecs = JsonNode.Parse(string.IsNullOrWhiteSpace(asset.CustomSpecifications) ? "{}" : asset.CustomSpecifications)?.AsObject()
                ?? new JsonObject();
        }
        catch
        {
            currentSpecs = new JsonObject();
        }

        foreach (var change in changes)
        {
            if (string.IsNullOrWhiteSpace(change.Component)) continue;
            var rawKey = change.Component.Trim();
            var canonicalKey = rawKey.ToLowerInvariant() switch
            {
                "ram" or "memory" or "ram capacity" or "ramgb" => "ramGb",
                "storage" or "disk" or "ssd" or "hdd" or "storage capacity" or "storagegb" => "storageGb",
                "cpu" or "processor" => "cpu",
                "os" or "operating system" => "os",
                "mac" or "mac address" or "macaddress" => "macAddress",
                _ => rawKey
            };

            var existingKey = currentSpecs.Select(kvp => kvp.Key)
                .FirstOrDefault(k => k.Equals(canonicalKey, StringComparison.OrdinalIgnoreCase) || k.Equals(rawKey, StringComparison.OrdinalIgnoreCase))
                ?? canonicalKey;

            string NormalizeComparable(string? raw)
            {
                if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
                var s = raw.Trim();
                if (canonicalKey is "ramGb" or "storageGb")
                {
                    var digits = new string(s.TakeWhile(c => char.IsDigit(c) || c == '.').ToArray());
                    if (!string.IsNullOrEmpty(digits)) return digits;
                }
                return s;
            }

            if (!string.IsNullOrWhiteSpace(change.OldValue) &&
                currentSpecs.TryGetPropertyValue(existingKey, out var currentNode) &&
                currentNode != null &&
                !string.Equals(NormalizeComparable(currentNode.ToString()), NormalizeComparable(change.OldValue), StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException($"Conflict: Asset spec for {existingKey} changed.");
            }

            var valueForParse = canonicalKey is "ramGb" or "storageGb"
                ? NormalizeComparable(change.NewValue)
                : change.NewValue;

            if (int.TryParse(valueForParse, out int intVal))
                currentSpecs[existingKey] = intVal;
            else if (double.TryParse(valueForParse, out double dblVal))
                currentSpecs[existingKey] = dblVal;
            else
                currentSpecs[existingKey] = change.NewValue;
        }

        asset.CustomSpecifications = currentSpecs.ToJsonString();
        workOrder.PlannedChangesJson = changesJson;

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Automated Spec Update", "Asset", asset.Id, asset.PlantId,
            $"Automated update to asset {asset.AssetTag} specs based on WO {workOrder.WorkOrderNumber}");
    }
}
