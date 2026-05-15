const recordingEl = document.getElementById("recording-status");
const streamingEl = document.getElementById("streaming-status");
const hintEl = document.getElementById("hint");
const cluesEl = document.getElementById("clues");

function setLine(el, label, active) {
  el.textContent = `${label}: ${active ? "YES" : "NO"}`;
  el.className = `status ${active ? "status--yes" : "status--no"}`;
}

function render(data) {
  if (!data) {
    recordingEl.textContent = "Recording: —";
    streamingEl.textContent = "Live stream: —";
    recordingEl.className = "status status--unknown";
    streamingEl.className = "status status--unknown";
    hintEl.textContent = "No Google Meet tabs found.";
    cluesEl.hidden = true;
    return;
  }

  setLine(recordingEl, "Recording", Boolean(data.recording));
  setLine(streamingEl, "Live stream", Boolean(data.streaming));

  const tabCount = data.meetTabCount;
  const tabNote =
    tabCount != null && tabCount > 0
      ? ` (across ${tabCount} Meet tab${tabCount === 1 ? "" : "s"})`
      : " (all Meet tabs)";

  if (data.recording && data.streaming) {
    hintEl.textContent = `Recording and live streaming detected${tabNote}.`;
  } else if (data.recording) {
    hintEl.textContent = `Recording detected${tabNote}.`;
  } else if (data.streaming) {
    hintEl.textContent = `Live streaming detected${tabNote}.`;
  } else if (data.in_call || data.inCall) {
    hintEl.textContent = `In a Meet call, not recording or streaming${tabNote}.`;
  } else {
    hintEl.textContent = `No recording or live stream on any Meet tab${tabNote}.`;
  }

  cluesEl.innerHTML = "";
  if (data.clues?.length) {
    cluesEl.hidden = false;
    for (const clue of data.clues) {
      const li = document.createElement("li");
      li.textContent = clue;
      cluesEl.appendChild(li);
    }
  } else {
    cluesEl.hidden = true;
  }
}

function sendTopFrameMessage(tabId, message) {
  return new Promise((resolve) => {
    chrome.webNavigation.getAllFrames({ tabId }, (frames) => {
      void chrome.runtime.lastError;
      const main = frames?.find((f) => f.frameId === 0) ?? frames?.[0];
      if (!main) {
        resolve();
        return;
      }
      chrome.tabs.sendMessage(tabId, message, { frameId: main.frameId }, () => {
        void chrome.runtime.lastError;
        resolve();
      });
    });
  });
}

async function refresh() {
  const meetTabs = await chrome.tabs.query({ url: "https://meet.google.com/*" });
  const completeTabs = meetTabs.filter((t) => t.status === "complete");

  const stored = await chrome.storage.session.get("global-status");
  const global = stored["global-status"];

  if (!global && completeTabs.length === 0) {
    render(null);
    return;
  }

  render({
    ...(global ?? {
      recording: false,
      streaming: false,
      in_call: false,
      inCall: false,
      clues: [],
    }),
    meetTabCount: completeTabs.length,
  });

  await Promise.all(
    completeTabs.map((tab) =>
      tab.id != null
        ? sendTopFrameMessage(tab.id, { type: "meet-companion-get-status" })
        : Promise.resolve()
    )
  );

  const updated = await chrome.storage.session.get("global-status");
  if (updated["global-status"]) {
    render({ ...updated["global-status"], meetTabCount: completeTabs.length });
  }
}

refresh();
