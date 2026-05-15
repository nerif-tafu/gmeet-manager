const PROBE_SOURCE = "meet-companion-probe";
const GLOBAL_STATUS_KEY = "global-status";
const PILL_ID = "meet-recording-indicator-pill";
const IS_TOP_FRAME = window === window.top;

let lastSignature = null;
let pillEl = null;

function ensurePill() {
  if (!IS_TOP_FRAME) return null;
  if (pillEl?.isConnected) return pillEl;
  pillEl = document.getElementById(PILL_ID);
  if (pillEl) return pillEl;

  pillEl = document.createElement("motionless-div");
  pillEl.id = PILL_ID;
  pillEl.setAttribute("role", "status");
  pillEl.setAttribute("aria-live", "polite");
  Object.assign(pillEl.style, {
    position: "fixed",
    top: "12px",
    right: "12px",
    zIndex: "2147483647",
    padding: "8px 14px",
    borderRadius: "20px",
    fontFamily: '"Google Sans", Roboto, system-ui, sans-serif',
    fontSize: "13px",
    fontWeight: "600",
    letterSpacing: "0.02em",
    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.25)",
    pointerEvents: "none",
    display: "none",
  });
  document.body.appendChild(pillEl);
  return pillEl;
}

function setPillVisible(visible) {
  const pill = ensurePill();
  if (pill) pill.style.display = visible ? "block" : "none";
}

function updatePill(status) {
  const pill = ensurePill();
  if (!pill) return;

  const parts = [];
  if (status.recording) parts.push("● REC");
  if (status.streaming) parts.push("● LIVE");

  if (parts.length > 0) {
    pill.textContent = parts.join("  ");
    pill.style.background = "#d93025";
    pill.style.color = "#fff";
  } else {
    pill.textContent = "No REC / LIVE";
    pill.style.background = "rgba(32, 33, 36, 0.85)";
    pill.style.color = "#e8eaed";
  }
}

function signature(status) {
  return `${status.recording}|${status.streaming}|${status.inCall ?? status.in_call}`;
}

function applyGlobalPill(global) {
  if (!IS_TOP_FRAME || !global) return;

  const normalized = {
    recording: Boolean(global.recording),
    streaming: Boolean(global.streaming),
    inCall: Boolean(global.inCall ?? global.in_call),
  };

  const sig = signature(normalized);
  if (sig === lastSignature) return;
  lastSignature = sig;

  if (!normalized.inCall && !normalized.recording && !normalized.streaming) {
    setPillVisible(false);
    return;
  }

  setPillVisible(true);
  updatePill(normalized);
}

function notifyBackground(status) {
  try {
    chrome.runtime.sendMessage(
      {
        type: "meet-status",
        recording: Boolean(status.recording),
        streaming: Boolean(status.streaming),
        clues: status.clues || [],
        inCall: Boolean(status.inCall),
        url: status.url || location.href,
      },
      () => {
        void chrome.runtime.lastError;
      }
    );
  } catch {
    /* extension reloaded */
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  if (event.data?.source !== PROBE_SOURCE) return;
  notifyBackground(event.data);
});

if (IS_TOP_FRAME) {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "meet-companion-global-status") {
      applyGlobalPill(msg);
      return;
    }

    if (msg.type === "meet-companion-join") {
      const requestId = msg.requestId;
      let responded = false;
      const finish = (payload) => {
        if (responded) return;
        responded = true;
        window.removeEventListener("message", onResult);
        sendResponse(payload);
      };
      const onResult = (event) => {
        if (event.source !== window) return;
        if (event.data?.type !== "meet-companion-join-result") return;
        if (requestId != null && event.data.requestId !== requestId) return;
        finish({ ok: Boolean(event.data.ok), ...event.data });
      };
      window.addEventListener("message", onResult);
      window.postMessage({ type: "meet-companion-join", requestId }, "*");
      setTimeout(() => finish({ ok: false, reason: "timeout" }), 8000);
      return true;
    }

    if (msg.type === "meet-companion-leave") {
      const leave = document.querySelector(
        '[aria-label*="leave call" i], [aria-label*="end call" i], [aria-label*="hang up" i]'
      );
      if (leave instanceof HTMLElement) leave.click();
      sendResponse({ ok: true });
      return true;
    }

    if (msg.type === "meet-companion-control") {
      const requestId = msg.requestId;
      let responded = false;
      const finish = (payload) => {
        if (responded) return;
        responded = true;
        window.removeEventListener("message", onResult);
        sendResponse(payload);
      };
      const onResult = (event) => {
        if (event.source !== window) return;
        if (event.data?.type !== "meet-companion-control-result") return;
        if (requestId != null && event.data.requestId !== requestId) return;
        finish({ ok: Boolean(event.data.ok), action: event.data.action });
      };
      window.addEventListener("message", onResult);
      window.postMessage(
        {
          type: "meet-companion-control",
          action: msg.action,
          requestId,
        },
        "*"
      );
      setTimeout(() => finish({ ok: false, action: msg.action }), 12000);
      return true;
    }

    if (msg.type === "get-status" || msg.type === "meet-companion-get-status") {
      window.postMessage({ type: "meet-companion-get-status" }, "*");

      chrome.storage.session.get(GLOBAL_STATUS_KEY, (stored) => {
        void chrome.runtime.lastError;
        const global = stored?.[GLOBAL_STATUS_KEY];
        if (global) applyGlobalPill(global);
        sendResponse(
          global ?? {
            recording: false,
            streaming: false,
            clues: [],
            inCall: false,
            in_call: false,
          }
        );
      });
      return true;
    }
  });
}
