using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ProcurementController : ControllerBase
{
    private readonly JsonDatabaseService _db;
    private readonly INotificationService _notifications;

    public ProcurementController(JsonDatabaseService db, INotificationService notifications)
    {
        _db = db;
        _notifications = notifications;
    }

    [HttpGet("prs")]
    public IActionResult GetPurchaseRequests([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var prs = _db.GetCollection("purchaseRequests");
        return Ok(JsonDatabaseService.Paginate(prs, page, pageSize));
    }

    [HttpPost("prs")]
    public IActionResult CreatePurchaseRequest([FromBody] JsonObject pr)
    {
        string? title = pr["title"]?.ToString()?.Trim();
        if (string.IsNullOrWhiteSpace(title))
        {
            return BadRequest(new { error = "Purchase Request title is required." });
        }

        if (pr["id"] == null || string.IsNullOrWhiteSpace(pr["id"]?.ToString()))
        {
            pr["id"] = _db.GenerateUniqueId("pr");
        }

        if (pr["prNumber"] == null || string.IsNullOrWhiteSpace(pr["prNumber"]?.ToString()))
        {
            pr["prNumber"] = $"PR-{DateTime.UtcNow.Year}-{new Random().Next(1000, 9999)}";
        }

        if (pr["createdAt"] == null)
        {
            pr["createdAt"] = DateTime.UtcNow.ToString("o");
        }

        if (pr["status"] == null)
        {
            pr["status"] = "Pending Approval";
        }

        var added = _db.AddItem("purchaseRequests", pr);
        return StatusCode(StatusCodes.Status201Created, added);
    }

    [HttpDelete("prs/{id}")]
    public IActionResult DeletePurchaseRequest(string id)
    {
        bool deleted = _db.DeleteItem("purchaseRequests", p =>
            string.Equals(p["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(p["prNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (!deleted)
        {
            return NotFound(new { error = $"Purchase Request '{id}' not found." });
        }

        return NoContent();
    }

    [HttpPost("prs/{id}/approve")]
    public IActionResult ApprovePurchaseRequest(string id, [FromBody] JsonObject request)
    {
        string decision = request["decision"]?.ToString() ?? "Approved";
        string? comments = request["comments"]?.ToString();
        string decidedBy = request["decidedBy"]?.ToString() ?? "Administrator";

        bool updated = _db.UpdateItem("purchaseRequests",
            p => string.Equals(p["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(p["prNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
            pr =>
            {
                pr["status"] = decision;
                pr["approvalDecision"] = new JsonObject
                {
                    ["decision"] = decision,
                    ["decidedBy"] = decidedBy,
                    ["decidedAt"] = DateTime.UtcNow.ToString("o"),
                    ["comments"] = comments ?? ""
                };
            });

        if (!updated)
        {
            return NotFound(new { error = $"Purchase Request '{id}' not found." });
        }

        var pr = _db.GetItem("purchaseRequests",
            p => string.Equals(p["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(p["prNumber"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        return Ok(pr);
    }

    [HttpGet("pos")]
    public IActionResult GetPurchaseOrders([FromQuery] int? page, [FromQuery] int? pageSize)
    {
        var pos = _db.GetCollection("purchaseOrders");
        return Ok(JsonDatabaseService.Paginate(pos, page, pageSize));
    }

    [HttpPost("pos")]
    public IActionResult CreatePurchaseOrder([FromBody] JsonObject request)
    {
        string? prId = request["prId"]?.ToString();
        string? vendorId = request["vendorId"]?.ToString();

        JsonObject? pr = null;
        if (!string.IsNullOrWhiteSpace(prId))
        {
            pr = _db.GetItem("purchaseRequests", p =>
                string.Equals(p["id"]?.ToString(), prId, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(p["prNumber"]?.ToString(), prId, StringComparison.OrdinalIgnoreCase));
        }

        if (pr == null)
        {
            return NotFound(new { error = $"Purchase Request '{prId}' not found." });
        }

        string prStatus = pr["status"]?.ToString() ?? "";
        if (!string.Equals(prStatus, "Approved", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { error = $"Cannot generate Purchase Order. Purchase Request '{prId}' status is '{prStatus}', must be 'Approved'." });
        }

        // Prevent duplicate PO for same PR
        var existingPo = _db.GetItem("purchaseOrders", p =>
            string.Equals(p["prId"]?.ToString(), pr["id"]?.ToString(), StringComparison.OrdinalIgnoreCase) ||
            string.Equals(p["prNumber"]?.ToString(), pr["prNumber"]?.ToString(), StringComparison.OrdinalIgnoreCase));

        if (existingPo != null)
        {
            return Conflict(new { error = $"A Purchase Order '{existingPo["orderNo"]}' has already been generated for this Purchase Request." });
        }

        // Find Vendor
        string targetVendorId = vendorId ?? pr["targetVendorId"]?.ToString() ?? "ven-1";
        var vendor = _db.GetItem("vendors", v => string.Equals(v["id"]?.ToString(), targetVendorId, StringComparison.OrdinalIgnoreCase));

        string orderNo = $"PO-{DateTime.UtcNow.Year}-{new Random().Next(100, 999)}";
        decimal totalPkr = 100000;
        if (pr["totalEstimatedCostPKR"] != null && JsonDatabaseService.TryGetDecimal(pr["totalEstimatedCostPKR"], out decimal parsedCost))
        {
            totalPkr = parsedCost;
        }

        var po = new JsonObject
        {
            ["id"] = _db.GenerateUniqueId("po"),
            ["orderNo"] = orderNo,
            ["prId"] = pr["id"]?.ToString(),
            ["prNumber"] = pr["prNumber"]?.ToString(),
            ["vendorId"] = targetVendorId,
            ["vendorName"] = vendor?["name"]?.ToString() ?? "Premier Tech Solutions",
            ["issuedBy"] = "Administrator",
            ["issuedAt"] = DateTime.UtcNow.ToString("o"),
            ["status"] = "Issued",
            ["orderStatus"] = "Issued",
            ["totalPKR"] = totalPkr,
            ["items"] = pr["items"] != null ? JsonNode.Parse(pr["items"]!.ToJsonString()) : new JsonArray()
        };

        var (addedPo, updatedPR) = _db.ExecuteTransaction(ctx =>
        {
            var createdPo = ctx.AddItem("purchaseOrders", po);
            ctx.UpdateItem("purchaseRequests",
                p => string.Equals(p["id"]?.ToString(), pr["id"]?.ToString(), StringComparison.OrdinalIgnoreCase),
                p => p["status"] = "PO Issued");
            ctx.AppendAuditLog(
                User?.Identity?.Name ?? "Administrator",
                "System Admin",
                "Generated Purchase Order",
                "PurchaseOrder",
                orderNo,
                $"Generated PO {orderNo} for PR {pr["prNumber"]?.ToString() ?? prId} (Total PKR: {totalPkr:N0})");

            var refreshedPr = ctx.GetCollection("purchaseRequests")
                .OfType<JsonObject>()
                .FirstOrDefault(p => string.Equals(p["id"]?.ToString(), pr["id"]?.ToString(), StringComparison.OrdinalIgnoreCase));
            return (createdPo, refreshedPr != null ? (JsonObject)JsonNode.Parse(refreshedPr.ToJsonString())! : null);
        });

        _notifications.NotifyEvent(
            "PO_GENERATED",
            $"Purchase Order {orderNo} Issued",
            $"PO {orderNo} was issued to {po["vendorName"]} for PKR {totalPkr:N0}.",
            new { orderNo, prId, totalPkr });

        return StatusCode(StatusCodes.Status201Created, new
        {
            purchaseOrder = addedPo,
            updatedPR
        });
    }

    [HttpPut("pos/{id}")]
    public IActionResult UpdatePurchaseOrder(string id, [FromBody] JsonObject updatedFields)
    {
        bool success = _db.UpdateItem("purchaseOrders",
            p => string.Equals(p["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(p["orderNo"]?.ToString(), id, StringComparison.OrdinalIgnoreCase),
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
            return NotFound(new { error = $"Purchase Order '{id}' not found." });
        }

        var updatedPo = _db.GetItem("purchaseOrders", p =>
            string.Equals(p["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(p["orderNo"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        string orderNo = updatedPo?["orderNo"]?.ToString() ?? id;
        _db.AppendAuditLog(
            User?.Identity?.Name ?? "System Administrator",
            "System Admin",
            "Updated Purchase Order",
            "PurchaseOrder",
            orderNo,
            $"Updated pending Purchase Order {orderNo} (Total PKR: {updatedPo?["totalPKR"]?.ToString() ?? "0"})");

        return Ok(updatedPo);
    }

    [HttpDelete("pos/{id}")]
    public IActionResult DeletePurchaseOrder(string id)
    {
        bool deleted = _db.DeleteItem("purchaseOrders", p =>
            string.Equals(p["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(p["orderNo"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (!deleted)
        {
            return NotFound(new { error = $"Purchase Order '{id}' not found." });
        }

        return NoContent();
    }

    [HttpPost("pos/{id}/complete")]
    public IActionResult CompletePurchaseOrder(string id, [FromBody] JsonObject? request)
    {
        JsonObject? targetPo = _db.GetItem("purchaseOrders", p =>
            string.Equals(p["id"]?.ToString(), id, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(p["orderNo"]?.ToString(), id, StringComparison.OrdinalIgnoreCase));

        if (targetPo == null)
        {
            return NotFound(new { error = $"Purchase Order '{id}' not found." });
        }

        string currentStatus = targetPo["status"]?.ToString() ?? targetPo["orderStatus"]?.ToString() ?? "";
        if (string.Equals(currentStatus, "Completed", StringComparison.OrdinalIgnoreCase))
        {
            return Ok(new
            {
                purchaseOrder = targetPo,
                newlyCreatedAssets = new JsonArray(),
                message = $"Purchase Order '{targetPo["orderNo"]}' is already completed."
            });
        }

        string completedBy = request?["completedBy"]?.ToString() ?? "Store Officer";
        bool skipAutoInduct = request?["skipAutoInduct"]?.GetValue<bool>() ?? false;

        // Mark PO as Completed
        _db.UpdateItem("purchaseOrders",
            p => string.Equals(p["id"]?.ToString(), targetPo["id"]?.ToString(), StringComparison.OrdinalIgnoreCase),
            p =>
            {
                p["status"] = "Completed";
                p["orderStatus"] = "Completed";
                p["deliveredAt"] = DateTime.UtcNow.ToString("o");
                p["receivedBy"] = completedBy;
            });

        // Automatically create inducted Asset records unless already registered manually
        var newAssets = new JsonArray();
        var items = skipAutoInduct ? null : targetPo["items"]?.AsArray();
        if (items != null)
        {
            foreach (var item in items)
            {
                string desc = item?["description"]?.ToString() ?? "Procured Hardware Unit";
                int qty = 1;
                if (item?["quantity"] != null && JsonDatabaseService.TryGetInt(item["quantity"], out int parsedQty) && parsedQty > 0)
                {
                    qty = parsedQty;
                }

                decimal unitCost = 50000;
                if (item?["estimatedUnitCostPKR"] != null && JsonDatabaseService.TryGetDecimal(item["estimatedUnitCostPKR"], out decimal parsedPrice))
                {
                    unitCost = parsedPrice;
                }
                else if (item?["price"] != null && JsonDatabaseService.TryGetDecimal(item["price"], out decimal parsedPrice2))
                {
                    unitCost = parsedPrice2;
                }

                for (int q = 0; q < qty; q++)
                {
                    string tag = $"AST-{DateTime.UtcNow.Year}-{new Random().Next(10000, 99999)}";
                    var asset = new JsonObject
                    {
                        ["id"] = _db.GenerateUniqueId("ast"),
                        ["assetTag"] = tag,
                        ["model"] = desc,
                        ["type"] = "Hardware",
                        ["category"] = item?["category"]?.ToString() ?? "Hardware & Networking",
                        ["serialNumber"] = $"SN-{Guid.NewGuid():N}"[..15].ToUpper(),
                        ["plantId"] = targetPo["plantId"]?.ToString() ?? "plant-1",
                        ["department"] = "IT Infrastructure",
                        ["locationRoom"] = "Central IT Store",
                        ["status"] = "In Stock",
                        ["liveStatus"] = "Online",
                        ["procurementDate"] = DateTime.UtcNow.ToString("yyyy-MM-dd"),
                        ["purchaseCost"] = unitCost,
                        ["costPKR"] = unitCost,
                        ["assignedTo"] = "Unassigned (Central Store)",
                        ["custodyStatus"] = "Store In-Stock",
                        ["monitoringEnabled"] = true,
                        ["receiptConfirmed"] = true
                    };

                    _db.AddItem("assets", asset);
                    newAssets.Add(JsonNode.Parse(asset.ToJsonString()));
                }
            }
        }

        var updatedPo = _db.GetItem("purchaseOrders", p =>
            string.Equals(p["id"]?.ToString(), targetPo["id"]?.ToString(), StringComparison.OrdinalIgnoreCase));

        return Ok(new
        {
            purchaseOrder = updatedPo,
            newlyCreatedAssets = newAssets,
            message = $"Purchase Order {targetPo["orderNo"]} completed. Inducted {newAssets.Count} asset(s) into inventory."
        });
    }
}
