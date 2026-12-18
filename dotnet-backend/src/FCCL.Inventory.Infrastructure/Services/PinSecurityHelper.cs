using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace FCCL.Inventory.Infrastructure.Services;

public static class PinSecurityHelper
{
    public static string GenerateRandomPin()
    {
        return RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
    }

    public static (string Salt, string HashesJson) CreatePinHashes(string sixDigitPin)
    {
        if (string.IsNullOrWhiteSpace(sixDigitPin) || sixDigitPin.Length != 6 || !sixDigitPin.All(char.IsDigit))
            throw new ArgumentException("PIN must be exactly 6 digits.", nameof(sixDigitPin));

        var saltBytes = RandomNumberGenerator.GetBytes(12);
        var salt = Convert.ToHexString(saltBytes).ToLowerInvariant();
        var hashes = new string[6];

        for (int i = 0; i < 6; i++)
        {
            hashes[i] = HashDigit(salt, i + 1, sixDigitPin[i].ToString());
        }

        return (salt, JsonSerializer.Serialize(hashes));
    }

    public static bool VerifyDigit(string salt, string hashesJson, int position, string digit)
    {
        if (position < 1 || position > 6 || string.IsNullOrWhiteSpace(digit) || digit.Length != 1 || !char.IsDigit(digit[0]))
            return false;

        if (string.IsNullOrWhiteSpace(salt) || string.IsNullOrWhiteSpace(hashesJson))
            return false;

        var hashes = JsonSerializer.Deserialize<string[]>(hashesJson);
        if (hashes == null || hashes.Length != 6)
            return false;

        var expected = hashes[position - 1];
        var actual = HashDigit(salt, position, digit);
        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(expected),
            Encoding.UTF8.GetBytes(actual));
    }

    private static string HashDigit(string salt, int position, string digit)
    {
        var bytes = Encoding.UTF8.GetBytes($"{salt}:{position}:{digit}");
        var hash = SHA256.HashData(bytes);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }
}
