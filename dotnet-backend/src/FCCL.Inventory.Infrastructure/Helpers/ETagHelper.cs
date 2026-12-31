using Microsoft.AspNetCore.Http;
using System.Security.Cryptography;
using System.Text;

namespace FCCL.Inventory.Infrastructure.Helpers;

public static class ETagHelper
{
    public static string GenerateETag(string content)
    {
        using var sha256 = SHA256.Create();
        var bytes = sha256.ComputeHash(Encoding.UTF8.GetBytes(content));
        return Convert.ToBase64String(bytes);
    }
}
