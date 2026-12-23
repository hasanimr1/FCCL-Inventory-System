using FCCL.Inventory.Api.Authorization;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/audit-findings")]
[Authorize]
[RequireEndpointPermission("audit-findings")]
public class AuditFindingsController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUser _currentUser;

    public AuditFindingsController(IApplicationDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? plantId,
        [FromQuery] string? resolutionStatus,
        [FromQuery] string? sessionId,
        [FromQuery] int? page,
        [FromQuery] int? pageSize)
    {
        var query = _db.AuditFindings.AsQueryable();

        if (!string.IsNullOrWhiteSpace(plantId) && !plantId.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            if (Guid.TryParse(plantId, out var pId))
                query = query.Where(f => f.PlantId == pId);
        }

        if (!string.IsNullOrWhiteSpace(resolutionStatus) && !resolutionStatus.Equals("all", StringComparison.OrdinalIgnoreCase))
            query = query.Where(f => f.ResolutionStatus == resolutionStatus);

        if (!string.IsNullOrWhiteSpace(sessionId))
            query = query.Where(f => f.SessionId == sessionId);

        var totalCount = await query.CountAsync();
        int pageNum = Math.Max(1, page ?? 1);
        int pSize = Math.Clamp(pageSize ?? 100, 1, 200);

        var findings = await query
            .OrderByDescending(f => f.ScannedAt)
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        return Ok(new { TotalCount = totalCount, AuditFindings = findings });
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var finding = await _db.AuditFindings.FirstOrDefaultAsync(f => f.Id == id);
        if (finding == null) return NotFound(new { error = $"Audit finding '{id}' not found." });
        return Ok(finding);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] AuditFinding finding)
    {
        if (string.IsNullOrWhiteSpace(finding.AssetTag))
            return BadRequest(new { error = "Asset tag is required." });
        if (string.IsNullOrWhiteSpace(finding.DiscrepancyType))
            return BadRequest(new { error = "Discrepancy type is required." });

        finding.PlantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, finding.PlantId);
        finding.SessionId = string.IsNullOrWhiteSpace(finding.SessionId)
            ? $"AUD-{DateTime.UtcNow:yyyy-MM}"
            : finding.SessionId.Trim();
        finding.ResolutionStatus = string.IsNullOrWhiteSpace(finding.ResolutionStatus)
            ? "Pending Review"
            : finding.ResolutionStatus.Trim();
        finding.ScannedAt = finding.ScannedAt == default ? DateTime.UtcNow : finding.ScannedAt;

        _db.AuditFindings.Add(finding);
        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Logged Audit Discrepancy", "Asset", finding.Id, finding.PlantId,
            $"Logged audit finding for {finding.AssetTag}: {finding.DiscrepancyType}");
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetById), new { id = finding.Id }, finding);
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] AuditFinding updated)
    {
        var existing = await _db.AuditFindings.FirstOrDefaultAsync(f => f.Id == id);
        if (existing == null) return NotFound(new { error = $"Audit finding '{id}' not found." });

        if (!string.IsNullOrWhiteSpace(updated.ResolutionStatus))
            existing.ResolutionStatus = updated.ResolutionStatus.Trim();
        if (!string.IsNullOrWhiteSpace(updated.ScannedLocation))
            existing.ScannedLocation = updated.ScannedLocation.Trim();
        if (!string.IsNullOrWhiteSpace(updated.ScannedStatus))
            existing.ScannedStatus = updated.ScannedStatus.Trim();
        if (updated.Notes != null)
            existing.Notes = updated.Notes;

        // If approved & corrected, synchronize the master asset location/status when present
        if (string.Equals(existing.ResolutionStatus, "Verified & Corrected", StringComparison.OrdinalIgnoreCase))
        {
            var asset = await _db.Assets.FirstOrDefaultAsync(a => a.AssetTag == existing.AssetTag);
            if (asset != null)
            {
                if (!string.IsNullOrWhiteSpace(existing.ScannedLocation))
                    asset.Location = existing.ScannedLocation;

                if (Enum.TryParse<AssetStatus>(MapFrontendStatusToEnum(existing.ScannedStatus), out var parsedStatus))
                    asset.Status = parsedStatus;
            }
        }

        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Updated Audit Finding", "Asset", existing.Id, existing.PlantId,
            $"Audit finding #{existing.Id} for {existing.AssetTag} updated to '{existing.ResolutionStatus}'");
        await _db.SaveChangesAsync();

        return Ok(existing);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var finding = await _db.AuditFindings.FirstOrDefaultAsync(f => f.Id == id);
        if (finding == null) return NotFound(new { error = $"Audit finding '{id}' not found." });

        _db.AuditFindings.Remove(finding);
        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Deleted Audit Finding", "Asset", finding.Id, finding.PlantId,
            $"Deleted audit finding #{finding.Id} for {finding.AssetTag}");
        await _db.SaveChangesAsync();

        return NoContent();
    }

    private static string MapFrontendStatusToEnum(string status) => status switch
    {
        "In Use" => "InUse",
        "Spare" => "InStock",
        "In Repair" => "UnderRepair",
        "Decommissioned" => "Disposed",
        "Scrapped" => "Disposed",
        _ => status
    };
}
