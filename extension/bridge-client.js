/** Sync status to Companion bridge and run join/leave commands. */
const BRIDGE_DEFAULT_PORT = 33771;
const COMMAND_POLL_MS = 2000;
const STATUS_PUSH_MIN_MS = 400;

let bridgePort = BRIDGE_DEFAULT_PORT;
let bridgeEnabled = true;
let lastPushAt = 0;
let lastPushedSig = "";
let commandTimer = null;

function bridgeBase() {
  return `http://127.0.0.1:${bridgePort}`;
}

async function loadBridgeSettings() {
  const stored = await chrome.storage.sync.get({
    bridgePort: BRIDGE_DEFAULT_PORT,
    bridgeEnabled: true,
  });
  bridgePort = Number(stored.bridgePort) || BRIDGE_DEFAULT_PORT;
  bridgeEnabled = stored.bridgeEnabled !== false;
}

async function pushStatusToBridge(state) {
  if (!bridgeEnabled) return;

  const sig = `${state.recording}|${state.streaming}|${state.in_call}`;
  const now = Date.now();
  if (sig === lastPushedSig && now - lastPushAt < STATUS_PUSH_MIN_MS) return;

  lastPushedSig = sig;
  lastPushAt = now;

  try {
    await fetch(`${bridgeBase()}/api/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    });
  } catch {
    /* Companion module not running */
  }
}

async function pollBridgeCommand() {
  if (!bridgeEnabled) return;

  try {
    const res = await fetch(`${bridgeBase()}/api/command/next`);
    if (!res.ok) return;
    const cmd = await res.json();
    if (!cmd?.action) return;
    await runBridgeCommand(cmd);
  } catch {
    /* bridge offline */
  }
}

const CONTROL_ACTIONS = new Set([
  "start_recording",
  "stop_recording",
  "toggle_recording",
  "start_streaming",
  "stop_streaming",
  "toggle_streaming",
]);

async function runControlOnMeetTabs(action) {
  const tabs = await chrome.tabs.query({
    url: "https://meet.google.com/*",
    status: "complete",
  });
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id == null) return;
      const requestId = `${Date.now()}-${tab.id}`;
      await sendTabMessageTopFrame(tab.id, {
        type: "meet-companion-control",
        action,
        requestId,
      });
    })
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForTabComplete(tabId, timeoutMs = 45000) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs;
    let settled = false;

    const finish = (ok) => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve(ok);
    };

    const onUpdated = (id, info) => {
      if (id !== tabId) return;
      if (info.status === "complete") finish(true);
    };

    chrome.tabs.onUpdated.addListener(onUpdated);

    chrome.tabs.get(tabId, (tab) => {
      void chrome.runtime.lastError;
      if (tab?.status === "complete") finish(true);
    });

    const poll = () => {
      if (Date.now() > deadline) finish(false);
      else setTimeout(poll, 250);
    };
    poll();
  });
}

async function tryJoinOnTab(tabId) {
  const requestId = `${Date.now()}-${tabId}`;
  return new Promise((resolve) => {
    chrome.webNavigation.getAllFrames({ tabId }, (frames) => {
      void chrome.runtime.lastError;
      const main = frames?.find((f) => f.frameId === 0) ?? frames?.[0];
      if (!main) {
        resolve(false);
        return;
      }
      chrome.tabs.sendMessage(
        tabId,
        { type: "meet-companion-join", requestId },
        { frameId: main.frameId },
        (response) => {
          void chrome.runtime.lastError;
          resolve(response?.ok === true);
        }
      );
    });
  });
}

async function joinMeetAndClickJoinNow(url) {
  const tab = await chrome.tabs.create({ url, active: true });
  if (tab.id == null) return;

  await waitForTabComplete(tab.id);
  await sleep(800);

  for (let i = 0; i < 24; i++) {
    if (await tryJoinOnTab(tab.id)) return;
    await sleep(600);
  }
}

async function runBridgeCommand(cmd) {
  if (cmd.action === "join") {
    const url = (cmd.url || "").trim();
    if (!url) return;
    await joinMeetAndClickJoinNow(url);
    return;
  }

  if (cmd.action === "leave") {
    const tabs = await chrome.tabs.query({ url: "https://meet.google.com/*" });
    for (const tab of tabs) {
      if (tab.id != null) {
        await sendTabMessageTopFrame(tab.id, { type: "meet-companion-leave" });
        await chrome.tabs.remove(tab.id);
      }
    }
    return;
  }

  if (CONTROL_ACTIONS.has(cmd.action)) {
    await runControlOnMeetTabs(cmd.action);
  }
}

function startBridgeClient() {
  loadBridgeSettings().then(() => {
    if (commandTimer) clearInterval(commandTimer);
    commandTimer = setInterval(pollBridgeCommand, COMMAND_POLL_MS);
    pollBridgeCommand();
  });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  if (changes.bridgePort || changes.bridgeEnabled) {
    loadBridgeSettings();
  }
});

startBridgeClient();
