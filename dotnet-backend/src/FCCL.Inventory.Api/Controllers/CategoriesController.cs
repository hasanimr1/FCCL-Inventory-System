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
    public async Task<IActionResult> GetAll([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var query = _db.ItemCategories.AsQueryable();

        var totalCount = await query.CountAsync();

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var categories = await query
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        return Ok(new {
            TotalCount = totalCount,
            Categories = categories
        });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] ItemCategory category)
    {
        if (string.IsNullOrWhiteSpace(category.Name))
        {
            return BadRequest(new { error = "Category name is required." });
        }
        if (string.IsNullOrWhiteSpace(category.Description))
        {
            return BadRequest(new { error = "Category description is required." });
        }
        if (category.Description.Length > 250)
        {
            return BadRequest(new { error = "Category description cannot exceed 250 characters." });
        }

        if (string.IsNullOrWhiteSpace(category.Code))
        {
            category.Code = $"CAT-{Random.Shared.Next(100, 999)}";
        }

        if (await _db.ItemCategories.AnyAsync(c => c.Code == category.Code))
            return BadRequest(new { error = "Category code must be unique." });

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

        existingCategory.Name = updatedCategory.Name;
        existingCategory.Code = updatedCategory.Code;
        existingCategory.Description = updatedCategory.Description;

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
    public async Task<IActionResult> Delete(string code)
    {
        var category = await _db.ItemCategories.FirstOrDefaultAsync(c => c.Code == code);

        if (category == null)
        {
            return NotFound(new { error = $"Category '{code}' not found." });
        }

        _db.ItemCategories.Remove(category);
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
