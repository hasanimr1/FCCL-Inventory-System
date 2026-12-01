using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class DbController : ControllerBase
{
    // JsonDatabaseService and legacy file-based access removed.
    // The database is now fully managed by Entity Framework Core.

    [HttpGet]
    public IActionResult GetFullDatabase()
    {
        return Ok(new { message = "Database is managed by Entity Framework Core. Direct JSON access is disabled." });
    }

    [HttpGet("{collectionName}")]
    public IActionResult GetCollection(string collectionName)
    {
        return Ok(new { message = $"Access to '{collectionName}' via JSON service is disabled." });
    }
}
