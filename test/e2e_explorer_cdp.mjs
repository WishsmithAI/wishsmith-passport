#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * End-to-End Headless Chrome CDP Verification for site/explorer.html
 * Verifies:
 *   1. Loads interactive RLVR Trace & Skill Explorer with 0 JS & 0 HTTP errors
 *   2. Verifies total trace count (>= 170) & Voyager skills count (>= 30)
 *   3. Clicks BLOCK filter (expects 21 hard-negative traces), searches DK-FLOAT-01,
 *      and captures docs/images/site_explorer_preview.png
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');
const SITE_DIR = join(ROOT, 'site');

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jsonl': 'application/x-ndjson; charset=utf-8',
  '.png': 'image/png',
};

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getFreePort() {
  const s = createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const port = s.address().port;
  await new Promise((r) => s.close(r));
  return port;
}

async function waitForCdpWs(port, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (r.ok) {
        const list = await r.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await sleep(150);
  }
  throw new Error('CDP timeout');
}

async function main() {
  const chromeBin = findChrome();
  assert.ok(chromeBin, 'Chrome/Edge binary required');
  assert.ok(existsSync(join(SITE_DIR, 'explorer.html')), 'site/explorer.html missing; run build_site.mjs first');

  const userDataDir = mkdtempSync(join(tmpdir(), 'passport-explorer-cdp-'));
  const srv = createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0].split('#')[0].replace(/^\/+/, '') || 'index.html';
    const filePath = resolve(SITE_DIR, cleanUrl);
    if (!filePath.startsWith(SITE_DIR) || !existsSync(filePath)) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const mime = MIME_MAP[extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    res.end(readFileSync(filePath));
  });

  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const httpPort = srv.address().port;
  const cdpPort = await getFreePort();

  const chrome = spawn(
    chromeBin,
    [
      '--headless=new',
      ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-setuid-sandbox'] : []),
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1280,720',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let ws = null;
  try {
    const wsUrl = await waitForCdpWs(cdpPort);
    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    let msgId = 1;
    const pending = new Map();
    const jsErrors = [];
    const failedHttp = [];

    ws.addEventListener('message', (evt) => {
      const data = JSON.parse(String(evt.data));
      if (data.id && pending.has(data.id)) {
        const { res, rej } = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) rej(new Error(data.error.message));
        else res(data.result || {});
        return;
      }
      if (data.method === 'Runtime.exceptionThrown') {
        jsErrors.push(data.params?.exceptionDetails?.text || 'Uncaught JS exception');
      } else if (data.method === 'Network.responseReceived') {
        const r = data.params?.response;
        if (r && r.status >= 400 && !/favicon\.ico/i.test(r.url || '')) {
          failedHttp.push(`${r.status} ${r.url}`);
        }
      }
    });

    const cdp = (method, params = {}) =>
      new Promise((res, rej) => {
        const id = msgId++;
        const timer = setTimeout(() => {
          pending.delete(id);
          rej(new Error(`CDP timeout: ${method}`));
        }, 20000);
        pending.set(id, {
          res: (v) => { clearTimeout(timer); res(v); },
          rej: (e) => { clearTimeout(timer); rej(e); },
        });
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evalJs = async (expression) => (await cdp('Runtime.evaluate', { expression, returnByValue: true })).result?.value;

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: `http://127.0.0.1:${httpPort}/explorer.html` });

    for (let i = 0; i < 30; i++) {
      if (await evalJs('Boolean(window.__PASSPORT_EXPLORER__)')) break;
      await sleep(150);
    }
    await sleep(300);

    const initial = await evalJs('window.__PASSPORT_EXPLORER__.getCounts()');
    assert.ok(initial.total >= 170, `Expected >= 170 traces, got ${initial.total}`);
    assert.ok(initial.skills >= 30, `Expected >= 30 skills, got ${initial.skills}`);

    await evalJs(`document.getElementById('btn-verdict-block').click()`);
    await sleep(150);
    const blockCounts = await evalJs('window.__PASSPORT_EXPLORER__.getCounts()');
    assert.equal(blockCounts.filtered, 21, `Expected 21 BLOCK traces, got ${blockCounts.filtered}`);
    const explorerUi = await evalJs(`(() => ({
      hasDownloadBtn: Boolean(document.getElementById('btn-download-filtered')),
      hasCopyBtn: Boolean(document.getElementById('btn-copy-trace')),
      jsonlLines: window.__PASSPORT_EXPLORER__.getFilteredJsonl().split('\\n').filter(Boolean).length,
    }))()`);
    assert.equal(explorerUi.hasDownloadBtn, true);
    assert.equal(explorerUi.hasCopyBtn, true);
    assert.equal(explorerUi.jsonlLines, blockCounts.filtered);

    await evalJs(`
      const s = document.getElementById('filter-search');
      s.value = 'DK-FLOAT-01';
      s.dispatchEvent(new Event('input'));
    `);
    await sleep(200);
    const floatCounts = await evalJs('window.__PASSPORT_EXPLORER__.getCounts()');
    assert.ok(floatCounts.filtered >= 1 && floatCounts.filtered < blockCounts.filtered);

    const outPath = join(ROOT, 'docs', 'images', 'site_explorer_preview.png');
    mkdirSync(join(ROOT, 'docs', 'images'), { recursive: true });
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(outPath, Buffer.from(shot.data, 'base64'));

    assert.deepEqual(jsErrors, [], `Explorer JS errors: ${jsErrors.join('; ')}`);
    assert.deepEqual(failedHttp, [], `Explorer HTTP errors: ${failedHttp.join('; ')}`);
    console.log(JSON.stringify({ ok: true, initial, blockFiltered: blockCounts.filtered, floatFiltered: floatCounts.filtered }));
  } finally {
    if (ws) ws.close();
    chrome.kill();
    await new Promise((r) => srv.close(r));
    await sleep(250);
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
