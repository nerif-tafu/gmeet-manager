"""CLI: is-meet-recording <meet-url>"""

from __future__ import annotations

import argparse
import asyncio
import sys
import time

from meet_companion.api import check_recording_api
from meet_companion.browser import check_recording_browser
from meet_companion.meet_url import parse_meet_url


def _print_status(meeting_code: str, recording: bool, clues: tuple[str, ...]) -> int:
    if recording:
        print(f"Recording: YES  ({meeting_code})")
    else:
        print(f"Recording: NO   ({meeting_code})")
    for clue in clues:
        print(f"  ({clue})")
    return 0 if recording else 1


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Check whether a Google Meet is currently being recorded.",
    )
    parser.add_argument(
        "meet",
        help="Meet URL (https://meet.google.com/xxx-xxxx-xxx) or meeting code",
    )
    parser.add_argument(
        "--api",
        action="store_true",
        help="Use Google Meet REST API (OAuth + Workspace) instead of the browser",
    )
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Run browser without a visible window (browser mode only)",
    )
    parser.add_argument(
        "--watch",
        type=float,
        metavar="SECONDS",
        help="Re-check every N seconds until Ctrl+C",
    )
    args = parser.parse_args()

    try:
        meet_url, meeting_code = parse_meet_url(args.meet)
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(2)

    def check_once():
        if args.api:
            return check_recording_api(meeting_code)
        return asyncio.run(
            check_recording_browser(meet_url, headless=args.headless)
        )

    try:
        if args.watch:
            if args.api:
                print("Warning: --watch with --api may hit rate limits.", file=sys.stderr)
            while True:
                status = check_once()
                _print_status(meeting_code, status.is_recording, status.clues)
                time.sleep(args.watch)
        else:
            status = check_once()
            sys.exit(_print_status(meeting_code, status.is_recording, status.clues))
    except KeyboardInterrupt:
        print("\nStopped.", file=sys.stderr)
        sys.exit(130)
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
