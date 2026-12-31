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
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> GetAll([FromQuery] int? page, [FromQuery] int? pageSize, CancellationToken ct = default)
    {
        var query = _db.Vendors.AsQueryable();

        var totalCount = await query.CountAsync(ct);

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var vendors = await query
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync(ct);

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

    private async Task<string?> ValidateVendorAsync(Vendor vendor, int? excludeId = null)
    {
        if (string.IsNullOrWhiteSpace(vendor.Name))
            return "Vendor name is required.";

        var phoneRaw = vendor.ContactPhone ?? string.Empty;
        var phoneDigits = new string(phoneRaw.Where(char.IsDigit).ToArray());
        var hasValidChars = phoneRaw.All(c => char.IsDigit(c) || c == '+' || c == '-' || c == ' ' || c == '(' || c == ')');
        if (string.IsNullOrWhiteSpace(phoneRaw) || !hasValidChars || phoneDigits.Length < 7 || phoneDigits.Length > 15)
        {
            return "Please enter a valid contact phone number (7–15 digits, e.g. +92 300 1234567 or 051-111-222-333).";
        }

        if (!string.IsNullOrWhiteSpace(vendor.ContactEmail) &&
            !System.Net.Mail.MailAddress.TryCreate(vendor.ContactEmail.Trim(), out _))
        {
            return "Invalid contact email format.";
        }

        if (!string.IsNullOrWhiteSpace(vendor.Code))
        {
            var code = vendor.Code.Trim();
            if (await _db.Vendors.AnyAsync(v => v.Code == code && (!excludeId.HasValue || v.Id != excludeId.Value)))
            {
                return $"Vendor code '{code}' already exists.";
            }
        }

        return null;
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] Vendor vendor)
    {
        if (string.IsNullOrWhiteSpace(vendor.Code))
        {
            vendor.Code = $"VEN-{Random.Shared.Next(100, 999)}";
        }
        vendor.Code = vendor.Code.Trim();
        vendor.Name = vendor.Name?.Trim() ?? string.Empty;

        var validationError = await ValidateVendorAsync(vendor);
        if (validationError != null)
        {
            return BadRequest(new { error = validationError });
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

        var candidate = new Vendor
        {
            Id = existingVendor.Id,
            Code = string.IsNullOrWhiteSpace(updatedVendor.Code) ? existingVendor.Code : updatedVendor.Code.Trim(),
            Name = updatedVendor.Name?.Trim() ?? existingVendor.Name,
            ContactPerson = updatedVendor.ContactPerson ?? existingVendor.ContactPerson,
            ContactEmail = updatedVendor.ContactEmail ?? existingVendor.ContactEmail,
            ContactPhone = updatedVendor.ContactPhone ?? existingVendor.ContactPhone,
            Address = updatedVendor.Address ?? existingVendor.Address
        };

        var validationError = await ValidateVendorAsync(candidate, existingVendor.Id);
        if (validationError != null)
        {
            return BadRequest(new { error = validationError });
        }

        existingVendor.Code = candidate.Code;
        existingVendor.Name = candidate.Name;
        existingVendor.ContactPerson = candidate.ContactPerson;
        existingVendor.ContactEmail = candidate.ContactEmail;
        existingVendor.ContactPhone = candidate.ContactPhone;
        existingVendor.Address = candidate.Address;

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
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(string id)
    {
        var vendor = await FindVendorAsync(id);
        if (vendor == null)
        {
            return NotFound(new { error = $"Vendor with id '{id}' not found." });
        }

        bool hasLinkedPOs = await _db.PurchaseOrders
            .IgnoreQueryFilters()
            .AnyAsync(p => p.VendorId == vendor.Id);
        if (hasLinkedPOs)
        {
            return Conflict(new
            {
                error = $"Cannot delete vendor '{vendor.Name}' ({vendor.Code}) because existing Purchase Orders reference it."
            });
        }

        var vendorId = vendor.Id;
        var vendorName = vendor.Name;
        var vendorCode = vendor.Code;
        _db.Vendors.Remove(vendor);

        var plantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser);
        if (plantId != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _db, _currentUser,
                "Deleted Vendor", "Vendor", vendorId, plantId,
                $"Deleted vendor \"{vendorName}\" ({vendorCode})");
        }
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
