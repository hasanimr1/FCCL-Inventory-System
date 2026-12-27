using FCCL.Inventory.Api.Authorization;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[RequireEndpointPermission("procurement")]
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
        if (string.IsNullOrWhiteSpace(pr.Title) || pr.Title.Length > 200)
        {
            return BadRequest(new { error = "Valid Purchase Request title (max 200 chars) is required." });
        }
        if (string.IsNullOrWhiteSpace(pr.Department))
        {
            return BadRequest(new { error = "Department is required." });
        }
        if (string.IsNullOrWhiteSpace(pr.Justification))
        {
            return BadRequest(new { error = "Justification is required." });
        }
        if (pr.Items == null || pr.Items.Count == 0)
        {
            return BadRequest(new { error = "At least one item is required." });
        }
        foreach (var item in pr.Items)
        {
            if (string.IsNullOrWhiteSpace(item.Description)) return BadRequest(new { error = "Item description is required." });
            if (item.Quantity <= 0) return BadRequest(new { error = "Quantity must be greater than 0." });
            if (item.UnitCost < 0) return BadRequest(new { error = "Unit cost cannot be negative." });
        }

        if (string.IsNullOrWhiteSpace(pr.PrNumber))
        {
            pr.PrNumber = $"PR-{DateTime.UtcNow.Year}-{Random.Shared.Next(1000, 9999)}";
        }
        pr.CreatedAt = DateTime.UtcNow;
        if (string.IsNullOrWhiteSpace(pr.Status))
        {
            pr.Status = "Pending Approval";
        }
        pr.PlantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, pr.PlantId);

        _db.PurchaseRequests.Add(pr);
        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Created Purchase Request", "PurchaseRequest", pr.Id, pr.PlantId,
            $"Created PR {pr.PrNumber}");
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetPurchaseRequests), new { id = pr.Id }, pr);
    }

    [HttpDelete("prs/{id}")]
    public async Task<IActionResult> DeletePurchaseRequest(string id)
    {
        var pr = await FindPrAsync(id);
        if (pr == null) return NotFound(new { error = $"Purchase Request '{id}' not found." });

        if (pr.Items.Count > 0)
        {
            _db.PurchaseOrderItems.RemoveRange(pr.Items);
        }
        _db.PurchaseRequests.Remove(pr);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("prs/{id}/approve")]
    public async Task<IActionResult> ApprovePurchaseRequest(string id, [FromBody] ApproveRequest request)
    {
        var pr = await FindPrAsync(id);
        if (pr == null) return NotFound(new { error = $"Purchase Request '{id}' not found." });

        pr.Status = string.IsNullOrWhiteSpace(request.Decision) ? "Approved" : request.Decision;
        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Approved Purchase Request", "PurchaseRequest", pr.Id, pr.PlantId,
            $"Approved PR {pr.PrNumber} with decision: {pr.Status}");
        await _db.SaveChangesAsync();

        return Ok(pr);
    }

    private async Task<PurchaseRequest?> FindPrAsync(string id)
    {
        if (int.TryParse(id, out int intId))
        {
            var byId = await _db.PurchaseRequests.Include(p => p.Items).FirstOrDefaultAsync(p => p.Id == intId);
            if (byId != null) return byId;
        }
        return await _db.PurchaseRequests.Include(p => p.Items).FirstOrDefaultAsync(p => p.PrNumber == id);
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
    public async Task<IActionResult> CreatePurchaseOrder([FromBody] CreatePoRequest request)
    {
        PurchaseRequest? pr = null;
        if (!string.IsNullOrWhiteSpace(request.PrId))
        {
            pr = await FindPrAsync(request.PrId);
        }
        if (pr == null || !string.Equals(pr.Status, "Approved", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { error = "Invalid or unapproved PR." });
        }

        if (await _db.PurchaseOrders.AnyAsync(p => p.PrId == pr.Id))
        {
            return Conflict(new { error = "PO already exists for this PR." });
        }

        Vendor? vendor = null;
        if (!string.IsNullOrWhiteSpace(request.VendorId))
        {
            if (int.TryParse(request.VendorId, out int vId))
            {
                vendor = await _db.Vendors.FirstOrDefaultAsync(v => v.Id == vId);
            }
            if (vendor == null)
            {
                vendor = await _db.Vendors.FirstOrDefaultAsync(v => v.Code == request.VendorId);
            }
        }
        vendor ??= await _db.Vendors.FirstOrDefaultAsync();
        if (vendor == null)
        {
            vendor = new Vendor
            {
                Code = string.IsNullOrWhiteSpace(request.VendorId) ? "VEN-DEFAULT" : request.VendorId,
                Name = string.IsNullOrWhiteSpace(request.VendorName) ? "Default Supplier" : request.VendorName
            };
            _db.Vendors.Add(vendor);
            await _db.SaveChangesAsync();
        }

        var po = new PurchaseOrder
        {
            OrderNo = string.IsNullOrWhiteSpace(request.OrderNo)
                ? $"PO-{DateTime.UtcNow.Year}-{Random.Shared.Next(100, 999)}"
                : request.OrderNo,
            PrId = pr.Id,
            PurchaseRequest = pr,
            PrNumber = pr.PrNumber,
            VendorId = vendor.Id,
            VendorName = string.IsNullOrWhiteSpace(request.VendorName) ? vendor.Name : request.VendorName,
            IssuedBy = string.IsNullOrWhiteSpace(request.IssuedBy) ? "System Administrator" : request.IssuedBy,
            IssuedAt = DateTime.UtcNow,
            Status = "Started",
            OrderStatus = "Started",
            TotalPKR = request.TotalPKR > 0 ? request.TotalPKR : pr.TotalEstimatedCostPKR,
            PlantId = pr.PlantId,
            Items = pr.Items.Select(i => new PurchaseOrderItem
            {
                Description = i.Description,
                Quantity = i.Quantity,
                UnitCost = i.UnitCost,
                Category = i.Category
            }).ToList()
        };

        _db.PurchaseOrders.Add(po);
        pr.Status = "Converted to PO";

        await _db.SaveChangesAsync();
        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Created Purchase Order", "PurchaseOrder", po.Id, po.PlantId,
            $"Created PO {po.OrderNo} from PR {pr.PrNumber}");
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
        if (updatedPo.TotalPKR > 0) po.TotalPKR = updatedPo.TotalPKR;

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
    public async Task<IActionResult> CompletePurchaseOrder(string id, [FromBody] CompletePoRequest? request = null)
    {
        PurchaseOrder? po = null;
        if (int.TryParse(id, out int intId))
        {
            po = await _db.PurchaseOrders.Include(p => p.Items).FirstOrDefaultAsync(p => p.Id == intId);
        }
        if (po == null)
        {
            po = await _db.PurchaseOrders.Include(p => p.Items).FirstOrDefaultAsync(p => p.OrderNo == id);
        }
        if (po == null) return NotFound();

        po.Status = "Completed";
        po.OrderStatus = "Completed";

        if (request?.SkipAutoInduct != true)
        {
            foreach (var item in po.Items)
            {
                for (int i = 0; i < item.Quantity; i++)
                {
                    _db.Assets.Add(new Asset
                    {
                        AssetTag = $"AST-{DateTime.UtcNow.Year}-{Random.Shared.Next(10000, 99999)}",
                        Model = item.Description,
                        Type = string.IsNullOrWhiteSpace(item.Category) ? "Server" : item.Category,
                        PlantId = po.PlantId,
                        Status = AssetStatus.InStock,
                        PurchaseDate = DateTime.UtcNow,
                        PurchaseCost = item.UnitCost
                    });
                }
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

public record CreatePoRequest(
    string? PrId,
    string? VendorId,
    string? VendorName,
    string? OrderNo,
    string? IssuedBy,
    decimal TotalPKR);

public record CompletePoRequest(string? CompletedBy, bool SkipAutoInduct);
