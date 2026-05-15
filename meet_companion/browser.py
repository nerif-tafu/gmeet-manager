"""Join a Meet in the browser and detect whether the call is being recorded."""

from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass
from pathlib import Path

from playwright.async_api import BrowserContext, Page, async_playwright

PROFILE_DIR = Path.home() / ".meet-companion" / "browser-profile"

# Detect active recording from in-call UI (not the idle "Record meeting" menu item).
RECORDING_DETECTOR = """
() => {
  const labels = [...document.querySelectorAll("[aria-label]")].map(
    (el) => (el.getAttribute("aria-label") || "").trim()
  );

  const stopRecording = labels.some((l) => /stop recording/i.test(l));
  const recordingChip = labels.some((l) => /^recording$/i.test(l));

  const body = (document.body?.innerText || "").replace(/\\s+/g, " ");
  const banner =
    /this meeting is being recorded/i.test(body) ||
    /your meeting is being recorded/i.test(body) ||
    /recording has started/i.test(body);

  const recording = stopRecording || recordingChip || banner;
  const clues = [];
  if (stopRecording) clues.push("Stop recording control visible");
  if (recordingChip) clues.push("Recording indicator visible");
  if (banner) clues.push("Recording notice in page text");

  return { recording, clues };
}
"""


@dataclass(frozen=True)
class RecordingStatus:
    is_recording: bool
    clues: tuple[str, ...] = ()


async def _click_if_visible(page: Page, pattern: str, timeout_ms: int = 4000) -> bool:
    btn = page.get_by_role("button", name=re.compile(pattern, re.I))
    try:
        await btn.first.click(timeout=timeout_ms)
        return True
    except Exception:
        return False


async def _ensure_signed_in(page: Page) -> None:
    if "accounts.google.com" in page.url:
        raise RuntimeError(
            "Google sign-in required. Run once without --headless, sign in when the browser "
            "opens, then run again (session is saved in ~/.meet-companion/browser-profile)."
        )
    sign_in = page.get_by_role("link", name=re.compile(r"sign in", re.I))
    if await sign_in.count() > 0:
        raise RuntimeError(
            "Not signed into Google in this browser profile. Run without --headless and sign in."
        )


async def _join_meeting(page: Page) -> None:
    await page.wait_for_load_state("domcontentloaded")
    await page.wait_for_timeout(1500)
    await _ensure_signed_in(page)

    for pattern in (
        r"continue without (microphone|camera|mic)",
        r"join now",
        r"ask to join",
        r"join meeting",
    ):
        if await _click_if_visible(page, pattern):
            await page.wait_for_timeout(2000)
            break


async def _detect_recording(page: Page) -> RecordingStatus:
    result = await page.evaluate(RECORDING_DETECTOR)
    return RecordingStatus(
        is_recording=bool(result.get("recording")),
        clues=tuple(result.get("clues") or []),
    )


async def _wait_until_in_call(page: Page, timeout_s: float = 120) -> None:
    deadline = asyncio.get_event_loop().time() + timeout_s
    while asyncio.get_event_loop().time() < deadline:
        for pattern in (r"leave call", r"end call", r"hang up", r"return to home screen"):
            if await page.get_by_role("button", name=re.compile(pattern, re.I)).count() > 0:
                return
        if await page.locator('[data-meeting-title], [data-call-ended]').count() > 0:
            return
        await page.wait_for_timeout(1000)
    raise TimeoutError(
        "Timed out waiting to join the meeting. "
        "If the lobby requires host approval, admit this browser session in Meet."
    )


async def check_recording_browser(
    meet_url: str,
    *,
    headless: bool = False,
    profile_dir: Path | None = None,
    poll_seconds: float = 2,
    max_wait_s: float = 90,
) -> RecordingStatus:
    profile = profile_dir or PROFILE_DIR
    profile.mkdir(parents=True, exist_ok=True)

    async with async_playwright() as p:
        context: BrowserContext = await p.chromium.launch_persistent_context(
            user_data_dir=str(profile),
            headless=headless,
            args=["--disable-blink-features=AutomationControlled"],
            viewport={"width": 1280, "height": 800},
        )
        page = context.pages[0] if context.pages else await context.new_page()

        try:
            await page.goto(meet_url, wait_until="domcontentloaded", timeout=60_000)
            await _join_meeting(page)
            await _wait_until_in_call(page, timeout_s=max_wait_s)

            # Poll briefly — recording banner can appear a moment after join.
            last = RecordingStatus(is_recording=False)
            deadline = asyncio.get_event_loop().time() + 12
            while asyncio.get_event_loop().time() < deadline:
                last = await _detect_recording(page)
                if last.is_recording:
                    break
                await page.wait_for_timeout(int(poll_seconds * 1000))

            return last
        finally:
            await context.close()
