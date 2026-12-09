// SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Browser / Studio Web Adapter for Hardened Preview Sandbox (`adapters/web/preview-sandbox.mjs`)
 * Re-exports `<iframe sandbox="allow-scripts">` & Web Worker Three-Live exfiltration guards.
 */

export {
  BLOCKED_NETWORK_GLOBALS,
  PREVIEW_CSP_POLICY,
  PREVIEW_IFRAME_SANDBOX_ATTR,
  buildHardenedIframeMarkup,
  buildHardenedPreviewIframeHtml,
  buildHardenedWorkerSource,
  buildPreviewSandboxPrelude,
  scanPreviewCodeSecurity,
  wrapHardenedPreviewCode,
} from '../../src/core/preview_sandbox.mjs';
