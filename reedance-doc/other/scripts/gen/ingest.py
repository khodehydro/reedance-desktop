"""Print numbered raw lyric lines for authoring translations.

Usage: python3 ingest.py <artist-NN> <Song Folder Name>
"""
from __future__ import annotations

import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
CONTENT = REPO / "reedance-doc" / "reedance" / "en"


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    artist_nn, song = sys.argv[1], sys.argv[2]
    song_dir = CONTENT / artist_nn / song
    txt_files = sorted(song_dir.glob("*.txt"))
    if not txt_files:
        print(f"no txt in {song_dir}")
        return 2
    lines = [ln.strip() for ln in txt_files[0].read_text(encoding="utf-8").splitlines() if ln.strip()]
    long_ = []
    for i, line in enumerate(lines, 1):
        mark = "  <<< >14 words" if len(line.split()) > 14 else ""
        print(f"{i:3d}  {line}{mark}")
        if mark:
            long_.append(i)
    print(f"\n{len(lines)} lines; long lines: {long_}")
    print(f"txt: {txt_files[0].name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
