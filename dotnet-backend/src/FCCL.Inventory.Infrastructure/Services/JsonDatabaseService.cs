using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace FCCL.Inventory.Infrastructure.Services;

public class ChallengeSession
{
    public string Username { get; set; } = string.Empty;
    public List<int> Positions { get; set; } = new();
    public DateTime ExpiresAtUtc { get; set; }
}

public class JsonDatabaseService
{
    private readonly string _filePath;
    private readonly object _fileLock = new();
    private readonly ILogger<JsonDatabaseService> _logger;
    private JsonObject _root;
    private readonly ConcurrentDictionary<string, ChallengeSession> _activeChallenges = new();
    private long _idSequence = 0;

    public string GenerateUniqueId(string prefix)
    {
        long seq = Interlocked.Increment(ref _idSequence);
        long ms = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        string suffix = Guid.NewGuid().ToString("N")[..4];
        return $"{prefix}-{ms}-{seq}-{suffix}";
    }

    public static bool TryGetInt(JsonNode? node, out int value)
    {
        value = 0;
        if (node == null) return false;
        if (node is JsonValue val)
        {
            if (val.TryGetValue<int>(out value)) return true;
            if (val.TryGetValue<long>(out long lVal) && lVal >= int.MinValue && lVal <= int.MaxValue)
            {
                value = (int)lVal;
                return true;
            }
            if (val.TryGetValue<string>(out string? s) && int.TryParse(s, out value)) return true;
        }
        return false;
    }

    public static bool TryGetDecimal(JsonNode? node, out decimal value)
    {
        value = 0;
        if (node == null) return false;
        if (node is JsonValue val)
        {
            if (val.TryGetValue<decimal>(out value)) return true;
            if (val.TryGetValue<double>(out double dVal))
            {
                value = (decimal)dVal;
                return true;
            }
            if (val.TryGetValue<string>(out string? s) && decimal.TryParse(s, out value)) return true;
        }
        return false;
    }

    public JsonDatabaseService(IConfiguration configuration, ILogger<JsonDatabaseService> logger)
    {
        _logger = logger;
        
        string? configPath = configuration["Database:JsonFilePath"];
        _filePath = ResolveDbJsonPath(configPath);
        _logger.LogInformation("JsonDatabaseService initialized with db file: {FilePath}", _filePath);

        _root = LoadRoot();
        SyncDbTables(_root);
    }

    private static string ResolveDbJsonPath(string? configPath)
    {
        if (!string.IsNullOrWhiteSpace(configPath) && File.Exists(configPath))
        {
            return Path.GetFullPath(configPath);
        }

        // Try standard locations: current directory, parent directories
        var candidateDir = new DirectoryInfo(Directory.GetCurrentDirectory());
        while (candidateDir != null)
        {
            var testPath = Path.Combine(candidateDir.FullName, "db.json");
            if (File.Exists(testPath))
            {
                return testPath;
            }
            candidateDir = candidateDir.Parent;
        }

        // Fallback to BaseDirectory
        var baseDir = new DirectoryInfo(AppContext.BaseDirectory);
        while (baseDir != null)
        {
            var testPath = Path.Combine(baseDir.FullName, "db.json");
            if (File.Exists(testPath))
            {
                return testPath;
            }
            baseDir = baseDir.Parent;
        }

        // If not found, default to root db.json in working dir
        return Path.Combine(Directory.GetCurrentDirectory(), "db.json");
    }

    private JsonObject LoadRoot()
    {
        lock (_fileLock)
        {
            if (File.Exists(_filePath))
            {
                try
                {
                    string content = File.ReadAllText(_filePath);
                    var node = JsonNode.Parse(content);
                    if (node is JsonObject obj)
                    {
                        return obj;
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Failed to parse {FilePath}. Initializing empty database structure.", _filePath);
                }
            }
            else
            {
                _logger.LogWarning("File {FilePath} not found. Creating default empty structure.", _filePath);
            }

            var emptyRoot = new JsonObject
            {
                ["users"] = new JsonArray(),
                ["plants"] = new JsonArray(),
                ["vendors"] = new JsonArray(),
                ["racks"] = new JsonArray(),
                ["employees"] = new JsonArray(),
                ["assets"] = new JsonArray(),
                ["stockItems"] = new JsonArray(),
                ["workOrders"] = new JsonArray(),
                ["changeEvents"] = new JsonArray(),
                ["auditFindings"] = new JsonArray(),
                ["auditLogs"] = new JsonArray(),
                ["purchaseRequests"] = new JsonArray(),
                ["purchaseOrders"] = new JsonArray(),
                ["itemCategories"] = new JsonArray()
            };
            SaveInternal(emptyRoot);
            return emptyRoot;
        }
    }

    public void Save()
    {
        lock (_fileLock)
        {
            SaveInternal(_root);
        }
    }

    private void SaveInternal(JsonObject root)
    {
        try
        {
            var options = new JsonSerializerOptions { WriteIndented = true };
            string json = root.ToJsonString(options);
            string tempPath = _filePath + ".tmp";
            var utf8WithoutBom = new UTF8Encoding(false);
            File.WriteAllText(tempPath, json, utf8WithoutBom);
            File.Move(tempPath, _filePath, overwrite: true);
            _logger.LogInformation("Saved database state to {FilePath}", _filePath);

            // Automatically synchronize each collection to db_tables/<collection>.jsonl
            SyncDbTables(root);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to write database file to {FilePath}", _filePath);
            throw;
        }
    }

    private void SyncDbTables(JsonObject root)
    {
        try
        {
            string? dir = Path.GetDirectoryName(_filePath);
            if (string.IsNullOrEmpty(dir)) dir = Directory.GetCurrentDirectory();

            string tablesDir = Path.Combine(dir, "db_tables");
            if (!Directory.Exists(tablesDir))
            {
                Directory.CreateDirectory(tablesDir);
            }

            var utf8WithoutBom = new UTF8Encoding(false);
            var completeDbSb = new StringBuilder();

            foreach (var kvp in root)
            {
                if (kvp.Value is JsonArray arr)
                {
                    string targetFile = Path.Combine(tablesDir, $"{kvp.Key}.jsonl");
                    var sb = new StringBuilder();
                    for (int i = 0; i < arr.Count; i++)
                    {
                        var item = arr[i];
                        if (item != null)
                        {
                            string itemJson = item.ToJsonString();
                            sb.AppendLine(itemJson);

                            // Master table entry tagged with _table
                            if (item is JsonObject obj)
                            {
                                var taggedObj = new JsonObject();
                                taggedObj["_table"] = kvp.Key;
                                foreach (var prop in obj)
                                {
                                    taggedObj[prop.Key] = prop.Value?.DeepClone();
                                }
                                completeDbSb.AppendLine(taggedObj.ToJsonString());
                            }
                            else
                            {
                                completeDbSb.AppendLine(itemJson);
                            }
                        }
                    }

                    using (var stream = new FileStream(targetFile, FileMode.Create, FileAccess.Write, FileShare.ReadWrite))
                    using (var writer = new StreamWriter(stream, utf8WithoutBom))
                    {
                        writer.Write(sb.ToString());
                    }
                }
            }

            // 1. Master Complete Database file in db_tables/db_complete.jsonl
            string completeFile = Path.Combine(tablesDir, "db_complete.jsonl");
            using (var stream = new FileStream(completeFile, FileMode.Create, FileAccess.Write, FileShare.ReadWrite))
            using (var writer = new StreamWriter(stream, utf8WithoutBom))
            {
                writer.Write(completeDbSb.ToString());
            }

            // 2. Master Alias in db_tables/all_tables.jsonl
            string allTablesFile = Path.Combine(tablesDir, "all_tables.jsonl");
            using (var stream = new FileStream(allTablesFile, FileMode.Create, FileAccess.Write, FileShare.ReadWrite))
            using (var writer = new StreamWriter(stream, utf8WithoutBom))
            {
                writer.Write(completeDbSb.ToString());
            }

            // 3. Root db.jsonl for direct access in project root
            string rootDbJsonl = Path.Combine(dir, "db.jsonl");
            using (var stream = new FileStream(rootDbJsonl, FileMode.Create, FileAccess.Write, FileShare.ReadWrite))
            using (var writer = new StreamWriter(stream, utf8WithoutBom))
            {
                writer.Write(completeDbSb.ToString());
            }

            _logger.LogInformation("Auto-synchronized collections to db_tables/*.jsonl, db_tables/db_complete.jsonl, and db.jsonl");
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to sync db_tables: {Message}", ex.Message);
        }
    }

    public JsonArray GetCollection(string name)
    {
        lock (_fileLock)
        {
            if (_root.TryGetPropertyValue(name, out var node) && node is JsonArray arr)
            {
                // Return a deep clone or parsed copy to avoid mutation outside lock
                var json = arr.ToJsonString();
                return JsonNode.Parse(json)?.AsArray() ?? new JsonArray();
            }

            var newArr = new JsonArray();
            _root[name] = newArr;
            return newArr;
        }
    }

    public JsonObject? GetItem(string collectionName, Func<JsonObject, bool> predicate)
    {
        lock (_fileLock)
        {
            if (_root.TryGetPropertyValue(collectionName, out var node) && node is JsonArray arr)
            {
                foreach (var item in arr)
                {
                    if (item is JsonObject obj && predicate(obj))
                    {
                        var json = obj.ToJsonString();
                        return JsonNode.Parse(json)?.AsObject();
                    }
                }
            }
            return null;
        }
    }

    public JsonObject AddItem(string collectionName, JsonObject item)
    {
        lock (_fileLock)
        {
            if (!_root.TryGetPropertyValue(collectionName, out var node) || node is not JsonArray arr)
            {
                arr = new JsonArray();
                _root[collectionName] = arr;
            }

            // Clone to detach from external reference
            var cloned = JsonNode.Parse(item.ToJsonString())!.AsObject();
            arr.Insert(0, cloned);
            SaveInternal(_root);
            return cloned;
        }
    }

    public bool UpdateItem(string collectionName, Func<JsonObject, bool> predicate, Action<JsonObject> updateAction)
    {
        lock (_fileLock)
        {
            if (_root.TryGetPropertyValue(collectionName, out var node) && node is JsonArray arr)
            {
                for (int i = 0; i < arr.Count; i++)
                {
                    if (arr[i] is JsonObject obj && predicate(obj))
                    {
                        updateAction(obj);
                        SaveInternal(_root);
                        return true;
                    }
                }
            }
            return false;
        }
    }

    public bool DeleteItem(string collectionName, Func<JsonObject, bool> predicate)
    {
        lock (_fileLock)
        {
            if (_root.TryGetPropertyValue(collectionName, out var node) && node is JsonArray arr)
            {
                for (int i = 0; i < arr.Count; i++)
                {
                    if (arr[i] is JsonObject obj && predicate(obj))
                    {
                        arr.RemoveAt(i);
                        SaveInternal(_root);
                        return true;
                    }
                }
            }
            return false;
        }
    }

    public (JsonObject Item, bool Created) UpsertCategoryAtomic(string? requestedCode, string name, string description)
    {
        static string Extract3Letters(string? c)
        {
            if (string.IsNullOrWhiteSpace(c)) return "";
            string clean = c.Replace("CAT-", "", StringComparison.OrdinalIgnoreCase).Replace("-", "");
            return clean.Length >= 3 ? clean.Substring(0, 3).ToUpperInvariant() : clean.ToUpperInvariant();
        }

        lock (_fileLock)
        {
            if (!_root.TryGetPropertyValue("itemCategories", out var node) || node is not JsonArray arr)
            {
                arr = new JsonArray();
                _root["itemCategories"] = arr;
            }

            // If exact requested code exists, update in-place
            if (!string.IsNullOrWhiteSpace(requestedCode))
            {
                foreach (var item in arr)
                {
                    if (item is JsonObject existing &&
                        string.Equals(existing["code"]?.ToString(), requestedCode, StringComparison.OrdinalIgnoreCase))
                    {
                        existing["name"] = name;
                        existing["description"] = description;
                        SaveInternal(_root);
                        return (JsonNode.Parse(existing.ToJsonString())!.AsObject(), false);
                    }
                }
            }

            var existing3LetterCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var item in arr)
            {
                if (item is JsonObject catObj)
                {
                    string three = Extract3Letters(catObj["code"]?.ToString());
                    if (!string.IsNullOrEmpty(three)) existing3LetterCodes.Add(three);
                }
            }

            string code = requestedCode ?? "";
            if (string.IsNullOrWhiteSpace(code) || existing3LetterCodes.Contains(Extract3Letters(code)))
            {
                string cleanLetters = new string(name.Where(char.IsLetter).ToArray()).ToUpperInvariant();
                if (cleanLetters.Length < 3) cleanLetters = cleanLetters.PadRight(3, 'X');

                string chosen3 = "";
                for (int i = 0; i <= cleanLetters.Length - 3; i++)
                {
                    string candidate = cleanLetters.Substring(i, 3);
                    if (!existing3LetterCodes.Contains(candidate))
                    {
                        chosen3 = candidate;
                        break;
                    }
                }

                if (string.IsNullOrEmpty(chosen3))
                {
                    const string alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
                    string prefix2 = cleanLetters.Substring(0, 2);
                    foreach (char ch in alpha)
                    {
                        string candidate = $"{prefix2}{ch}";
                        if (!existing3LetterCodes.Contains(candidate))
                        {
                            chosen3 = candidate;
                            break;
                        }
                    }
                    if (string.IsNullOrEmpty(chosen3))
                    {
                        foreach (char c1 in alpha)
                        {
                            foreach (char c2 in alpha)
                            {
                                string candidate = $"{cleanLetters[0]}{c1}{c2}";
                                if (!existing3LetterCodes.Contains(candidate))
                                {
                                    chosen3 = candidate;
                                    break;
                                }
                            }
                            if (!string.IsNullOrEmpty(chosen3)) break;
                        }
                    }
                }

                code = $"CAT-{chosen3}";
            }

            var newCategory = new JsonObject
            {
                ["code"] = code,
                ["name"] = name,
                ["description"] = description
            };
            arr.Insert(0, newCategory);
            SaveInternal(_root);
            return (JsonNode.Parse(newCategory.ToJsonString())!.AsObject(), true);
        }
    }

    public JsonObject GetFullDatabase()
    {
        lock (_fileLock)
        {
            return JsonNode.Parse(_root.ToJsonString())!.AsObject();
        }
    }

    // -------------------------------------------------------------
    // Auth Challenge & Verification
    // -------------------------------------------------------------

    public (bool Success, string? Error, string? Token, ChallengeSession? Session, JsonObject? User) CreateChallenge(string username)
    {
        lock (_fileLock)
        {
            if (!_root.TryGetPropertyValue("users", out var node) || node is not JsonArray users)
            {
                return (false, "No users found in database.", null, null, null);
            }

            JsonObject? matchedUser = null;
            foreach (var u in users)
            {
                if (u is JsonObject userObj)
                {
                    string? uName = userObj["username"]?.ToString();
                    if (string.Equals(uName, username, StringComparison.OrdinalIgnoreCase))
                    {
                        matchedUser = userObj;
                        break;
                    }
                }
            }

            if (matchedUser == null)
            {
                return (false, "User account not found.", null, null, null);
            }

            // Check lockout
            if (matchedUser["lockedUntil"] != null)
            {
                if (DateTime.TryParse(matchedUser["lockedUntil"]?.ToString(), out var lockedUntil) && DateTime.UtcNow < lockedUntil)
                {
                    var remSec = (int)(lockedUntil - DateTime.UtcNow).TotalSeconds;
                    return (false, $"Account is temporarily locked. Please wait {Math.Ceiling(remSec / 60.0)} minutes.", null, null, matchedUser);
                }
                else
                {
                    matchedUser["lockedUntil"] = null;
                    matchedUser["failedAttempts"] = 0;
                    SaveInternal(_root);
                }
            }

            // Generate 3 random 1-indexed positions out of 6
            var rnd = new Random();
            var pool = Enumerable.Range(1, 6).ToList();
            var positions = new List<int>();
            for (int i = 0; i < 3 && pool.Count > 0; i++)
            {
                int idx = rnd.Next(pool.Count);
                positions.Add(pool[idx]);
                pool.RemoveAt(idx);
            }
            positions.Sort();

            string token = $"chal_{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}_{Guid.NewGuid():N}";
            var session = new ChallengeSession
            {
                Username = matchedUser["username"]!.ToString(),
                Positions = positions,
                ExpiresAtUtc = DateTime.UtcNow.AddMinutes(5)
            };

            _activeChallenges[token] = session;

            return (true, null, token, session, matchedUser);
        }
    }

    public (bool Success, string Message, bool Locked, int? RemainingSeconds, int? AttemptsRemaining, JsonObject? User) VerifyLogin(
        string challengeToken,
        string username,
        Dictionary<int, string> submittedDigits)
    {
        if (!_activeChallenges.TryGetValue(challengeToken, out var session))
        {
            return (false, "Invalid or expired challenge token.", false, null, null, null);
        }

        if (DateTime.UtcNow > session.ExpiresAtUtc || !string.Equals(session.Username, username, StringComparison.OrdinalIgnoreCase))
        {
            _activeChallenges.TryRemove(challengeToken, out _);
            return (false, "Challenge token expired or mismatched.", false, null, null, null);
        }

        _activeChallenges.TryRemove(challengeToken, out _);

        lock (_fileLock)
        {
            if (!_root.TryGetPropertyValue("users", out var node) || node is not JsonArray users)
            {
                return (false, "User not found.", false, null, null, null);
            }

            JsonObject? user = null;
            foreach (var u in users)
            {
                if (u is JsonObject userObj && string.Equals(userObj["username"]?.ToString(), username, StringComparison.OrdinalIgnoreCase))
                {
                    user = userObj;
                    break;
                }
            }

            if (user == null)
            {
                return (false, "User not found.", false, null, null, null);
            }

            string salt = user["salt"]?.ToString() ?? "";
            var digitHashesNode = user["digitHashes"]?.AsArray();
            if (digitHashesNode == null)
            {
                return (false, "User credential structure corrupt.", false, null, null, null);
            }

            var digitHashes = digitHashesNode.Select(x => x?.ToString() ?? "").ToList();

            // Verify each requested position
            bool allMatched = true;
            foreach (int pos in session.Positions)
            {
                if (!submittedDigits.TryGetValue(pos, out var digit) || string.IsNullOrEmpty(digit))
                {
                    return (false, $"Missing digit for position {pos}.", false, null, null, null);
                }

                string computed = HashDigit(salt, pos, digit);
                string expected = (pos - 1 >= 0 && pos - 1 < digitHashes.Count) ? digitHashes[pos - 1] : "";

                if (!string.Equals(computed, expected, StringComparison.OrdinalIgnoreCase))
                {
                    allMatched = false;
                    break;
                }
            }

            int failedAttempts = user["failedAttempts"]?.GetValue<int>() ?? 0;

            if (allMatched)
            {
                user["failedAttempts"] = 0;
                user["lockedUntil"] = null;
                SaveInternal(_root);
                return (true, "Authentication successful", false, null, null, user);
            }
            else
            {
                failedAttempts++;
                user["failedAttempts"] = failedAttempts;

                if (failedAttempts >= 5)
                {
                    user["lockedUntil"] = DateTime.UtcNow.AddMinutes(15).ToString("o");
                    SaveInternal(_root);
                    return (false, "Account locked due to 5 consecutive failed attempts.", true, 900, 0, user);
                }

                SaveInternal(_root);
                return (false, "Invalid credentials. Partial password mismatch.", false, null, 5 - failedAttempts, user);
            }
        }
    }

    public static string HashDigit(string salt, int position, string digit)
    {
        string input = $"{salt}:{position}:{digit}";
        using var sha256 = SHA256.Create();
        byte[] hashBytes = sha256.ComputeHash(Encoding.UTF8.GetBytes(input));
        return Convert.ToHexString(hashBytes).ToLowerInvariant();
    }

    public JsonObject AppendAuditLog(
        string actor,
        string actorRole,
        string action,
        string entityType,
        string entityId,
        string changesSummary)
    {
        lock (_fileLock)
        {
            if (!_root.TryGetPropertyValue("auditLogs", out var node) || node is not JsonArray logs)
            {
                logs = new JsonArray();
                _root["auditLogs"] = logs;
            }

            int nextSeq = 1;
            string prevHash = "0000000000000000";
            if (logs.Count > 0 && logs[^1] is JsonObject lastLog)
            {
                if (TryGetInt(lastLog["sequence"], out int lastSeq))
                {
                    nextSeq = lastSeq + 1;
                }
                else
                {
                    nextSeq = logs.Count + 1;
                }
                prevHash = lastLog["recordHash"]?.ToString() ?? prevHash;
            }

            string timestamp = DateTime.UtcNow.ToString("o");
            string rawPayload = $"{nextSeq}|{timestamp}|{actor}|{action}|{entityType}|{entityId}|{changesSummary}|{prevHash}";
            using var sha256 = SHA256.Create();
            string recordHash = Convert.ToHexString(sha256.ComputeHash(Encoding.UTF8.GetBytes(rawPayload))).ToLowerInvariant()[..16];

            var entry = new JsonObject
            {
                ["id"] = GenerateUniqueId("log"),
                ["sequence"] = nextSeq,
                ["timestampUtc"] = timestamp,
                ["actor"] = string.IsNullOrWhiteSpace(actor) ? "System Administrator" : actor,
                ["actorRole"] = string.IsNullOrWhiteSpace(actorRole) ? "System Admin" : actorRole,
                ["action"] = action,
                ["entityType"] = entityType,
                ["entityId"] = entityId,
                ["previousHash"] = prevHash,
                ["recordHash"] = recordHash,
                ["changesSummary"] = changesSummary
            };

            logs.Add(entry);
            SaveInternal(_root);
            return (JsonObject)JsonNode.Parse(entry.ToJsonString())!;
        }
    }

    /// <summary>
    /// Paginates a JsonArray when page or pageSize is supplied.
    /// Returns the raw JsonArray when both are null for backward compatibility.
    /// </summary>
    public static JsonNode Paginate(JsonArray items, int? page, int? pageSize, int defaultPageSize = 50, int maxPageSize = 500)
    {
        if (page == null && pageSize == null)
        {
            return items;
        }

        int resolvedPageSize = Math.Clamp(pageSize ?? defaultPageSize, 1, maxPageSize);
        int totalCount = items.Count;
        int totalPages = totalCount == 0 ? 1 : (int)Math.Ceiling(totalCount / (double)resolvedPageSize);
        int resolvedPage = Math.Clamp(page ?? 1, 1, totalPages);

        int skip = (resolvedPage - 1) * resolvedPageSize;
        var sliced = new JsonArray();
        for (int i = skip; i < Math.Min(skip + resolvedPageSize, totalCount); i++)
        {
            var node = items[i];
            if (node != null)
            {
                sliced.Add(JsonNode.Parse(node.ToJsonString()));
            }
        }

        return new JsonObject
        {
            ["items"] = sliced,
            ["page"] = resolvedPage,
            ["pageSize"] = resolvedPageSize,
            ["totalCount"] = totalCount,
            ["totalPages"] = totalPages,
            ["hasNextPage"] = resolvedPage < totalPages,
            ["hasPreviousPage"] = resolvedPage > 1
        };
    }

    /// <summary>
    /// Executes multi-collection writes against a deep-cloned staging root under _fileLock.
    /// If any step throws, the live _root is untouched (automatic rollback).
    /// </summary>
    public T ExecuteTransaction<T>(Func<JsonTransactionContext, T> work)
    {
        lock (_fileLock)
        {
            var stagedRoot = JsonNode.Parse(_root.ToJsonString())?.AsObject()
                ?? throw new InvalidOperationException("Failed to clone database root for transaction.");

            var ctx = new JsonTransactionContext(stagedRoot, GenerateUniqueId);
            T result = work(ctx);

            // Commit staged root and persist atomically
            _root = stagedRoot;
            SaveInternal(_root);
            return result;
        }
    }

    public void ExecuteTransaction(Action<JsonTransactionContext> work)
    {
        ExecuteTransaction(ctx =>
        {
            work(ctx);
            return true;
        });
    }
}

public class JsonTransactionContext
{
    private readonly JsonObject _stagedRoot;
    private readonly Func<string, string> _idGen;

    public JsonTransactionContext(JsonObject stagedRoot, Func<string, string> idGen)
    {
        _stagedRoot = stagedRoot;
        _idGen = idGen;
    }

    public JsonArray GetCollection(string name)
    {
        if (_stagedRoot.TryGetPropertyValue(name, out var node) && node is JsonArray arr)
        {
            return arr;
        }
        var created = new JsonArray();
        _stagedRoot[name] = created;
        return created;
    }

    public JsonObject AddItem(string collectionName, JsonObject item)
    {
        var arr = GetCollection(collectionName);
        var cloned = JsonNode.Parse(item.ToJsonString())!.AsObject();
        arr.Add(cloned);
        return (JsonObject)JsonNode.Parse(cloned.ToJsonString())!;
    }

    public bool UpdateItem(string collectionName, Func<JsonObject, bool> predicate, Action<JsonObject> updateAction)
    {
        var arr = GetCollection(collectionName);
        foreach (var node in arr)
        {
            if (node is JsonObject obj && predicate(obj))
            {
                updateAction(obj);
                return true;
            }
        }
        return false;
    }

    public JsonObject AppendAuditLog(
        string actor,
        string actorRole,
        string action,
        string entityType,
        string entityId,
        string changesSummary)
    {
        var logs = GetCollection("auditLogs");
        int nextSeq = 1;
        string prevHash = "0000000000000000";
        if (logs.Count > 0 && logs[^1] is JsonObject lastLog)
        {
            if (JsonDatabaseService.TryGetInt(lastLog["sequence"], out int lastSeq))
            {
                nextSeq = lastSeq + 1;
            }
            else
            {
                nextSeq = logs.Count + 1;
            }
            prevHash = lastLog["recordHash"]?.ToString() ?? prevHash;
        }

        string timestamp = DateTime.UtcNow.ToString("o");
        string rawPayload = $"{nextSeq}|{timestamp}|{actor}|{action}|{entityType}|{entityId}|{changesSummary}|{prevHash}";
        using var sha256 = SHA256.Create();
        string recordHash = Convert.ToHexString(sha256.ComputeHash(Encoding.UTF8.GetBytes(rawPayload))).ToLowerInvariant()[..16];

        var entry = new JsonObject
        {
            ["id"] = _idGen("log"),
            ["sequence"] = nextSeq,
            ["timestampUtc"] = timestamp,
            ["actor"] = string.IsNullOrWhiteSpace(actor) ? "System Administrator" : actor,
            ["actorRole"] = string.IsNullOrWhiteSpace(actorRole) ? "System Admin" : actorRole,
            ["action"] = action,
            ["entityType"] = entityType,
            ["entityId"] = entityId,
            ["previousHash"] = prevHash,
            ["recordHash"] = recordHash,
            ["changesSummary"] = changesSummary
        };

        logs.Add(entry);
        return (JsonObject)JsonNode.Parse(entry.ToJsonString())!;
    }
}
