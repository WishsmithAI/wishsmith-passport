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
        [SerializeField] private bool autoReconnect = false;
        [SerializeField] private float reconnectIntervalSec = 2.5f;

        public event Action<string> OnRawMessage;
        public event Action OnConnected;
        public event Action OnDisconnected;

        private ClientWebSocket _ws;
        private CancellationTokenSource _cts;
        private readonly ConcurrentQueue<string> _inbox = new ConcurrentQueue<string>();
        private bool _connecting = false;
        private float _reconnectAccum = 0f;

        private async void Start()
        {
            if (autoConnect)
            {
                await ConnectAsync(wsUrl);
            }
        }

        public async Task ConnectAsync(string url = null)
        {
            if (_connecting) return;
            _connecting = true;
            try
            {
                if (!string.IsNullOrEmpty(url)) wsUrl = url;
                _cts?.Cancel();
                _ws?.Dispose();
                _cts = new CancellationTokenSource();
                _ws = new ClientWebSocket();
                await _ws.ConnectAsync(new Uri(wsUrl), _cts.Token);
                _reconnectAccum = 0f;
                OnConnected?.Invoke();
                _ = Task.Run(() => ReceiveLoopAsync(_cts.Token));
            }
            finally
            {
                _connecting = false;
            }
        }

        public async Task DisconnectAsync()
        {
            autoReconnect = false;
            _cts?.Cancel();
            if (_ws != null && _ws.State == WebSocketState.Open)
            {
                await _ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "client_disconnect", CancellationToken.None);
            }
            _ws?.Dispose();
            _ws = null;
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

        private async void Update()
        {
            while (_inbox.TryDequeue(out var json))
            {
                OnRawMessage?.Invoke(json);
            }
            if (autoReconnect && !_connecting && (_ws == null || _ws.State != WebSocketState.Open))
            {
                _reconnectAccum += Time.deltaTime;
                if (_reconnectAccum >= reconnectIntervalSec)
                {
                    _reconnectAccum = 0f;
                    try { await ConnectAsync(wsUrl); } catch { /* retry next interval */ }
                }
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

        public Task CoopListAsync()
        {
            return SendJsonAsync("{\"type\":\"coop_list\"}");
        }

        public Task UpdatePlayerAsync(float x, float y, float z, float lx = 0f, float ly = 0f, float lz = -1f)
        {
            return SendJsonAsync($"{{\"type\":\"player_update\",\"pos\":[{x},{y},{z}],\"look_dir\":[{lx},{ly},{lz}]}}");
        }

        public Task RequestRollbackAsync(string backupId = "latest")
        {
            return SendJsonAsync($"{{\"type\":\"rollback\",\"backup_id\":\"{EscapeJson(backupId)}\"}}");
        }

        public Task UndoPatchAsync()
        {
            return SendJsonAsync("{\"type\":\"undo_patch\"}");
        }

        public Task RedoPatchAsync()
        {
            return SendJsonAsync("{\"type\":\"redo\"}");
        }

        public Task JoinRoomAsync(string roomId, string peerId = null, string role = "co_builder")
        {
            var pid = string.IsNullOrEmpty(peerId) ? "unity_peer" : peerId;
            return SendJsonAsync($"{{\"type\":\"join_room\",\"room_id\":\"{EscapeJson(roomId)}\",\"peer_id\":\"{EscapeJson(pid)}\",\"role\":\"{EscapeJson(role)}\"}}");
        }

        public Task SaveSkillAsync(string specJson)
        {
            var body = string.IsNullOrWhiteSpace(specJson) ? "{}" : specJson;
            return SendJsonAsync($"{{\"type\":\"save_skill\",\"spec\":{body}}}");
        }

        public Task ImportSnapshotAsync(string snapshotJson)
        {
            var body = string.IsNullOrWhiteSpace(snapshotJson) ? "{}" : snapshotJson;
            return SendJsonAsync($"{{\"type\":\"import_snapshot\",\"snapshot\":{body}}}");
        }

        private void OnDestroy()
        {
            _cts?.Cancel();
            _ws?.Dispose();
        }
    }
}
