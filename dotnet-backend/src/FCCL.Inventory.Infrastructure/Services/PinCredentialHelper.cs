using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace FCCL.Inventory.Infrastructure.Services;

public static class PinCredentialHelper
{
    public static string HashDigit(string salt, int position, string digit)
    {
        var raw = $"{salt}:{position}:{digit}";
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    public static (string Salt, string DigitHashesJson) CreatePartialCredential(string pin, string? customSalt = null)
    {
        var salt = string.IsNullOrWhiteSpace(customSalt)
            ? Guid.NewGuid().ToString("N")[..10]
            : customSalt;

        var hashes = new List<string>(pin.Length);
        for (int i = 0; i < pin.Length; i++)
        {
            hashes.Add(HashDigit(salt, i + 1, pin[i].ToString()));
        }

        return (salt, JsonSerializer.Serialize(hashes));
    }

    public static bool VerifyPartialDigits(
        string salt,
        string digitHashesJson,
        IEnumerable<int> positions,
        IReadOnlyDictionary<int, string> submittedDigits)
    {
        if (string.IsNullOrWhiteSpace(salt) || string.IsNullOrWhiteSpace(digitHashesJson))
        {
            return false;
        }

        List<string>? storedHashes;
        try
        {
            storedHashes = JsonSerializer.Deserialize<List<string>>(digitHashesJson);
        }
        catch
        {
            return false;
        }

        if (storedHashes == null || storedHashes.Count == 0)
        {
            return false;
        }

        foreach (var pos in positions)
        {
            if (pos < 1 || pos > storedHashes.Count)
            {
                return false;
            }
            if (!submittedDigits.TryGetValue(pos, out var digit) || string.IsNullOrEmpty(digit))
            {
                return false;
            }
            var computed = HashDigit(salt, pos, digit);
            if (!string.Equals(computed, storedHashes[pos - 1], StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>
    /// Converts a numeric PIN into a strong Identity password when creating/updating Identity accounts.
    /// </summary>
    public static string ToIdentityPassword(string pin) => $"FcclPin#{pin}";
}
