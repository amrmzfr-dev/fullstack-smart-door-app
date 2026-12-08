using Microsoft.Extensions.Options;
using MQTTnet;
using MQTTnet.Protocol;
using SmartDoor.Api.Services;

namespace SmartDoor.Api.Mqtt;

public interface IGateMqttPublisher
{
    Task PublishAsync(string topic, string payload, bool retain, CancellationToken cancellationToken);
}

// Opens a short-lived connection to the gate broker to send one message (a
// button press, a silence command, a settings change). Kept apart from the
// long-lived listener so a button press never depends on its state.
public sealed class GateMqttPublisher(
    IOptions<GateOptions> options,
    ILogger<GateMqttPublisher> logger) : IGateMqttPublisher
{
    public async Task PublishAsync(string topic, string payload, bool retain, CancellationToken cancellationToken)
    {
        var mqtt = options.Value.Mqtt;
        if (string.IsNullOrWhiteSpace(mqtt.Host))
        {
            throw new InvalidOperationException("The gate is not set up (Gate:Mqtt:Host is empty).");
        }

        var factory = new MqttClientFactory();
        using var client = factory.CreateMqttClient();

        var builder = new MqttClientOptionsBuilder()
            .WithTcpServer(mqtt.Host, mqtt.Port)
            .WithClientId($"{mqtt.ClientId}-pub-{Guid.NewGuid():N}")
            .WithCleanSession(true);
        if (!string.IsNullOrWhiteSpace(mqtt.Username))
        {
            builder.WithCredentials(mqtt.Username, mqtt.Password);
        }

        await client.ConnectAsync(builder.Build(), cancellationToken);
        await client.PublishAsync(
            new MqttApplicationMessageBuilder()
                .WithTopic(topic)
                .WithPayload(payload)
                .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
                .WithRetainFlag(retain)
                .Build(),
            cancellationToken);
        await client.DisconnectAsync(new MqttClientDisconnectOptions(), cancellationToken);

        logger.LogInformation("Gate: published to {Topic} (retain={Retain})", topic, retain);
    }
}
