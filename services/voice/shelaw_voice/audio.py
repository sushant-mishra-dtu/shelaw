"""FFmpeg clean-up: drop metadata, mono 16 kHz, even loudness, long silences cut."""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile

MAX_BYTES = 12 * 1024 * 1024
MAX_SECONDS = 180
RATE = 16_000
# Only plain audio containers. Playlist formats can make FFmpeg open other files or addresses.
FORMATS = "matroska,webm,ogg,wav,mp3,mov,mp4,m4a,aac,flac"
FILTERS = (
    "highpass=f=80,"
    "silenceremove=start_periods=1:start_duration=0.1:start_threshold=-45dB:start_silence=0.2:"
    "stop_periods=-1:stop_duration=1.0:stop_threshold=-45dB:stop_silence=0.4,"
    "loudnorm=I=-18:TP=-2:LRA=11"
)


class AudioError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def normalise(data: bytes) -> tuple[bytes, float]:
    """Returns a clean WAV and its length in seconds. The upload lives only in a private folder that is removed at once."""
    if not data:
        raise AudioError("empty_audio", "The recording is empty.")
    if len(data) > MAX_BYTES:
        raise AudioError("audio_too_large", "The recording is too long. Please record under three minutes.")
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        raise AudioError("ffmpeg_missing", "Audio processing is not available on this server.")
    # Phones often write MP4 with its index at the end, which FFmpeg cannot read from a pipe.
    base = "/dev/shm" if os.access("/dev/shm", os.W_OK) else None  # noqa: S108 - memory, not disk, when available
    with tempfile.TemporaryDirectory(prefix="shelaw-", dir=base) as folder:
        source = os.path.join(folder, "in")
        with open(source, "wb") as f:
            f.write(data)
        command = [
            ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin",
            "-protocol_whitelist", "file,pipe", "-format_whitelist", FORMATS,
            "-i", source, "-t", str(MAX_SECONDS), "-map", "0:a:0", "-vn", "-map_metadata", "-1", "-map_chapters", "-1",
            "-fflags", "+bitexact", "-flags:a", "+bitexact",
            "-af", FILTERS, "-ac", "1", "-ar", str(RATE), "-c:a", "pcm_s16le", "-f", "s16le", "pipe:1",
        ]  # fmt: skip
        try:
            run = subprocess.run(command, capture_output=True, timeout=60, check=False)  # noqa: S603 - fixed arguments
        except subprocess.TimeoutExpired:
            raise AudioError("audio_unreadable", "This recording could not be read.") from None
    if run.returncode != 0:
        raise AudioError("audio_unreadable", "This recording could not be read.")
    pcm = run.stdout
    return wav(pcm), len(pcm) / 2 / RATE


def wav(pcm: bytes) -> bytes:
    """A 44-byte header and samples, nothing else, so no tag can survive."""
    size = len(pcm)
    header = b"RIFF" + (36 + size).to_bytes(4, "little") + b"WAVEfmt " + (16).to_bytes(4, "little")
    header += (1).to_bytes(2, "little") + (1).to_bytes(2, "little") + RATE.to_bytes(4, "little")
    header += (RATE * 2).to_bytes(4, "little") + (2).to_bytes(2, "little") + (16).to_bytes(2, "little")
    return header + b"data" + size.to_bytes(4, "little") + pcm
