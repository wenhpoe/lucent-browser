import os
import struct
import sys
from pathlib import Path

# Pure-Python Apple ICNS encoder (PNG-backed modern macOS OSType chunks: 16..1024px)
# Produces a 100% compliant macOS .icns icon directly on Windows, macOS, or Linux.

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "assets" / "icons"
OUT_ICNS = ICONS_DIR / "lucent.icns"

# Standard Apple ICNS PNG chunk types (16, 32, 64, 128, 256, 512, 1024)
# Note: ic11=32(16@2x), ic12=64(32@2x), ic13=256(128@2x), ic14=512(256@2x), ic10=1024(512@2x)
CHUNKS = [
    (b"icp4", "lucent-icon-16.png"),
    (b"icp5", "lucent-icon-32.png"),
    (b"ic11", "lucent-icon-32.png"),
    (b"icp6", "lucent-icon-64.png"),
    (b"ic12", "lucent-icon-64.png"),
    (b"ic08", "lucent-icon-256.png"),
    (b"ic13", "lucent-icon-256.png"),
    (b"ic09", "lucent-icon-512.png"),
    (b"ic14", "lucent-icon-512.png"),
    (b"ic10", "lucent-icon-1024.png"),
]


def main() -> None:
    blocks = []
    included = []
    for ostype, fname in CHUNKS:
        p = ICONS_DIR / fname
        if not p.exists():
            continue
        data = p.read_bytes()
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError(f"{p} is not a valid PNG file")
        block = ostype + struct.pack(">I", len(data) + 8) + data
        blocks.append(block)
        included.append(f"{ostype.decode()}({fname})")

    if not blocks:
        raise RuntimeError(f"No PNG icon files found in {ICONS_DIR}")

    body = b"".join(blocks)
    total_len = 8 + len(body)
    icns = b"icns" + struct.pack(">I", total_len) + body
    OUT_ICNS.write_bytes(icns)
    print(f"[build-icns] Generated {OUT_ICNS} ({len(icns)} bytes, {len(blocks)} chunks): {', '.join(included)}")


if __name__ == "__main__":
    main()
