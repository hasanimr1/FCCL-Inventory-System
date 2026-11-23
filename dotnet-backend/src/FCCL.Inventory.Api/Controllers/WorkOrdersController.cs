using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class WorkOrdersController : ControllerBase
{
    private readonly FCCLDbContext _context;

    public WorkOrdersController(FCCLDbContext context)
    {
        _context = context;
    }

    [HttpGet]
    public async Task<ActionResult<IEnumerable<WorkOrder>>> GetWorkOrders([FromQuery] string? plantId)
    {
        var query = _context.WorkOrders.AsQueryable();

        if (!string.IsNullOrWhiteSpace(plantId) && Guid.TryParse(plantId, out var pId))
        {
            query = query.Where(w => w.PlantId == pId);
        }

        return await query.ToListAsync();
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<WorkOrder>> GetWorkOrder(int id)
    {
        var order = await _context.WorkOrders.FindAsync(id);
        if (order == null)
        {
            return NotFound(new { error = $"WorkOrder with id {id} not found" });
        }
        return order;
    }

    [HttpPost]
    public async Task<ActionResult<WorkOrder>> CreateWorkOrder([FromBody] WorkOrder workOrder)
    {
        _context.WorkOrders.Add(workOrder);
        await _context.SaveChangesAsync();
        return CreatedAtAction(nameof(GetWorkOrder), new { id = workOrder.Id }, workOrder);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateWorkOrder(int id, [FromBody] WorkOrder workOrder)
    {
        if (id != workOrder.Id)
        {
            return BadRequest(new { error = "ID mismatch" });
        }

        var existing = await _context.WorkOrders.FindAsync(id);
        if (existing == null)
        {
            return NotFound(new { error = $"WorkOrder with id {id} not found" });
        }

        _context.Entry(existing).CurrentValues.SetValues(workOrder);
        await _context.SaveChangesAsync();
        return Ok(existing);
    }
}
