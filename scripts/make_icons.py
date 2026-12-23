from PIL import Image, ImageDraw
import os
os.makedirs("icons", exist_ok=True)

def make(size):
    S = size * 8  # supersample
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = int(S * 0.22)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=r, fill=(11, 37, 69, 255))
    # magnifier
    cx, cy, rad = S * 0.44, S * 0.44, S * 0.25
    w = max(2, int(S * 0.07))
    d.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=(255, 255, 255, 255), width=w)
    d.line([cx + rad * 0.72, cy + rad * 0.72, S * 0.82, S * 0.82], fill=(255, 255, 255, 255), width=int(w * 1.25))
    # check mark inside lens
    d.line([cx - rad * 0.45, cy + rad * 0.02, cx - rad * 0.1, cy + rad * 0.38], fill=(46, 204, 113, 255), width=int(w * 0.9))
    d.line([cx - rad * 0.1, cy + rad * 0.38, cx + rad * 0.5, cy - rad * 0.35], fill=(46, 204, 113, 255), width=int(w * 0.9))
    img = img.resize((size, size), Image.LANCZOS)
    img.save(f"icons/icon{size}.png", optimize=True)

for s in (16, 32, 48, 128):
    make(s)
print("icons done")
