// Server-side bridge to the phone's generic `riffet.mobile.screen-agent` visual primitives. The
// screen-agent owns foreground/safety checks, zero-token frame differencing and low-latency gesture
// injection; this plugin owns game profiles, action lowering and the server-side grid/crop rendering.
//
// The pinned `@riffet/plugin-api` in riffet-plugins predates `PluginDevicesHost` / `host.devices`
// (the host member landed in Riffet 0.15). The structural types below mirror the runtime shapes so
// this package typechecks against the older SDK while `host.devices` works unchanged on Riffet >= 0.15.

import type { AgentToolContent, AgentToolResult, PluginHost } from '@riffet/plugin-api';
import { overlayGridFile } from './grid-overlay.js';
import type { SharpFactory } from './load-sharp.js';

export const SCREEN_AGENT_PLUGIN_ID = 'riffet.mobile.screen-agent';

/** One file the phone uploaded for a plugin call, materialized onto this server's disk. */
export interface PluginDeviceCallFile {
  fileId: string;
  /** Absolute path of a durable, named copy the plugin may read or pass on. */
  path: string;
  mimeType: string;
  name: string;
}

/** The settled outcome of a `plugin.call` forwarded to a paired phone. */
export interface PluginDeviceCallResult {
  ok: boolean;
  /** The device the call actually went to, even when the request named none. */
  deviceId: string;
  /** The plugin's JSON result when the call succeeded. */
  result?: Record<string, unknown>;
  /** Machine code for a refused, unreachable or failed call. */
  code?: string;
  message?: string;
  /** Files the device attached; their bytes are already materialized at `path`. */
  files?: PluginDeviceCallFile[];
}

/** What an in-process plugin may ask of the paired phones bound to a conversation. */
export interface PluginDevicesHost {
  listForSession?(sessionId: string): unknown[];
  invokePlugin(request: {
    sessionId: string;
    deviceId?: string;
    pluginId: string;
    op: string;
    args?: Record<string, unknown>;
    timeoutSeconds?: number;
    signal?: AbortSignal;
  }): Promise<PluginDeviceCallResult>;
}

/** The pinned SDK `PluginHost` plus the optional device bridge present on Riffet >= 0.15. */
export type HostWithDevices = PluginHost & { devices?: PluginDevicesHost };

export interface CallOptions {
  sessionId: string;
  deviceId?: string;
  signal: AbortSignal;
  timeoutSeconds?: number;
}

export async function invokeScreenAgent(host: HostWithDevices, op: string, args: Record<string, unknown>, options: CallOptions): Promise<PluginDeviceCallResult> {
  if (!host.devices) throw host.error('DEVICES_UNAVAILABLE', 'This server does not offer paired-device calls to plugins', 501);
  return host.devices.invokePlugin({
    sessionId: options.sessionId,
    ...(options.deviceId ? { deviceId: options.deviceId } : {}),
    pluginId: SCREEN_AGENT_PLUGIN_ID,
    op,
    args,
    ...(options.timeoutSeconds !== undefined ? { timeoutSeconds: options.timeoutSeconds } : {}),
    signal: options.signal,
  });
}

export function deviceFailure(call: PluginDeviceCallResult): AgentToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: `${call.code ?? 'DEVICE_ERROR'}: ${call.message ?? 'the phone could not complete the call'}` }],
  };
}

export function jsonResult(value: Record<string, unknown>, extraContent: AgentToolContent[] = []): AgentToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(value, null, 2) }, ...extraContent],
    structuredContent: value,
  };
}

/** The board frame the op named (`fileId`) or the first attached image. */
export function pickBoardImage(call: PluginDeviceCallResult): { fileId: string; path: string; mimeType: string } | undefined {
  const images = (call.files ?? []).filter(file => file.mimeType.startsWith('image/'));
  if (!images.length) return undefined;
  const wanted = call.result?.fileId;
  if (typeof wanted === 'string') return images.find(file => file.fileId === wanted) ?? images[0];
  return images[0];
}

/** Overlay the coordinate grid on the board frame and return an inline JPEG block. */
export async function gridImageBlock(path: string, sharpFactory?: SharpFactory): Promise<AgentToolContent | undefined> {
  try {
    const { data } = await overlayGridFile(path, {}, sharpFactory);
    return { type: 'image', data: data.toString('base64'), mimeType: 'image/jpeg' };
  } catch {
    return undefined;
  }
}

export function optionalDevice(args: Record<string, unknown>, error: PluginHost['error']): string | undefined {
  const value = args.device;
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || value.length > 120) throw error('INVALID_ARGUMENT', 'device must be a device id string of at most 120 characters', 400);
  return value;
}
