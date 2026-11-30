using System.IO.Compression;
using System.Text.Json.Nodes;
using System.Xml.Linq;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AssetsController : ControllerBase
{
    private readonly JsonDatabaseService _db;
    private readonly INotificationService _notifications;

    public AssetsController(JsonDatabaseService db, INotificationService notifications)
    {
        _db = db;
        _notifications = notifications;
    }

    [HttpGet]
    public IActionResult GetAssets([FromQuery] string? plantId, [FromQuery] string? search, [FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var assets = _db.GetCollection("assets");
        var result = new JsonArray();

        foreach (var node in assets)
        {
            if (node is not JsonObject asset) continue;

            if (!string.IsNullOrWhiteSpace(plantId) && !plantId.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                var pId = asset["plantId"]?.ToString();
                if (!string.Equals(pId, plantId, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                string tag = asset["assetTag"]?.ToString() ?? "";
                string model = asset["model"]?.ToString() ?? "";
                string serial = asset["serialNumber"]?.ToString() ?? "";
                string assigned = asset["assignedTo"]?.ToString() ?? "";

                if (!tag.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !model.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !serial.Contains(search, StringComparison.OrdinalIgnoreCase) &&
                    !assigned.Contains(search, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
            }

            result.Add(JsonNode.Parse(asset.ToJsonString()));
        }

        return Ok(JsonDatabaseService.Paginate(result, page, pageSize));
    }

    [HttpGet("{id}")]
    public IActionResult GetAsset(string id)
    {
        var asset = _db.GetItem("assets", a =>
            string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (asset == null)
        {
            return NotFound(new { error = $"Asset with id or tag '{id}' not found." });
        }

        return Ok(asset);
    }

    [HttpPost]
    public IActionResult CreateAsset([FromBody] JsonObject asset)
    {
        string? model = asset["model"]?.ToString()?.Trim();
        if (string.IsNullOrWhiteSpace(model))
        {
            return BadRequest(new { error = "Asset model is required." });
        }

        if (asset["costPKR"] != null)
        {
            if (!JsonDatabaseService.TryGetDecimal(asset["costPKR"], out decimal cost) || cost < 0)
            {
                return BadRequest(new { error = "costPKR must be a non-negative number." });
            }
        }

        if (asset["id"] == null || string.IsNullOrWhiteSpace(asset["id"]?.ToString()))
        {
            asset["id"] = _db.GenerateUniqueId("ast");
        }

        if (asset["assetTag"] == null || string.IsNullOrWhiteSpace(asset["assetTag"]?.ToString()))
        {
            asset["assetTag"] = $"AST-{DateTime.UtcNow.Year}-{new Random().Next(1000, 9999)}";
        }

        if (asset["liveStatus"] == null)
        {
            asset["liveStatus"] = "Online";
        }

        var added = _db.AddItem("assets", asset);
        string tag = added["assetTag"]?.ToString() ?? added["id"]?.ToString() ?? "";
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Registered Asset",
            "Asset",
            tag,
            $"Registered device {tag} ({model}, SN: {added["serialNumber"]?.ToString() ?? "N/A"})");
        return CreatedAtAction(nameof(GetAsset), new { id = added["id"]?.ToString() }, added);
    }

    [HttpPut("{id}")]
    public IActionResult UpdateAsset(string id, [FromBody] JsonObject updatedFields)
    {
        bool success = _db.UpdateItem("assets",
            a => string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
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
            return NotFound(new { error = $"Asset with id '{id}' not found." });
        }

        var asset = _db.GetItem("assets", a =>
            string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        string tag = asset?["assetTag"]?.ToString() ?? id;
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Updated Asset",
            "Asset",
            tag,
            $"Updated asset {tag} ({asset?["model"]?.ToString() ?? ""})");

        return Ok(asset);
    }

    [HttpDelete("{id}")]
    public IActionResult DeleteAsset(string id)
    {
        bool deleted = _db.DeleteItem("assets", a =>
            string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (!deleted)
        {
            return NotFound(new { error = $"Asset with id or tag '{id}' not found." });
        }

        return NoContent();
    }

    [HttpPost("{id}/issue")]
    public IActionResult IssueDevice(string id, [FromBody] JsonObject request)
    {
        string? employeeId = request["employeeId"]?.ToString()?.Trim();
        string? employeeName = request["employeeName"]?.ToString()?.Trim();
        string? department = request["department"]?.ToString()?.Trim();
        string? notes = request["notes"]?.ToString();
        string? issuedBy = request["issuedBy"]?.ToString() ?? "System Admin";

        // Find employee
        JsonObject? targetEmp = null;
        if (!string.IsNullOrWhiteSpace(employeeId))
        {
            targetEmp = _db.GetItem("employees", e =>
                string.Equals(e["id"]?.ToString(), employeeId, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(e["employeeNumber"]?.ToString(), employeeId, StringComparison.OrdinalIgnoreCase));

            if (targetEmp == null && string.IsNullOrWhiteSpace(employeeName))
            {
                return BadRequest(new { error = $"Employee '{employeeId}' does not exist in employee registry." });
            }
        }

        string empDisplayName = targetEmp?["name"]?.ToString() ?? employeeName ?? "Designated Employee";
        string empDept = targetEmp?["department"]?.ToString() ?? department ?? "Operations";
        string empIdVal = targetEmp?["id"]?.ToString() ?? (!string.IsNullOrWhiteSpace(employeeId) ? employeeId : "emp-unknown");

        string assignedAssetTag = "";

        // Update Asset
        bool assetUpdated = _db.UpdateItem("assets",
            a => string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
            asset =>
            {
                assignedAssetTag = asset["assetTag"]?.ToString() ?? id;
                asset["assignedEmployeeId"] = empIdVal;
                asset["assignedTo"] = empDisplayName;
                asset["department"] = empDept;
                asset["status"] = "In Use";
                asset["custodyStatus"] = "Assigned";
                asset["lastIssuedAt"] = DateTime.UtcNow.ToString("o");
                asset["issuedBy"] = issuedBy;
                if (!string.IsNullOrWhiteSpace(notes))
                {
                    asset["issuanceNotes"] = notes;
                }
            });

        if (!assetUpdated)
        {
            return NotFound(new { error = $"Asset '{id}' not found." });
        }

        // Update Employee's assignedAssetTags if employee exists
        if (targetEmp != null)
        {
            _db.UpdateItem("employees",
                e => string.Equals(e["id"]?.ToString(), targetEmp["id"]?.ToString(), StringComparison.OrdinalIgnoreCase),
                emp =>
                {
                    if (emp["assignedAssetTags"] is not JsonArray tags)
                    {
                        tags = new JsonArray();
                        emp["assignedAssetTags"] = tags;
                    }

                    bool alreadyHas = tags.Any(t => string.Equals(t?.ToString(), assignedAssetTag, StringComparison.OrdinalIgnoreCase));
                    if (!alreadyHas && !string.IsNullOrWhiteSpace(assignedAssetTag))
                    {
                        tags.Add(assignedAssetTag);
                    }
                });
        }

        // Add Audit Log
        var log = new JsonObject
        {
            ["id"] = _db.GenerateUniqueId("log"),
            ["timestampUtc"] = DateTime.UtcNow.ToString("o"),
            ["actor"] = issuedBy,
            ["actorRole"] = "Administrator",
            ["action"] = "Device Issued",
            ["entityType"] = "Asset",
            ["entityId"] = assignedAssetTag,
            ["changesSummary"] = $"Device {assignedAssetTag} issued to {empDisplayName} ({empDept}). Notes: {notes ?? "N/A"}"
        };
        _db.AddItem("auditLogs", log);

        var updatedAsset = _db.GetItem("assets", a =>
            string.Equals(a["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(a["assetTag"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        return Ok(new
        {
            success = true,
            message = $"Device {assignedAssetTag} successfully issued to {empDisplayName}.",
            asset = updatedAsset
        });
    }

    [HttpPost("import")]
    [RequestSizeLimit(10 * 1024 * 1024)] // 10 MB max
    public async Task<IActionResult> BulkImport([FromForm] IFormFile? file)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { error = "Please upload a non-empty .csv or .xlsx file." });
        }

        string ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext == ".xls")
        {
            return BadRequest(new { error = "Legacy binary .xls files are not supported. Please save as .xlsx or .csv." });
        }
        if (ext != ".csv" && ext != ".xlsx")
        {
            return BadRequest(new { error = $"Unsupported file type '{ext}'. Allowed formats: .csv, .xlsx." });
        }

        List<Dictionary<string, string>> rows;
        try
        {
            using var stream = file.OpenReadStream();
            rows = ext == ".csv" ? await ParseCsvAsync(stream) : ParseXlsx(stream);
        }
        catch (Exception ex)
        {
            return BadRequest(new { error = $"Failed to parse {ext} file: {ex.Message}" });
        }

        if (rows.Count == 0)
        {
            return BadRequest(new { error = "The uploaded file contains no data rows." });
        }

        if (rows.Count > 5000)
        {
            return BadRequest(new { error = $"Batch exceeds maximum limit of 5,000 rows per upload ({rows.Count} rows found)." });
        }

        var existingAssets = _db.GetCollection("assets");
        var existingSerials = new HashSet<string>(
            existingAssets
                .OfType<JsonObject>()
                .Select(a => a["serialNumber"]?.ToString()?.Trim() ?? "")
                .Where(s => !string.IsNullOrEmpty(s)),
            StringComparer.OrdinalIgnoreCase);

        var rowErrors = new List<object>();
        var validAssets = new List<JsonObject>();
        var batchSerials = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        for (int i = 0; i < rows.Count; i++)
        {
            int rowNum = i + 2; // 1-based header + 1
            var r = rows[i];
            string GetVal(params string[] keys)
            {
                foreach (var k in keys)
                {
                    var match = r.FirstOrDefault(kv => kv.Key.Equals(k, StringComparison.OrdinalIgnoreCase));
                    if (!string.IsNullOrWhiteSpace(match.Value)) return match.Value.Trim();
                }
                return "";
            }

            string serial = GetVal("SerialNumber", "Serial Number", "serial", "SN");
            string model = GetVal("Model", "DeviceName", "Device Name", "Name");
            string category = GetVal("Category", "ItemCategory", "Item Category");
            string plantId = GetVal("PlantId", "Plant", "Site");
            string location = GetVal("LocationRoom", "Location", "Room");
            string department = GetVal("Department", "Dept");
            string costStr = GetVal("CostPKR", "Cost", "Price");
            string status = GetVal("Status");

            if (string.IsNullOrWhiteSpace(serial))
            {
                rowErrors.Add(new { row = rowNum, field = "SerialNumber", message = "SerialNumber is required." });
                continue;
            }
            if (existingSerials.Contains(serial) || !batchSerials.Add(serial))
            {
                rowErrors.Add(new { row = rowNum, field = "SerialNumber", message = $"Duplicate SerialNumber '{serial}'." });
                continue;
            }
            if (string.IsNullOrWhiteSpace(model))
            {
                rowErrors.Add(new { row = rowNum, field = "Model", message = "Model / Device Name is required." });
                continue;
            }
            if (string.IsNullOrWhiteSpace(category))
            {
                category = "Workstation PC";
            }

            decimal cost = 0;
            if (!string.IsNullOrWhiteSpace(costStr) && (!decimal.TryParse(costStr, out cost) || cost < 0))
            {
                rowErrors.Add(new { row = rowNum, field = "CostPKR", message = $"Invalid non-negative CostPKR '{costStr}'." });
                continue;
            }

            string normalizedPlant = plantId.ToLowerInvariant() switch
            {
                "plant-1" or "plant 1" or "hattar" => "plant-1",
                "plant-2" or "plant 2" or "wah" => "plant-2",
                "plant-3" or "plant 3" or "dgk" or "dera ghazi khan" => "plant-3",
                "plant-4" or "plant 4" or "nizampur" => "plant-4",
                _ => "plant-1"
            };

            string id = _db.GenerateUniqueId("ast");
            string assetTag = GetVal("AssetTag", "Asset Tag", "DeviceCode");
            if (string.IsNullOrWhiteSpace(assetTag))
            {
                assetTag = $"FCCL-{DateTime.UtcNow:yyMM}-{validAssets.Count + 1:D4}";
            }

            validAssets.Add(new JsonObject
            {
                ["id"] = id,
                ["assetTag"] = assetTag,
                ["serialNumber"] = serial,
                ["model"] = model,
                ["category"] = category,
                ["plantId"] = normalizedPlant,
                ["locationRoom"] = string.IsNullOrWhiteSpace(location) ? "Main IT Store" : location,
                ["department"] = string.IsNullOrWhiteSpace(department) ? "IT Operations" : department,
                ["costPKR"] = cost,
                ["status"] = string.IsNullOrWhiteSpace(status) ? "In Stock" : status,
                ["liveStatus"] = "Offline",
                ["assignedTo"] = null,
                ["assignedEmployeeId"] = null,
                ["createdAt"] = DateTime.UtcNow.ToString("o")
            });
        }

        if (validAssets.Count == 0 && rowErrors.Count > 0)
        {
            return BadRequest(new
            {
                error = "No valid rows to import.",
                importedCount = 0,
                skippedCount = rowErrors.Count,
                totalRows = rows.Count,
                errors = rowErrors
            });
        }

        var imported = _db.ExecuteTransaction(ctx =>
        {
            var addedList = new JsonArray();
            foreach (var ast in validAssets)
            {
                addedList.Add(ctx.AddItem("assets", ast));
            }
            ctx.AppendAuditLog(
                User?.Identity?.Name ?? "System Administrator",
                "System Admin",
                "Bulk Imported Devices",
                "Asset",
                "BULK-IMPORT",
                $"Imported {validAssets.Count} device(s) from '{file.FileName}' ({rowErrors.Count} skipped).");
            return addedList;
        });

        _notifications.NotifyEvent(
            "BULK_IMPORT",
            $"Bulk Device Import: {validAssets.Count} imported",
            $"File '{file.FileName}' processed: {validAssets.Count} device(s) imported, {rowErrors.Count} row(s) skipped.",
            new { fileName = file.FileName, importedCount = validAssets.Count, skippedCount = rowErrors.Count });

        return Ok(new
        {
            importedCount = validAssets.Count,
            skippedCount = rowErrors.Count,
            totalRows = rows.Count,
            errors = rowErrors,
            importedAssets = imported
        });
    }

    private static async Task<List<Dictionary<string, string>>> ParseCsvAsync(Stream stream)
    {
        using var reader = new StreamReader(stream);
        string content = await reader.ReadToEndAsync();
        var lines = ParseCsvLines(content);
        if (lines.Count < 2) return new List<Dictionary<string, string>>();

        var headers = lines[0];
        var result = new List<Dictionary<string, string>>();
        for (int i = 1; i < lines.Count; i++)
        {
            var row = lines[i];
            if (row.All(string.IsNullOrWhiteSpace)) continue;
            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int c = 0; c < headers.Count; c++)
            {
                string h = headers[c].Trim();
                if (!string.IsNullOrEmpty(h))
                {
                    dict[h] = c < row.Count ? row[c].Trim() : "";
                }
            }
            result.Add(dict);
        }
        return result;
    }

    private static List<List<string>> ParseCsvLines(string content)
    {
        var rows = new List<List<string>>();
        var currentRow = new List<string>();
        var currentField = new System.Text.StringBuilder();
        bool inQuotes = false;

        for (int i = 0; i < content.Length; i++)
        {
            char ch = content[i];
            if (inQuotes)
            {
                if (ch == '"' && i + 1 < content.Length && content[i + 1] == '"')
                {
                    currentField.Append('"');
                    i++;
                }
                else if (ch == '"')
                {
                    inQuotes = false;
                }
                else
                {
                    currentField.Append(ch);
                }
            }
            else
            {
                if (ch == '"')
                {
                    inQuotes = true;
                }
                else if (ch == ',')
                {
                    currentRow.Add(currentField.ToString());
                    currentField.Clear();
                }
                else if (ch == '\r')
                {
                    // ignore CR
                }
                else if (ch == '\n')
                {
                    currentRow.Add(currentField.ToString());
                    currentField.Clear();
                    rows.Add(currentRow);
                    currentRow = new List<string>();
                }
                else
                {
                    currentField.Append(ch);
                }
            }
        }

        if (currentField.Length > 0 || currentRow.Count > 0)
        {
            currentRow.Add(currentField.ToString());
            rows.Add(currentRow);
        }

        return rows;
    }

    private static List<Dictionary<string, string>> ParseXlsx(Stream stream)
    {
        using var archive = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true);

        var sharedStrings = new List<string>();
        var ssEntry = archive.GetEntry("xl/sharedStrings.xml");
        if (ssEntry != null)
        {
            using var ssStream = ssEntry.Open();
            var ssDoc = XDocument.Load(ssStream);
            XNamespace ns = ssDoc.Root?.Name.Namespace ?? XNamespace.None;
            foreach (var si in ssDoc.Descendants(ns + "si"))
            {
                sharedStrings.Add(string.Concat(si.Descendants(ns + "t").Select(t => t.Value)));
            }
        }

        var sheetEntry = archive.GetEntry("xl/worksheets/sheet1.xml")
            ?? archive.Entries.FirstOrDefault(e => e.FullName.StartsWith("xl/worksheets/sheet", StringComparison.OrdinalIgnoreCase) && e.FullName.EndsWith(".xml", StringComparison.OrdinalIgnoreCase));

        if (sheetEntry == null)
            throw new InvalidOperationException("No worksheet found inside .xlsx archive.");

        using var sheetStream = sheetEntry.Open();
        var sheetDoc = XDocument.Load(sheetStream);
        XNamespace sNs = sheetDoc.Root?.Name.Namespace ?? XNamespace.None;

        var rawRows = new List<List<string>>();
        foreach (var rowEl in sheetDoc.Descendants(sNs + "row"))
        {
            var cells = new SortedDictionary<int, string>();
            foreach (var cEl in rowEl.Elements(sNs + "c"))
            {
                string cellRef = cEl.Attribute("r")?.Value ?? "";
                int colIdx = ColumnReferenceToIndex(cellRef);
                string cellType = cEl.Attribute("t")?.Value ?? "";
                string rawVal = cEl.Element(sNs + "v")?.Value
                    ?? cEl.Element(sNs + "is")?.Value
                    ?? "";

                string val = cellType == "s" && int.TryParse(rawVal, out int ssIdx) && ssIdx >= 0 && ssIdx < sharedStrings.Count
                    ? sharedStrings[ssIdx]
                    : rawVal;

                if (colIdx >= 0) cells[colIdx] = val.Trim();
            }
            if (cells.Count == 0) continue;
            int maxCol = cells.Keys.Max();
            var rowList = new List<string>(maxCol + 1);
            for (int c = 0; c <= maxCol; c++)
            {
                rowList.Add(cells.TryGetValue(c, out var v) ? v : "");
            }
            rawRows.Add(rowList);
        }

        if (rawRows.Count < 2) return new List<Dictionary<string, string>>();
        var headers = rawRows[0];
        var result = new List<Dictionary<string, string>>();
        for (int i = 1; i < rawRows.Count; i++)
        {
            var row = rawRows[i];
            if (row.All(string.IsNullOrWhiteSpace)) continue;
            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int c = 0; c < headers.Count; c++)
            {
                string h = headers[c].Trim();
                if (!string.IsNullOrEmpty(h))
                {
                    dict[h] = c < row.Count ? row[c] : "";
                }
            }
            result.Add(dict);
        }
        return result;
    }

    private static int ColumnReferenceToIndex(string cellRef)
    {
        if (string.IsNullOrEmpty(cellRef)) return -1;
        int col = 0;
        foreach (char ch in cellRef)
        {
            if (char.IsLetter(ch))
            {
                col = col * 26 + (char.ToUpperInvariant(ch) - 'A' + 1);
            }
            else
            {
                break;
            }
        }
        return col - 1;
    }
}
