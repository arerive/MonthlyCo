#!/usr/bin/env python3
"""Generate Android launcher icons from resources/icon.png (1024x1024).

Run after `npx cap add android` (and before the Gradle build):

    python3 scripts/generate-android-icons.py [res_dir]

res_dir defaults to android/app/src/main/res. Writes, for every density:
  - ic_launcher.png / ic_launcher_round.png      (legacy + round icons)
  - ic_launcher_foreground.png                   (adaptive icon foreground)
  - ic_launcher_background.png                   (solid theme background)
Requires Pillow (`pip install pillow`).
"""
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "resources" / "icon.png"
BACKGROUND = (10, 10, 10)  # matches --bg in styles.css

# density -> (legacy icon px, adaptive icon px)
DENSITIES = {
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}


def main() -> None:
    res_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "android" / "app" / "src" / "main" / "res"
    if not SOURCE.exists():
        sys.exit(f"Missing {SOURCE}")
    icon = Image.open(SOURCE).convert("RGBA")
    if icon.size != (1024, 1024):
        icon = icon.resize((1024, 1024), Image.LANCZOS)

    for density, (legacy_px, adaptive_px) in DENSITIES.items():
        folder = res_dir / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        legacy = icon.resize((legacy_px, legacy_px), Image.LANCZOS)
        legacy.save(folder / "ic_launcher.png")
        legacy.save(folder / "ic_launcher_round.png")
        # Adaptive foreground: the template's ic_launcher.xml points here;
        # our artwork keeps the glyph inside the safe zone.
        icon.resize((adaptive_px, adaptive_px), Image.LANCZOS).save(folder / "ic_launcher_foreground.png")
        Image.new("RGBA", (adaptive_px, adaptive_px), BACKGROUND + (255,)).save(folder / "ic_launcher_background.png")
        print(f"{density}: legacy {legacy_px}px, adaptive {adaptive_px}px")

    print(f"Icons written to {res_dir}")


if __name__ == "__main__":
    main()
