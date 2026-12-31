using FCCL.Inventory.Api.Authorization;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[RequireEndpointPermission("racks")]
public class RacksController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUser _currentUser;

    public RacksController(IApplicationDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> GetAll([FromQuery] string? plantId, [FromQuery] int? page, [FromQuery] int? pageSize, CancellationToken ct = default)
    {
        var query = _db.Racks.AsQueryable();

        if (!string.IsNullOrWhiteSpace(plantId) && !plantId.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            if (Guid.TryParse(plantId, out var pId))
            {
                query = query.Where(r => r.PlantId == pId);
            }
        }

        var totalCount = await query.CountAsync(ct);
        int pageNum = Math.Max(1, page ?? 1);
        int pSize = Math.Clamp(pageSize ?? 50, 1, 200);

        var racks = await query
            .OrderBy(r => r.Name)
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync(ct);

        return Ok(new { TotalCount = totalCount, Racks = racks });
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(string id)
    {
        var rack = await FindRackAsync(id);
        if (rack == null) return NotFound(new { error = $"Rack '{id}' not found." });
        return Ok(rack);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] Rack rack)
    {
        if (string.IsNullOrWhiteSpace(rack.Name))
            return BadRequest(new { error = "Rack name is required." });
        if (rack.UHeight <= 0 || rack.UHeight > 60)
            return BadRequest(new { error = "Rack U-height must be between 1 and 60." });
        if (rack.MaxPowerWatts <= 0)
            return BadRequest(new { error = "Max power (Watts) must be positive." });
        if (rack.MaxWeightKg <= 0)
            return BadRequest(new { error = "Max weight (kg) must be positive." });

        rack.Code = string.IsNullOrWhiteSpace(rack.Code)
            ? $"RCK-{Random.Shared.Next(100, 999)}"
            : rack.Code.Trim();

        if (await _db.Racks.IgnoreQueryFilters().AnyAsync(r => r.Code == rack.Code))
            return Conflict(new { error = $"A rack with code '{rack.Code}' already exists." });

        rack.Name = rack.Name.Trim();
        rack.LocationRoom = rack.LocationRoom?.Trim() ?? string.Empty;
        rack.Direction = rack.Direction == "top-down" ? "top-down" : "bottom-up";
        rack.PlantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, rack.PlantId);

        _db.Racks.Add(rack);
        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Created Rack", "Rack", rack.Id, rack.PlantId,
            $"Created rack {rack.Name} ({rack.Code}, {rack.UHeight}U)");
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetById), new { id = rack.Id }, rack);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] Rack updatedRack)
    {
        var existing = await FindRackAsync(id);
        if (existing == null) return NotFound(new { error = $"Rack '{id}' not found." });

        if (!string.IsNullOrWhiteSpace(updatedRack.Name))
            existing.Name = updatedRack.Name.Trim();
        if (!string.IsNullOrWhiteSpace(updatedRack.Code) && updatedRack.Code.Trim() != existing.Code)
        {
            var newCode = updatedRack.Code.Trim();
            if (await _db.Racks.IgnoreQueryFilters().AnyAsync(r => r.Code == newCode && r.Id != existing.Id))
                return Conflict(new { error = $"Rack code '{newCode}' is already in use." });
            existing.Code = newCode;
        }
        if (updatedRack.LocationRoom != null)
            existing.LocationRoom = updatedRack.LocationRoom.Trim();
        if (updatedRack.UHeight > 0 && updatedRack.UHeight <= 60)
            existing.UHeight = updatedRack.UHeight;
        if (updatedRack.MaxPowerWatts > 0)
            existing.MaxPowerWatts = updatedRack.MaxPowerWatts;
        if (updatedRack.MaxWeightKg > 0)
            existing.MaxWeightKg = updatedRack.MaxWeightKg;
        if (updatedRack.Direction == "bottom-up" || updatedRack.Direction == "top-down")
            existing.Direction = updatedRack.Direction;

        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Updated Rack", "Rack", existing.Id, existing.PlantId,
            $"Updated rack {existing.Name} ({existing.Code})");
        await _db.SaveChangesAsync();

        return Ok(existing);
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(string id)
    {
        var rack = await FindRackAsync(id);
        if (rack == null) return NotFound(new { error = $"Rack '{id}' not found." });

        bool hasMountedAssets = await _db.Assets
            .IgnoreQueryFilters()
            .AnyAsync(a => a.RackId == rack.Id);
        if (hasMountedAssets)
        {
            return Conflict(new
            {
                error = $"Cannot delete rack '{rack.Name}' ({rack.Code}) because assets are currently mounted in it. Unmount or reassign those assets first."
            });
        }

        _db.Racks.Remove(rack);
        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Deleted Rack", "Rack", rack.Id, rack.PlantId,
            $"Deleted rack {rack.Name} ({rack.Code})");
        await _db.SaveChangesAsync();

        return NoContent();
    }

    private async Task<Rack?> FindRackAsync(string id)
    {
        if (int.TryParse(id, out int intId))
        {
            var byId = await _db.Racks.FirstOrDefaultAsync(r => r.Id == intId);
            if (byId != null) return byId;
        }
        return await _db.Racks.FirstOrDefaultAsync(r => r.Code == id);
    }
}
