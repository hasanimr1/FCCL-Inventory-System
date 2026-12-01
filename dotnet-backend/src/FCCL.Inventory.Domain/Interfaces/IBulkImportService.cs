using System.Data;

namespace FCCL.Inventory.Domain.Interfaces;

public interface IBulkImportService
{
    Task<List<T>> ImportCsvAsync<T>(Stream stream) where T : class, new();
}
