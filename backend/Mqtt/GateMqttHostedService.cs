using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using MQTTnet;
using MQTTnet.Protocol;
using SmartDoor.Api.Data;
using SmartDoor.Api.Models;
using SmartDoor.Api.Services;

namespace SmartDoor.Api.Mqtt;

// Long-lived link to the gate devices' broker.
//
// Always: records device status, gate position, and receiver confirmations.
//
// Gate:Primary = false (old gate app still running): watch only. The old app
// turns each trigger into a buzzer command; this service reads those buzzer
// commands to fill its own event log, so the buzzer only ever gets one command.
// It also does not send device settings or firmware notices.
//
// Gate:Primary = true (old gate app switched off): this service runs the alarm
// chain itself (trigger -> log -> buzzer) and sends settings and firmware
// notices to the devices whenever it (re)connects.
public sealed class GateMqttHostedService(
    IServiceScopeFactory scopeFactory,
    IOptions<GateOptions> options,
    IGateStateStore state,
    GateFirmwareFiles firmwareFiles,
    ILogger<GateMqttHostedService> logger) : BackgroundService
{
    private static readonly JsonSerializerOptions ReadJson = new() { PropertyNameCaseInsensitive = true };
    private static readonly JsonSerializerOptions WriteJson = new(JsonSerializerDefaults.Web);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var settings = options.Value;
        if (!settings.Enabled)
        {
            logger.LogInformation("Gate: Gate:Mqtt:Host is empty, gate features are off");
            return;
        }

        var primary = settings.Primary;
        logger.LogInformation("Gate: starting in {Mode} mode", primary ? "primary" : "watch-only");

        var factory = new MqttClientFactory();
        using var client = factory.CreateMqttClient();

        client.ApplicationMessageReceivedAsync += async args =>
        {
            try
            {
                var payload = args.ApplicationMessage.ConvertPayloadToString();
                if (payload is null)
                {
                    return;
                }

                var topic = args.ApplicationMessage.Topic;
                var retained = args.ApplicationMessage.Retain;

                if (topic == GateMqttTopics.Trigger && primary)
                {
                    await HandleTriggerAsync(payload, client, stoppingToken);
                }
                else if (topic == GateMqttTopics.Buzzer && !primary)
                {
                    await HandleBuzzerFromOldAppAsync(payload, retained, stoppingToken);
                }
                else if (topic == GateMqttTopics.ReceiverAck)
                {
                    await HandleReceiverAckAsync(payload, stoppingToken);
                }
                else if (GateMqttTopics.DeviceFromStatusTopic(topic) is { } device)
                {
                    var status = JsonSerializer.Deserialize<GateDeviceStatusPayload>(payload, ReadJson);
                    if (status is not null)
                    {
                        await state.SetDeviceStatusAsync(device, status.Online, status.Version, status.Ip);
                    }
                }
                else if (topic == GateMqttTopics.PositionTelemetry)
                {
                    var t = JsonSerializer.Deserialize<GatePositionTelemetryPayload>(payload, ReadJson);
                    if (t is not null)
                    {
                        await state.SetPositionAsync(t.RawAngle, t.CumulativeTicks, t.PercentOpen, t.PositionKnown, t.MagnetOk);
                    }
                }
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Gate: failed to handle an MQTT message");
            }
        };

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (!client.IsConnected)
                {
                    var builder = new MqttClientOptionsBuilder()
                        .WithTcpServer(settings.Mqtt.Host, settings.Mqtt.Port)
                        .WithClientId(settings.Mqtt.ClientId)
                        .WithCleanSession(false);
                    if (!string.IsNullOrWhiteSpace(settings.Mqtt.Username))
                    {
                        builder.WithCredentials(settings.Mqtt.Username, settings.Mqtt.Password);
                    }

                    await client.ConnectAsync(builder.Build(), stoppingToken);

                    var topics = new List<string>
                    {
                        GateMqttTopics.ReceiverAck,
                        GateMqttTopics.DeviceStatusWildcard,
                        GateMqttTopics.PositionTelemetry,
                        primary ? GateMqttTopics.Trigger : GateMqttTopics.Buzzer,
                    };
                    var subscribe = factory.CreateSubscribeOptionsBuilder();
                    foreach (var t in topics)
                    {
                        subscribe.WithTopicFilter(f => f.WithTopic(t).WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce));
                    }

                    await client.SubscribeAsync(subscribe.Build(), stoppingToken);
                    logger.LogInformation("Gate: connected to {Host}:{Port}", settings.Mqtt.Host, settings.Mqtt.Port);

                    if (primary)
                    {
                        await PublishFirmwareManifestsAsync(client, stoppingToken);
                        await PublishDeviceConfigsAsync(client, stoppingToken);
                    }
                }

                await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Gate: MQTT connection failed, retrying in 5 seconds");
                await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            }
        }

        if (client.IsConnected)
        {
            await client.DisconnectAsync(new MqttClientDisconnectOptions(), CancellationToken.None);
        }
    }

    // Primary mode: the gate sensor tripped or cleared. Log it, then tell the buzzer.
    private async Task HandleTriggerAsync(string payloadText, IMqttClient client, CancellationToken ct)
    {
        var payload = JsonSerializer.Deserialize<GateTriggerPayload>(payloadText, ReadJson);
        if (payload?.Event is not ("on" or "off"))
        {
            logger.LogWarning("Gate: ignoring trigger with unknown event");
            return;
        }

        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var gateEvent = new GateEvent { Id = Guid.NewGuid(), Event = payload.Event, Timestamp = DateTime.UtcNow };
        db.GateEvents.Add(gateEvent);
        await db.SaveChangesAsync(ct);

        var alertActive = payload.Event == "on";
        await state.SetAlertAsync(alertActive);

        await client.PublishAsync(
            new MqttApplicationMessageBuilder()
                .WithTopic(GateMqttTopics.Buzzer)
                .WithPayload(JsonSerializer.Serialize(new GateBuzzerPayload(alertActive, gateEvent.Id)))
                .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
                .WithRetainFlag(true)
                .Build(),
            ct);

        gateEvent.RelayedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    // Watch-only mode: the old gate app just told the buzzer something. Use its
    // event id so the receiver's confirmation matches our log row too.
    private async Task HandleBuzzerFromOldAppAsync(string payloadText, bool retained, CancellationToken ct)
    {
        var payload = JsonSerializer.Deserialize<GateBuzzerPayload>(payloadText, ReadJson);
        if (payload is null || payload.EventId == Guid.Empty)
        {
            return;
        }

        await state.SetAlertAsync(payload.On);

        // A retained message on connect is an old command, not a new event.
        if (retained)
        {
            return;
        }

        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (await db.GateEvents.AnyAsync(e => e.Id == payload.EventId, ct))
        {
            return;
        }

        var now = DateTime.UtcNow;
        db.GateEvents.Add(new GateEvent
        {
            Id = payload.EventId,
            Event = payload.On ? "on" : "off",
            Timestamp = now,
            RelayedAt = now,
        });
        await db.SaveChangesAsync(ct);
    }

    private async Task HandleReceiverAckAsync(string payloadText, CancellationToken ct)
    {
        var payload = JsonSerializer.Deserialize<GateReceiverAckPayload>(payloadText, ReadJson);
        if (payload is null || payload.EventId == Guid.Empty)
        {
            return;
        }

        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var gateEvent = await db.GateEvents.FirstOrDefaultAsync(e => e.Id == payload.EventId, ct);
        if (gateEvent is null)
        {
            return;
        }

        gateEvent.ReceiverConfirmedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    // Devices get the current firmware notice (retained) as soon as they connect.
    private async Task PublishFirmwareManifestsAsync(IMqttClient client, CancellationToken ct)
    {
        foreach (var device in RedisGateStateStore.Devices)
        {
            var manifestJson = await firmwareFiles.ReadManifestJsonAsync(device, ct);
            if (manifestJson is not null)
            {
                await PublishRetainedAsync(client, GateMqttTopics.FirmwareLatest(device), manifestJson, ct);
            }
        }
    }

    // Re-send stored settings on every (re)connect, so a device coming online
    // always gets the current settings.
    private async Task PublishDeviceConfigsAsync(IMqttClient client, CancellationToken ct)
    {
        await PublishRetainedAsync(client, GateMqttTopics.DeviceConfig("receiver"),
            JsonSerializer.Serialize(await state.GetReceiverConfigAsync(), WriteJson), ct);
        await PublishRetainedAsync(client, GateMqttTopics.DeviceConfig("transmitter"),
            JsonSerializer.Serialize(await state.GetTransmitterConfigAsync(), WriteJson), ct);
        await PublishRetainedAsync(client, GateMqttTopics.DeviceConfig("position"),
            JsonSerializer.Serialize(await state.GetPositionConfigAsync(), WriteJson), ct);
    }

    private static Task PublishRetainedAsync(IMqttClient client, string topic, string payload, CancellationToken ct) =>
        client.PublishAsync(
            new MqttApplicationMessageBuilder()
                .WithTopic(topic)
                .WithPayload(payload)
                .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
                .WithRetainFlag(true)
                .Build(),
            ct);
}
