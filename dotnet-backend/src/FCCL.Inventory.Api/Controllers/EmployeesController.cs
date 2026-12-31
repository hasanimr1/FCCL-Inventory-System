using FCCL.Inventory.Api.Authorization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;
using FCCL.Inventory.Infrastructure.Services;
using System.Text.Json.Nodes;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[RequireEndpointPermission("employees")]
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

    [HttpGet("departments")]
    public async Task<IActionResult> GetDepartments()
    {
        var defaults = new[]
        {
            "IT Infrastructure",
            "IT Operations",
            "Plant Operations",
            "Electrical & Instrumentation",
            "Mechanical Maintenance",
            "Procurement & Supply Chain",
            "Finance & Audit",
            "Human Resources"
        };

        var dbDepts = await _db.Employees
            .Select(e => e.Department)
            .Where(d => !string.IsNullOrWhiteSpace(d))
            .Distinct()
            .ToListAsync();

        var merged = defaults
            .Concat(dbDepts)
            .Select(d => d.Trim())
            .Where(d => !string.IsNullOrEmpty(d))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(d => d)
            .ToList();

        return Ok(merged);
    }

    private async Task<string?> ValidateEmployeeAsync(Employee employee, int? excludeId = null)
    {
        if (string.IsNullOrWhiteSpace(employee.Name))
            return "Employee name is required.";
        if (string.IsNullOrWhiteSpace(employee.EmployeeNumber))
            return "Employee number is required.";
        if (string.IsNullOrWhiteSpace(employee.Department))
            return "Department is required.";
        if (string.IsNullOrWhiteSpace(employee.JobTitle))
            return "Job title / designation is required.";

        var empNo = employee.EmployeeNumber.Trim();
        if (await _db.Employees.IgnoreQueryFilters().AnyAsync(e => e.EmployeeNumber == empNo && (!excludeId.HasValue || e.Id != excludeId.Value)))
            return "Employee number must be unique.";

        if (!string.IsNullOrWhiteSpace(employee.ContactDetails))
        {
            var raw = employee.ContactDetails.Trim();
            if (raw.StartsWith("{"))
            {
                try
                {
                    var node = JsonNode.Parse(raw);
                    var email = node?["email"]?.ToString()?.Trim();
                    var phone = node?["phone"]?.ToString()?.Trim();
                    if (!string.IsNullOrWhiteSpace(email) && !System.Net.Mail.MailAddress.TryCreate(email, out _))
                        return "Invalid email format.";
                    if (!string.IsNullOrWhiteSpace(phone) && !IsValidPhone(phone))
                        return "Please enter a valid phone number (7–15 digits).";
                }
                catch
                {
                    return "Invalid contact details JSON format.";
                }
            }
            else if (raw.Contains('@'))
            {
                if (!System.Net.Mail.MailAddress.TryCreate(raw, out _))
                    return "Invalid email format.";
            }
            else if (!IsValidPhone(raw))
            {
                return "Contact details must be a valid email address or 7–15 digit phone number.";
            }
        }

        return null;
    }

    private static bool IsValidPhone(string phone)
    {
        var digits = new string(phone.Where(char.IsDigit).ToArray());
        var validChars = phone.All(c => char.IsDigit(c) || c == '+' || c == '-' || c == ' ' || c == '(' || c == ')');
        return validChars && digits.Length >= 7 && digits.Length <= 15;
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] Employee employee)
    {
        if (string.IsNullOrWhiteSpace(employee.EmployeeNumber))
        {
            employee.EmployeeNumber = $"EMP-{DateTime.UtcNow.Year}-{Random.Shared.Next(1000, 9999)}";
        }
        employee.EmployeeNumber = employee.EmployeeNumber.Trim();
        employee.Name = employee.Name?.Trim() ?? string.Empty;
        employee.Department = employee.Department?.Trim() ?? string.Empty;
        employee.JobTitle = employee.JobTitle?.Trim() ?? string.Empty;
        employee.Role = string.IsNullOrWhiteSpace(employee.Role) ? "Employee" : employee.Role.Trim();

        var error = await ValidateEmployeeAsync(employee);
        if (error != null)
        {
            return BadRequest(new { error });
        }

        employee.PlantId = await ControllerHelpers.ResolvePlantIdAsync(_db, _currentUser, employee.PlantId);

        _db.Employees.Add(employee);
        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Registered Employee", "Employee", employee.Id, employee.PlantId,
            $"Registered employee {employee.Name} ({employee.EmployeeNumber}) in {employee.Department}");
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

        var candidate = new Employee
        {
            Id = existingEmployee.Id,
            EmployeeNumber = updatedEmployee.EmployeeNumber?.Trim() ?? string.Empty,
            Name = updatedEmployee.Name?.Trim() ?? string.Empty,
            Department = updatedEmployee.Department?.Trim() ?? string.Empty,
            JobTitle = updatedEmployee.JobTitle?.Trim() ?? string.Empty,
            ContactDetails = updatedEmployee.ContactDetails ?? existingEmployee.ContactDetails,
            IsActive = updatedEmployee.IsActive
        };

        var error = await ValidateEmployeeAsync(candidate, existingEmployee.Id);
        if (error != null)
        {
            return BadRequest(new { error });
        }

        existingEmployee.EmployeeNumber = candidate.EmployeeNumber;
        existingEmployee.Name = candidate.Name;
        existingEmployee.Department = candidate.Department;
        existingEmployee.JobTitle = candidate.JobTitle;
        if (!string.IsNullOrWhiteSpace(updatedEmployee.Role))
            existingEmployee.Role = updatedEmployee.Role.Trim();
        existingEmployee.ContactDetails = candidate.ContactDetails;
        existingEmployee.IsActive = candidate.IsActive;

        await _db.SaveChangesAsync();

        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Updated Employee", "Employee", existingEmployee.Id, existingEmployee.PlantId,
            $"Updated employee details for {existingEmployee.Name} (Dept: {existingEmployee.Department})");
        await _db.SaveChangesAsync();

        return Ok(existingEmployee);
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "Admin")]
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

        bool hasAssignedAssets = await _db.Assets
            .IgnoreQueryFilters()
            .AnyAsync(a => a.AssignedEmployeeId == employee.Id);
        if (hasAssignedAssets)
        {
            return Conflict(new
            {
                error = $"Cannot delete employee '{employee.Name}' ({employee.EmployeeNumber}) while assets are assigned to them."
            });
        }

        var empId = employee.Id;
        var empName = employee.Name;
        var empNum = employee.EmployeeNumber;
        var plantId = employee.PlantId;
        _db.Employees.Remove(employee);
        ControllerHelpers.QueueAuditLog(
            _db, _currentUser,
            "Deleted Employee", "Employee", empId, plantId,
            $"Deleted employee {empName} ({empNum})");
        await _db.SaveChangesAsync();

        return NoContent();
    }
}
