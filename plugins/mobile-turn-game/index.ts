// Server-side, marketplace-ready turn-based card-game plugin.
//
// It owns game profiles (built-in templates + owner calibrations persisted in `host.stateDir()`),
// the 0–999 coordinate grid overlay and HD ROI crops, and the semantic action codec. All device
// work goes through the phone's generic `riffet.mobile.screen-agent` visual interface
// (`capture_frame` / `wait_visual` / `act_gestures` / `status`); this package contains no Android
// vertical module or game-specific on-device code.

import manifest from './riffet-plugin.json';
import { type Plugin } from '@riffet/plugin-api';
import { TURN_GAME_TOOL_GROUP, toolGroup } from './tools.js';

export const mobileTurnGame: Plugin = {
  manifest: manifest as Plugin['manifest'],
  activate: host => ({ agentTools: { [TURN_GAME_TOOL_GROUP]: toolGroup(host) } }),
};

export default mobileTurnGame;
