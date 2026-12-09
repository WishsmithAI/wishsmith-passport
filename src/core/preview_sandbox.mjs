// SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Passport — Studio Preview Iframe & Web Worker Hardened Sandbox
 * (`src/core/preview_sandbox.mjs`)
 *
 * Implements Three-Live exfiltration defense for `<iframe sandbox="allow-scripts">`
 * and Web Worker preview execution paths:
 *   1. Strict `sandbox="allow-scripts"` (forbids `allow-same-origin`, `allow-top-navigation`, `allow-popups`).
 *   2. Strict Content-Security-Policy (`connect-src 'none'; default-src 'none'; script-src 'unsafe-inline'`).
 *   3. Strips & shadows `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`,
 *      `navigator.sendBeacon`, and (in Workers) `importScripts` on `globalThis`/`window`/`self`.
 *   4. Blocks dynamic `import(...)` both statically (Three-Live defense scanner) and at
 *      runtime (`importModuleDynamically` hook in VM isolation + CSP).
 */

export const PREVIEW_IFRAME_SANDBOX_ATTR = 'allow-scripts';

export const PREVIEW_CSP_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

export const BLOCKED_NETWORK_GLOBALS = Object.freeze([
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'importScripts',
]);

/**
 * Strip single-line comments, multi-line comments, and string literals so static
 * dynamic-import detection inspects executable code only.
 */
function stripJsCommentsAndStrings(src) {
  let out = '';
  let i = 0;
  const s = String(src || '');
  while (i < s.length) {
    const ch = s[i];
    const next = s[i + 1];
    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < s.length && s[i] !== '\n') i++;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++;
      i += 2;
      out += ' ';
      continue;
    }
    // Quoted strings (single / double)
    if (ch === '"' || ch === "'") {
      const q = ch;
      i++;
      while (i < s.length) {
        if (s[i] === '\\') {
          i += 2;
          continue;
        }
        if (s[i] === q) {
          i++;
          break;
        }
        i++;
      }
      out += '""';
      continue;
    }
    // Template literals (preserve ${...} expressions so dynamic import inside template interpolation is still caught!)
    if (ch === '`') {
      i++;
      out += '""';
      while (i < s.length) {
        if (s[i] === '\\') {
          i += 2;
          continue;
        }
        if (s[i] === '$' && s[i + 1] === '{') {
          i += 2;
          let depth = 1;
          let expr = '';
          while (i < s.length && depth > 0) {
            if (s[i] === '{') depth++;
            else if (s[i] === '}') {
              depth--;
              if (depth === 0) {
                i++;
                break;
              }
            }
            expr += s[i++];
          }
          out += ' ' + stripJsCommentsAndStrings(expr) + ' ';
          continue;
        }
        if (s[i] === '`') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/**
 * Static Three-Live defense guard: detects disallowed dynamic `import(...)` expressions
 * (and `import.meta` network loaders) in untrusted Studio preview code.
 */
export function scanPreviewCodeSecurity(userCode) {
  const code = String(userCode || '');
  const stripped = stripJsCommentsAndStrings(code);
  const violations = [];

  // Match dynamic import(...) calls (not member accesses like obj.import(...))
  const dynImportRx = /(^|[^.$\w])import\s*\(/g;
  if (dynImportRx.test(stripped)) {
    violations.push({
      code: 'SANDBOX-DYNAMIC-IMPORT',
      detail: 'Dynamic import() is blocked inside the Wishsmith Studio preview sandbox (Three-Live defense)',
    });
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}

/**
 * Generates the runtime lockdown prelude injected at the top of `<iframe sandbox="allow-scripts">`
 * and Web Worker preview scripts to permanently strip and shadow network/exfiltration primitives.
 */
export function buildPreviewSandboxPrelude({ worker = false } = {}) {
  const targets = worker
    ? ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts']
    : ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'];

  return `(function __wishsmithSandboxLockdown__() {
  'use strict';
  var blockedError = function(apiName) {
    return function __blockedSandboxApi__() {
      throw new SecurityErrorOrError(apiName);
    };
  };
  function SecurityErrorOrError(apiName) {
    var err = new Error('SANDBOX_BLOCKED: ' + apiName + ' is disabled in Wishsmith Studio preview sandbox');
    err.name = 'SandboxSecurityError';
    err.code = 'SANDBOX_EXFIL_BLOCKED';
    return err;
  }
  var root = typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window);
  var blockedNames = ${JSON.stringify(targets)};
  for (var i = 0; i < blockedNames.length; i++) {
    var name = blockedNames[i];
    var stub = blockedError(name);
    try {
      Object.defineProperty(root, name, {
        value: stub,
        writable: false,
        configurable: false,
        enumerable: false,
      });
    } catch (_e) {
      try { root[name] = stub; } catch (_e2) {}
    }
  }
  if (root.navigator && typeof root.navigator === 'object') {
    try {
      Object.defineProperty(root.navigator, 'sendBeacon', {
        value: blockedError('navigator.sendBeacon'),
        writable: false,
        configurable: false,
      });
    } catch (_e3) {}
  }
})();`;
}

/**
 * Wraps untrusted preview code in a strict shadow closure where `fetch`, `XMLHttpRequest`,
 * `WebSocket`, `EventSource`, and `importScripts` are shadowed by throwing guards, after
 * rejecting any dynamic `import(...)` calls (Three-Live defense).
 */
export function wrapHardenedPreviewCode(userCode, { worker = false } = {}) {
  const scan = scanPreviewCodeSecurity(userCode);
  if (!scan.ok) {
    const err = new Error(scan.violations[0].detail);
    err.code = scan.violations[0].code;
    err.violations = scan.violations;
    throw err;
  }

  const prelude = buildPreviewSandboxPrelude({ worker });
  return `${prelude}
(function(fetch, XMLHttpRequest, WebSocket, EventSource, importScripts) {
  'use strict';
${String(userCode || '')}
})(
  globalThis.fetch,
  globalThis.XMLHttpRequest,
  globalThis.WebSocket,
  globalThis.EventSource,
  ${worker ? 'globalThis.importScripts' : 'function() { throw new Error("SANDBOX_BLOCKED: importScripts is disabled"); }'}
);`;
}

/**
 * Builds hardened HTML for `<iframe sandbox="allow-scripts" srcdoc="...">`.
 */
export function buildHardenedPreviewIframeHtml(userCode, { title = 'Wishsmith Studio Preview' } = {}) {
  const wrappedJs = wrapHardenedPreviewCode(userCode, { worker: false });
  const safeTitle = String(title).replace(/[<>&"]/g, '');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP_POLICY}">
  <title>${safeTitle}</title>
  <style>html, body { margin: 0; padding: 0; overflow: hidden; background: #0f172a; }</style>
</head>
<body>
  <canvas id="preview-canvas" width="960" height="540"></canvas>
  <script>
${wrappedJs}
  </script>
</body>
</html>`;
}

/**
 * Builds the `<iframe sandbox="allow-scripts" ...>` element markup string.
 */
export function buildHardenedIframeMarkup(userCode, opts = {}) {
  const html = buildHardenedPreviewIframeHtml(userCode, opts);
  const escapedSrcdoc = html.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<iframe sandbox="${PREVIEW_IFRAME_SANDBOX_ATTR}" referrerpolicy="no-referrer" srcdoc="${escapedSrcdoc}"></iframe>`;
}

/**
 * Builds hardened Web Worker source code with all network/exfiltration globals stripped/shadowed
 * and dynamic `import()` rejected.
 */
export function buildHardenedWorkerSource(userCode) {
  return wrapHardenedPreviewCode(userCode, { worker: true });
}

/**
 * Executes preview code inside an isolated Node VM sandbox matching the hardened
 * `<iframe sandbox="allow-scripts">` / Web Worker security boundary.
 * Blocks `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `importScripts`,
 * `navigator.sendBeacon`, and dynamic `import()` (`Three-Live` defense).
 */
export async function executeInHardenedPreviewSandbox(
  userCode,
  { worker = false, timeoutMs = 1500, globals = {}, skipStaticDynamicImportCheck = false } = {},
) {
  if (!skipStaticDynamicImportCheck) {
    const scan = scanPreviewCodeSecurity(userCode);
    if (!scan.ok) {
      return {
        ok: false,
        blocked: true,
        code: scan.violations[0].code,
        error: scan.violations[0].detail,
        violations: scan.violations,
      };
    }
  }

  const logs = [];
  const sandboxObj = {
    console: {
      log: (...a) => logs.push(a.map(String).join(' ')),
      warn: (...a) => logs.push(a.map(String).join(' ')),
      error: (...a) => logs.push(a.map(String).join(' ')),
    },
    navigator: {},
    Math,
    Date,
    JSON,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Promise,
    Uint8Array,
    Float32Array,
    __previewResult: undefined,
    ...globals,
  };
  sandboxObj.globalThis = sandboxObj;
  if (worker) {
    sandboxObj.self = sandboxObj;
  } else {
    sandboxObj.window = sandboxObj;
    sandboxObj.self = sandboxObj;
  }

  const vm = await import('node:vm');
  const context = vm.createContext(sandboxObj);
  const prelude = buildPreviewSandboxPrelude({ worker });
  const wrapped = skipStaticDynamicImportCheck
    ? `${prelude}\n(async function(fetch, XMLHttpRequest, WebSocket, EventSource, importScripts) {\n'use strict';\n${String(userCode || '')}\n})(globalThis.fetch, globalThis.XMLHttpRequest, globalThis.WebSocket, globalThis.EventSource, globalThis.importScripts);`
    : `${prelude}\n(async function(fetch, XMLHttpRequest, WebSocket, EventSource, importScripts) {\n'use strict';\n${String(userCode || '')}\n})(globalThis.fetch, globalThis.XMLHttpRequest, globalThis.WebSocket, globalThis.EventSource, globalThis.importScripts);`;

  try {
    const script = new vm.Script(wrapped, {
      filename: worker ? 'studio-preview-worker.js' : 'studio-preview-iframe.js',
      importModuleDynamically: () => {
        const err = new Error('SANDBOX_BLOCKED: dynamic import() is disabled in Wishsmith Studio preview sandbox');
        err.name = 'SandboxSecurityError';
        err.code = 'SANDBOX_DYNAMIC_IMPORT';
        return Promise.reject(err);
      },
    });
    const out = script.runInContext(context, { timeout: timeoutMs });
    const value = out && typeof out.then === 'function' ? await out : out;
    return {
      ok: true,
      blocked: false,
      result: sandboxObj.__previewResult !== undefined ? sandboxObj.__previewResult : value,
      logs,
    };
  } catch (err) {
    const msg = String(err?.message || err);
    const rawCode = String(err?.code || '');
    let code = 'SANDBOX_RUNTIME_ERROR';
    if (
      rawCode === 'SANDBOX_DYNAMIC_IMPORT' ||
      rawCode === 'SANDBOX-DYNAMIC-IMPORT' ||
      rawCode === 'ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING_FLAG' ||
      rawCode === 'ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING' ||
      /dynamic import|import\(\)/i.test(msg)
    ) {
      code = 'SANDBOX_DYNAMIC_IMPORT';
    } else if (rawCode === 'SANDBOX_EXFIL_BLOCKED' || /SANDBOX_BLOCKED/i.test(msg)) {
      code = 'SANDBOX_EXFIL_BLOCKED';
    }
    return {
      ok: false,
      blocked: code === 'SANDBOX_EXFIL_BLOCKED' || code === 'SANDBOX_DYNAMIC_IMPORT',
      code,
      error: msg,
      logs,
    };
  }
}
