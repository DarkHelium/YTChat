from youtube_transcript_api import YouTubeTranscriptApi

_cache: dict[str, list[dict]] = {}
_api = YouTubeTranscriptApi()


def get_transcript(video_id: str) -> list[dict]:
    """Fetch the transcript for a video, caching results in memory."""
    if video_id in _cache:
        return _cache[video_id]

    fetched = _api.fetch(video_id, languages=["en"])
    raw = fetched.to_raw_data()
    _cache[video_id] = raw
    return raw


def _format_ts(seconds: float) -> str:
    m, s = divmod(int(seconds), 60)
    return f"{m:02d}:{s:02d}"


def get_window(
    transcript: list[dict],
    current_time: float,
    window: float = 120.0,
) -> str:
    """Return transcript segments within +/- window seconds of current_time,
    formatted as [MM:SS] lines."""
    lo = current_time - window
    hi = current_time + window

    lines = [
        f"[{_format_ts(seg['start'])}] {seg['text']}"
        for seg in transcript
        if lo <= seg["start"] <= hi
    ]
    return "\n".join(lines) if lines else "(no transcript available near this timestamp)"


def format_full_summary(transcript: list[dict], chunk_seconds: float = 60.0) -> str:
    """Condense the full transcript into a brief topic list by sampling the
    first segment of every ~chunk_seconds interval."""
    if not transcript:
        return "(empty transcript)"

    lines: list[str] = []
    next_boundary = 0.0

    for seg in transcript:
        if seg["start"] >= next_boundary:
            lines.append(f"[{_format_ts(seg['start'])}] {seg['text']}")
            next_boundary = seg["start"] + chunk_seconds

    return "\n".join(lines)
