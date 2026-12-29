#!/usr/bin/env python3
"""PWA icons from favicon.ico (32x32 pixel art).

Icons are first-party runtime assets: they live in src/icons/ together with
favicon.ico and are copied into dist/src/icons/ when src/ is published. Regenerate with:
npm run icons.
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "src" / "icons" / "favicon.ico"
OUTPUT = ROOT / "src" / "icons"


def upscale(size: int) -> Image.Image:
    # nearest preserves the crispness of the original pixel art
    return Image.open(SOURCE).convert("RGB").resize((size, size), Image.Resampling.NEAREST)


def main() -> None:
    if not SOURCE.is_file():
        raise SystemExit(f"Icon source not found: {SOURCE}")

    OUTPUT.mkdir(parents=True, exist_ok=True)
    upscale(512).save(OUTPUT / "icon-512.png")
    upscale(192).save(OUTPUT / "icon-192.png")
    upscale(180).save(OUTPUT / "apple-touch-icon.png")

    # Maskable: the logo occupies ~75% of the area so the mask does not crop it
    maskable = Image.new("RGB", (512, 512), "white")
    glyph = upscale(384)
    maskable.paste(glyph, ((512 - 384) // 2, (512 - 384) // 2))
    maskable.save(OUTPUT / "icon-maskable-512.png")

    print("PWA icons updated in src/icons/")


if __name__ == "__main__":
    main()
