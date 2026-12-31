using System.Text.Json;
using FCCL.Inventory.Domain.Entities;

namespace FCCL.Inventory.Infrastructure.Services;

public sealed record EndpointPermissionDefinition(
    string Key,
    string Label,
    string Route,
    string Description);

public static class EndpointPermissionCatalog
{
    public static readonly IReadOnlyList<EndpointPermissionDefinition> All =
    [
        new("assets", "Assets", "/api/assets", "View, create, update, issue, and import IT assets."),
        new("workorders", "Work Orders", "/api/workorders", "View, create, update, and manage maintenance work orders."),
        new("procurement", "Procurement", "/api/procurement", "Manage purchase requests (PRs) and purchase orders (POs)."),
        new("spare-parts", "Spare Parts", "/api/spare-parts", "View, create, restock, issue, and delete spare parts."),
        new("racks", "Racks", "/api/racks", "View, create, update, and delete server racks."),
        new("vendors", "Vendors", "/api/vendors", "View, create, update, and delete supplier vendors."),
        new("employees", "Employees", "/api/employees", "View, create, and update employee records."),
        new("categories", "Categories", "/api/categories", "View, create, and update item categories."),
        new("audit-logs", "Audit Trail", "/api/audit-logs", "Search, view, and append audit trail logs.")
    ];

    public static readonly IReadOnlySet<string> ValidKeys =
        All.Select(x => x.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);

    public static Dictionary<string, bool> ParsePermissions(string? json)
    {
        var result = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
        if (!string.IsNullOrWhiteSpace(json))
        {
            try
            {
                var parsed = JsonSerializer.Deserialize<Dictionary<string, bool>>(json);
                if (parsed != null)
                {
                    foreach (var kvp in parsed)
                    {
                        if (ValidKeys.Contains(kvp.Key))
                        {
                            result[kvp.Key.ToLowerInvariant()] = kvp.Value;
                        }
                    }
                }
            }
            catch
            {
                // Treat malformed JSON as empty permissions map
            }
        }

        // Ensure every known endpoint key exists in the map (deny by default)
        foreach (var def in All)
        {
            result.TryAdd(def.Key, false);
        }

        return result;
    }

    public static Dictionary<string, bool> BuildAllAllowed()
    {
        return All.ToDictionary(d => d.Key, _ => true, StringComparer.OrdinalIgnoreCase);
    }

    public static Dictionary<string, bool> BuildDefaultsForRole(string role)
    {
        var map = All.ToDictionary(d => d.Key, _ => false, StringComparer.OrdinalIgnoreCase);
        if (role.Equals("Admin", StringComparison.OrdinalIgnoreCase))
        {
            return BuildAllAllowed();
        }
        if (role.Equals("Employee", StringComparison.OrdinalIgnoreCase))
        {
            map["workorders"] = true;
            map["procurement"] = true;
        }
        else if (role.Equals("Auditor", StringComparison.OrdinalIgnoreCase))
        {
            map["assets"] = true;
            map["workorders"] = true;
            map["procurement"] = true;
            map["spare-parts"] = true;
            map["racks"] = true;
            map["vendors"] = true;
            map["audit-logs"] = true;
        }
        return map;
    }

    public static bool HasPermission(ApplicationUser user, string endpointKey)
    {
        var map = ParsePermissions(user.EndpointPermissionsJson);
        return map.TryGetValue(endpointKey, out var allowed) && allowed;
    }

    public static string SerializePermissions(IDictionary<string, bool> map)
    {
        var normalized = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
        foreach (var def in All)
        {
            normalized[def.Key] = map.TryGetValue(def.Key, out var allowed) && allowed;
        }
        return JsonSerializer.Serialize(normalized);
    }
}
