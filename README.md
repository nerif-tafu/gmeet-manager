# Meet Companion (gmeet-manager)

Know whether your **Google Meet** is being **recorded** or **live streamed** — via a Chrome extension (recommended), **Bitfocus Companion**, or a CLI.

**Releases:** [GitHub Releases](https://github.com/nerif-tafu/gmeet-manager/releases) — download the Chrome extension `.zip` and Companion module `.tgz` (built by CI, not stored in this repo).

## Bitfocus Companion

See [companion/README.md](companion/README.md) (same layout as [companion-module-obs-studio](https://github.com/bitfocus/companion-module-obs-studio)). Module id: **meet-companion**. Variables and feedbacks for recording/streaming; actions to join/leave and start/stop recording or live streaming.

1. Install the Chrome extension (v1.2.0+) and enable **Companion sync** in extension options (port `33771` by default).
2. Install the Companion module from `companion/` and add a **Meet Companion** connection with the same port and your Meet URL.

## Chrome extension (recommended)

Works while you are in the call in your normal browser. No bot joins the meeting.

### Install

**From a release:** unzip `meet-recording-indicator-*.zip`, then **Load unpacked** and select the extracted folder.

**From source:**

1. Open Chrome → **Extensions** → **Manage extensions**
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the `extension` folder in this repo

### Use

1. Join a meeting at [meet.google.com](https://meet.google.com)
2. When recording or live streaming starts, the toolbar icon turns **red**
3. The on-page pill shows **● REC**, **● LIVE**, or both
4. Click the extension icon for **Recording** and **Live stream** status

Reload the Meet tab once after installing or updating the extension (required after v1.1.0 — detection runs in the page context, same as the DevTools console snippet).

If Chrome felt slow on Meet, update to v1.0.1+ (removes a heavy page observer that caused freezes).

---

## CLI (optional)

Automated check via Playwright (joins the meeting headlessly). See `meet_companion/` and run `is-meet-recording <url>`.

```bash
pip install -e .
playwright install chromium
is-meet-recording https://meet.google.com/your-code-here
```
