#!/usr/bin/env python3
"""
Converte le immagini in sources/ in sprite pixel-art compatti per la statusline
(assets/sprites.json). Va rieseguito solo se cambi le immagini o le dimensioni.

Uso:   python scripts/build-sprites.py
Serve: Pillow, numpy
"""
import json
import pathlib
from PIL import Image, ImageDraw
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "sources"
OUT = ROOT / "assets" / "sprites-photo.json"   # versione ricavata dalle foto (sfocata a queste dimensioni); NON usata di default

# (id, file, ritaglia_sfondo)  -- l'ordine DEVE coincidere con src/stages.js
STAGES = [
    ("ultra-instinct", "goku-ultra-instinct.webp", True),
    ("ssj-god-blue", "goku-ssj-god-blue.gif", True),
    ("ssj-god", "goku-ssj-god-base.jpg", 120),   # soglia alta: toglie anche il bordo bianco da sticker
    ("ssj3", "goku-ssj3.jpg", False),   # sfondo verde tenuto: il dorato di capelli e aura si legge solo sul fondo scuro
    ("ssj2", "goku-ssj2.gif", True),
    ("ssj", "goku-ssj.gif", True),
    ("base", "goku-normal.gif", True),
    ("defeated", "goku-defeated.png", False),  # è una scena con sfondo a texture: si tiene intera
]

# Dimensioni in celle di terminale (1 cella = 1 pixel di larghezza x 2 pixel di altezza).
SIZES = {"small": (14, 6), "medium": (18, 8), "large": (22, 10)}
# Ritagli manuali (x0, y0, x1, y1) in pixel dell'immagine originale, per le forme in cui l'aura
# occupa quasi tutto il quadro e mangerebbe il personaggio quando si riduce a pochi pixel.
CROPS = {"ssj3": (60, 20, 494, 520)}
# Peso dei pixel quasi bianchi nella scelta del colore dominante (1 = nessuna penalità).
WHITE_WEIGHT = {"ssj3": 0.45}
MAX_FRAMES = 4         # frame di animazione per forma (la statusline gira a ~1 fps)
PALETTE_COLORS = 32
ALPHABET = "0123456789abcdefghijklmnopqrstuv"
SENT = (255, 0, 255)


def background_mask(frame: Image.Image, thresh: int = 38) -> np.ndarray:
    """True dove c'è sfondo. Flood-fill dagli angoli (le GIF hanno sfondo piatto)."""
    rgba = frame.convert("RGBA")
    arr = np.array(rgba)
    if arr[..., 3].min() < 255:                        # sfondo già trasparente (webp)
        return arr[..., 3] < 128
    rgb = rgba.convert("RGB")
    w, h = rgb.size
    for pt in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if rgb.getpixel(pt) != SENT:
            ImageDraw.floodfill(rgb, pt, SENT, thresh=thresh)
    return (np.array(rgb) == np.array(SENT)).all(axis=2)


def load_frames(path: pathlib.Path, cut: bool):
    im = Image.open(path)
    n = getattr(im, "n_frames", 1)
    idxs = sorted({round(i * (n - 1) / max(1, MAX_FRAMES - 1)) for i in range(MAX_FRAMES)}) if n > 1 else [0]
    frames, masks = [], []
    for i in idxs:
        im.seek(i)
        fr = im.convert("RGBA")
        a = np.array(fr)
        thr = cut if isinstance(cut, int) and not isinstance(cut, bool) else 38
        m = background_mask(fr, thr) if cut else np.zeros(a.shape[:2], bool)
        a[..., 3] = np.where(m, 0, 255)
        frames.append(Image.fromarray(a, "RGBA"))
        masks.append(~m)
    return frames, masks


def stable_bbox(masks, pad=0.07):
    """Riquadro dei pixel presenti in >= metà dei frame (il personaggio, non l'aura che lampeggia)."""
    freq = np.mean(np.stack(masks).astype(float), axis=0)
    core = freq >= 0.5
    if not core.any():
        core = freq > 0
    ys, xs = np.where(core)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    pw, ph = int((x1 - x0) * pad), int((y1 - y0) * pad)
    h, w = core.shape
    return max(0, x0 - pw), max(0, y0 - ph), min(w, x1 + pw + 1), min(h, y1 + ph + 1)


def dominant_downscale(frame: Image.Image, nw: int, nh: int, solid: float = 0.4, dark_bias: float = 0.25, white_weight: float = 1.0) -> Image.Image:
    """Riduce a nw x nh scegliendo in ogni blocco il colore PIÙ FREQUENTE invece della media.

    La media mescola colori e contorni (effetto sfocato); la pixel-art ha pochi colori netti,
    quindi il colore dominante resta nitido. I toni scuri pesano di più (1 + dark_bias) così i
    contorni neri sottili non vengono mangiati dai colori di riempimento.
    Un blocco con meno di `solid` pixel opachi resta trasparente.
    """
    a = np.array(frame.convert("RGBA"))
    h, w = a.shape[:2]
    ys = np.linspace(0, h, nh + 1).round().astype(int)
    xs = np.linspace(0, w, nw + 1).round().astype(int)
    out = np.zeros((nh, nw, 4), np.uint8)
    for j in range(nh):
        for i in range(nw):
            blk = a[ys[j]:max(ys[j + 1], ys[j] + 1), xs[i]:max(xs[i + 1], xs[i] + 1)].reshape(-1, 4)
            op = blk[blk[:, 3] >= 128]
            if len(op) == 0 or len(op) < solid * len(blk):
                continue
            q = (op[:, :3] >> 3).astype(np.int32)                 # 5 bit per canale: raggruppa le sfumature quasi uguali
            keys = (q[:, 0] << 10) | (q[:, 1] << 5) | q[:, 2]
            lum = op[:, :3].astype(float) @ np.array([0.299, 0.587, 0.114]) / 255
            uniq, inv = np.unique(keys, return_inverse=True)
            wts = (1 + dark_bias * (1 - lum)) * np.where(lum > 0.9, white_weight, 1.0)  # white_weight<1: il bagliore bianco non copre il personaggio
            best = uniq[np.bincount(inv, weights=wts).argmax()]
            out[j, i, :3] = op[keys == best][:, :3].mean(axis=0)  # media solo dentro il colore vincitore
            out[j, i, 3] = 255
    return Image.fromarray(out, "RGBA")


def fit(frame: Image.Image, cols: int, pix_h: int, white_weight: float = 1.0) -> Image.Image:
    """Ridimensiona mantenendo le proporzioni; centrato in orizzontale, appoggiato in basso."""
    w, h = frame.size
    s = min(cols / w, pix_h / h)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    small = dominant_downscale(frame, nw, nh, white_weight=white_weight)
    canvas = Image.new("RGBA", (cols, pix_h), (0, 0, 0, 0))
    canvas.paste(small, ((cols - nw) // 2, pix_h - nh))
    return canvas


def encode(frames):
    """Palette condivisa per forma (mediancut) + righe di caratteri; '.' = trasparente."""
    arrs = [np.array(f) for f in frames]
    opaque = np.concatenate([a[a[..., 3] >= 128][:, :3] for a in arrs])
    mean = opaque.mean(axis=0).astype(np.uint8) if len(opaque) else np.array([0, 0, 0], np.uint8)
    strip = np.concatenate([np.where((a[..., 3:4] >= 128), a[..., :3], mean) for a in arrs], axis=1)
    q = Image.fromarray(strip.astype(np.uint8), "RGB").quantize(PALETTE_COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = q.getpalette()[: 3 * PALETTE_COLORS]
    idx = np.array(q)
    w = arrs[0].shape[1]
    rows_out = []
    for k, a in enumerate(arrs):
        part = idx[:, k * w:(k + 1) * w]
        rows_out.append(["".join("." if a[y, x, 3] < 128 else ALPHABET[part[y, x]] for x in range(w)) for y in range(a.shape[0])])
    palette = ["%02x%02x%02x" % tuple(pal[i * 3:i * 3 + 3]) for i in range(len(pal) // 3)]
    return palette, rows_out


def main():
    result = {"version": 1, "sizes": {}}
    loaded = {sid: load_frames(SRC / f, cut) for sid, f, cut in STAGES}
    for name, (cols, rows) in SIZES.items():
        stages = []
        for sid, _f, _cut in STAGES:
            frames, masks = loaded[sid]
            box = CROPS.get(sid) or stable_bbox(masks)
            fitted = [fit(f.crop(box), cols, rows * 2, WHITE_WEIGHT.get(sid, 1.0)) for f in frames]
            palette, fr = encode(fitted)
            stages.append({"id": sid, "palette": palette, "frames": fr})
        result["sizes"][name] = {"cols": cols, "rows": rows, "stages": stages}
        print(f"{name}: {cols}x{rows} celle, {len(stages)} forme, frame per forma: {[len(s['frames']) for s in stages]}")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
    print(f"scritto {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
