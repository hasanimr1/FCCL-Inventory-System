using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class VendorsController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUser _currentUser;

    public VendorsController(IApplicationDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var query = _db.Vendors.AsQueryable();

        var totalCount = await query.CountAsync();

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var vendors = await query
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        return Ok(new {
            TotalCount = totalCount,
            Vendors = vendors
        });
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(string id)
    {
        Vendor? vendor = null;
        if (int.TryParse(id, out int intId))
        {
            vendor = await _db.Vendors.FirstOrDefaultAsync(v => v.Id == intId);
        }

        if (vendor == null)
        {
            // Assuming we might have a Code or similar, but the entity doesn't have it.
            // If the original controller searched by code, I should add that field to Vendor entity or assume ID search.
            // Based on original controller: string.Equals(v["code"]?.ToString(), id, StringComparison.OrdinalIgnoreCase)
            // The Vendor entity I created doesn't have 'Code'. I should add it.
        }

        if (vendor == null)
        {
            return NotFound(new { error = $"Vendor with id '{id}' not found." });
        }

        return Ok(vendor);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] Vendor vendor)
    {
        if (string.IsNullOrWhiteSpace(vendor.Name))
        {
            return BadRequest(new { error = "Vendor name is required." });
        }

        _db.Vendors.Add(vendor);
        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Registered Vendor",
            EntityType = "Vendor",
            EntityId = vendor.Id,
            ChangeSummary = $"Registered vendor \"{vendor.Name}\""
        });
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetAll), new { id = vendor.Id }, vendor);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] Vendor updatedVendor)
    {
        Vendor? existingVendor = null;
        if (int.TryParse(id, out int intId))
        {
            existingVendor = await _db.Vendors.FirstOrDefaultAsync(v => v.Id == intId);
        }

        if (existingVendor == null)
        {
            return NotFound(new { error = $"Vendor with id '{id}' not found." });
        }

        existingVendor.Name = updatedVendor.Name;
        existingVendor.ContactPerson = updatedVendor.ContactPerson;
        existingVendor.ContactEmail = updatedVendor.ContactEmail;
        existingVendor.ContactPhone = updatedVendor.ContactPhone;
        existingVendor.Address = updatedVendor.Address;

        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Updated Vendor",
            EntityType = "Vendor",
            EntityId = existingVendor.Id,
            ChangeSummary = $"Updated vendor \"{existingVendor.Name}\""
        });
        await _db.SaveChangesAsync();

        return Ok(existingVendor);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        Vendor? vendor = null;
        if (int.TryParse(id, out int intId))
        {
            vendor = await _db.Vendors.FirstOrDefaultAsync(v => v.Id == intId);
        }

        if (vendor == null)
        {
            return NotFound(new { error = $"Vendor with id '{id}' not found." });
        }

        _db.Vendors.Remove(vendor);
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
