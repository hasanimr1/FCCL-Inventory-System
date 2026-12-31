using FCCL.Inventory.Domain.Interfaces;
using System.Globalization;
using System.Text;

namespace FCCL.Inventory.Infrastructure.Services;

public class BulkImportService : IBulkImportService
{
    public async Task<List<T>> ImportCsvAsync<T>(Stream stream) where T : class, new()
    {
        var list = new List<T>();
        using var reader = new StreamReader(stream);
        var headerLine = await reader.ReadLineAsync();
        if (string.IsNullOrWhiteSpace(headerLine)) return list;

        var headers = ParseCsvLine(headerLine).Select(h => h.Trim()).ToList();
        var properties = typeof(T).GetProperties();

        while (!reader.EndOfStream)
        {
            var line = await reader.ReadLineAsync();
            if (string.IsNullOrWhiteSpace(line)) continue;
            var values = ParseCsvLine(line);
            var item = new T();

            for (int i = 0; i < headers.Count && i < values.Count; i++)
            {
                var prop = properties.FirstOrDefault(p => p.Name.Equals(headers[i], StringComparison.OrdinalIgnoreCase));
                if (prop == null || !prop.CanWrite) continue;

                var raw = values[i].Trim();
                if (string.IsNullOrEmpty(raw)) continue;

                var targetType = Nullable.GetUnderlyingType(prop.PropertyType) ?? prop.PropertyType;
                object? convertedValue;
                if (targetType.IsEnum)
                {
                    if (!Enum.TryParse(targetType, raw.Replace(" ", ""), true, out convertedValue))
                        continue;
                }
                else if (targetType == typeof(Guid))
                {
                    if (!Guid.TryParse(raw, out var g)) continue;
                    convertedValue = g;
                }
                else if (targetType == typeof(DateTime))
                {
                    if (!DateTime.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var dt)) continue;
                    convertedValue = dt;
                }
                else
                {
                    convertedValue = Convert.ChangeType(raw, targetType, CultureInfo.InvariantCulture);
                }

                prop.SetValue(item, convertedValue);
            }
            list.Add(item);
        }
        return list;
    }

    public static List<string> ParseCsvLine(string line)
    {
        var fields = new List<string>();
        var current = new StringBuilder();
        bool inQuotes = false;

        for (int i = 0; i < line.Length; i++)
        {
            char c = line[i];
            if (c == '"')
            {
                if (inQuotes && i + 1 < line.Length && line[i + 1] == '"')
                {
                    current.Append('"');
                    i++;
                }
                else
                {
                    inQuotes = !inQuotes;
                }
            }
            else if (c == ',' && !inQuotes)
            {
                fields.Add(current.ToString().Trim());
                current.Clear();
            }
            else
            {
                current.Append(c);
            }
        }
        fields.Add(current.ToString().Trim());
        return fields;
    }
}
