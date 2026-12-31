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
[RequireEndpointPermission("categories")]
public class CategoriesController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUser _currentUser;

    public CategoriesController(IApplicationDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> GetAll([FromQuery] int? page, [FromQuery] int? pageSize, CancellationToken ct = default)
    {
        var query = _db.ItemCategories.AsQueryable();

        var totalCount = await query.CountAsync(ct);

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var categories = await query
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync(ct);

        return Ok(new {
            TotalCount = totalCount,
            Categories = categories
        });
    }

    private async Task<string?> ValidateCategoryAsync(ItemCategory category, int? excludeId = null)
    {
        if (string.IsNullOrWhiteSpace(category.Code))
            return "Category code is required.";
        if (string.IsNullOrWhiteSpace(category.Name))
            return "Category name is required.";
        if (string.IsNullOrWhiteSpace(category.Description))
            return "Category description is required.";
        if (category.Description.Length > 250)
            return "Category description cannot exceed 250 characters.";

        var code = category.Code.Trim();
        if (await _db.ItemCategories.AnyAsync(c => c.Code == code && (!excludeId.HasValue || c.Id != excludeId.Value)))
            return "Category code must be unique.";

        return null;
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] ItemCategory category)
    {
        if (string.IsNullOrWhiteSpace(category.Code))
        {
            category.Code = $"CAT-{Random.Shared.Next(100, 999)}";
        }
        category.Code = category.Code.Trim();
        category.Name = category.Name?.Trim() ?? string.Empty;
        category.Description = category.Description?.Trim() ?? string.Empty;

        var validationError = await ValidateCategoryAsync(category);
        if (validationError != null)
        {
            return BadRequest(new { error = validationError });
        }

        _db.ItemCategories.Add(category);
        await _db.SaveChangesAsync();

        var plantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser);
        if (plantId != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _db, _currentUser,
                "Created Item Category", "Category", category.Id, plantId,
                $"Created category \"{category.Name}\" ({category.Code}): {category.Description}");
            await _db.SaveChangesAsync();
        }

        return CreatedAtAction(nameof(GetAll), new { id = category.Id }, category);
    }

    [HttpPut("{code}")]
    public async Task<IActionResult> Update(string code, [FromBody] ItemCategory updatedCategory)
    {
        var existingCategory = await _db.ItemCategories.FirstOrDefaultAsync(c => c.Code == code);

        if (existingCategory == null)
        {
            return NotFound(new { error = $"Category '{code}' not found." });
        }

        var candidate = new ItemCategory
        {
            Id = existingCategory.Id,
            Code = string.IsNullOrWhiteSpace(updatedCategory.Code) ? existingCategory.Code : updatedCategory.Code.Trim(),
            Name = updatedCategory.Name?.Trim() ?? string.Empty,
            Description = updatedCategory.Description?.Trim() ?? string.Empty
        };

        var validationError = await ValidateCategoryAsync(candidate, existingCategory.Id);
        if (validationError != null)
        {
            return BadRequest(new { error = validationError });
        }

        existingCategory.Name = candidate.Name;
        existingCategory.Code = candidate.Code;
        existingCategory.Description = candidate.Description;

        await _db.SaveChangesAsync();

        var plantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser);
        if (plantId != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _db, _currentUser,
                "Updated Item Category", "Category", existingCategory.Id, plantId,
                $"Updated category {code} -> {existingCategory.Code} (Name: \"{existingCategory.Name}\", Description: \"{existingCategory.Description}\")");
            await _db.SaveChangesAsync();
        }

        return Ok(existingCategory);
    }

    [HttpDelete("{code}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(string code)
    {
        var category = await _db.ItemCategories.FirstOrDefaultAsync(c => c.Code == code);

        if (category == null)
        {
            return NotFound(new { error = $"Category '{code}' not found." });
        }

        var catId = category.Id;
        var catName = category.Name;
        var catCode = category.Code;
        _db.ItemCategories.Remove(category);

        var plantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser);
        if (plantId != Guid.Empty)
        {
            ControllerHelpers.QueueAuditLog(
                _db, _currentUser,
                "Deleted Item Category", "Category", catId, plantId,
                $"Deleted category \"{catName}\" ({catCode})");
        }
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
