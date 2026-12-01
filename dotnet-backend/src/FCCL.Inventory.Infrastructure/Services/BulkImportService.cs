using FCCL.Inventory.Domain.Interfaces;
using System.Reflection;

namespace FCCL.Inventory.Infrastructure.Services;

public class BulkImportService : IBulkImportService
{
    public async Task<List<T>> ImportCsvAsync<T>(Stream stream) where T : class, new()
    {
        var list = new List<T>();
        using var reader = new StreamReader(stream);
        var headerLine = await reader.ReadLineAsync();
        if (headerLine == null) return list;

        var headers = headerLine.Split(',').Select(h => h.Trim()).ToList();
        var properties = typeof(T).GetProperties();

        while (!reader.EndOfStream)
        {
            var line = await reader.ReadLineAsync();
            if (line == null) continue;
            var values = line.Split(',').Select(v => v.Trim()).ToList();
            var item = new T();

            for (int i = 0; i < headers.Count && i < values.Count; i++)
            {
                var prop = properties.FirstOrDefault(p => p.Name.Equals(headers[i], StringComparison.OrdinalIgnoreCase));
                if (prop != null)
                {
                    var convertedValue = Convert.ChangeType(values[i], prop.PropertyType);
                    prop.SetValue(item, convertedValue);
                }
            }
            list.Add(item);
        }
        return list;
    }
}
