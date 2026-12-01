using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;
using System.Text.Json.Nodes;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class EmployeesController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUser _currentUser;

    public EmployeesController(IApplicationDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var query = _db.Employees.AsQueryable();

        var totalCount = await query.CountAsync();

        var pageNum = page ?? 1;
        var pSize = pageSize ?? 20;

        var employees = await query
            .Skip((pageNum - 1) * pSize)
            .Take(pSize)
            .ToListAsync();

        return Ok(new {
            TotalCount = totalCount,
            Employees = employees
        });
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(string id)
    {
        Employee? employee = null;
        if (int.TryParse(id, out int intId))
        {
            employee = await _db.Employees.FirstOrDefaultAsync(e => e.Id == intId);
        }

        if (employee == null)
        {
            employee = await _db.Employees.FirstOrDefaultAsync(e => e.EmployeeNumber == id);
        }

        if (employee == null)
        {
            return NotFound(new { error = $"Employee '{id}' not found." });
        }

        return Ok(employee);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] Employee employee)
    {
        if (string.IsNullOrWhiteSpace(employee.Name))
        {
            return BadRequest(new { error = "Employee name is required." });
        }

        _db.Employees.Add(employee);
        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Registered Employee",
            EntityType = "Employee",
            EntityId = employee.Id,
            PlantId = employee.PlantId,
            ChangeSummary = $"Registered employee {employee.Name} ({employee.EmployeeNumber}) in {employee.Department}"
        });
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetById), new { id = employee.Id }, employee);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] Employee updatedEmployee)
    {
        Employee? existingEmployee = null;
        if (int.TryParse(id, out int intId))
        {
            existingEmployee = await _db.Employees.FirstOrDefaultAsync(e => e.Id == intId);
        }

        if (existingEmployee == null)
        {
            existingEmployee = await _db.Employees.FirstOrDefaultAsync(e => e.EmployeeNumber == id);
        }

        if (existingEmployee == null)
        {
            return NotFound(new { error = $"Employee '{id}' not found." });
        }

        // Apply updates
        existingEmployee.Name = updatedEmployee.Name;
        existingEmployee.Department = updatedEmployee.Department;
        existingEmployee.JobTitle = updatedEmployee.JobTitle;
        existingEmployee.ContactDetails = updatedEmployee.ContactDetails;
        existingEmployee.IsActive = updatedEmployee.IsActive;

        await _db.SaveChangesAsync();

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = _currentUser.UserId.ToString(),
            ActorRole = _currentUser.Role,
            Timestamp = DateTime.UtcNow,
            Action = "Updated Employee",
            EntityType = "Employee",
            EntityId = existingEmployee.Id,
            PlantId = existingEmployee.PlantId,
            ChangeSummary = $"Updated employee details for {existingEmployee.Name} (Dept: {existingEmployee.Department})"
        });
        await _db.SaveChangesAsync();

        return Ok(existingEmployee);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        Employee? employee = null;
        if (int.TryParse(id, out int intId))
        {
            employee = await _db.Employees.FirstOrDefaultAsync(e => e.Id == intId);
        }

        if (employee == null)
        {
            employee = await _db.Employees.FirstOrDefaultAsync(e => e.EmployeeNumber == id);
        }

        if (employee == null)
        {
            return NotFound(new { error = $"Employee '{id}' not found." });
        }

        _db.Employees.Remove(employee);
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
