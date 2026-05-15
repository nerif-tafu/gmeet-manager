# companion-module-meet-companion

Google Meet module for [Bitfocus Companion](https://bitfocus.io/companion/), structured like [companion-module-obs-studio](https://github.com/bitfocus/companion-module-obs-studio).

Recording / live-stream status, start/stop controls, and join/leave via the Meet Companion Chrome extension.

## Layout

```
companion/
  index.js           # Instance (entrypoint)
  actions.js         # export function getActions()
  feedbacks.js       # export function getFeedbacks()
  variables.js       # export function getVariables(), updateVariableValues()
  upgrades.js        # export default []
  bridge.js          # HTTP bridge for the Chrome extension
  companion/
    manifest.json    # module id: meet-companion
  package.json
```

## Requirements

- Companion 4.3+ (Node 22)
- Meet Companion Chrome extension v1.2.3+

## Build

```bash
cd companion
yarn install   # or npm install
yarn package   # or npm run package
```

Install `meet-companion-*.tgz` from [GitHub Releases](https://github.com/nerif-tafu/gmeet-manager/releases), or run `npm run package` locally (`pkg/` is gitignored).

## Connection

| Setting | Description |
|---------|-------------|
| **Meet URL** | Default room for **Join Meet** |
| **Bridge port** | Default `33771` (match extension options) |
| **Poll interval** | Status refresh (ms) |

## Variables

`recording`, `streaming`, `in_call`, `extension_connected`, `meet_url` — values `Yes` / `No` (except `meet_url`).

## Feedbacks

`is_recording`, `is_streaming`, `in_call`, `extension_connected`

## Actions

`join_meet`, `leave_meet`, `start_recording`, `stop_recording`, `toggle_recording`, `start_streaming`, `stop_streaming`, `toggle_streaming`

Recording/stream actions click controls in open Meet tabs (host permissions required). If a button is not found, open the Meet **Activities** menu once and try again.
