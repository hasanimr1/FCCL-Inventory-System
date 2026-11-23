using FCCL.Inventory.Application.Interfaces;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuditTrailController : ControllerBase
{
    private readonly IAuditTrailService _auditTrailService;

    public AuditTrailController(IAuditTrailService auditTrailService)
    {
        _auditTrailService = auditTrailService;
    }

    [HttpGet]
    public async Task<IActionResult> GetAuditLogs([FromQuery] Guid plantId, [FromQuery] DateTime? from, [FromQuery] DateTime? to)
    {
        var logs = await _auditTrailService.GetAuditLogsAsync(plantId, from, to);
        return Ok(logs);
    }
}
