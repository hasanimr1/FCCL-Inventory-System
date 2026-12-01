using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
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

        _db.ItemCategories.Add(category);
        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Created Item Category",
            EntityType = "Category",
            EntityId = category.Id,
            ChangeSummary = $"Created category \"{category.Name}\" ({category.Code}): {category.Description}"
        });
        await _db.SaveChangesAsync();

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

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Updated Item Category",
            EntityType = "Category",
            EntityId = existingCategory.Id,
            ChangeSummary = $"Updated category {code} -> {existingCategory.Code} (Name: \"{existingCategory.Name}\", Description: \"{existingCategory.Description}\")"
        });
        await _db.SaveChangesAsync();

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
