using FCCL.Inventory.Domain.Entities;

namespace FCCL.Inventory.Infrastructure.Persistence;

public sealed record CanonicalPlantDefinition(
    Guid DefaultId,
    string Slug,
    string Code,
    string Name,
    string Location,
    string Description);

public static class PlantCatalog
{
    public static readonly IReadOnlyList<CanonicalPlantDefinition> All =
    [
        new(Guid.Parse("11111111-1111-1111-1111-111111111101"), "plant-1", "FCCL-JBT", "Jhang Batar", "Jhang Batar", "Cement Plant — Jhang Batar"),
        new(Guid.Parse("11111111-1111-1111-1111-111111111102"), "plant-2", "FCCL-NZP", "Nizampur", "Nizampur", "Cement Plant — Nizampur"),
        new(Guid.Parse("11111111-1111-1111-1111-111111111103"), "plant-3", "FCCL-WAH", "Wah Cantt", "Wah Cantt", "Cement Plant — Wah Cantt"),
        new(Guid.Parse("11111111-1111-1111-1111-111111111104"), "plant-4", "FCCL-DGK", "DG Khan", "DG Khan", "Cement Plant — DG Khan"),
        new(Guid.Parse("11111111-1111-1111-1111-111111111105"), "plant-5", "FCCL-HTR", "Hattar", "Hattar", "Cement Plant — Hattar"),
        new(Guid.Parse("11111111-1111-1111-1111-111111111106"), "head-office", "FCCL-HO", "Head Office (Fauji Towers)", "Rawalpindi", "Head Office — Fauji Towers")
    ];

    public static string GetSlug(Plant plant)
    {
        var match = All.FirstOrDefault(p =>
            p.Code.Equals(plant.Code, StringComparison.OrdinalIgnoreCase) ||
            p.Name.Equals(plant.Name, StringComparison.OrdinalIgnoreCase));
        if (match != null) return match.Slug;
        if (plant.Code.Equals("MAIN", StringComparison.OrdinalIgnoreCase)) return "plant-1";
        return plant.Id.ToString();
    }

    public static CanonicalPlantDefinition? FindDefinition(string? key)
    {
        if (string.IsNullOrWhiteSpace(key)) return null;
        var trimmed = key.Trim();
        return All.FirstOrDefault(p =>
            p.Slug.Equals(trimmed, StringComparison.OrdinalIgnoreCase) ||
            p.Code.Equals(trimmed, StringComparison.OrdinalIgnoreCase) ||
            p.Name.Equals(trimmed, StringComparison.OrdinalIgnoreCase) ||
            p.DefaultId.ToString().Equals(trimmed, StringComparison.OrdinalIgnoreCase));
    }
}
