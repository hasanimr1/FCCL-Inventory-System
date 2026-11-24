using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class DbController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public DbController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet]
    public IActionResult GetFullDatabase()
    {
        return Ok(_db.GetFullDatabase());
    }

    [HttpGet("{collectionName}")]
    public IActionResult GetCollection(string collectionName)
    {
        var col = _db.GetCollection(collectionName);
        return Ok(col);
    }
}
