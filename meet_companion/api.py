"""Detect active recording via the official Google Meet REST API."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build

SCOPES = ["https://www.googleapis.com/auth/meetings.space.readonly"]
TOKEN_PATH = Path("token.json")
CREDENTIALS_PATH = Path("credentials.json")


@dataclass(frozen=True)
class RecordingStatus:
    is_recording: bool
    clues: tuple[str, ...] = ()


def _credentials() -> Credentials:
    creds: Credentials | None = None
    if TOKEN_PATH.exists():
        creds = Credentials.from_authorized_user_file(str(TOKEN_PATH), SCOPES)
    if creds and creds.expired and creds.refresh_token:
        creds.refresh(Request())
    elif not creds or not creds.valid:
        if not CREDENTIALS_PATH.exists():
            raise FileNotFoundError(
                "Missing credentials.json. Create OAuth client credentials in Google Cloud "
                "Console, enable the Google Meet API, and download credentials.json to this directory."
            )
        flow = InstalledAppFlow.from_client_secrets_file(str(CREDENTIALS_PATH), SCOPES)
        creds = flow.run_local_server(port=0)
        TOKEN_PATH.write_text(creds.to_json())
    return creds


def check_recording_api(meeting_code: str) -> RecordingStatus:
    service = build("meet", "v2", credentials=_credentials(), cache_discovery=False)

    records = (
        service.conferenceRecords()
        .list(filter=f'space.meeting_code = "{meeting_code}" AND end_time IS NULL')
        .execute()
        .get("conferenceRecords", [])
    )
    if not records:
        raise LookupError(
            f"No active conference found for meeting code {meeting_code!r}. "
            "The meeting may not be started, or your account may not have access."
        )

    record_name = records[0]["name"]
    recordings = (
        service.conferenceRecords()
        .recordings()
        .list(parent=record_name)
        .execute()
        .get("recordings", [])
    )

    active = [r for r in recordings if r.get("state") == "STARTED"]
    if active:
        return RecordingStatus(
            is_recording=True,
            clues=(f"{len(active)} recording session(s) in STARTED state",),
        )
    return RecordingStatus(is_recording=False)
