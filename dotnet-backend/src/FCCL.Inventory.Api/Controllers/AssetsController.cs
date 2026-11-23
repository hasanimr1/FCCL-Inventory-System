using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AssetsController : ControllerBase
{
    private readonly FCCLDbContext _context;

    public AssetsController(FCCLDbContext context)
    {
        _context = context;
    }

    [HttpGet]
    public async Task<ActionResult<IEnumerable<Asset>>> GetAssets([FromQuery] string? plantId, [FromQuery] string? search)
    {
        var query = _context.Assets.AsQueryable();

        if (!string.IsNullOrWhiteSpace(plantId) && Guid.TryParse(plantId, out var pId))
        {
            query = query.Where(a => a.PlantId == pId);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            query = query.Where(a => a.AssetTag.Contains(search) || a.Model.Contains(search) || a.SerialNumber.Contains(search));
        }

        return await query.ToListAsync();
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<Asset>> GetAsset(int id)
    {
        var asset = await _context.Assets.FindAsync(id);
        if (asset == null)
        {
            return NotFound(new { error = $"Asset with id {id} not found" });
        }
        return asset;
    }

    [HttpPost]
    public async Task<ActionResult<Asset>> CreateAsset([FromBody] Asset asset)
    {
        _context.Assets.Add(asset);
        await _context.SaveChangesAsync();
        return CreatedAtAction(nameof(GetAsset), new { id = asset.Id }, asset);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateAsset(int id, [FromBody] Asset asset)
    {
        if (id != asset.Id)
        {
            return BadRequest(new { error = "ID mismatch" });
        }

        var existing = await _context.Assets.FindAsync(id);
        if (existing == null)
        {
            return NotFound(new { error = $"Asset with id {id} not found" });
        }

        _context.Entry(existing).CurrentValues.SetValues(asset);
        await _context.SaveChangesAsync();
        return Ok(existing);
    }
}
