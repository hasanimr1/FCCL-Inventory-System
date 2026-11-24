using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class CategoriesController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public CategoriesController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet]
    public IActionResult GetAll()
    {
        var categories = _db.GetCollection("itemCategories");
        return Ok(categories);
    }

    [HttpPost]
    public IActionResult Create([FromBody] JsonObject category)
    {
        string? code = category["code"]?.ToString();
        var categories = _db.GetCollection("itemCategories");

        // Helper to extract 3 letters after CAT-
        static string Extract3Letters(string? c)
        {
            if (string.IsNullOrWhiteSpace(c)) return "";
            string clean = c.Replace("CAT-", "", StringComparison.OrdinalIgnoreCase).Replace("-", "");
            return clean.Length >= 3 ? clean.Substring(0, 3).ToUpperInvariant() : clean.ToUpperInvariant();
        }

        var existing3LetterCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var node in categories)
        {
            if (node is JsonObject catObj)
            {
                string cCode = catObj["code"]?.ToString() ?? "";
                string three = Extract3Letters(cCode);
                if (!string.IsNullOrEmpty(three)) existing3LetterCodes.Add(three);
            }
        }

        string rawName = category["name"]?.ToString() ?? "General Equipment";
        string cleanLetters = new string(rawName.Where(char.IsLetter).ToArray()).ToUpperInvariant();
        if (cleanLetters.Length < 3) cleanLetters = cleanLetters.PadRight(3, 'X');

        if (string.IsNullOrWhiteSpace(code) || existing3LetterCodes.Contains(Extract3Letters(code)))
        {
            // Determine unique 3-letter candidate
            string chosen3 = "";
            for (int i = 0; i <= cleanLetters.Length - 3; i++)
            {
                string candidate = cleanLetters.Substring(i, 3);
                if (!existing3LetterCodes.Contains(candidate))
                {
                    chosen3 = candidate;
                    break;
                }
            }

            if (string.IsNullOrEmpty(chosen3))
            {
                string prefix2 = cleanLetters.Substring(0, 2);
                const string alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
                foreach (char ch in alpha)
                {
                    string candidate = $"{prefix2}{ch}";
                    if (!existing3LetterCodes.Contains(candidate))
                    {
                        chosen3 = candidate;
                        break;
                    }
                }
            }

            if (string.IsNullOrEmpty(chosen3))
            {
                chosen3 = $"C{new Random().Next(10, 99)}";
            }

            code = $"CAT-{chosen3}";
            category["code"] = code;
        }

        // Upsert if exact code already exists
        bool exists = _db.UpdateItem("itemCategories",
            c => string.Equals(c["code"]?.ToString(), code, StringComparison.OrdinalIgnoreCase),
            c =>
            {
                c["name"] = category["name"]?.ToString() ?? c["name"]?.ToString();
                c["description"] = category["description"]?.ToString() ?? c["description"]?.ToString();
            });

        if (!exists)
        {
            var newCategory = new JsonObject
            {
                ["code"] = code,
                ["name"] = category["name"]?.ToString() ?? "",
                ["description"] = category["description"]?.ToString() ?? ""
            };
            var added = _db.AddItem("itemCategories", newCategory);
            return StatusCode(StatusCodes.Status201Created, added);
        }

        var updated = _db.GetItem("itemCategories", c => string.Equals(c["code"]?.ToString(), code, StringComparison.OrdinalIgnoreCase));
        return Ok(updated);
    }
}
