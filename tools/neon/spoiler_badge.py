#!/usr/bin/env python3
"""Pose un bandeau « SPOILER ALERTE » sur une miniature 1080x1920 deja rendue.

    python3 tools/neon/spoiler_badge.py out/neon/nicole_miniature.png [--y 600] [--text "SPOILER ALERTE"]

Le bandeau est centre horizontalement, dans la zone visible de la grille TikTok (y 300-1490),
legerement incline, rouge vif avec un triangle d'avertissement dessine (pas d'emoji : la police
systeme ne les affiche pas). Le fichier est reecrit sur place ; garde une copie si besoin.
"""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT = "/usr/share/fonts/opentype/inter/Inter-Black.otf"


def badge(text: str, height: int = 120) -> Image.Image:
    font = ImageFont.truetype(FONT, int(height * 0.58))
    tw = font.getbbox(text)[2]
    tri = int(height * 0.62)
    pad = int(height * 0.32)
    w = pad + tri + int(height * 0.22) + tw + pad
    im = Image.new("RGBA", (w, height), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, w - 1, height - 1], radius=height // 5, fill=(230, 20, 45, 255),
                        outline=(255, 255, 255, 255), width=6)
    # triangle d'avertissement jaune avec un point d'exclamation
    x0, cy = pad, height // 2
    pts = [(x0 + tri / 2, cy - tri / 2), (x0 + tri, cy + tri / 2 - 4), (x0, cy + tri / 2 - 4)]
    d.polygon(pts, fill=(255, 214, 0, 255))
    ex = ImageFont.truetype(FONT, int(tri * 0.62))
    eb = ex.getbbox("!")
    d.text((x0 + tri / 2 - (eb[2] - eb[0]) / 2 - eb[0], cy - tri * 0.18 - eb[1]), "!", font=ex, fill=(20, 20, 20, 255))
    tb = font.getbbox(text)
    d.text((x0 + tri + int(height * 0.22), cy - (tb[1] + tb[3]) / 2), text, font=font, fill=(255, 255, 255, 255))
    return im


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("image", type=Path)
    ap.add_argument("--y", type=int, default=600, help="centre vertical du bandeau (px)")
    ap.add_argument("--text", default="SPOILER ALERTE")
    ap.add_argument("--angle", type=float, default=-4.0)
    a = ap.parse_args()

    base = Image.open(a.image).convert("RGBA")
    b = badge(a.text).rotate(a.angle, expand=True, resample=Image.BICUBIC)
    shadow = Image.new("RGBA", b.size, (0, 0, 0, 0))
    shadow.paste((0, 0, 0, 150), mask=b.split()[3])
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    x = (base.width - b.width) // 2
    y = a.y - b.height // 2
    base.alpha_composite(shadow, (x + 6, y + 12))
    base.alpha_composite(b, (x, y))
    base.convert("RGB").save(a.image)
    print(f"bandeau pose sur {a.image} (y={a.y})")


if __name__ == "__main__":
    main()
