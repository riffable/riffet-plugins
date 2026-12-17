import type { AgentToolContent, AgentToolContext, AgentToolDefinition, AgentToolGroup, AgentToolResult, PluginHost } from '@riffet/plugin-api';
import { decodeActions } from './actions.js';
import { deviceFailure, gridImageBlock, invokeScreenAgent, jsonResult, optionalDevice, pickBoardImage, SCREEN_AGENT_PLUGIN_ID, type HostWithDevices } from './bridge.js';
import {
  CROP_MAX_COUNT,
  cropRoisFromFile,
  parseCropRoi,
  parseCropRois,
  resolveCropPlan,
  type CropRoi,
} from './crop-rois.js';
import { buildGameHelp, GAME_HELP_IDS } from './game-help.js';
import type { SharpFactory } from './load-sharp.js';
import {
  GENERIC,
  openProfileStore,
  ProfileValidationError,
  type GameProfile,
  type RectNorm,
} from './profiles.js';

export const TURN_GAME_TOOL_GROUP = 'riffet.mobile-turn-game/turn-game';

/** Optional seams for deterministic tests; production leaves both undefined to load sharp/host. */
export interface ToolDeps {
  sharpFactory?: SharpFactory;
}

/** Generic visual primitives the phone's screen-agent must declare in its `status.ops`. */
const VISUAL_PRIMITIVE_OPS = ['capture_frame', 'wait_visual', 'act_gestures'] as const;

const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false,
});

const deviceProp = { device: { type: 'string', description: 'Paired device id. Omit when the conversation has exactly one bound phone.' } };
const drawGridProp = { drawGrid: { type: 'boolean', description: 'Overlay the 0–999 coordinate grid on the board image (default true). Set false for the raw frame.' } };

const cropRoisProp = {
  cropRois: {
    type: 'array', maxItems: CROP_MAX_COUNT,
    description: 'Normalized 0–999 rects to crop from the original frame and return as extra HD image blocks, e.g. the hand cards for small-text reading. Each item: {label?, left, top, right, bottom}.',
    items: {
      type: 'object', additionalProperties: false,
      properties: {
        label: { type: 'string', maxLength: 48 },
        left: { type: 'number', minimum: 0, maximum: 999 },
        top: { type: 'number', minimum: 0, maximum: 999 },
        right: { type: 'number', minimum: 0, maximum: 999 },
        bottom: { type: 'number', minimum: 0, maximum: 999 },
      },
      required: ['left', 'top', 'right', 'bottom'],
    },
  },
};
const includeHandCropProp = {
  includeHandCrop: { type: 'boolean', description: 'Also crop the resolved profile handRoi and boardRoi from the original frame as extra HD image blocks (default false).' },
};
const cropGridProp = {
  cropGrid: { type: 'boolean', description: 'Overlay a local 0–999 grid on each cropped image (default false). The board image already carries the global grid.' },
};

const lumaConditionProp = {
  lumaCondition: {
    type: 'object', additionalProperties: false,
    description: 'Deterministic turn gate: wait until the ROI mean luma (0–255) crosses threshold. mode "above" for a lit End Turn/Play button, "below" for a dimmed one. Omit roi to use the profile turnButtonRoi (or the first watch ROI).',
    properties: {
      roi: { type: 'object', additionalProperties: true, description: '{left,top,right,bottom} in 0..999 (or [l,t,r,b]); defaults to the profile turnButtonRoi.' },
      mode: { type: 'string', enum: ['above', 'below'] },
      threshold: { type: 'number', minimum: 0, maximum: 255 },
    },
    required: ['mode', 'threshold'],
  },
};

const actionSchema = {
  type: 'object', additionalProperties: true,
  description: [
    'One semantic card action; the server lowers it to generic screen-agent gestures.',
    'Coordinates are normalized 0–999 (see the grid image) and accept {x,y} or [x,y].',
    'tap/click: {type:"tap", point, holdMs?, label?}',
    'drag_card/drag/swipe: {type:"drag_card", from, to, arcHeight?, durationMs?, label?}',
    'select_and_play/multi_tap/select: {type:"select_and_play", cardPoints:[...], confirmPoint, tapDelayMs?}',
    'wait_stable/wait: {type:"wait_stable", roi?, timeoutMs?}',
    'CamelCase, snake_case and common aliases (dragCard, card_points, …) are accepted.',
  ].join(' '),
};

export const TOOLS: readonly AgentToolDefinition[] = [
  {
    name: 'game_observe_board',
    description: 'Capture the current turn-based card-game board via the phone generic screen-agent and return it with a 0–999 coordinate grid overlaid (lines/labels every 100). The server matches the calibrated profile for the foreground package (or the given profileId) and names it; use the grid to read tap/drag coordinates. The game app must be allowed in the unified phone-control permissions.',
    inputSchema: object({
      ...deviceProp,
      profileId: { type: 'string', description: 'Built-in or custom profile id (hearthstone, doudizhu, mahjong, generic). Defaults to the profile matching the foreground package.' },
      maxEdge: { type: 'integer', minimum: 64, maximum: 4096, description: 'Capture long edge in pixels (default 1024).' },
      ...drawGridProp,
      ...cropRoisProp,
      ...includeHandCropProp,
      ...cropGridProp,
    }),
  },
  {
    name: 'game_wait_turn',
    description: 'Wait via the phone screen-agent until the watched board regions change (it becomes the Agent\'s turn / a new state), then return the change ratio and the latest board frame with the coordinate grid. Defaults come from the matched profile: turnWatchRois, minChangeRatio and the turn-button luma ROI.',
    inputSchema: object({
      ...deviceProp,
      profileId: { type: 'string' },
      rois: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'Rects {left,top,right,bottom} in 0..999 (or [l,t,r,b]). Defaults to the profile turn-watch regions.' },
      minChangeRatio: { type: 'number', minimum: 0, maximum: 1, description: 'Pixel-change threshold (default from profile, ~0.04–0.05).' },
      timeoutSeconds: { type: 'integer', minimum: 1, maximum: 100, description: 'How long to wait for a change (default 30).' },
      ...drawGridProp,
      ...lumaConditionProp,
      ...cropRoisProp,
      ...includeHandCropProp,
      ...cropGridProp,
    }),
  },
  {
    name: 'game_play',
    description: 'Execute a sequence of card actions through the phone screen-agent\'s exclusive gesture lease, then optionally capture the settled board with the coordinate grid. Semantic actions (tap, drag_card, select_and_play, wait_stable) are lowered to generic tap/arc_drag/multi_tap/wait_stable gestures; coordinates are normalized 0–999 as read from the grid image.',
    inputSchema: object({
      ...deviceProp,
      actions: { type: 'array', minItems: 1, maxItems: 64, items: actionSchema, description: 'Ordered semantic actions; each is lowered to generic gestures by the server.' },
      observeAfter: { type: 'boolean', description: 'Capture the board after the sequence settles (default true).' },
      settleMode: { type: 'string', enum: ['frame_stable', 'delay', 'none'], description: 'How to wait after actions (default frame_stable).' },
      settleMs: { type: 'integer', minimum: 1, maximum: 120000, description: 'Settle duration in ms for settleMode "delay" (and a hint for frame_stable).' },
      ...drawGridProp,
      ...cropRoisProp,
      ...includeHandCropProp,
      ...cropGridProp,
    }, ['actions']),
  },
  {
    name: 'game_profiles',
    description: 'List built-in and custom game profiles, or upsert one calibrated profile when upsert is given. This is pure server-side data persisted in the plugin state directory; profiles define package names, orientation, turn-watch ROIs, hand/board regions, the end-turn point and settle/change thresholds.',
    inputSchema: object({
      upsert: { type: 'object', additionalProperties: true, description: 'Profile to save: {id,name,packageNames[],orientation:"landscape"|"portrait",turnWatchRois[],handRoi?,boardRoi?,turnButtonRoi?,endTurnPoint?,defaultSettleMs?,minChangeRatio?}.' },
    }),
  },
  {
    name: 'game_status',
    description: 'Query the phone generic screen-agent status (declared visual ops, baseline, foreground package/activity) together with the server-side profile catalog. Reports a device failure in-band instead of throwing so the profile list stays usable.',
    inputSchema: object({ ...deviceProp }),
  },
  {
    name: 'game_help',
    description: 'Return the out-of-the-box playbook for reading grid coordinates, arc drags, select_and_play multi-card plays and wait_turn ROI/luma configuration for Hearthstone, Dou Dizhu or Mahjong. Call once before first play in a game.',
    inputSchema: object({
      game: { type: 'string', enum: [...GAME_HELP_IDS], description: 'Game id. Omit for the combined guide covering all three.' },
    }),
  },
];

function boolArg(args: Record<string, unknown>, key: string, error: PluginHost['error'], fallback: boolean): boolean {
  if (args[key] === undefined) return fallback;
  if (typeof args[key] !== 'boolean') throw error('INVALID_ARGUMENT', `${key} must be a boolean`, 400);
  return args[key] as boolean;
}

function intArg(args: Record<string, unknown>, key: string, min: number, max: number, error: PluginHost['error']): number | undefined {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw error('INVALID_ARGUMENT', `${key} must be an integer from ${min} to ${max}`, 400);
  }
  return value;
}

function stringArg(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  return typeof value === 'string' && value.trim() ? value : undefined;
}

interface CropRequest {
  explicit?: CropRoi[];
  includeHandCrop: boolean;
  cropGrid: boolean;
}

/** Validate the crop arguments up front; the combined cap accounts for up to two auto ROIs. */
function cropRequestArg(args: Record<string, unknown>, error: PluginHost['error']): CropRequest {
  const includeHandCrop = boolArg(args, 'includeHandCrop', error, false);
  const cropGrid = boolArg(args, 'cropGrid', error, false);
  let explicit: CropRoi[] | undefined;
  if (args.cropRois !== undefined) {
    try {
      explicit = parseCropRois(args.cropRois);
    } catch (e) {
      throw error('INVALID_ARGUMENT', e instanceof Error ? e.message : 'invalid cropRois', 400);
    }
    if (explicit.length + (includeHandCrop ? 2 : 0) > CROP_MAX_COUNT) {
      throw error('INVALID_ARGUMENT', `cropRois plus includeHandCrop may produce at most ${CROP_MAX_COUNT} crops`, 400);
    }
  }
  return { explicit, includeHandCrop, cropGrid };
}

function profileNotFoundResult(profileId: string): AgentToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: `PROFILE_NOT_FOUND: no custom or built-in profile with id '${profileId}'. Call game_profiles to list available ids.` }],
    structuredContent: { code: 'PROFILE_NOT_FOUND', profileId },
  };
}

/** Validate explicit wait ROIs (objects or arrays) without imposing the crop count cap. */
function parseWaitRois(raw: unknown, error: PluginHost['error']): RectNorm[] {
  if (!Array.isArray(raw) || raw.length === 0) throw error('INVALID_ARGUMENT', 'rois must be a non-empty array of rects', 400);
  try {
    return raw.map((item, index) => parseCropRoi(item, index));
  } catch (e) {
    throw error('INVALID_ARGUMENT', e instanceof Error ? e.message : 'invalid rois', 400);
  }
}

/** Normalize the luma gate and fill the default ROI from the profile / effective watch ROIs. */
function buildLumaCondition(
  raw: unknown,
  defaultRoi: RectNorm | undefined,
  error: PluginHost['error'],
): { roi: RectNorm; mode: 'above' | 'below'; threshold: number } | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw error('INVALID_ARGUMENT', 'lumaCondition must be an object {roi?, mode, threshold}', 400);
  }
  const condition = raw as Record<string, unknown>;
  if (condition.mode !== 'above' && condition.mode !== 'below') {
    throw error('INVALID_ARGUMENT', "lumaCondition.mode must be 'above' or 'below'", 400);
  }
  const threshold = condition.threshold;
  if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0 || threshold > 255) {
    throw error('INVALID_ARGUMENT', 'lumaCondition.threshold must be a number from 0 to 255', 400);
  }
  let roi: RectNorm | undefined;
  if (condition.roi !== undefined) {
    try {
      roi = parseCropRoi(condition.roi);
    } catch (e) {
      throw error('INVALID_ARGUMENT', e instanceof Error ? e.message : 'invalid lumaCondition.roi', 400);
    }
  } else if (defaultRoi) {
    roi = defaultRoi;
  } else {
    throw error('INVALID_ARGUMENT', 'lumaCondition.roi is required when the profile provides no default ROI', 400);
  }
  return { roi, mode: condition.mode, threshold };
}

async function withBoardImage(
  call: Awaited<ReturnType<typeof invokeScreenAgent>>,
  drawGrid: boolean,
  crop: CropRequest | undefined,
  profile: GameProfile | undefined,
  sharpFactory?: SharpFactory,
): Promise<AgentToolResult> {
  if (!call.ok) return deviceFailure(call);
  const value: Record<string, unknown> = { ...(call.result ?? {}) };
  if (profile) {
    // The server profile is the calibrated source of truth for game geometry.
    value.profileId = profile.id;
    value.orientation = profile.orientation;
    value.handRoi = profile.handRoi ?? null;
    value.boardRoi = profile.boardRoi ?? null;
    value.turnButtonRoi = profile.turnButtonRoi ?? null;
    value.endTurnPoint = profile.endTurnPoint ?? null;
  }

  const image = pickBoardImage(call);
  const blocks: AgentToolContent[] = [];

  if (drawGrid && image) {
    const block = await gridImageBlock(image.path, sharpFactory);
    value.gridOverlaid = Boolean(block);
    if (block) {
      blocks.push(block);
      value.coordinateSpace = 'normalized 0..999; lines every 100, labels are the coordinate values';
    }
  } else {
    value.gridOverlaid = false;
  }

  if (crop && image && (crop.explicit?.length || crop.includeHandCrop)) {
    // Feed the resolved profile geometry as the result source so custom calibrations drive auto crops.
    const geometrySource = profile
      ? { profileId: profile.id, handRoi: profile.handRoi ?? undefined, boardRoi: profile.boardRoi ?? undefined }
      : call.result;
    const plan = resolveCropPlan(crop.explicit, crop.includeHandCrop, profile?.id, geometrySource);
    if (plan.length) {
      const batch = await cropRoisFromFile(image.path, plan, { grid: crop.cropGrid }, sharpFactory);
      for (const item of batch.crops) {
        blocks.push({ type: 'image', data: item.data.toString('base64'), mimeType: 'image/jpeg' });
      }
      value.crops = batch.crops.map(item => ({
        label: item.label,
        roi: item.roi,
        width: item.width,
        height: item.height,
        sourceWidth: item.sourceWidth,
        sourceHeight: item.sourceHeight,
        grid: crop.cropGrid,
      }));
      if (batch.errors.length) value.cropErrors = batch.errors;
    }
  }

  return jsonResult(value, blocks);
}

function opsList(result: Record<string, unknown> | undefined): string[] {
  const ops = result?.ops;
  return Array.isArray(ops) ? ops.map(op => String(op)) : [];
}

export function toolGroup(host: HostWithDevices, deps: ToolDeps = {}): AgentToolGroup {
  const { sharpFactory } = deps;
  return {
    tools: TOOLS,
    async call(context: AgentToolContext, name: string, args: Record<string, unknown>): Promise<AgentToolResult> {
      const deviceId = optionalDevice(args, host.error);
      const base = { sessionId: context.sessionId, ...(deviceId ? { deviceId } : {}), signal: context.signal };

      if (name === 'game_observe_board') {
        const drawGrid = boolArg(args, 'drawGrid', host.error, true);
        const crop = cropRequestArg(args, host.error);
        const maxEdge = intArg(args, 'maxEdge', 64, 4096, host.error);
        const opArgs: Record<string, unknown> = {};
        if (maxEdge !== undefined) opArgs.maxEdge = maxEdge;
        const call = await invokeScreenAgent(host, 'capture_frame', opArgs, { ...base, timeoutSeconds: 60 });
        if (!call.ok) return deviceFailure(call);

        const store = await openProfileStore(host);
        const explicitId = stringArg(args, 'profileId');
        const packageName = typeof call.result?.packageName === 'string' ? call.result.packageName : undefined;
        const profile = await store.resolve(explicitId, packageName);
        if (explicitId && !profile) return profileNotFoundResult(explicitId);
        return withBoardImage(call, drawGrid, crop, profile, sharpFactory);
      }

      if (name === 'game_wait_turn') {
        const drawGrid = boolArg(args, 'drawGrid', host.error, true);
        const crop = cropRequestArg(args, host.error);
        const timeoutSeconds = intArg(args, 'timeoutSeconds', 1, 100, host.error) ?? 30;
        const explicitId = stringArg(args, 'profileId');

        let explicitRois: RectNorm[] | undefined;
        if (args.rois !== undefined) explicitRois = parseWaitRois(args.rois, host.error);

        let minChangeRatio: number | undefined;
        if (args.minChangeRatio !== undefined) {
          const ratio = args.minChangeRatio;
          if (typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio < 0 || ratio > 1) {
            throw host.error('INVALID_ARGUMENT', 'minChangeRatio must be a number from 0 to 1', 400);
          }
          minChangeRatio = ratio;
        }

        const lumaInput = args.lumaCondition;
        const lumaNeedsRoi = Boolean(lumaInput && typeof lumaInput === 'object' && !Array.isArray(lumaInput)
          && (lumaInput as Record<string, unknown>).roi === undefined);

        const store = await openProfileStore(host);
        let profile: GameProfile;
        let packageName: string | undefined;

        if (explicitId) {
          const resolved = await store.resolve(explicitId);
          if (!resolved) return profileNotFoundResult(explicitId);
          profile = resolved;
        } else {
          // Discover the foreground package only when a profile-derived default is needed.
          const needsPackage = explicitRois === undefined || lumaNeedsRoi || crop.includeHandCrop;
          if (needsPackage) {
            const statusCall = await invokeScreenAgent(host, 'status', {}, { ...base, timeoutSeconds: 15 });
            if (statusCall.ok && typeof statusCall.result?.packageName === 'string') {
              packageName = statusCall.result.packageName;
            }
          }
          profile = (await store.resolve(undefined, packageName)) ?? GENERIC;
        }

        const effectiveRois = explicitRois ?? profile.turnWatchRois;
        const defaultLumaRoi = profile.turnButtonRoi ?? effectiveRois[0];
        const lumaCondition = buildLumaCondition(lumaInput, defaultLumaRoi, host.error);

        const opArgs: Record<string, unknown> = {
          rois: effectiveRois,
          timeoutMs: timeoutSeconds * 1000,
        };
        opArgs.minChangeRatio = minChangeRatio ?? profile.minChangeRatio;
        if (lumaCondition) opArgs.lumaCondition = lumaCondition;

        // The device waits up to timeoutMs and then captures a frame; leave headroom for that and upload.
        const call = await invokeScreenAgent(host, 'wait_visual', opArgs, { ...base, timeoutSeconds: Math.min(120, timeoutSeconds + 20) });
        return withBoardImage(call, drawGrid, crop, profile, sharpFactory);
      }

      if (name === 'game_play') {
        const drawGrid = boolArg(args, 'drawGrid', host.error, true);
        const crop = cropRequestArg(args, host.error);
        const actions = args.actions;
        if (!Array.isArray(actions) || actions.length === 0) throw host.error('INVALID_ARGUMENT', 'actions must be a non-empty array', 400);
        if (actions.length > 64) throw host.error('INVALID_ARGUMENT', 'actions must contain at most 64 items', 400);
        if (actions.some(action => !action || typeof action !== 'object' || Array.isArray(action))) {
          throw host.error('INVALID_ARGUMENT', 'each action must be an object', 400);
        }
        let gestures;
        try {
          gestures = decodeActions(actions);
        } catch (e) {
          throw host.error('INVALID_ARGUMENT', e instanceof Error ? e.message : 'invalid actions', 400);
        }

        const observeAfter = boolArg(args, 'observeAfter', host.error, true);
        const settleMode = args.settleMode === undefined
          ? 'frame_stable'
          : args.settleMode;
        if (!['frame_stable', 'delay', 'none'].includes(settleMode as string)) {
          throw host.error('INVALID_ARGUMENT', 'settleMode must be frame_stable, delay or none', 400);
        }
        const settleMs = intArg(args, 'settleMs', 1, 120000, host.error);

        const opArgs: Record<string, unknown> = {
          gestures,
          observeAfter,
          settleMode,
          allowObstacleClearing: false,
        };
        if (settleMs !== undefined) opArgs.settleMs = settleMs;

        const call = await invokeScreenAgent(host, 'act_gestures', opArgs, { ...base, timeoutSeconds: 120 });
        if (!call.ok) return deviceFailure(call);
        if (!observeAfter) return jsonResult(call.result ?? {});

        const store = await openProfileStore(host);
        const packageName = typeof call.result?.packageName === 'string' ? call.result.packageName : undefined;
        const profile = await store.resolve(undefined, packageName);
        return withBoardImage(call, drawGrid, crop, profile, sharpFactory);
      }

      if (name === 'game_profiles') {
        const store = await openProfileStore(host);
        if (args.upsert === undefined) {
          return jsonResult({ profiles: await store.list() });
        }
        let saved: GameProfile;
        try {
          saved = await store.upsert(args.upsert);
        } catch (e) {
          if (e instanceof ProfileValidationError) throw host.error('INVALID_ARGUMENT', e.message, 400);
          throw e;
        }
        return jsonResult({ profileId: saved.id, saved: true });
      }

      if (name === 'game_status') {
        const call = await invokeScreenAgent(host, 'status', {}, { ...base, timeoutSeconds: 15 });
        const store = await openProfileStore(host);
        const profiles = await store.list();

        if (!call.ok) {
          return jsonResult({
            devicePluginId: SCREEN_AGENT_PLUGIN_ID,
            ops: [],
            visualPrimitivesReady: false,
            hasBaseline: false,
            packageName: null,
            activityName: null,
            profiles,
            deviceError: { code: call.code ?? 'DEVICE_ERROR', message: call.message ?? 'the phone could not complete the status call' },
          });
        }

        const result = call.result ?? {};
        const ops = opsList(result);
        return jsonResult({
          devicePluginId: SCREEN_AGENT_PLUGIN_ID,
          ops,
          visualPrimitivesReady: VISUAL_PRIMITIVE_OPS.every(op => ops.includes(op)),
          hasBaseline: result.hasBaseline === true,
          packageName: typeof result.packageName === 'string' ? result.packageName : null,
          activityName: typeof result.activityName === 'string' ? result.activityName : null,
          profiles,
        });
      }

      if (name === 'game_help') {
        const game = args.game;
        if (game !== undefined && (typeof game !== 'string' || !(GAME_HELP_IDS as readonly string[]).includes(game))) {
          throw host.error('INVALID_ARGUMENT', `game must be one of ${GAME_HELP_IDS.join(', ')}`, 400);
        }
        const { game: resolved, guide } = buildGameHelp(typeof game === 'string' ? game : undefined);
        return {
          content: [{ type: 'text', text: guide }],
          structuredContent: { game: resolved, guide },
        };
      }

      throw host.error('UNKNOWN_TOOL', `Unknown turn-game tool ${name}`, 400);
    },
  };
}
