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
    public IActionResult GetAll()
    {
        var employees = _db.GetCollection("employees");
        return Ok(employees);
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
        if (employee["id"] == null || string.IsNullOrWhiteSpace(employee["id"]?.ToString()))
        {
            employee["id"] = $"emp-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        }

        if (employee["assignedAssetTags"] == null)
        {
            employee["assignedAssetTags"] = new JsonArray();
        }

        var added = _db.AddItem("employees", employee);
        return StatusCode(StatusCodes.Status201Created, added);
    }
}
