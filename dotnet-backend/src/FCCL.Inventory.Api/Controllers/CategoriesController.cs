using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class CategoriesController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public CategoriesController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet]
    public IActionResult GetAll([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var categories = _db.GetCollection("itemCategories");
        return Ok(JsonDatabaseService.Paginate(categories, page, pageSize));
    }

    [HttpPost]
    public IActionResult Create([FromBody] JsonObject category)
    {
        string? name = category["name"]?.ToString()?.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new { error = "Category name is required." });
        }

        string? code = category["code"]?.ToString()?.Trim();
        string description = category["description"]?.ToString()?.Trim() ?? "";

        var (item, created) = _db.UpsertCategoryAtomic(code, name, description);
        string resolvedCode = item["code"]?.ToString() ?? code ?? "";
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            created ? "Created Item Category" : "Updated Item Category",
            "Category",
            resolvedCode,
            $"{(created ? "Created" : "Updated")} category \"{name}\" ({resolvedCode}): {description}");

        return created
            ? StatusCode(StatusCodes.Status201Created, item)
            : Ok(item);
    }

    [HttpPut("{code}")]
    public IActionResult Update(string code, [FromBody] JsonObject category)
    {
        string? name = category["name"]?.ToString()?.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new { error = "Category name is required." });
        }

        string description = category["description"]?.ToString()?.Trim() ?? "";
        string newCode = category["code"]?.ToString()?.Trim().ToUpperInvariant() ?? code.ToUpperInvariant();

        bool updated = _db.UpdateItem("itemCategories",
            c => string.Equals(c["code"]?.ToString(), code, StringComparison.OrdinalIgnoreCase),
            existing =>
            {
                existing["code"] = newCode;
                existing["name"] = name;
                existing["description"] = description;
            });

        if (!updated)
        {
            return NotFound(new { error = $"Category '{code}' not found." });
        }

        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Updated Item Category",
            "Category",
            newCode,
            $"Updated category {code} -> {newCode} (Name: \"{name}\", Description: \"{description}\")");

        var item = _db.GetItem("itemCategories",
            c => string.Equals(c["code"]?.ToString(), newCode, StringComparison.OrdinalIgnoreCase));
        return Ok(item);
    }

    [HttpDelete("{code}")]
    public IActionResult Delete(string code)
    {
        bool deleted = _db.DeleteItem("itemCategories", c =>
            string.Equals(c["code"]?.ToString(), code, StringComparison.OrdinalIgnoreCase));
        if (!deleted)
        {
            return NotFound(new { error = $"Category '{code}' not found." });
        }
        return NoContent();
    }
}
