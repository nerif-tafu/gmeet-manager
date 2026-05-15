importScripts("icons.js", "messaging.js", "bridge-client.js");

const GLOBAL_STATUS_KEY = "global-status";
const POLL_ALL_TABS_MS = 4000;

const frameStateByTab = new Map();

function tabKey(tabId, frameId) {
  return `${tabId}:${frameId}`;
}

function clearTabState(tabId) {
  for (const key of [...frameStateByTab.keys()]) {
    if (key.startsWith(`${tabId}:`)) frameStateByTab.delete(key);
  }
}

function aggregateTab(tabId) {
  const prefix = `${tabId}:`;
  let recording = false;
  let streaming = false;
  let inCall = false;
  let meetUrl = "";
  const clues = [];

  for (const [key, msg] of frameStateByTab.entries()) {
    if (!key.startsWith(prefix)) continue;
    recording ||= Boolean(msg.recording);
    streaming ||= Boolean(msg.streaming);
    inCall ||= Boolean(msg.inCall);
    if (msg.url && !meetUrl) meetUrl = msg.url;
    if (msg.clues?.length) clues.push(...msg.clues);
  }

  return { recording, streaming, inCall, clues: [...new Set(clues)], meetUrl };
}

function aggregateAllTabs() {
  const tabIds = new Set();
  for (const key of frameStateByTab.keys()) {
    tabIds.add(key.split(":")[0]);
  }

  let recording = false;
  let streaming = false;
  let inCall = false;
  let meetUrl = "";
  const clues = [];

  for (const tabId of tabIds) {
    const state = aggregateTab(Number(tabId));
    recording ||= state.recording;
    streaming ||= state.streaming;
    inCall ||= state.inCall;
    if (!meetUrl && state.meetUrl) meetUrl = state.meetUrl;
    clues.push(...state.clues);
  }

  return {
    recording,
    streaming,
    in_call: inCall,
    inCall,
    meet_url: meetUrl,
    meetTabCount: tabIds.size,
    clues: [...new Set(clues)],
  };
}

let lastGlobalSig = "";

function buildTitle(global) {
  if (!global.inCall) return "Meet Recording Indicator";
  const parts = [];
  if (global.recording) parts.push("recording");
  if (global.streaming) parts.push("live streaming");
  if (parts.length === 0) return "Meet: not recording or streaming (any tab)";
  return `Meet: ${parts.join(" & ")} active`;
}

async function updateIconsForAllMeetTabs(global) {
  const iconState = {
    inCall: Boolean(global.inCall ?? global.in_call),
    active: Boolean(global.recording || global.streaming),
  };
  const title = buildTitle(global);

  try {
    await applyTabIcon(undefined, iconState);
    chrome.action.setTitle({ title });
  } catch {
    /* ignore */
  }

  const tabs = await chrome.tabs.query({ url: "https://meet.google.com/*" });
  for (const tab of tabs) {
    if (tab.id == null) continue;
    try {
      await applyTabIcon(tab.id, iconState);
      chrome.action.setTitle({ tabId: tab.id, title });
    } catch {
      /* tab gone */
    }
  }
}

async function broadcastGlobalToMeetTabs(global) {
  const tabs = await chrome.tabs.query({ url: "https://meet.google.com/*" });
  const message = { type: "meet-companion-global-status", ...global };
  for (const tab of tabs) {
    if (tab.id == null || tab.status !== "complete") continue;
    await sendTabMessageTopFrame(tab.id, message);
  }
}

async function refreshGlobalStatus() {
  const global = aggregateAllTabs();
  const sig = `${global.recording}|${global.streaming}|${global.in_call}`;
  if (sig === lastGlobalSig) return;
  lastGlobalSig = sig;

  await chrome.storage.session.set({ [GLOBAL_STATUS_KEY]: global });
  await updateIconsForAllMeetTabs(global);
  await broadcastGlobalToMeetTabs(global);
  pushStatusToBridge(global);
}

async function requestReportFromAllMeetTabs() {
  const tabs = await chrome.tabs.query({ url: "https://meet.google.com/*" });
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id == null || tab.status !== "complete") return;
      await sendTabMessageTopFrame(tab.id, { type: "meet-companion-get-status" });
    })
  );
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== "meet-status" && msg.type !== "recording-status") return;
  if (!sender.tab?.id) return;

  const tabId = sender.tab.id;
  const frameId = sender.frameId ?? 0;
  frameStateByTab.set(tabKey(tabId, frameId), msg);

  refreshGlobalStatus();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  clearTabState(tabId);
  chrome.storage.session.remove(`tab-${tabId}`, () => {
    void chrome.runtime.lastError;
  });
  lastGlobalSig = "";
  refreshGlobalStatus();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const onMeet = tab.url?.includes("meet.google.com");

  if (changeInfo.url && !onMeet) {
    clearTabState(tabId);
    lastGlobalSig = "";
    refreshGlobalStatus();
    return;
  }

  if (changeInfo.status === "complete" && onMeet) {
    requestReportFromAllMeetTabs();
  }
});

chrome.runtime.onInstalled.addListener(() => {
  requestReportFromAllMeetTabs();
  refreshGlobalStatus();
});

chrome.runtime.onStartup.addListener(() => {
  requestReportFromAllMeetTabs();
  refreshGlobalStatus();
});

chrome.alarms.create("poll-all-meet-tabs", { periodInMinutes: 1 });

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "poll-all-meet-tabs") {
    requestReportFromAllMeetTabs().then(() => refreshGlobalStatus());
  }
});

setInterval(() => {
  requestReportFromAllMeetTabs().then(() => refreshGlobalStatus());
}, POLL_ALL_TABS_MS);

requestReportFromAllMeetTabs();
setTimeout(refreshGlobalStatus, 2000);
