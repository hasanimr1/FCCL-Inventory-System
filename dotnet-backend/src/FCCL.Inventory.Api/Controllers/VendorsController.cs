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
[RequireEndpointPermission("vendors")]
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

    private async Task<Vendor?> FindVendorAsync(string id)
    {
        if (int.TryParse(id, out int intId))
        {
            var byId = await _db.Vendors.FirstOrDefaultAsync(v => v.Id == intId);
            if (byId != null) return byId;
        }
        return await _db.Vendors.FirstOrDefaultAsync(v => v.Code == id);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(string id)
    {
        var vendor = await FindVendorAsync(id);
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

        var phoneDigits = new string((vendor.ContactPhone ?? string.Empty).Where(char.IsDigit).ToArray());
        var hasValidChars = (vendor.ContactPhone ?? string.Empty).All(c => char.IsDigit(c) || c == '+' || c == '-' || c == ' ' || c == '(' || c == ')');
        if (string.IsNullOrWhiteSpace(vendor.ContactPhone) || !hasValidChars || phoneDigits.Length < 7 || phoneDigits.Length > 15)
        {
            return BadRequest(new { error = "Please enter a valid contact phone number (7–15 digits, e.g. +92 300 1234567 or 051-111-222-333)." });
        }

        if (string.IsNullOrWhiteSpace(vendor.Code))
        {
            vendor.Code = $"VEN-{Random.Shared.Next(100, 999)}";
        }

        _db.Vendors.Add(vendor);
        await _db.SaveChangesAsync();

        var plantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser);
        if (plantId != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _db, _currentUser,
                "Registered Vendor", "Vendor", vendor.Id, plantId,
                $"Registered vendor \"{vendor.Name}\" ({vendor.Code})");
            await _db.SaveChangesAsync();
        }

        return CreatedAtAction(nameof(GetAll), new { id = vendor.Id }, vendor);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] Vendor updatedVendor)
    {
        var existingVendor = await FindVendorAsync(id);
        if (existingVendor == null)
        {
            return NotFound(new { error = $"Vendor with id '{id}' not found." });
        }

        if (!string.IsNullOrWhiteSpace(updatedVendor.Code))
            existingVendor.Code = updatedVendor.Code;
        if (!string.IsNullOrWhiteSpace(updatedVendor.Name))
            existingVendor.Name = updatedVendor.Name;
        if (updatedVendor.ContactPerson != null)
            existingVendor.ContactPerson = updatedVendor.ContactPerson;
        if (updatedVendor.ContactEmail != null)
            existingVendor.ContactEmail = updatedVendor.ContactEmail;
        if (updatedVendor.ContactPhone != null)
            existingVendor.ContactPhone = updatedVendor.ContactPhone;
        if (updatedVendor.Address != null)
            existingVendor.Address = updatedVendor.Address;

        await _db.SaveChangesAsync();

        var plantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser);
        if (plantId != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _db, _currentUser,
                "Updated Vendor", "Vendor", existingVendor.Id, plantId,
                $"Updated vendor \"{existingVendor.Name}\"");
            await _db.SaveChangesAsync();
        }

        return Ok(existingVendor);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        var vendor = await FindVendorAsync(id);
        if (vendor == null)
        {
            return NotFound(new { error = $"Vendor with id '{id}' not found." });
        }

        _db.Vendors.Remove(vendor);
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
