using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class PlantsController : ControllerBase
{
    private readonly IApplicationDbContext _db;

    public PlantsController(IApplicationDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var dbPlants = await _db.Plants
            .Where(p => p.IsActive)
            .OrderBy(p => p.Code)
            .ToListAsync();

        var result = dbPlants.Select(p =>
        {
            var slug = PlantCatalog.GetSlug(p);
            return new
            {
                id = p.Id,
                slug,
                name = p.Name,
                code = p.Code,
                city = p.Location,
                siteDescription = string.IsNullOrWhiteSpace(p.Description) ? p.Name : p.Description,
                status = p.IsActive ? "Operational" : "Maintenance"
            };
        }).ToList();

        return Ok(result);
    }
}
