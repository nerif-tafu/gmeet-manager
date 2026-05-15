/**
 * Meet status detection — same logic as the DevTools console snippet.
 * Runs in the page (MAIN) world so shadow DOM access matches manual testing.
 */
const MeetDetect = (() => {
  const getShadow = (el) =>
    el.shadowRoot ??
    (typeof chrome !== "undefined" && chrome.dom?.openOrClosedShadowRoot?.(el)) ??
    null;

  const forEachRoot = (cb, root = document.documentElement) => {
    if (!root) return;
    cb(root);
    for (const el of root.querySelectorAll?.("*") ?? []) {
      const sr = getShadow(el);
      if (sr) forEachRoot(cb, sr);
    }
  };

  const queryAllDeep = (sel) => {
    const out = [];
    const seen = new Set();
    forEachRoot((root) => {
      root.querySelectorAll?.(sel).forEach((el) => {
        if (!seen.has(el)) {
          seen.add(el);
          out.push(el);
        }
      });
    });
    return out;
  };

  const LIVE_STREAM_BADGE = '.CvJr8b[jscontroller="zTdX8e"]';

  /**
   * Active live stream only — the zTdX8e corner badge when streaming.
   * Ignores "ready to stream" (youtube_live_off, grey, longer label text).
   */
  function isActiveLiveStreamBadge(container) {
    const badge = container.querySelector(".fdZ55");
    if (!badge) return false;

    const style = badge.getAttribute("style") || "";
    if (!style.includes("extended-red-fill")) return false;

    const icon = badge.querySelector(".ns17te i.google-symbols");
    if ((icon?.textContent || "").trim() !== "youtube_live") return false;

    const label = badge.querySelector(".fs3avc");
    if ((label?.textContent || "").trim() !== "Live streaming") return false;

    return true;
  }

  function detectLiveStreaming(clues) {
    for (const container of queryAllDeep(LIVE_STREAM_BADGE)) {
      if (isActiveLiveStreamBadge(container)) {
        clues.push("Active live stream badge (CvJr8b / zTdX8e)");
        return true;
      }
    }
    return false;
  }

  function detectRecording(clues) {
    if (document.querySelector('[aria-label*="stop recording" i]')) {
      clues.push("Stop recording control visible");
      return true;
    }

    if (document.querySelector('[aria-label="Recording" i]')) {
      clues.push("Recording indicator visible");
      return true;
    }

    if (
      document.querySelector(
        '[aria-label*="being recorded" i], [aria-label*="recording has started" i]'
      )
    ) {
      clues.push("Recording notice on screen");
      return true;
    }

    for (const badge of queryAllDeep(".fdZ55")) {
      for (const label of badge.querySelectorAll(".fs3avc")) {
        if (/^recording$/i.test((label.textContent || "").trim())) {
          clues.push("Recording corner badge");
          return true;
        }
      }
    }

    return false;
  }

  function isInMeetCall() {
    const leave =
      '[aria-label*="leave call" i], [aria-label*="end call" i], [aria-label*="hang up" i]';
    if (document.querySelector(leave)) return true;
    if (queryAllDeep(leave).length > 0) return true;
    return false;
  }

  function detectMeetStatus() {
    const clues = [];
    return {
      recording: detectRecording(clues),
      streaming: detectLiveStreaming(clues),
      clues,
      updatedAt: Date.now(),
    };
  }

  return { detectMeetStatus, isInMeetCall, queryAllDeep };
})();
