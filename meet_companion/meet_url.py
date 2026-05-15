import re
from urllib.parse import urlparse

MEET_CODE_RE = re.compile(r"^[a-z]{3}-[a-z]{4}-[a-z]{3}$")


def parse_meet_url(url_or_code: str) -> tuple[str, str]:
    """Return (full_meet_url, meeting_code) from a Meet URL or bare code."""
    raw = url_or_code.strip().rstrip("/")
    if MEET_CODE_RE.match(raw):
        code = raw
        return f"https://meet.google.com/{code}", code

    parsed = urlparse(raw)
    if parsed.netloc not in ("meet.google.com", "www.meet.google.com"):
        raise ValueError(f"Not a Google Meet URL: {url_or_code}")

    path = parsed.path.strip("/")
    if not path or not MEET_CODE_RE.match(path):
        raise ValueError(f"Could not parse meeting code from: {url_or_code}")

    return f"https://meet.google.com/{path}", path
