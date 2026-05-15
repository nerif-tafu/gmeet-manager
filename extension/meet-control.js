/**
 * Click Meet recording / live-stream controls (MAIN world, deep DOM).
 */
const MeetControl = (() => {
  const { queryAllDeep } = MeetDetect;

  const RECORDING_START_CONSENT = [
    /make sure everyone is ready/i,
    /obtain consent to record/i,
  ];

  const RECORDING_STOP_MODAL = [/stop recording this meeting/i];

  const STREAMING_START_CONSENT = [
    /ready to live stream/i,
    /start live streaming/i,
    /stream this meeting/i,
    /make sure everyone is ready/i,
    /obtain consent/i,
  ];

  const STREAMING_STOP_MODAL = [/stop (live )?streaming this meeting/i, /end live stream/i];

  const STREAMING_READY_BANNER = [/ready for live streaming/i];

  const CLICKABLE =
    'button, [role="button"], [role="menuitem"], li[role="menuitem"], [data-mdc-dialog-action]';

  /** Pause between UI steps — long enough to avoid menu toggle, shorter than 1s. */
  const STEP_DELAY_MS = 450;
  /** Min gap before the same element is clicked again (e.g. ⋮ must not double-fire). */
  const CLICK_COOLDOWN_MS = 550;
  const recentClickAt = new WeakMap();

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isVisible(el) {
    if (!(el instanceof HTMLElement)) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function clickElement(el) {
    if (!(el instanceof HTMLElement)) return false;
    if (!isVisible(el)) return false;

    const now = Date.now();
    const last = recentClickAt.get(el) || 0;
    if (now - last < CLICK_COOLDOWN_MS) return false;
    recentClickAt.set(el, now);

    try {
      el.scrollIntoView({ block: "center", inline: "nearest" });
    } catch {
      /* ignore */
    }

    try {
      el.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }

    const rect = el.getBoundingClientRect();
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;
    const base = { bubbles: true, cancelable: true, view: window, clientX, clientY };

    if (typeof PointerEvent === "function") {
      el.dispatchEvent(new PointerEvent("pointerdown", { ...base, pointerId: 1, isPrimary: true }));
      el.dispatchEvent(new PointerEvent("pointerup", { ...base, pointerId: 1, isPrimary: true }));
    }
    el.dispatchEvent(new MouseEvent("mousedown", base));
    el.dispatchEvent(new MouseEvent("mouseup", base));
    el.dispatchEvent(new MouseEvent("click", base));
    // Do not also call el.click() — Meet jsaction treats that as a second toggle.

    return true;
  }

  async function clickWhenReady(findFn, attempts = 3) {
    for (let i = 0; i < attempts; i++) {
      const el = findFn();
      if (el && clickElement(el)) {
        await sleep(STEP_DELAY_MS);
        return true;
      }
      await sleep(STEP_DELAY_MS);
    }
    return false;
  }

  function elementText(el) {
    return (el.textContent || el.getAttribute("aria-label") || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function findByAria(pattern) {
    const out = [];
    for (const el of queryAllDeep("[aria-label]")) {
      if (pattern.test((el.getAttribute("aria-label") || "").trim())) out.push(el);
    }
    return out;
  }

  function findByText(pattern) {
    const out = [];
    const seen = new Set();
    for (const el of queryAllDeep(CLICKABLE)) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (pattern.test(elementText(el))) out.push(el);
    }
    return out;
  }

  function clickFirst(candidates) {
    for (const el of candidates) {
      if (clickElement(el)) return true;
    }
    return false;
  }

  async function clickFirstRetry(getCandidates, attempts = 3, delayMs = STEP_DELAY_MS) {
    for (let i = 0; i < attempts; i++) {
      if (clickFirst(getCandidates())) {
        await sleep(delayMs);
        return true;
      }
      await sleep(delayMs);
    }
    return false;
  }

  function pageShowsText(markers) {
    const text = (document.body?.innerText || "").replace(/\s+/g, " ");
    return markers.some((re) => re.test(text));
  }

  function isNodeInside(node, ancestor) {
    if (!node || !ancestor) return false;
    let current = node;
    while (current) {
      if (current === ancestor) return true;
      current =
        current.parentElement ||
        (current.getRootNode?.() instanceof ShadowRoot ? current.getRootNode().host : null);
    }
    return false;
  }

  function findModal(markers) {
    for (const el of queryAllDeep('[role="dialog"], [aria-modal="true"]')) {
      const text = (el.textContent || "").replace(/\s+/g, " ");
      if (markers.some((re) => re.test(text))) return el;
    }
    for (const heading of queryAllDeep('h1, h2, h3, [role="heading"]')) {
      const title = (heading.textContent || "").trim();
      if (!markers.some((re) => re.test(title))) continue;
      return (
        heading.closest('[role="dialog"]') ||
        heading.closest('[aria-modal="true"]') ||
        heading.parentElement?.parentElement
      );
    }
    return null;
  }

  function findSidePanel(titlePattern) {
    for (const heading of queryAllDeep('h1, h2, h3, [role="heading"]')) {
      const title = (heading.textContent || "").trim();
      if (!titlePattern.test(title)) continue;
      return (
        heading.closest("aside") ||
        heading.closest('[role="complementary"]') ||
        heading.parentElement?.parentElement?.parentElement
      );
    }
    return null;
  }

  function clickLabeledButton(buttonPatterns, { scope = null, exclude = null } = {}) {
    const candidates = [];

    for (const el of queryAllDeep(`${CLICKABLE}, span, div`)) {
      const text = elementText(el);
      if (!buttonPatterns.some((re) => re.test(text))) continue;
      if (el.children.length > 4) continue;
      if (scope && !isNodeInside(el, scope)) continue;
      if (exclude && isNodeInside(el, exclude)) continue;
      candidates.push(el);
    }

    return clickFirst(candidates);
  }

  async function confirmModal(markers, buttonPatterns, attempts = 20) {
    for (let i = 0; i < attempts; i++) {
      const modal = findModal(markers);
      if (modal && clickLabeledButton(buttonPatterns, { scope: modal })) {
        await sleep(450);
        return true;
      }
      if (pageShowsText(markers)) {
        for (const dialog of queryAllDeep('[role="dialog"], [aria-modal="true"]')) {
          if (clickLabeledButton(buttonPatterns, { scope: dialog })) {
            await sleep(450);
            return true;
          }
        }
      }
      await sleep(150);
    }
    return false;
  }

  function leafText(el) {
    const ownText = [...el.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent.trim())
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (ownText) return ownText;
    if (el.children.length <= 1) {
      return (el.textContent || "").replace(/\s+/g, " ").trim();
    }
    return "";
  }

  /** Walk up to <li role="menuitem"> (e.g. jsname="wcuPXe"). */
  function menuitemParent(el) {
    let node = el;
    while (node) {
      if (node.getAttribute?.("role") === "menuitem") return node;
      node =
        node.parentElement ||
        (node.getRootNode?.() instanceof ShadowRoot ? node.getRootNode().host : null);
    }
    return null;
  }

  /** Find menu row by label span text → click parent menuitem. */
  function findMenuItemByLabel(textPattern) {
    for (const el of queryAllDeep("span, div")) {
      const text = leafText(el);
      if (!text || !textPattern.test(text)) continue;
      const item = menuitemParent(el);
      if (item) return item;
    }
    return null;
  }

  async function clickMenuItemByLabel(textPattern) {
    return clickWhenReady(() => findMenuItemByLabel(textPattern));
  }

  /** Walk up to <button> (e.g. jsname="A0ONe" Start recording). */
  function buttonParent(el) {
    let node = el;
    while (node) {
      if (node instanceof HTMLButtonElement) return node;
      if (node.tagName === "BUTTON") return node;
      node =
        node.parentElement ||
        (node.getRootNode?.() instanceof ShadowRoot ? node.getRootNode().host : null);
    }
    return null;
  }

  function buttonMatchesLabel(btn, textPattern) {
    const aria = (btn.getAttribute("aria-label") || "").trim();
    if (textPattern.test(aria)) return true;
    for (const span of btn.querySelectorAll('[jsname="V67aGc"], span')) {
      const text = leafText(span) || (span.textContent || "").replace(/\s+/g, " ").trim();
      if (textPattern.test(text)) return true;
    }
    return false;
  }

  /**
   * Panel footer: Start/Stop recording & streaming (Meet jsname buttons).
   */
  function findActionButton(textPattern) {
    const jsnames = [];
    if (/start recording/i.test(textPattern.source || "")) jsnames.push("A0ONe");
    if (/stop recording/i.test(textPattern.source || "")) jsnames.push("A0ONe");
    if (/start streaming/i.test(textPattern.source || "")) jsnames.push("z0F4cd");
    if (/stop streaming/i.test(textPattern.source || "")) jsnames.push("x7Sk2c");

    for (const jsname of jsnames) {
      const matches = queryAllDeep(`button[jsname="${jsname}"]`).filter(
        (el) =>
          buttonMatchesLabel(el, textPattern) && !el.hasAttribute("data-mdc-dialog-action")
      );
      if (matches.length) return matches.find(isVisible) || matches[0];
    }

    const byAria = queryAllDeep("button[aria-label]").filter((el) =>
      textPattern.test((el.getAttribute("aria-label") || "").trim())
    );
    if (byAria.length) return byAria.find(isVisible) || byAria[0];

    for (const el of queryAllDeep("span, div")) {
      const text = leafText(el);
      if (!text || !textPattern.test(text)) continue;
      const btn = buttonParent(el);
      if (btn) return btn;
    }

    return null;
  }

  async function clickActionButton(textPattern) {
    return clickWhenReady(() => findActionButton(textPattern));
  }

  /**
   * Card row with role="button" (e.g. "Stream internally" / .EcsYn label).
   */
  function findRoleButtonByLabel(textPattern) {
    if (/stream internally/i.test(textPattern.source || "")) {
      return findStreamInternallyButton();
    }

    for (const el of queryAllDeep("div.EcsYn, span, div")) {
      const text = el.classList?.contains("EcsYn")
        ? (el.textContent || "").replace(/\s+/g, " ").trim()
        : leafText(el);
      if (!text || !textPattern.test(text)) continue;
      const btn = clickableParent(el);
      if (btn) return btn;
    }

    return null;
  }

  async function clickRoleButtonByLabel(textPattern) {
    return clickWhenReady(() => findRoleButtonByLabel(textPattern));
  }

  /** Meet stream card row: div[role="button"] / tabindex="0"], not always <button>. */
  function roleButtonAncestor(el) {
    let node = el;
    while (node) {
      if (node.getAttribute?.("role") === "button") return node;
      if (
        node instanceof HTMLElement &&
        node.hasAttribute("tabindex") &&
        (node.getAttribute("jsaction") || "").includes("click")
      ) {
        return node;
      }
      node =
        node.parentElement ||
        (node.getRootNode?.() instanceof ShadowRoot ? node.getRootNode().host : null);
    }
    return null;
  }

  function pickVisibleCandidate(candidates) {
    for (const el of candidates) {
      if (el && isVisible(el)) return el;
    }
    return candidates.find((el) => el) ?? null;
  }

  function findStreamInternallyButton() {
    const candidates = [];

    for (const el of queryAllDeep(
      '[role="button"][aria-label], [tabindex="0"][aria-label], [tabindex="0"][role="button"]'
    )) {
      const aria = (el.getAttribute("aria-label") || "").trim();
      if (/broadcasting to your organization/i.test(aria)) candidates.push(el);
    }

    for (const el of queryAllDeep("div.EcsYn")) {
      const label = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!/^stream internally$/i.test(label)) continue;
      const row = roleButtonAncestor(el);
      if (row) candidates.push(row);
    }

    for (const root of queryAllDeep('[jsname="awNOKd"]')) {
      if (root.getAttribute?.("role") === "button") candidates.push(root);
      for (const el of queryAllDeep('[role="button"], [tabindex="0"][jsaction*="click"]')) {
        if (isNodeInside(el, root)) candidates.push(el);
      }
    }

    if (pageShowsText([/stream internally/i, /restricted to your domain/i])) {
      for (const el of queryAllDeep("span, div")) {
        const text = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (text !== "Stream internally") continue;
        const row = roleButtonAncestor(el);
        if (row) candidates.push(row);
      }
    }

    return pickVisibleCandidate(candidates);
  }

  function findStreamingReadyBannerDialog() {
    for (const el of queryAllDeep('[role="dialog"]')) {
      const aria = (el.getAttribute("aria-label") || "").replace(/\s+/g, " ");
      if (STREAMING_READY_BANNER.some((re) => re.test(aria))) return el;
      const text = (el.textContent || "").replace(/\s+/g, " ");
      if (STREAMING_READY_BANNER.some((re) => re.test(text))) return el;
    }
    return null;
  }

  function isInsideStreamingReadyBanner(node) {
    const dialog = findStreamingReadyBannerDialog();
    return Boolean(dialog && isNodeInside(node, dialog));
  }

  async function dismissStreamingReadyBannerIfPresent() {
    for (let i = 0; i < 12; i++) {
      const dialog = findStreamingReadyBannerDialog();
      if (!dialog) return false;

      const closeCandidates = [];
      for (const btn of queryAllDeep('button[jsname="plIjzf"], button[aria-label]')) {
        if (!isNodeInside(btn, dialog)) continue;
        const label = (btn.getAttribute("aria-label") || "").trim();
        if (/^close$/i.test(label)) closeCandidates.push(btn);
      }

      if (clickFirst(closeCandidates)) {
        await sleep(STEP_DELAY_MS);
        if (!findStreamingReadyBannerDialog()) return true;
      }

      await sleep(STEP_DELAY_MS);
    }

    return !findStreamingReadyBannerDialog();
  }

  function isDirectStartStreamingPath() {
    if (findStreamInternallyButton()) return false;
    const start = findActionButton(/^start streaming$/i);
    if (!start || !isVisible(start)) return false;
    if (isInsideStreamingReadyBanner(start)) return false;
    return true;
  }

  /**
   * Click "Stream internally" when the card is shown; retries until the panel paints.
   * Skips only when Start streaming is already the only visible path.
   */
  async function clickStreamInternallyIfPresent() {
    for (let attempt = 0; attempt < 5; attempt++) {
      const target = findStreamInternallyButton();
      if (target) {
        clickElement(target);
        await sleep(STEP_DELAY_MS);
        if (!findStreamInternallyButton()) return true;
      }

      if (isDirectStartStreamingPath()) return false;

      await sleep(STEP_DELAY_MS);
    }

    return isDirectStartStreamingPath();
  }

  function isInsideDialog(btn, modalMarkers) {
    const modal = findModal(modalMarkers);
    if (modal && isNodeInside(btn, modal)) return true;
    if (!pageShowsText(modalMarkers)) return false;
    for (const dialog of queryAllDeep('[role="dialog"], [aria-modal="true"]')) {
      if (isNodeInside(btn, dialog)) return true;
    }
    return false;
  }

  /**
   * Consent / confirm modal: span "Start" (jsname V67aGc) →
   * <button data-mdc-dialog-action="A9Emjd">.
   */
  function findDialogButton(textPattern, modalMarkers) {
    const dialogButtons = queryAllDeep(
      'button[data-mdc-dialog-action="A9Emjd"], button[data-mdc-dialog-action]'
    ).filter((btn) => isInsideDialog(btn, modalMarkers));

    for (const btn of dialogButtons) {
      const aria = (btn.getAttribute("aria-label") || "").trim();
      if (textPattern.test(aria)) return btn;

      for (const span of btn.querySelectorAll('[jsname="V67aGc"], span')) {
        const text = leafText(span) || (span.textContent || "").replace(/\s+/g, " ").trim();
        if (textPattern.test(text)) return btn;
      }
    }

    for (const el of queryAllDeep('span[jsname="V67aGc"], span')) {
      const text = leafText(el);
      if (!text || !textPattern.test(text)) continue;
      const btn = buttonParent(el);
      if (btn?.hasAttribute?.("data-mdc-dialog-action") && isInsideDialog(btn, modalMarkers)) {
        return btn;
      }
    }

    return null;
  }

  async function clickDialogButton(textPattern, modalMarkers) {
    return clickWhenReady(() => findDialogButton(textPattern, modalMarkers));
  }

  /**
   * Modal confirm: <button data-mdc-dialog-action="A9Emjd"> + span label.
   */
  function findDialogActionButton(textPattern) {
    for (const btn of queryAllDeep(
      'button[data-mdc-dialog-action="A9Emjd"], button[data-mdc-dialog-action]'
    )) {
      if (!isVisible(btn)) continue;
      if (buttonMatchesLabel(btn, textPattern)) return btn;
    }

    for (const el of queryAllDeep('span[jsname="V67aGc"], span')) {
      const text = leafText(el) || (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!textPattern.test(text)) continue;
      const btn = buttonParent(el);
      if (btn?.hasAttribute?.("data-mdc-dialog-action") && isVisible(btn)) return btn;
    }

    return null;
  }

  async function clickDialogActionButton(textPattern) {
    return clickWhenReady(() => findDialogActionButton(textPattern));
  }

  async function clickConsentStart() {
    return clickDialogActionButton(/^start$/i);
  }

  /** Walk up to the toolbar button that opens the ⋮ menu. */
  function clickableParent(el) {
    let node = el;
    while (node) {
      if (node instanceof HTMLButtonElement) return node;
      if (node.getAttribute?.("role") === "button") return node;
      node =
        node.parentElement ||
        (node.getRootNode?.() instanceof ShadowRoot ? node.getRootNode().host : null);
    }
    return null;
  }

  function isMoreOptionsLabel(text) {
    return /^more options$/i.test((text || "").replace(/\s+/g, " ").trim());
  }

  /**
   * Meet ⋮ toolbar control — button[jsname="NakZHc"] inside tooltip wrapper / menu jsname aGHX8e.
   */
  function findMoreOptionsButton() {
    const seen = new Set();
    const candidates = [];
    const add = (el) => {
      if (!el || seen.has(el)) return;
      seen.add(el);
      candidates.push(el);
    };

    for (const btn of queryAllDeep('button[jsname="NakZHc"]')) {
      if (isMoreOptionsLabel(btn.getAttribute("aria-label"))) add(btn);
    }

    for (const wrap of queryAllDeep('span[data-is-tooltip-wrapper][aria-label]')) {
      if (!isMoreOptionsLabel(wrap.getAttribute("aria-label"))) continue;
      add(wrap.querySelector?.('button[jsname="NakZHc"]'));
    }

    for (const anchorId of ["aGHX8e", "w5gBed"]) {
      for (const btn of queryAllDeep(`button[data-promo-anchor-id="${anchorId}"]`)) {
        if (isMoreOptionsLabel(btn.getAttribute("aria-label"))) add(btn);
      }
    }

    for (const icon of queryAllDeep("i.google-symbols")) {
      if ((icon.textContent || "").trim() !== "more_vert") continue;
      const btn = clickableParent(icon);
      if (btn && isMoreOptionsLabel(btn.getAttribute("aria-label"))) add(btn);
    }

    return pickVisibleCandidate(candidates);
  }

  function isMoreOptionsMenuExpanded() {
    const btn = findMoreOptionsButton();
    return btn?.getAttribute("aria-expanded") === "true";
  }

  function isMoreOptionsMenuOpen() {
    return (
      isMoreOptionsMenuExpanded() ||
      Boolean(
        findMenuItemByLabel(/^manage recording$/i) ||
          findMenuItemByLabel(/^manage streaming$/i)
      )
    );
  }

  async function openMoreOptionsMenu() {
    await dismissStreamingReadyBannerIfPresent();
    await sleep(STEP_DELAY_MS);

    if (isMoreOptionsMenuOpen()) return true;

    const tryOnce = async () => {
      const btn = findMoreOptionsButton();
      if (!btn) return false;
      clickElement(btn);
      await sleep(STEP_DELAY_MS);
      return isMoreOptionsMenuOpen();
    };

    if (await tryOnce()) return true;
    await sleep(STEP_DELAY_MS);
    return tryOnce();
  }

  function modalToExclude(...markerSets) {
    for (const markers of markerSets) {
      const modal = findModal(markers);
      if (modal) return modal;
    }
    return null;
  }

  function clickPanelAction(panel, buttonPatterns, excludeMarkers) {
    const exclude = modalToExclude(...excludeMarkers);
    return clickLabeledButton(buttonPatterns, {
      scope: panel || undefined,
      exclude: exclude || undefined,
    });
  }

  async function startRecordingViaMenu() {
    if (MeetDetect.detectMeetStatus().recording) return true;

    await dismissStreamingReadyBannerIfPresent();

    // 1 — More options (⋮)
    if (!(await openMoreOptionsMenu())) return false;

    // 2 — Manage recording (menuitem parent of label span)
    if (!(await clickMenuItemByLabel(/^manage recording$/i))) return false;
    await sleep(STEP_DELAY_MS);

    // 3 — Start recording (button parent of label span / aria-label)
    if (!(await clickActionButton(/^start recording$/i))) {
      if (!(await clickActionButton(/^record meeting$/i))) return false;
    }
    await sleep(STEP_DELAY_MS);

    // 4 — Consent modal → Start (data-mdc-dialog-action="A9Emjd")
    if (!(await clickConsentStart())) {
      await clickDialogButton(/^start$/i, RECORDING_START_CONSENT);
    }

    for (let i = 0; i < 5; i++) {
      if (MeetDetect.detectMeetStatus().recording) return true;
      await clickConsentStart();
      await sleep(STEP_DELAY_MS);
    }

    return MeetDetect.detectMeetStatus().recording;
  }

  async function stopRecordingViaMenu() {
    if (!MeetDetect.detectMeetStatus().recording) return true;

    await dismissStreamingReadyBannerIfPresent();

    if (!(await openMoreOptionsMenu())) return false;

    if (!(await clickMenuItemByLabel(/^manage recording$/i))) return false;
    await sleep(STEP_DELAY_MS);

    if (!(await clickActionButton(/^stop recording$/i))) return false;
    await sleep(STEP_DELAY_MS);
    if (!(await clickDialogButton(/^stop recording$/i, RECORDING_STOP_MODAL))) {
      await confirmModal(RECORDING_STOP_MODAL, [/^stop recording$/i]);
    }

    for (let i = 0; i < 5; i++) {
      if (!MeetDetect.detectMeetStatus().recording) return true;
      await clickDialogButton(/^stop recording$/i, RECORDING_STOP_MODAL);
      await sleep(STEP_DELAY_MS);
    }

    return !MeetDetect.detectMeetStatus().recording;
  }

  async function controlRecording(mode) {
    if (mode === "stop") return stopRecordingViaMenu();
    return startRecordingViaMenu();
  }

  async function startStreamingViaMenu() {
    if (MeetDetect.detectMeetStatus().streaming) return true;

    await dismissStreamingReadyBannerIfPresent();

    // 1 — More options (⋮)
    if (!(await openMoreOptionsMenu())) return false;

    // 2 — Manage streaming
    if (!(await clickMenuItemByLabel(/^manage streaming$/i))) return false;
    await sleep(STEP_DELAY_MS);

    // 3 — Stream internally when offered (retries until panel paints)
    await clickStreamInternallyIfPresent();

    // 4 — Start streaming (footer button jsname="z0F4cd")
    if (!(await clickActionButton(/^start streaming$/i))) {
      if (!(await clickActionButton(/^go live$/i))) return false;
    }
    await sleep(STEP_DELAY_MS);

    // 5 — Consent modal → Start (data-mdc-dialog-action="A9Emjd")
    if (!(await clickConsentStart())) {
      await clickDialogButton(/^start$/i, STREAMING_START_CONSENT);
      await confirmModal(STREAMING_START_CONSENT, [/^start$/i]);
    }

    for (let i = 0; i < 5; i++) {
      if (MeetDetect.detectMeetStatus().streaming) return true;
      await clickConsentStart();
      await sleep(STEP_DELAY_MS);
    }

    return MeetDetect.detectMeetStatus().streaming;
  }

  async function stopStreamingViaMenu() {
    if (!MeetDetect.detectMeetStatus().streaming) return true;

    await dismissStreamingReadyBannerIfPresent();

    // 1 — More options (⋮)
    if (!(await openMoreOptionsMenu())) return false;

    // 2 — Manage streaming
    if (!(await clickMenuItemByLabel(/^manage streaming$/i))) return false;
    await sleep(STEP_DELAY_MS);

    // 3 — Stop streaming (panel footer jsname="x7Sk2c")
    if (!(await clickActionButton(/^stop streaming$/i))) {
      if (!(await clickActionButton(/^stop live stream$/i))) return false;
    }
    await sleep(STEP_DELAY_MS);

    // 4 — Confirm modal → Stop streaming (data-mdc-dialog-action="A9Emjd")
    if (!(await clickDialogActionButton(/^stop streaming$/i))) {
      await clickDialogButton(/^stop streaming$/i, STREAMING_STOP_MODAL);
      await confirmModal(STREAMING_STOP_MODAL, [/^stop streaming$/i]);
    }

    for (let i = 0; i < 5; i++) {
      if (!MeetDetect.detectMeetStatus().streaming) return true;
      await clickDialogActionButton(/^stop streaming$/i);
      await sleep(STEP_DELAY_MS);
    }

    return !MeetDetect.detectMeetStatus().streaming;
  }

  async function controlStreaming(mode) {
    if (mode === "stop") return stopStreamingViaMenu();
    return startStreamingViaMenu();
  }

  async function toggleRecording() {
    const { recording } = MeetDetect.detectMeetStatus();
    return recording ? stopRecordingViaMenu() : startRecordingViaMenu();
  }

  async function toggleStreaming() {
    const { streaming } = MeetDetect.detectMeetStatus();
    return streaming ? stopStreamingViaMenu() : startStreamingViaMenu();
  }

  async function runControl(action) {
    switch (action) {
      case "start_recording":
        return { ok: await controlRecording("start"), action };
      case "stop_recording":
        return { ok: await controlRecording("stop"), action };
      case "toggle_recording":
        return { ok: await toggleRecording(), action };
      case "start_streaming":
        return { ok: await controlStreaming("start"), action };
      case "stop_streaming":
        return { ok: await controlStreaming("stop"), action };
      case "toggle_streaming":
        return { ok: await toggleStreaming(), action };
      default:
        return { ok: false, action, error: "unknown action" };
    }
  }

  return { runControl };
})();
