#!/usr/bin/env python3
"""Generator of compact covers for the site.

Originals (read-only, never modified):
    <originals_dir>/<album>/...

Output (compressed web covers only):
    <project>/src/covers/<album>/<album>.webp

For each release, the most suitable source is chosen (preferring an already
site-prepared *_site.webp, then a cover in webp/jpg/png), scaled down to 512 px
on the long side, and saved as WebP. Pixel art covers are downscaled without
smoothing and saved losslessly.

Re-running does nothing if the source has not changed.
Run:
    python3 scripts/build_covers.py
    npm run covers
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit("Pillow is required: python3 -m pip install Pillow")

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
DEFAULT_ORIGINALS = Path("/covers-originals-placeholder")  # set the real path via --originals or COVERS_ORIGINALS at build time
DEFAULT_OUTPUT = PROJECT / "src" / "covers"
MANIFEST_FILE = HERE / ".covers-manifest.json"

GENERATOR_VERSION = 1
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".bmp", ".tif", ".tiff"}
# Files with these names are banners, alternate-format variants, etc.
NOT_A_COVER = re.compile(r"banner|bandcamp|[1-9]x[246]|imaget?oimage|digital_\d+", re.I)


def source_score(path: Path, album_id: str, originals: Path) -> float:
    """The higher the score, the more likely this is a release cover rather than a banner/draft."""
    name = path.name.lower()
    rel = path.relative_to(originals).as_posix().lower()
    score = 0.0

    if "_site" in name:                 # version already prepared for the site
        score += 100
    if "cover" in name:
        score += 40

    compact_album = re.sub(r"[^a-z0-9]", "", album_id.lower())
    if compact_album and compact_album in re.sub(r"[^a-z0-9]", "", name):
        score += 15

    score += {".webp": 20, ".jpg": 10, ".jpeg": 10}.get(path.suffix.lower(), 0)

    if "/original/" in rel:             # preferences: compressed/ → covers/ → original/
        score -= 10
    if "archive" in name:
        score -= 40
    if "orig" in name:                  # but "original" in the name means the canonical version
        score += 8

    try:
        with Image.open(path) as image:
            width, height = image.size
        ratio = min(width, height) / max(width, height)
        if ratio >= 0.8:                # nearly square cover
            score += 15
        elif ratio < 0.5:               # wide banner/artwork
            score -= 20
    except Exception:
        score -= 1000

    # For roughly equal candidates, prefer the smaller file as it decodes faster.
    score -= min(20.0, path.stat().st_size / (1024 * 1024) / 2)
    return score


def choose_source(album_dir: Path, album_id: str, originals: Path) -> Path | None:
    candidates: list[tuple[float, str, Path]] = []
    for path in album_dir.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in IMAGE_EXT:
            continue
        rel = path.relative_to(album_dir).as_posix().lower()
        if rel.startswith("tracks/") or "/tracks/" in rel:
            continue
        if NOT_A_COVER.search(path.name):
            continue
        candidates.append((source_score(path, album_id, originals), path.name.lower(), path))

    if not candidates:
        return None
    candidates.sort(key=lambda item: (-item[0], item[1], str(item[2]).lower()))
    return candidates[0][2]


def is_pixel_art(image: Image.Image) -> bool:
    """A small number of colors in a downscaled copy indicates pixel art."""
    scale = min(1.0, 256 / max(image.size))
    sample = image.resize(
        (max(1, int(image.width * scale)), max(1, int(image.height * scale))),
        Image.Resampling.NEAREST,
    )
    colors = sample.convert("RGB").getcolors(maxcolors=257)
    return colors is not None and len(colors) <= 128


def render(source: Path, destination: Path, max_size: int, quality: int, method: int):
    with Image.open(source) as opened:
        image = ImageOps.exif_transpose(opened)
        image.load()
        pixel = is_pixel_art(image)

        if max(image.size) > max_size:
            resample = Image.Resampling.NEAREST if pixel else Image.Resampling.LANCZOS
            image.thumbnail((max_size, max_size), resample)

        # WebP without alpha is smaller; keep alpha only when present.
        image = image.convert("RGBA" if "A" in image.getbands() else "RGB")

        destination.parent.mkdir(parents=True, exist_ok=True)
        temporary = destination.with_name(destination.name + ".tmp")
        options = {"format": "WEBP", "method": method}
        if pixel:
            options["lossless"] = True
        else:
            options["quality"] = quality
        image.save(temporary, **options)
        os.replace(temporary, destination)
        return image.size, destination.stat().st_size, pixel


def load_manifest() -> dict:
    try:
        data = json.loads(MANIFEST_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_manifest(manifest: dict) -> None:
    temporary = MANIFEST_FILE.with_name(MANIFEST_FILE.name + ".tmp")
    temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, MANIFEST_FILE)


def resolve_jobs(requested: int) -> int:
    """0/unset means one worker per CPU; BUILD_JOBS is shared with build_dist.sh."""
    if requested and requested > 0:
        return requested
    env = os.environ.get("BUILD_JOBS", "").strip()
    if env.isdigit() and int(env) > 0:
        return int(env)
    return max(1, os.cpu_count() or 1)


def process_album(task: tuple) -> dict:
    """Choose, render and write one cover. Runs inside a worker process."""
    (
        album_dir_raw,
        album_id,
        originals_raw,
        output_raw,
        settings,
        previous_entry,
        force,
    ) = task
    album_dir = Path(album_dir_raw)
    originals = Path(originals_raw)
    output = Path(output_raw)

    try:
        source = choose_source(album_dir, album_id, originals)
    except Exception as error:
        return {
            "album_id": album_id,
            "status": "error",
            "error": str(error),
            "source_name": None,
            "destination": None,
        }

    if source is None:
        return {
            "album_id": album_id,
            "status": "skip",
            "entry": None,
            "size": 0,
            "destination": None,
        }

    stat = source.stat()
    entry = {
        "source": source.relative_to(originals).as_posix(),
        "size": stat.st_size,
        "mtimeNs": stat.st_mtime_ns,
    }
    destination = output / album_id / f"{album_id}.webp"

    if not force and destination.is_file() and previous_entry == entry:
        return {
            "album_id": album_id,
            "status": "reused",
            "entry": entry,
            "size": destination.stat().st_size,
            "destination": str(destination),
        }

    try:
        dimensions, size, pixel = render(
            source, destination, settings["maxSize"], settings["quality"], settings["method"]
        )
    except Exception as error:
        return {
            "album_id": album_id,
            "status": "error",
            "entry": entry,
            "size": 0,
            "destination": str(destination),
            "source_name": source.name,
            "error": str(error),
        }

    return {
        "album_id": album_id,
        "status": "created",
        "entry": entry,
        "size": size,
        "destination": str(destination),
        "source_name": source.name,
        "dimensions": dimensions,
        "pixel": pixel,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--originals", type=Path, default=DEFAULT_ORIGINALS,
                        help="directory with originals (default: %(default)s)")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUTPUT,
                        help="where to write .webp files (default: %(default)s)")
    parser.add_argument("--max-size", type=int, default=512,
                        help="maximum cover side in pixels (default: 512)")
    parser.add_argument("--quality", type=int, default=78,
                        help="lossy WebP quality (default: 78)")
    parser.add_argument("--method", type=int, default=6,
                        help="WebP compression effort 0..6 (default: 6)")
    parser.add_argument("--force", action="store_true",
                        help="recreate all covers even if sources have not changed")
    parser.add_argument("--jobs", type=int, default=0,
                        help="number of render workers (0 = BUILD_JOBS or CPU count)")
    parser.add_argument("--no-clean", action="store_true",
                        help="do not remove old files from the covers directory")
    args = parser.parse_args()

    originals: Path = args.originals.expanduser().resolve()
    output: Path = args.out.expanduser().resolve()

    if not originals.is_dir():
        print(f"Cover originals directory not found: {originals}", file=sys.stderr)
        print("Pass the originals path at build time: python3 scripts/build_covers.py --originals /path/to/originals", file=sys.stderr)
        print("(the COVERS_ORIGINALS variable is used in build_dist.sh). After the app is built this path is no longer needed — dist uses the ready .webp files.", file=sys.stderr)
        return 1

    output.mkdir(parents=True, exist_ok=True)
    settings = {"maxSize": args.max_size, "quality": args.quality, "method": args.method}
    manifest = load_manifest()
    previous = manifest.get("outputs", {}) if manifest.get("version") == GENERATOR_VERSION \
        and manifest.get("settings") == settings else {}
    generated: dict[str, dict] = {}
    expected: set[Path] = set()
    made = 0
    reused = 0
    total_bytes = 0

    album_dirs = sorted(p for p in originals.iterdir() if p.is_dir())
    tasks = [
        (
            str(album_dir),
            album_dir.name,
            str(originals),
            str(output),
            settings,
            previous.get(album_dir.name),
            args.force,
        )
        for album_dir in album_dirs
    ]
    jobs = min(resolve_jobs(args.jobs), len(tasks)) if tasks else 1

    def apply(result: dict) -> None:
        nonlocal made, reused, total_bytes
        album_id = result["album_id"]
        status = result["status"]
        if status == "skip":
            print(f"skip {album_id}: no suitable image")
            return

        destination = Path(result["destination"]) if result.get("destination") else None
        if destination is not None:
            expected.add(destination)

        if status == "error":
            print(
                f"error {album_id}: {result.get('source_name') or '?'}: {result['error']}",
                file=sys.stderr,
            )
            return

        entry = result["entry"]
        generated[album_id] = entry
        size = result["size"]
        total_bytes += size

        if status == "reused":
            reused += 1
            print(f"unchanged {album_id}: {destination.name} ({size // 1024} KiB)")
            return

        made += 1
        dimensions = result["dimensions"]
        kind = "pixel art, lossless" if result["pixel"] else "photo, lossy"
        try:
            shown_destination = destination.relative_to(PROJECT)
        except ValueError:
            # --out may point outside the project (tests, CI workspaces).
            shown_destination = destination
        print(
            f"created {album_id}: {entry['source']} → "
            f"{shown_destination} "
            f"({dimensions[0]}x{dimensions[1]}, {size // 1024} KiB, {kind})"
        )

    if tasks:
        print(f"Covers: {len(tasks)} releases, workers: {jobs}")
        if jobs <= 1:
            for task in tasks:
                apply(process_album(task))
        else:
            with ProcessPoolExecutor(max_workers=jobs) as executor:
                for result in executor.map(process_album, tasks):
                    apply(result)

    def shown(path: Path) -> Path:
        try:
            return path.relative_to(PROJECT)
        except ValueError:
            return path

    if not args.no_clean:
        for path in sorted(output.rglob("*"), key=lambda p: len(p.parts), reverse=True):
            if path.is_file() and path not in expected:
                print(f"removed old file: {shown(path)}")
                path.unlink()
        for directory in sorted((p for p in output.rglob("*") if p.is_dir()),
                                key=lambda p: len(p.parts), reverse=True):
            try:
                directory.rmdir()
            except OSError:
                pass

    save_manifest({
        "version": GENERATOR_VERSION,
        "settings": settings,
        "outputs": generated,
    })

    print()
    print(f"Covers: {len(generated)} (created {made}, unchanged {reused}), "
          f"total {total_bytes / (1024 * 1024):.2f} MiB")
    print(f"Directory: {output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
