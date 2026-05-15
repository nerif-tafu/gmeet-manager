/**
 * Pre-call lobby: click "Join now" (MAIN world).
 */
const MeetJoin = (() => {
  const { queryAllDeep, isInMeetCall } = MeetDetect;

  function isVisible(el) {
    if (!(el instanceof HTMLElement)) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function clickElement(el) {
    if (!isVisible(el)) return false;
    el.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window })
    );
    el.dispatchEvent(
      new MouseEvent("mouseup", { bubbles: true, cancelable: true, view: window })
    );
    el.click();
    return true;
  }

  const JOIN_LABELS = [/^join now$/i, /^ask to join$/i, /^join meeting$/i];

  function buttonMatchesJoin(btn) {
    for (const span of btn.querySelectorAll('[jsname="V67aGc"], span')) {
      const text = (span.textContent || "").replace(/\s+/g, " ").trim();
      if (JOIN_LABELS.some((re) => re.test(text))) return true;
    }
    const aria = (btn.getAttribute("aria-label") || "").trim();
    return JOIN_LABELS.some((re) => re.test(aria));
  }

  function findJoinNowButton() {
    const byAnchor = queryAllDeep('button[data-promo-anchor-id="w5gBed"]');
    const visibleAnchor = byAnchor.find(isVisible);
    if (visibleAnchor) return visibleAnchor;
    if (byAnchor[0]) return byAnchor[0];

    for (const btn of queryAllDeep("button")) {
      if (!buttonMatchesJoin(btn)) continue;
      if (isVisible(btn)) return btn;
    }

    for (const el of queryAllDeep('span[jsname="V67aGc"], span')) {
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!JOIN_LABELS.some((re) => re.test(text))) continue;
      let node = el;
      while (node) {
        if (node instanceof HTMLButtonElement || node.tagName === "BUTTON") {
          if (isVisible(node)) return node;
          break;
        }
        node =
          node.parentElement ||
          (node.getRootNode?.() instanceof ShadowRoot ? node.getRootNode().host : null);
      }
    }

    return null;
  }

  function runJoin() {
    if (isInMeetCall()) return { ok: true, alreadyJoined: true };

    const btn = findJoinNowButton();
    if (!btn) return { ok: false, reason: "join_now_not_found" };

    return { ok: clickElement(btn), clicked: true };
  }

  return { runJoin, findJoinNowButton };
})();
