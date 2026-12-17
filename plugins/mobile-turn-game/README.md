# Turn-based Card Games

Play turn-based card games from Riffet with normalized 0–999 coordinates. The plugin observes the board, waits for your turn, lowers semantic card actions into generic phone gestures, and returns coordinate grids plus zoomed crops of small card faces. It ships calibrated templates for Hearthstone, Dou Dizhu and Mahjong, and accepts custom profiles.

This is a server-side plugin. It contains no game-specific code on the phone; all gestures run through the generic `riffet.mobile.screen-agent` visual interface built into the Riffet Android app.

## Requirements

- Riffet server 0.15.0 or newer (the plugin calls paired phones through `host.devices`).
- A paired Android phone with the generic screen-control feature enabled.
- The target game allowed in Riffet's phone-control app permissions. The phone's own safety kernel still blocks payment and finance apps and enforces the owner's allow / ask / deny choices.
- The server's `sharp` image library is reused for the grid overlay and crops; the plugin does not install its own native dependency.

## Tools

All tools use the `game_` prefix.

| Tool | What it does |
| --- | --- |
| `game_observe_board` | Captures the board and returns it with a 0–999 coordinate grid (lines and labels every 100). Matches the profile for the foreground package or a given `profileId`. |
| `game_wait_turn` | Waits until watched regions change or a ROI luma gate crosses a threshold, then returns the latest grid frame. |
| `game_play` | Runs ordered actions — `tap`, `drag_card`, `select_and_play`, `wait_stable` — lowered to generic gestures, then optionally captures the settled board. |
| `game_profiles` | Lists built-in and custom profiles, or saves one calibrated profile. |
| `game_status` | Reports the phone screen-agent's declared ops and foreground package together with the profile catalog. |
| `game_help` | Returns the playbook for coordinates, arc drags, multi-card plays and turn waiting. Call it once before the first game. |

Coordinates are normalized 0–999 on both axes and match the grid image, so a label read from the grid maps directly to the tap or drag coordinate sent to the phone.

## Reading small cards

Pass `cropRois` with normalized rects (for example the hand area) to any board tool to receive extra high-resolution crops enlarged for legibility. Set `includeHandCrop: true` to crop the resolved profile's hand and board regions automatically, and `cropGrid: true` to draw a local grid on each crop.

## Profiles and data

Built-in profiles hold package names, orientation, turn-watch regions, hand/board/turn-button regions and settle thresholds. Custom calibrations are validated and stored in the plugin state directory as `profiles.json` (atomic temp-file rename). Nothing is written to the phone.

Start with `game_help` for per-game coordinates and worked action examples.
