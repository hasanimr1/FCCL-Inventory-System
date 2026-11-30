using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class EmployeesController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public EmployeesController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet]
    public IActionResult GetAll([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var employees = _db.GetCollection("employees");
        return Ok(JsonDatabaseService.Paginate(employees, page, pageSize));
    }

    [HttpGet("{id}")]
    public IActionResult GetById(string id)
    {
        var employee = _db.GetItem("employees", e =>
            string.Equals(e["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(e["employeeNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (employee == null)
        {
            return NotFound(new { error = $"Employee '{id}' not found." });
        }

        return Ok(employee);
    }

    [HttpPost]
    public IActionResult Create([FromBody] JsonObject employee)
    {
        string? name = employee["name"]?.ToString()?.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new { error = "Employee name is required." });
        }

        if (employee["id"] == null || string.IsNullOrWhiteSpace(employee["id"]?.ToString()))
        {
            employee["id"] = _db.GenerateUniqueId("emp");
        }

        if (employee["assignedAssetTags"] == null)
        {
            employee["assignedAssetTags"] = new JsonArray();
        }

        var added = _db.AddItem("employees", employee);
        string empNum = added["employeeNumber"]?.ToString() ?? added["id"]?.ToString() ?? "";
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Registered Employee",
            "Employee",
            empNum,
            $"Registered employee {name} ({empNum}) in {added["department"]?.ToString() ?? "N/A"}");
        return StatusCode(StatusCodes.Status201Created, added);
    }

    [HttpPut("{id}")]
    public IActionResult Update(string id, [FromBody] JsonObject updatedFields)
    {
        bool success = _db.UpdateItem("employees",
            e => string.Equals(e["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(e["employeeNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
            existing =>
            {
                foreach (var kvp in updatedFields)
                {
                    if (kvp.Key.Equals("id", StringComparison.OrdinalIgnoreCase)) continue;
                    existing[kvp.Key] = kvp.Value != null ? JsonNode.Parse(kvp.Value.ToJsonString()) : null;
                }
            });

        if (!success)
        {
            return NotFound(new { error = $"Employee '{id}' not found." });
        }

        var employee = _db.GetItem("employees", e =>
            string.Equals(e["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(e["employeeNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        string empNum = employee?["employeeNumber"]?.ToString() ?? id;
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Updated Employee",
            "Employee",
            empNum,
            $"Updated employee details for {employee?["name"]?.ToString() ?? empNum} (Dept: {employee?["department"]?.ToString() ?? "N/A"})");

        return Ok(employee);
    }

    [HttpGet("/api/departments")]
    public IActionResult GetDepartments()
    {
        var saved = _db.GetCollection("departments");
        var employees = _db.GetCollection("employees");
        var deptSet = new HashSet<string>(new[]
        {
            "IT Infrastructure",
            "IT Operations",
            "Plant Operations",
            "Electrical & Instrumentation",
            "Mechanical Maintenance",
            "Procurement & Supply Chain",
            "Finance & Audit",
            "Human Resources",
        }, StringComparer.OrdinalIgnoreCase);

        foreach (var node in saved)
        {
            string? dName = node?["name"]?.ToString()?.Trim();
            if (!string.IsNullOrWhiteSpace(dName)) deptSet.Add(dName);
        }

        foreach (var emp in employees)
        {
            string? dName = emp?["department"]?.ToString()?.Trim();
            if (!string.IsNullOrWhiteSpace(dName)) deptSet.Add(dName);
        }

        var result = new JsonArray();
        foreach (var d in deptSet.OrderBy(x => x))
        {
            result.Add(d);
        }
        return Ok(result);
    }

    [HttpPost("/api/departments")]
    public IActionResult CreateDepartment([FromBody] JsonObject req)
    {
        string? name = req["name"]?.ToString()?.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new { error = "Department name is required." });
        }

        var existing = _db.GetItem("departments", d =>
            string.Equals(d["name"]?.ToString(), name, StringComparison.OrdinalIgnoreCase));
        if (existing == null)
        {
            var deptObj = new JsonObject
            {
                ["id"] = _db.GenerateUniqueId("dept"),
                ["name"] = name,
                ["createdAt"] = DateTime.UtcNow.ToString("o")
            };
            _db.AddItem("departments", deptObj);
        }

        return Ok(new { name });
    }

    [HttpDelete("{id}")]
    public IActionResult Delete(string id)
    {
        bool deleted = _db.DeleteItem("employees", e =>
            string.Equals(e["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(e["employeeNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (!deleted)
        {
            return NotFound(new { error = $"Employee '{id}' not found." });
        }

        return NoContent();
    }
}
