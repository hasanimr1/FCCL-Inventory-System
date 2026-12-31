using Hangfire;
using System.Collections.Concurrent;
using System.Net;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace FCCL.Inventory.Infrastructure.Services;

public record NotificationRecord(
    string Id,
    string EventType,
    string Channel,
    string Target,
    string Status,
    string Detail,
    DateTime TimestampUtc);

public interface INotificationService
{
    void NotifyEvent(string eventType, string title, string message, object? payload = null);
    IReadOnlyList<NotificationRecord> GetRecentDeliveries();
}

public class NotificationService : INotificationService
{
    private readonly IConfiguration _config;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<NotificationService> _logger;
    private readonly ConcurrentQueue<NotificationRecord> _recent = new();

    public NotificationService(
        IConfiguration config,
        IHttpClientFactory httpClientFactory,
        ILogger<NotificationService> logger)
    {
        _config = config;
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    public IReadOnlyList<NotificationRecord> GetRecentDeliveries() => _recent.ToArray().Reverse().ToList();

    private void Record(string eventType, string channel, string target, string status, string detail)
    {
        _recent.Enqueue(new NotificationRecord(
            $"ntf-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}-{Guid.NewGuid().ToString("N")[..4]}",
            eventType,
            channel,
            target,
            status,
            detail,
            DateTime.UtcNow));

        while (_recent.Count > 50 && _recent.TryDequeue(out _)) { }
    }

    public void NotifyEvent(string eventType, string title, string message, object? payload = null)
    {
        // Enqueue via Hangfire when persistent JobStorage is initialized; fall back safely in InMemory/test runs
        if (JobStorage.Current != null)
        {
            BackgroundJob.Enqueue(() => SendNotificationsAsync(eventType, title, message, payload));
        }
        else
        {
            _ = Task.Run(() => SendNotificationsAsync(eventType, title, message, payload));
        }
    }

    // Renamed and made public for Hangfire access
    public async Task SendNotificationsAsync(string eventType, string title, string message, object? payload = null)
    {
        await SendWebhookAsync(eventType, title, message, payload);
        await SendSmtpAsync(eventType, title, message);
    }

    private string? GetSetting(string envKey, string configPath)
    {
        var env = Environment.GetEnvironmentVariable(envKey);
        return !string.IsNullOrWhiteSpace(env) ? env : _config[configPath];
    }

    private async Task SendWebhookAsync(string eventType, string title, string message, object? payload)
    {
        string? webhookUrl = GetSetting("FCCL_WEBHOOK_URL", "Notifications:Webhook:Url");
        if (string.IsNullOrWhiteSpace(webhookUrl))
        {
            Record(eventType, "Webhook", "unconfigured", "Skipped", "No FCCL_WEBHOOK_URL configured.");
            return;
        }

        string? secret = GetSetting("FCCL_WEBHOOK_SECRET", "Notifications:Webhook:Secret");
        var bodyObj = new
        {
            eventType,
            title,
            message,
            timestampUtc = DateTime.UtcNow.ToString("o"),
            data = payload
        };
        string json = JsonSerializer.Serialize(bodyObj);

        const int maxAttempts = 2;
        for (int attempt = 1; attempt <= maxAttempts; attempt++)
        {
            try
            {
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
                var client = _httpClientFactory.CreateClient();
                using var req = new HttpRequestMessage(HttpMethod.Post, webhookUrl)
                {
                    Content = new StringContent(json, Encoding.UTF8, "application/json")
                };

                if (!string.IsNullOrWhiteSpace(secret))
                {
                    using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(secret));
                    string sig = Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(json))).ToLowerInvariant();
                    req.Headers.TryAddWithoutValidation("X-FCCL-Signature", sig);
                }

                using var res = await client.SendAsync(req, cts.Token);
                if (res.IsSuccessStatusCode)
                {
                    Record(eventType, "Webhook", webhookUrl, "Delivered", $"HTTP {(int)res.StatusCode}");
                    return;
                }

                string errDetail = $"HTTP {(int)res.StatusCode} on attempt {attempt}";
                _logger.LogWarning("Webhook delivery failed for {EventType}: {Detail}", eventType, errDetail);
                if (attempt == maxAttempts)
                {
                    Record(eventType, "Webhook", webhookUrl, "Failed", errDetail);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Webhook error on attempt {Attempt} for {EventType}", attempt, eventType);
                if (attempt == maxAttempts)
                {
                    Record(eventType, "Webhook", webhookUrl, "Failed", ex.Message);
                }
            }

            if (attempt < maxAttempts)
            {
                await Task.Delay(500 * attempt);
            }
        }
    }

    private async Task SendSmtpAsync(string eventType, string title, string message)
    {
        string? host = GetSetting("FCCL_SMTP_HOST", "Notifications:Smtp:Host");
        string? to = GetSetting("FCCL_SMTP_TO", "Notifications:Smtp:To");
        if (string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(to))
        {
            Record(eventType, "SMTP", "unconfigured", "Skipped", "No FCCL_SMTP_HOST / FCCL_SMTP_TO configured.");
            return;
        }

        int port = int.TryParse(GetSetting("FCCL_SMTP_PORT", "Notifications:Smtp:Port"), out int p) ? p : 587;
        string? user = GetSetting("FCCL_SMTP_USER", "Notifications:Smtp:User");
        string? pass = GetSetting("FCCL_SMTP_PASS", "Notifications:Smtp:Pass");
        string from = GetSetting("FCCL_SMTP_FROM", "Notifications:Smtp:From") ?? "noreply@fccl.com.pk";

        try
        {
            using var mail = new MailMessage(from, to)
            {
                Subject = $"[FCCL Inventory] {title}",
                Body = $"{message}\n\nEvent: {eventType}\nTimestamp (UTC): {DateTime.UtcNow:o}",
                IsBodyHtml = false
            };

            using var smtp = new SmtpClient(host, port)
            {
                EnableSsl = port == 587 || port == 465,
                Timeout = 5000
            };

            if (!string.IsNullOrWhiteSpace(user))
            {
                smtp.Credentials = new NetworkCredential(user, pass ?? "");
            }

            await smtp.SendMailAsync(mail);
            Record(eventType, "SMTP", to, "Delivered", $"Sent via {host}:{port}");
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "SMTP delivery failed for {EventType}", eventType);
            Record(eventType, "SMTP", to, "Failed", ex.Message);
        }
    }
}
