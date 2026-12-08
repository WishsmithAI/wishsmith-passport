// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Zero-Dependency RFC 6455 WebSocket Server Utility
 * Handles upgrade handshake, masked client frames (7/16/64-bit lengths),
 * ping/pong, close frames, and JSON broadcasts.
 */

import { createHash } from 'node:crypto';

const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

export function attachWebSocketServer(httpServer, { onConnection, onMessage, onClose } = {}) {
  const clients = new Set();

  function sendJson(socket, obj) {
    if (!socket || socket.destroyed || !socket.writable) return false;
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    socket.write(encodeFrame(0x1, payload));
    return true;
  }

  function broadcast(obj) {
    const frame = encodeFrame(0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
    for (const sock of clients) {
      if (!sock.destroyed && sock.writable) {
        sock.write(frame);
      }
    }
  }

  httpServer.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = createHash('sha1').update(`${key}${WS_MAGIC}`).digest('base64');
    socket.setNoDelay(true);
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '',
        '',
      ].join('\r\n')
    );

    clients.add(socket);
    let buffer = Buffer.alloc(0);

    const safeClose = () => {
      if (clients.delete(socket) && onClose) onClose(socket);
    };

    socket.on('close', safeClose);
    socket.on('error', safeClose);

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 2) {
        const b0 = buffer[0];
        const b1 = buffer[1];
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;

        if (payloadLen === 126) {
          if (buffer.length < 4) break;
          payloadLen = buffer.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (buffer.length < 10) break;
          payloadLen = Number(buffer.readBigUInt64BE(2));
          offset = 10;
        }

        const maskBytes = masked ? 4 : 0;
        if (buffer.length < offset + maskBytes + payloadLen) break;

        let maskKey = null;
        if (masked) {
          maskKey = buffer.subarray(offset, offset + 4);
          offset += 4;
        }

        const rawPayload = Buffer.from(buffer.subarray(offset, offset + payloadLen));
        buffer = buffer.subarray(offset + payloadLen);

        if (masked && maskKey) {
          for (let i = 0; i < rawPayload.length; i++) {
            rawPayload[i] ^= maskKey[i % 4];
          }
        }

        if (opcode === 0x8) {
          socket.end(encodeFrame(0x8, Buffer.alloc(0)));
          safeClose();
          return;
        }
        if (opcode === 0x9) {
          socket.write(encodeFrame(0xA, rawPayload));
          continue;
        }
        if (opcode === 0xA) {
          continue;
        }
        if (opcode === 0x1 || opcode === 0x2) {
          const text = rawPayload.toString('utf8');
          let parsed = null;
          try {
            parsed = JSON.parse(text);
          } catch {
            parsed = { raw: text };
          }
          if (onMessage) onMessage(socket, parsed);
        }
      }
    });

    if (onConnection) onConnection(socket, req);
  });

  return { clients, sendJson, broadcast };
}
