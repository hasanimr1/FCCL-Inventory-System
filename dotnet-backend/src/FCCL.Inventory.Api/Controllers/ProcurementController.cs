using System.Text.Json.Nodes;
using FCCL.Inventory.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace FCCL.Inventory.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ProcurementController : ControllerBase
{
    private readonly JsonDatabaseService _db;

    public ProcurementController(JsonDatabaseService db)
    {
        _db = db;
    }

    [HttpGet("prs")]
    public IActionResult GetPurchaseRequests()
    {
        var prs = _db.GetCollection("purchaseRequests");
        return Ok(prs);
    }

    [HttpPost("prs")]
    public IActionResult CreatePurchaseRequest([FromBody] JsonObject pr)
    {
        if (pr["id"] == null || string.IsNullOrWhiteSpace(pr["id"]?.ToString()))
        {
            pr["id"] = $"pr-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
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
    public IActionResult GetPurchaseOrders()
    {
        var pos = _db.GetCollection("purchaseOrders");
        return Ok(pos);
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

        // Find Vendor
        string targetVendorId = vendorId ?? pr["targetVendorId"]?.ToString() ?? "ven-1";
        var vendor = _db.GetItem("vendors", v => string.Equals(v["id"]?.ToString(), targetVendorId, StringComparison.OrdinalIgnoreCase));

        string orderNo = $"PO-{DateTime.UtcNow.Year}-{new Random().Next(100, 999)}";
        var po = new JsonObject
        {
            ["id"] = $"po-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}",
            ["orderNo"] = orderNo,
            ["prId"] = pr["id"]?.ToString(),
            ["prNumber"] = pr["prNumber"]?.ToString(),
            ["vendorId"] = targetVendorId,
            ["vendorName"] = vendor?["name"]?.ToString() ?? "Premier Tech Solutions",
            ["issuedBy"] = "Administrator",
            ["issuedAt"] = DateTime.UtcNow.ToString("o"),
            ["status"] = "Issued",
            ["totalPKR"] = pr["totalEstimatedCostPKR"]?.GetValue<decimal>() ?? 100000,
            ["items"] = pr["items"] != null ? JsonNode.Parse(pr["items"]!.ToJsonString()) : new JsonArray()
        };

        var addedPo = _db.AddItem("purchaseOrders", po);

        // Update PR status
        _db.UpdateItem("purchaseRequests",
            p => string.Equals(p["id"]?.ToString(), pr["id"]?.ToString(), StringComparison.OrdinalIgnoreCase),
            p => p["status"] = "PO Issued");

        var updatedPR = _db.GetItem("purchaseRequests", p =>
            string.Equals(p["id"]?.ToString(), pr["id"]?.ToString(), StringComparison.OrdinalIgnoreCase));

        return StatusCode(StatusCodes.Status201Created, new
        {
            purchaseOrder = addedPo,
            updatedPR
        });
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

        string completedBy = request?["completedBy"]?.ToString() ?? "Store Officer";

        // Mark PO as Completed
        _db.UpdateItem("purchaseOrders",
            p => string.Equals(p["id"]?.ToString(), targetPo["id"]?.ToString(), StringComparison.OrdinalIgnoreCase),
            p =>
            {
                p["status"] = "Completed";
                p["deliveredAt"] = DateTime.UtcNow.ToString("o");
                p["receivedBy"] = completedBy;
            });

        // Automatically create inducted Asset records
        var newAssets = new JsonArray();
        var items = targetPo["items"]?.AsArray();
        if (items != null)
        {
            int index = 1;
            foreach (var item in items)
            {
                string desc = item?["description"]?.ToString() ?? "Procured Hardware Unit";
                int qty = item?["quantity"]?.GetValue<int>() ?? 1;
                decimal unitCost = item?["estimatedUnitCostPKR"]?.GetValue<decimal>() ?? 50000;

                for (int q = 0; q < qty; q++)
                {
                    string tag = $"AST-{DateTime.UtcNow.Year}-{new Random().Next(10000, 99999)}";
                    var asset = new JsonObject
                    {
                        ["id"] = $"ast-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}-{index++}",
                        ["assetTag"] = tag,
                        ["model"] = desc,
                        ["type"] = "Hardware",
                        ["category"] = "Hardware & Networking",
                        ["serialNumber"] = $"SN-{Guid.NewGuid():N}".Substring(0, 15).ToUpper(),
                        ["plantId"] = "plant-1",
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
