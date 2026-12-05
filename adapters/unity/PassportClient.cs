using System;
using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

namespace Wishsmith.Passport
{
    /// <summary>
    /// Wishsmith Agent Passport — Unity Drop-In Client (wishsmith.passport/1).
    /// Streams non-blocking WebSocket updates onto Unity's main Update() loop.
    /// </summary>
    public class PassportClient : MonoBehaviour
    {
        [SerializeField] private string wsUrl = "ws://127.0.0.1:47812/";
        [SerializeField] private bool autoConnect = false;

        public event Action<string> OnRawMessage;
        public event Action OnConnected;
        public event Action OnDisconnected;

        private ClientWebSocket _ws;
        private CancellationTokenSource _cts;
        private readonly ConcurrentQueue<string> _inbox = new ConcurrentQueue<string>();

        private async void Start()
        {
            if (autoConnect)
            {
                await ConnectAsync(wsUrl);
            }
        }

        public async Task ConnectAsync(string url = null)
        {
            if (!string.IsNullOrEmpty(url)) wsUrl = url;
            _cts = new CancellationTokenSource();
            _ws = new ClientWebSocket();
            await _ws.ConnectAsync(new Uri(wsUrl), _cts.Token);
            OnConnected?.Invoke();
            _ = Task.Run(() => ReceiveLoopAsync(_cts.Token));
        }

        private async Task ReceiveLoopAsync(CancellationToken token)
        {
            var buf = new byte[16384];
            var sb = new StringBuilder();
            try
            {
                while (_ws != null && _ws.State == WebSocketState.Open && !token.IsCancellationRequested)
                {
                    var result = await _ws.ReceiveAsync(new ArraySegment<byte>(buf), token);
                    if (result.MessageType == WebSocketMessageType.Close)
                    {
                        await _ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None);
                        break;
                    }
                    sb.Append(Encoding.UTF8.GetString(buf, 0, result.Count));
                    if (result.EndOfMessage)
                    {
                        _inbox.Enqueue(sb.ToString());
                        sb.Clear();
                    }
                }
            }
            catch (Exception)
            {
                // Handled by disconnect callback
            }
            finally
            {
                OnDisconnected?.Invoke();
            }
        }

        private void Update()
        {
            while (_inbox.TryDequeue(out var json))
            {
                OnRawMessage?.Invoke(json);
            }
        }

        public async Task SendJsonAsync(string json)
        {
            if (_ws == null || _ws.State != WebSocketState.Open) return;
            var bytes = Encoding.UTF8.GetBytes(json);
            await _ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, _cts.Token);
        }

        private static string EscapeJson(string s)
        {
            return string.IsNullOrEmpty(s) ? "" : s.Replace("\\", "\\\\").Replace("\"", "\\\"");
        }

        public Task SendPromptAsync(string prompt)
        {
            return SendJsonAsync($"{{\"type\":\"prompt\",\"prompt\":\"{EscapeJson(prompt)}\"}}");
        }

        public Task PreviewSkillAsync(string skill, string paramsJson = "{}")
        {
            var body = string.IsNullOrWhiteSpace(paramsJson) ? "{}" : paramsJson;
            return SendJsonAsync($"{{\"type\":\"preview_skill\",\"skill\":\"{EscapeJson(skill)}\",\"params\":{body}}}");
        }

        public Task ExecuteSkillAsync(string skill, string paramsJson = "{}")
        {
            var body = string.IsNullOrWhiteSpace(paramsJson) ? "{}" : paramsJson;
            return SendJsonAsync($"{{\"type\":\"execute_skill\",\"skill\":\"{EscapeJson(skill)}\",\"params\":{body}}}");
        }

        public Task RegisterHookAsync(string hookJson)
        {
            var body = string.IsNullOrWhiteSpace(hookJson) ? "{}" : hookJson;
            return SendJsonAsync($"{{\"type\":\"register_hook\",\"hook\":{body}}}");
        }

        public Task SendTelemetryAsync(string telemetryJson)
        {
            var body = string.IsNullOrWhiteSpace(telemetryJson) ? "{}" : telemetryJson;
            return SendJsonAsync($"{{\"type\":\"telemetry\",\"telemetry\":{body}}}");
        }

        public Task CoopRegisterAsync(string agentId, int minX, int minZ, int maxX, int maxZ)
        {
            return SendJsonAsync($"{{\"type\":\"coop_register\",\"agent_id\":\"{EscapeJson(agentId)}\",\"yard_bounds\":{{\"min\":[{minX},{minZ}],\"max\":[{maxX},{maxZ}]}}}}");
        }

        public Task CoopExecuteAsync(string agentId, string skill, string paramsJson = "{}")
        {
            var body = string.IsNullOrWhiteSpace(paramsJson) ? "{}" : paramsJson;
            return SendJsonAsync($"{{\"type\":\"coop_execute\",\"agent_id\":\"{EscapeJson(agentId)}\",\"skill\":\"{EscapeJson(skill)}\",\"params\":{body}}}");
        }

        public Task CoopUndoAsync(string agentId)
        {
            return SendJsonAsync($"{{\"type\":\"coop_undo\",\"agent_id\":\"{EscapeJson(agentId)}\"}}");
        }

        public Task ComposeVillageAsync(string theme = "cozy_meadow")
        {
            return SendJsonAsync($"{{\"type\":\"compose_village\",\"theme\":\"{EscapeJson(theme)}\"}}");
        }

        public Task PatchBlueprintAsync(string blueprintId, string patchJson = "{}")
        {
            var body = string.IsNullOrWhiteSpace(patchJson) ? "{}" : patchJson;
            return SendJsonAsync($"{{\"type\":\"patch_blueprint\",\"blueprint_id\":\"{EscapeJson(blueprintId)}\",\"patch\":{body}}}");
        }

        public Task RequestStateAsync()
        {
            return SendJsonAsync("{\"type\":\"get_state\"}");
        }

        public Task RequestRollbackAsync(string backupId = "latest")
        {
            return SendJsonAsync($"{{\"type\":\"rollback\",\"backup_id\":\"{EscapeJson(backupId)}\"}}");
        }

        private void OnDestroy()
        {
            _cts?.Cancel();
            _ws?.Dispose();
        }
    }
}
