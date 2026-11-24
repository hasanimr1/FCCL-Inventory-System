using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class VendorsController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public VendorsController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet]
    public IActionResult GetAll()
    {
        var vendors = _db.GetCollection("vendors");
        return Ok(vendors);
    }

    [HttpGet("{id}")]
    public IActionResult GetById(string id)
    {
        var vendor = _db.GetItem("vendors", v =>
            string.Equals(v["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(v["code"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (vendor == null)
        {
            return NotFound(new { error = $"Vendor with id '{id}' not found." });
        }

        return Ok(vendor);
    }

    [HttpPost]
    public IActionResult Create([FromBody] JsonObject vendor)
    {
        if (vendor["id"] == null || string.IsNullOrWhiteSpace(vendor["id"]?.ToString()))
        {
            vendor["id"] = $"ven-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        }

        var added = _db.AddItem("vendors", vendor);
        return StatusCode(StatusCodes.Status201Created, added);
    }
}
