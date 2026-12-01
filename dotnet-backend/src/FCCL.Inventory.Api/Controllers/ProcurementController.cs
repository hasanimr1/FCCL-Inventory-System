using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ProcurementController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUser _currentUser;

    public ProcurementController(IApplicationDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet("prs")]
    public async Task<IActionResult> GetPurchaseRequests([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var query = _db.PurchaseRequests.AsQueryable();
        var totalCount = await query.CountAsync();

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var prs = await query
            .Include(p => p.Items)
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        return Ok(new { TotalCount = totalCount, PurchaseRequests = prs });
    }

    [HttpPost("prs")]
    public async Task<IActionResult> CreatePurchaseRequest([FromBody] PurchaseRequest pr)
    {
        if (string.IsNullOrWhiteSpace(pr.Title))
        {
            return BadRequest(new { error = "Purchase Request title is required." });
        }

        pr.PrNumber = $"PR-{DateTime.UtcNow.Year}-{new Random().Next(1000, 9999)}";
        pr.CreatedAt = DateTime.UtcNow;
        pr.Status = "Pending Approval";
        pr.PlantId = _currentUser.PlantIds.FirstOrDefault(); // Assign to first plant if not specified, or handle properly

        _db.PurchaseRequests.Add(pr);
        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Created Purchase Request",
            EntityType = "PurchaseRequest",
            EntityId = pr.Id,
            ChangeSummary = $"Created PR {pr.PrNumber}"
        });
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetPurchaseRequests), new { id = pr.Id }, pr);
    }

    [HttpDelete("prs/{id}")]
    public async Task<IActionResult> DeletePurchaseRequest(string id)
    {
        var pr = await _db.PurchaseRequests.FirstOrDefaultAsync(p => p.Id.ToString() == id || p.PrNumber == id);
        if (pr == null) return NotFound(new { error = $"Purchase Request '{id}' not found." });

        _db.PurchaseRequests.Remove(pr);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("prs/{id}/approve")]
    public async Task<IActionResult> ApprovePurchaseRequest(string id, [FromBody] ApproveRequest request)
    {
        var pr = await _db.PurchaseRequests.FirstOrDefaultAsync(p => p.Id.ToString() == id || p.PrNumber == id);
        if (pr == null) return NotFound(new { error = $"Purchase Request '{id}' not found." });

        pr.Status = request.Decision ?? "Approved";
        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Approved Purchase Request",
            EntityType = "PurchaseRequest",
            EntityId = pr.Id,
            ChangeSummary = $"Approved PR {pr.PrNumber} with decision: {request.Decision}"
        });
        await _db.SaveChangesAsync();

        return Ok(pr);
    }

    [HttpGet("pos")]
    public async Task<IActionResult> GetPurchaseOrders([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var query = _db.PurchaseOrders.AsQueryable();
        var totalCount = await query.CountAsync();
        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var pos = await query
            .Include(p => p.Items)
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        return Ok(new { TotalCount = totalCount, PurchaseOrders = pos });
    }

    [HttpPost("pos")]
    public async Task<IActionResult> CreatePurchaseOrder([FromBody] PurchaseOrder po)
    {
        var pr = await _db.PurchaseRequests.Include(p => p.Items).FirstOrDefaultAsync(p => p.Id == po.PrId);
        if (pr == null || pr.Status != "Approved") return BadRequest(new { error = "Invalid or unapproved PR." });

        if (await _db.PurchaseOrders.AnyAsync(p => p.PrId == pr.Id)) return Conflict(new { error = "PO already exists for this PR." });

        po.OrderNo = $"PO-{DateTime.UtcNow.Year}-{new Random().Next(100, 999)}";
        po.IssuedAt = DateTime.UtcNow;
        po.Status = "Issued";
        po.OrderStatus = "Issued";
        po.PlantId = pr.PlantId;

        _db.PurchaseOrders.Add(po);
        pr.Status = "PO Issued";

        await _db.SaveChangesAsync();
        return CreatedAtAction(nameof(GetPurchaseOrders), new { id = po.Id }, po);
    }

    [HttpPut("pos/{id}")]
    public async Task<IActionResult> UpdatePurchaseOrder(int id, [FromBody] PurchaseOrder updatedPo)
    {
        var po = await _db.PurchaseOrders.FindAsync(id);
        if (po == null) return NotFound();

        po.Status = updatedPo.Status;
        po.OrderStatus = updatedPo.OrderStatus;

        await _db.SaveChangesAsync();
        return Ok(po);
    }

    [HttpDelete("pos/{id}")]
    public async Task<IActionResult> DeletePurchaseOrder(int id)
    {
        var po = await _db.PurchaseOrders.FindAsync(id);
        if (po == null) return NotFound();

        _db.PurchaseOrders.Remove(po);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("pos/{id}/complete")]
    public async Task<IActionResult> CompletePurchaseOrder(int id)
    {
        var po = await _db.PurchaseOrders.Include(p => p.Items).FirstOrDefaultAsync(p => p.Id == id);
        if (po == null) return NotFound();

        po.Status = "Completed";
        po.OrderStatus = "Completed";

        // Auto-induct assets
        foreach(var item in po.Items)
        {
            for(int i = 0; i < item.Quantity; i++)
            {
                _db.Assets.Add(new Asset
                {
                    AssetTag = $"AST-{DateTime.UtcNow.Year}-{new Random().Next(10000, 99999)}",
                    Model = item.Description,
                    PlantId = po.PlantId,
                    Status = AssetStatus.InStock
                });
            }
        }

        await _db.SaveChangesAsync();
        return Ok(po);
    }
}

public class ApproveRequest
{
    public string Decision { get; set; } = "Approved";
    public string? Comments { get; set; }
    public string? DecidedBy { get; set; }
}
