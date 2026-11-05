#!/usr/bin/env python3
"""
Disegna a mano le 8 sprite pixel-art per la statusline (assets/sprites.json).

Perché non si ricavano dalle immagini in sources/: una statusline ha poche decine di pixel per sprite
e una foto ridotta a quella risoluzione diventa una macchia. Qui ogni forma è un personaggio disegnato
a 14x18 pixel (corpo comune, capelli diversi) con un'aura generata attorno, in una tela di 20x22 pixel
(= 20 colonne x 11 righe di terminale).

Uso:   python scripts/draw-sprites.py            # scrive assets/sprites.json
       python scripts/draw-sprites.py --preview  # scrive anche assets/preview.png (ingrandita)
Serve: Pillow (solo per --preview)
"""
import json
import math
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "sprites.json"

CW, CH = 22, 22           # tela in pixel (colonne x righe-pixel; 2 pixel per riga di terminale)
CHAR_W, CHAR_H = 14, 18
OX, OY = 4, 3             # posizione del personaggio nella tela (il resto è margine per l'aura)
ALPHABET = "0123456789abcdefghijklmnopqrstuv"

# ---------------------------------------------------------------- colori comuni
BASE = {
    "K": "1a0d0a",   # contorno
    "S": "ffb06a", "s": "d98a4a",                    # pelle
    "W": "ffffff", "e": "1a1a1a",                    # occhio: bianco, pupilla
    "O": "ff7a1a", "o": "d4540a",                    # gi arancione
    "B": "2b5fd9", "b": "1d3f9c",                    # blu (maniche, cintura, stivali)
    "*": "ffe94a",                                   # stelle (sconfitto)
    "r": "b3202a", "m": "8a4a6a",                    # ferite: graffio/sangue, livido
}

# ---------------------------------------------------------------- capelli
# altezza (riga di partenza) dei capelli per ognuna delle 14 colonne; 6 = nessun capello.
# I capelli occupano le righe da `top` fino alla 5. Spuntoni = valori bassi.
#   K = contorno, H = riempimento, h = luce, . = vuoto. 6 righe x 14 colonne, poi un ciuffo sulle tempie (riga 6).
HAIR_ART = {
    "low": [      # base: nero, corto
        "...K..KK..K...",
        "..KHK.KHKKHK..",
        ".KHHKKHHHHHHK.",
        "KHhHHHHHHHHhHK",
        "KHHHHHHHHHHHHK",
        "KHHKKKKKKKKHHK",
    ],
    "spiky": [    # SSJ / God / Blue: spuntoni decisi
        "..K...KK...K..",
        ".KHK..KHK.KHK.",
        ".KHHKKKHHKKHHK",
        "KHHHHHHHHHHHHK",
        "KHhHHHHHHHHhHK",
        "KHHKKKKKKKKHHK",
    ],
    "tall": [     # SSJ2 / SSJ3: spuntoni verticali alti
        "..K.K.KK.K.K..",
        ".KHKHKHHKHKHK.",
        ".KHHHHHHHHHHK.",
        "KHHHhHHHHhHHHK",
        "KHHHHHHHHHHHHK",
        "KHHKKKKKKKKHHK",
    ],
    "ui": [       # Ultra Instinct: ciocche argento che ricadono
        "...K..KK..K...",
        "..KHK.KHK.KHK.",
        ".KHHKKHHHKKHHK",
        "KHhHHHHHHHHhHK",
        "KHHHHHHHHHHHHK",
        "KHHKKKKKKKKHHK",
    ],
}
for _k, _rows in HAIR_ART.items():
    assert len(_rows) == 6 and all(len(r) == 14 for r in _rows), _k

# Forme: capelli, colori capelli (contorno, riempimento, luce), aura (esterna, interna), extra
FORMS = [
    dict(id="ultra-instinct", hair="ui", hc=("4a5a78", "d8e4f2", "ffffff"), aura=("7fa6ff", "e8f2ff"), eye=("eaf2ff", "8fa8d0"), reach=3.4),
    dict(id="ssj-god-blue",   hair="spiky", hc=("0b4f8a", "2ec8ff", "b0f0ff"), aura=("22b8ff", "c8f6ff"), reach=3.2),
    dict(id="ssj-god",        hair="spiky", hc=("7a0f1c", "ff3b4e", "ff9aa4"), aura=("ff3b4e", "ffb3ba"), reach=3.0),
    dict(id="ssj3",           ssj3=True, hc=("7a4a00", "ffd21f", "fff39a"), aura=("ff9a1a", "ffd24a"), sparks=True, nobrow=True, reach=1.9),
    dict(id="ssj2",           hair="tall", hc=("8a5a00", "ffe94a", "fffbb0"), aura=("ffd000", "fff6a0"), sparks=True, reach=3.2),
    dict(id="ssj",            hair="spiky", hc=("8a5a00", "ffd932", "fff08a"), aura=("ffb800", "ffe680"), wounded=True, reach=2.8),
    dict(id="base",           hair="low", hc=("000000", "15151c", "34344a"), aura=None),
    dict(id="defeated",       defeated=True),
]

# Forme prese direttamente dalla pixel art originale in sources/ invece che disegnate qui.
# Funziona solo con immagini che SONO già pixel art (blocchi di colore pieni, ingranditi di un fattore intero):
# lo script trova il fattore, legge un pixel per blocco e ottiene lo sprite alla risoluzione nativa, identico all'originale.
#   frame = per le GIF, quale frame usare (default 0)
#   crop  = (x, y, larghezza, altezza) in pixel NATIVI dell'immagine intera; se manca si ritaglia sul contenuto
#   rows  = senza crop: quante righe di pixel tenere dall'alto (30 = busto, 15 righe di terminale; None = figura intera)
#   bg    = "auto": il colore dell'angolo in alto a sinistra è sfondo e diventa trasparente (per immagini senza alfa)
#   remap = {colore: colore} sostituzioni di palette; drop = colori da togliere
#   aura  = colore dell'aura nell'originale: nel secondo frame pulsa verso `pulse` e compaiono scintille
PIXEL_ART = {
    "ultra-instinct": dict(file="goku-ultra-instinct.webp", rows=30, aura="00b0ff", pulse="5cccff", spark="e6f7ff"),
    # La GIF è una carica di energia che finisce in Kaioken. Il frame 15 è l'unico con il viso scoperto e l'aura azzurra
    # attorno alla sagoma, ma ha già la tinta del Kaioken: contorno bordeaux e gi viola. Con `remap` si riportano ai colori
    # dei frame senza Kaioken (contorno blu notte e blu del gi presi dal frame 0); `drop` toglie le prime fiamme rosse.
    "ssj-god-blue": dict(
        file="goku-ssj-god-blue.gif", frame=15, crop=(39, 40, 34, 32), bg="auto",
        remap={"5a0042": "08284a", "9c79fe": "4286e6", "9471fe": "4286e6", "6b1c9c": "21389b", "7324a4": "21389b"},
        drop=["fe0031", "fe869c"],
        aura="6bf2fe", pulse="22b8ff", spark="ffffff"),
    # Sticker jpg: pixel art ricampionata a ~6,03 px per pixel e compressa. grid="auto" ricostruisce la griglia (74x74),
    # bg="sticker" toglie sfondo e bordo bianco, quantize riunisce i colori sporcati dal JPEG (da ~800 a 21).
    # L'originale non ha aura: nel secondo frame si accendono i riflessi dei capelli e attorno compaiono scintille.
    "ssj-god": dict(
        file="goku-ssj-god-base.jpg", grid="auto", bg="sticker", quantize=24, crop=(19, 8, 34, 34),
        glow={"fb7ca2": "ffb8cf", "f53255": "ff4f6e"}, spark="ffd6e0"),
    # Jpg 554x554: pixel art a ~4,32 px per pixel (128x127 nativi), Goku a testa bassa che si carica davanti a
    # un'esplosione dorata. Capelli e gi sono illuminati degli stessi gialli dell'aura, quindi la sagoma si ricava con
    # `subject` (colori presenti solo sul personaggio). Busto 47x44 = 22 righe: capelli interi, viso, pugni, cintura.
    # Nel secondo frame l'oro dei capelli si accende; attorno compaiono scintille azzurre come i fulmini dell'originale.
    "ssj3": dict(
        file="goku-ssj3.jpg", grid="auto", quantize=24, max_colors=28, crop=(41, 59, 47, 44),
        subject=["984e22", "794311", "fad8bd", "75402b", "b47b0a", "c08157", "94500a", "37349f", "788ca5", "a081e7",
                 "39288a", "775c2e", "648cc5", "332e73", "aa7b23", "7e1a3a", "cf2f48", "eddbdf", "be8473", "903816"],
        glow={"f2ad19": "ffcc3d", "dbb22e": "f7cf4a"}, spark="88faf9"),
    # GIF 1071x1071 = pixel art x7 (153x153). Dal frame 13 al 25 Goku è in SSJ2 con aura e fulmini, e i frame 13 e 14
    # si alternano: sono i due frame dell'animazione, presi così come sono. La sagoma si stacca dall'aura dorata con
    # `subject` (contorno nero, pelle, gi, occhi); `keep` tiene i fulmini azzurri anche fuori dalla sagoma.
    "ssj2": dict(
        file="goku-ssj2.gif", frames=[13, 14], crop=(57, 71, 34, 36), bg="auto",
        subject=["000000", "fea607", "fea608", "eeba4a", "fedbb5", "bd5118", "c67929", "dd8e73", "de8e72", "08588b",
                 "172c49", "b55951", "b45951", "8c3721", "8c3722", "172143", "172042", "17386b", "e65538", "e65539",
                 "912737", "932838", "31ce9c", "31cf9c", "e7cc6c", "e7c969", "d99077", "8b9eb5", "8c9eb5", "b0712e", "af702e"],
        keep=["31ebfe", "31eafe"]),
    # GIF 720x832 a 4 frame: solo il frame 0 è pixel art esatta (x16 = 45x52); gli altri sono la stessa posa
    # ridimensionata in modo non uniforme, quindi non si usano. Sfondo bianco come i riflessi dei capelli: bg="flood"
    # toglie solo il bianco collegato al bordo. Busto 45x34 = 17 righe: braccia aperte fino ai bordi, fino alla cintura.
    # L'originale non ha aura: nel secondo frame si accendono i capelli e attorno compaiono scintille dorate.
    "ssj": dict(
        file="goku-ssj.gif", crop=(0, 0, 45, 34), bg="flood",
        glow={"efcc54": "ffe27a", "cd9a30": "e8b84a"}, spark="ffe680"),
    # GIF 800x800 a 21 frame, ricampionata (blocchi da ~10,89 px, bordi sfumati, sfondo rosso che "balla"): si ricostruisce
    # con grid="auto" come i jpg (73x73 nativi). Il frame 1 è la posa di guardia con viso e cintura ben visibili.
    # Goku base non ha aura: niente pulsazione né scintille, i due frame sono uguali (è la forma "a riposo").
    "base": dict(
        file="goku-normal.gif", frame=1, grid="auto", bg="flood", bg_tol=14, quantize=20, crop=(14, 23, 34, 34)),
    # Non è pixel art: è un fotogramma dell'anime ridotto a mosaico (blocchi ~10 px, 62x50), Goku steso sulla sabbia.
    # La griglia è data a mano perché in verticale la stima trova metà del passo. La sabbia si toglie per tinta e
    # saturazione (ocra satura; la pelle è poco satura, i pantaloni rosso-arancio), poi si tiene la figura più grande.
    # Figura intera 62x40 = 20 righe. Nel secondo frame le stelline gialle attorno alla testa cambiano posto.
    "defeated": dict(
        file="goku-defeated.png", grid=(9.975, 9.335, 10.0, -0.5), bg="hsv", bg_hsv=(26, 50, 0.38, 0.45), largest=True,
        quantize=18, max_colors=28, crop=(0, 4, 62, 40),
        spark="ffe94a", spark_box=(12, 0, 40, 9), spark_n=4),
}


def hair_layer(kind, hc, long=False):
    """{(x,y): carattere} per i capelli. k=contorno, H=riempimento, h=luce."""
    out = {}
    for y, row in enumerate(HAIR_ART[kind]):
        for x, c in enumerate(row):
            if c != ".":
                out[(x, y)] = {"K": "k", "H": "H", "h": "h"}[c]
    # ciuffo sulle tempie
    for x in (0, 13):
        out[(x, 6)] = "k"
    out[(1, 6)] = "H"; out[(12, 6)] = "H"
    if long:  # SSJ3: ciocche lunghissime ai lati, fino alle ginocchia
        for y in range(7, 17):
            w = 3 if y < 12 else 2
            for x in range(w):
                for xx in (x, CHAR_W - 1 - x):
                    out[(xx, y)] = "k" if x == w - 1 else "H"
    return out


# Testa e corpo: 14 colonne, righe 6..17. Testa a tutta larghezza; dal collo in giù si disegna metà (7 colonne) e si specchia.
FACE = [
    "..KSKKSSKKSK..",   # 6  sopracciglia (K), viene saltata se nobrow
    "..KSWeSSeWSK..",   # 7  occhi
    "..KSSSSSSSSK..",   # 8
    "...KSSSSSSK...",   # 9  mento
    ".....KSSK.....",   # 10 collo
]
# metà sinistra (colonne 0..6), righe 11..17
BODY_HALF = [
    "..KBBOB",   # 11 spalle: manica blu + colletto
    ".KBBOOO",   # 12
    "KSSKOOO",   # 13 avambraccio e pugno
    ".KKKBBB",   # 14 cintura
    "..KOOOo",   # 15 fianchi
    "..KOOOK",   # 16 gamba (gap al centro)
    ".KBBBK.",   # 17 stivale
]


# Variante senza maglia (SSJ ferito): busto nudo con braccia scoperte, pettorali e addominali ombreggiati.
# Cintura blu e pantaloni restano. Le ferite si aggiungono dopo, in modo asimmetrico (vedi WOUNDS_SSJ).
BODY_HALF_BARE = [
    "..KSSSS",   # 11 spalle nude
    ".KSsSSS",   # 12 braccio + ombra ascella + pettorale
    "KSSKSsS",   # 13 avambraccio e pugno | addominali
    ".KKKBBB",   # 14 cintura
    "..KOOOo",   # 15 fianchi
    "..KOOOK",   # 16 gamba
    ".KBBBK.",   # 17 stivale
]
# (x, y) -> carattere, coordinate del personaggio 14x18 (non della tela)
WOUNDS_SSJ = {
    (4, 11): "r", (5, 12): "r",              # graffio diagonale sul pettorale sinistro
    (8, 12): "r", (9, 13): "r",              # secondo graffio, sul lato opposto
    (2, 12): "m", (11, 12): "m",             # lividi sulle spalle
    (6, 13): "m",                            # livido sullo stomaco
    (9, 8): "r",                             # taglio sulla guancia
    (7, 9): "r",                             # sangue all'angolo della bocca
    (4, 16): "S",                            # pantalone strappato: la gamba si intravede
    (9, 15): "o", (10, 16): "S",             # strappo sull'altra gamba
}


def mirror(half):
    return [r.ljust(7, ".")[:7] + r.ljust(7, ".")[:7][::-1] for r in half]


def character(form):
    """Personaggio 14x18 come {(x,y): carattere}."""
    px = {}
    if "hair" in form:
        px.update(hair_layer(form["hair"], form["hc"], form.get("long", False)))
    rows = list(FACE) + mirror(BODY_HALF_BARE if form.get("wounded") else BODY_HALF)
    for i, r in enumerate(rows):
        y = 6 + i
        for x, c in enumerate(r):
            if c == ".":
                continue
            if form.get("nobrow") and y == 6 and c == "K" and 3 < x < 10:
                c = "S"
            px[(x, y)] = c
    for (x, y), c in (WOUNDS_SSJ if form.get("wounded") else {}).items():
        if (x, y) in px:        # le ferite stanno solo sopra a pixel del corpo già disegnati
            px[(x, y)] = c
    return px


# ---------------------------------------------------------------- sconfitto (sdraiato, 18x9)
DEFEATED = [      # 20x8, appoggiato sul fondo della tela
    "....K.K.............",
    "...KHKHK............",
    "..KHHHHHK...........",
    ".KHHHHHHHKKKKKKKKKK.",
    ".KSxSSxSKBBBOOOOOOBK",
    ".KSSSSSSKBOOOOOOOOBK",
    "..KKSSKKKBBBBBBBBBK.",
    "....KKK.KKKKKKKKKK..",
]
for _r in DEFEATED:
    assert len(_r) == 20, _r


def defeated_pixels(frame):
    px = {}
    for y, r in enumerate(DEFEATED):
        for x, c in enumerate(r):
            if c != ".":
                px[(x, y)] = c
    # stelline che girano sopra la testa (y negativo = sopra la figura)
    pos = [(1, -1), (6, -2), (9, -1)] if frame == 0 else [(3, -2), (7, -1), (0, -2)]
    for (x, y) in pos:
        px[(x, y)] = "*"
    return px


# ---------------------------------------------------------------- aura
def noise(x, y, f):
    n = (x * 374761393 + y * 668265263 + f * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFFFF) / 4294967295


def aura_pixels(body, form, frame):
    outer, inner = (form["aura"][0], form["aura"][1])
    reach = form.get("reach", 3.0)
    cx = CW / 2
    res = {}
    pts = list(body)
    for y in range(CH):
        for x in range(CW):
            if (x, y) in body:
                continue
            d = min(math.hypot(x - px_, (y - py_) * 0.9) for (px_, py_) in pts)
            if d > reach:
                continue
            # fiamma: più alta verso l'alto, più bassa ai piedi
            up = 1.0 if y < OY + 8 else 0.75 if y < OY + 14 else 0.45
            p = (1 - (d - 1.0) / (reach - 1.0)) if d > 1.0 else 1.0
            # punte di fiamma verticali sopra la testa
            if y < OY + 5:
                p += 0.35 * math.sin((x + frame * 1.7) * 1.9) * (1 - d / reach)
            if noise(x, y, frame) < p * up:
                res[(x, y)] = inner if d <= 1.45 else outer
    return res


def sparks(body, aura, frame):
    out = {}
    cand = sorted(aura)
    for k in range(5):
        if not cand:
            break
        x, y = cand[int(noise(k, frame, 7) * len(cand)) % len(cand)]
        out[(x, y)] = "b8f4ff"
        if noise(k, frame, 9) > 0.4 and (x + 1, y) in aura:
            out[(x + 1, y)] = "ffffff"
    return out


# ---------------------------------------------------------------- capelli SSJ3
def raster_tri(mask, y0, xa, xb, tx, ty):
    """Spuntone: parte dalla riga y0 larga xa..xb e si restringe fino alla punta (tx, ty)."""
    n = abs(ty - y0)
    step = 1 if ty >= y0 else -1
    for i in range(n + 1):
        t = i / n if n else 1
        a, b = round(xa + (tx - xa) * t), round(xb + (tx - xb) * t)
        for x in range(min(a, b), max(a, b) + 1):
            mask.add((x, y0 + step * i))


# (riga_base, x_da, x_a, x_punta, y_punta) per il lato sinistro; il destro è lo specchio (x -> CW-1-x).
SSJ3_SPIKES = [
    (5, 9, 10, 10, 0),     # punta centrale altissima
    (6, 7, 9, 7, 1),       # seconda punta, quasi verticale
    (7, 5, 8, 4, 2),       # terza, inclinata in fuori
    (8, 4, 7, 1, 4),       # quarta, si apre di lato
    (9, 4, 6, 0, 8),       # corno laterale quasi orizzontale
    (10, 3, 6, 1, 13),     # ciocca che scende, punta in fuori
    (12, 3, 6, 0, 16),     # seconda ciocca, più lunga
    (14, 3, 7, 1, 19),     # terza ciocca, arriva ai piedi
]


def ssj3_hair(form):
    """Restituisce (dietro, davanti): la criniera va dietro al corpo, il ciuffo davanti alla fronte."""
    half = set()
    for y in range(4, 9):                       # calotta sopra la fronte
        for x in range(6 if y > 5 else 7 if y == 5 else 8, 11):
            half.add((x, y))
    for y in range(9, 16):                      # massa delle ciocche (in gran parte coperta dal corpo)
        for x in range(3, 8):
            half.add((x, y))
    for sp in SSJ3_SPIKES:
        raster_tri(half, *sp)
    mask = set(half) | {(CW - 1 - x, y) for (x, y) in half}

    back = {}
    for (x, y) in mask:
        edge = any((x + dx, y + dy) not in mask for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        back[(x, y)] = "k" if edge else "H"
    for (x, y), c in list(back.items()):         # righe di luce dentro le punte
        if c == "H" and back.get((x - 1, y)) == "k" and (x + y) % 2 == 0:
            back[(x, y)] = "h"
        elif c == "H" and back.get((x + 1, y)) == "k" and (x + y) % 3 == 0:
            back[(x, y)] = "h"

    cx = CW // 2    # asse di simmetria tra cx-1 e cx
    front_chars = {(cx - 2, 9): "k", (cx - 1, 9): "H", (cx, 9): "H", (cx + 1, 9): "k", (cx - 1, 10): "k", (cx, 10): "k"}
    return ({p: to_rgb(c, form) for p, c in back.items()}, {p: to_rgb(c, form) for p, c in front_chars.items()})


# ---------------------------------------------------------------- composizione
def to_rgb(c, form):
    if len(c) == 6 and all(ch in "0123456789abcdef" for ch in c):
        return c
    if c == "k":
        return form["hc"][0]
    if c == "H":
        return form["hc"][1]
    if c == "h":
        return form["hc"][2]
    if c == "W" and "eye" in form:
        return form["eye"][0]
    if c == "e" and "eye" in form:
        return form["eye"][1]
    return BASE[c]


def render_frame(form, frame):
    grid = {}
    if form.get("defeated"):
        body = {}
        for (x, y), c in defeated_pixels(frame).items():
            gx, gy = x + (CW - 20) // 2, y + CH - 1 - 7  # l'ultima riga di DEFEATED cade sull'ultima riga della tela
            if c == "H":
                col = "15151c"
            elif c == "x":
                col = "1a0d0a"
            else:
                col = BASE.get(c, "15151c")
            if 0 <= gx < CW and 0 <= gy < CH:
                body[(gx, gy)] = col
        return body
    ch = character(form)
    body_px = {(x + OX, y + OY): to_rgb(c, form) for (x, y), c in ch.items()}
    back, front = ssj3_hair(form) if form.get("ssj3") else ({}, {})
    solid = {**back, **body_px, **front}
    aura = {}
    if form.get("aura"):
        aura = aura_pixels(solid, form, frame)
        if form.get("sparks"):
            aura.update(sparks(solid, aura, frame))
    grid.update(aura)
    grid.update(back)       # criniera dietro al corpo
    grid.update(body_px)
    grid.update(front)      # ciuffo sopra la fronte
    return grid


# ---------------------------------------------------------------- pixel art originale (vedi PIXEL_ART)
def _runs(seq):
    """Lunghezze dei tratti di colore uguale in una sequenza."""
    out, n = [], 1
    for a, b in zip(seq, seq[1:]):
        if a == b:
            n += 1
        else:
            out.append(n)
            n = 1
    out.append(n)
    return out


def _pitch(sig):
    """Passo (in pixel, anche non intero) e fase della griglia, dal picco di Fourier del profilo dei bordi."""
    n = len(sig)
    mean = sum(sig) / n
    sig = [v - mean for v in sig]

    def coef(p):
        re = sum(v * math.cos(2 * math.pi * i / p) for i, v in enumerate(sig))
        im = sum(v * math.sin(2 * math.pi * i / p) for i, v in enumerate(sig))
        return math.hypot(re, im), math.atan2(im, re)

    best = max((coef(p)[0], p) for p in [3 + k * 0.02 for k in range(850)])[1]           # 3..20 px, grossolano
    best = max((coef(p)[0], p) for p in [best - 0.03 + k * 0.001 for k in range(61)])[1]  # rifinitura
    phase = (coef(best)[1] / (2 * math.pi) * best) % best
    return best, phase


def _grid_fractional(im, fixed=None):
    """Pixel art ricampionata a un fattore NON intero e compressa (es. jpg da sticker): stima la griglia
    dai bordi tra un blocco e l'altro e legge la media 3x3 al centro di ogni blocco, dove il JPEG sporca meno."""
    W, H = im.size
    p = im.load()
    d = lambda a, b: abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2])
    colsig = [sum(d(p[x, y], p[x + 1, y]) for y in range(0, H, 2)) for x in range(W - 1)]
    rowsig = [sum(d(p[x, y], p[x, y + 1]) for x in range(0, W, 2)) for y in range(H - 1)]
    # `fixed` = (passo_x, fase_x, passo_y, fase_y) quando la stima automatica sbaglia (es. trova metà del passo vero)
    (px_, phx), (py_, phy) = ((fixed[0], fixed[1]), (fixed[2], fixed[3])) if fixed else (_pitch(colsig), _pitch(rowsig))
    cxs, cys = [], []
    c = phx + 0.5 + px_ / 2
    while c < W - 1.5:
        cxs.append(c); c += px_
    c = phy + 0.5 + py_ / 2
    while c < H - 1.5:
        cys.append(c); c += py_
    grid = []
    for cy in cys:
        row = []
        for cx in cxs:
            X, Y = int(round(cx)), int(round(cy))
            vals = [p[X + dx, Y + dy] for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
            row.append(tuple(round(sum(v[i] for v in vals) / 9) for i in range(4)))
        grid.append(row)
    return grid


def _grid_integer(im, file):
    """Pixel art ingrandita di un fattore intero, senza compressione: un pixel per blocco, identico all'originale."""
    W, H = im.size
    p = im.load()
    # fattore di ingrandimento = MCD delle lunghezze dei tratti di colore, su righe e colonne
    scale = 0
    for y in range(H):
        for r in _runs([p[x, y] for x in range(W)]):
            scale = math.gcd(scale, r)
    for x in range(W):
        for r in _runs([p[x, y] for y in range(H)]):
            scale = math.gcd(scale, r)
    if scale < 2 or W % scale or H % scale:
        raise SystemExit(f"{file}: non sembra pixel art a blocchi (fattore trovato: {scale}); prova grid=\"auto\"")
    return [[p[x * scale + scale // 2, y * scale + scale // 2] for x in range(W // scale)] for y in range(H // scale)]


def _flood_bg(grid, tol=3):
    """Sfondo = pixel del colore dell'angolo collegati al bordo dell'immagine. A differenza di bg="auto" non tocca
    lo stesso colore DENTRO la figura (es. SSJ: sfondo bianco e riflessi bianchi nei capelli)."""
    h, w = len(grid), len(grid[0])
    ref = grid[0][0]
    same = lambda c: max(abs(c[i] - ref[i]) for i in range(3)) <= tol
    seen, stack = set(), [(x, y) for x in range(w) for y in (0, h - 1)] + [(x, y) for y in range(h) for x in (0, w - 1)]
    while stack:
        x, y = stack.pop()
        if 0 <= x < w and 0 <= y < h and (x, y) not in seen and same(grid[y][x]):
            seen.add((x, y))
            stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    return seen


def _hue_bg(grid, hsv, largest=False):
    """Sfondo a texture (es. la sabbia sotto lo sconfitto): pixel con tinta tra hsv[0] e hsv[1] gradi, saturazione
    >= hsv[2] e luminosità >= hsv[3], collegati al bordo. I pixel così dentro la figura (buchi) restano.
    Con `largest` si tiene solo la figura più grande e tutto il resto diventa sfondo."""
    import colorsys
    h, w = len(grid), len(grid[0])

    def is_bg(c):
        hh, ss, vv = colorsys.rgb_to_hsv(c[0] / 255, c[1] / 255, c[2] / 255)
        return hsv[0] <= hh * 360 <= hsv[1] and ss >= hsv[2] and vv >= hsv[3]

    bg, stack = set(), [(x, y) for x in range(w) for y in (0, h - 1)] + [(x, y) for y in range(h) for x in (0, w - 1)]
    while stack:
        x, y = stack.pop()
        if 0 <= x < w and 0 <= y < h and (x, y) not in bg and is_bg(grid[y][x]):
            bg.add((x, y))
            stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    if largest:
        comps, seen = [], set(bg)
        for sy in range(h):
            for sx in range(w):
                if (sx, sy) in seen:
                    continue
                comp, stack = [], [(sx, sy)]
                while stack:
                    x, y = stack.pop()
                    if 0 <= x < w and 0 <= y < h and (x, y) not in seen:
                        seen.add((x, y)); comp.append((x, y))
                        stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
                comps.append(comp)
        comps.sort(key=len)
        for comp in comps[:-1]:
            bg.update(comp)
    return bg


def _sticker_bg(grid, min_hole=8):
    """Sfondo chiaro + bordo bianco da sticker: le zone quasi bianche che toccano il bordo dell'immagine, più
    quelle chiuse dentro la sagoma (es. tra braccio e fianco) di almeno `min_hole` pixel. Il bianco degli occhi
    e i riflessi sono zone di pochi pixel e restano."""
    h, w = len(grid), len(grid[0])
    light = lambda c: min(c[:3]) > 205 and max(c[:3]) - min(c[:3]) < 30
    seen, bg = set(), set()
    for sy in range(h):
        for sx in range(w):
            if (sx, sy) in seen or not light(grid[sy][sx]):
                continue
            comp, stack, edge = [], [(sx, sy)], False
            while stack:
                x, y = stack.pop()
                if 0 <= x < w and 0 <= y < h and (x, y) not in seen and light(grid[y][x]):
                    seen.add((x, y)); comp.append((x, y))
                    edge |= x in (0, w - 1) or y in (0, h - 1)
                    stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
            if edge or len(comp) >= min_hole:
                bg.update(comp)
    return bg


def _quantize(px, tol):
    """Riunisce i colori quasi uguali (rumore JPEG) nel colore più frequente del gruppo."""
    from collections import Counter
    rgb = lambda c: tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))
    centers, mapping = [], {}
    for c, _ in Counter(px.values()).most_common():
        v = rgb(c)
        near = [k for k in centers if sum((a - b) ** 2 for a, b in zip(rgb(k), v)) <= tol * tol]
        if near:
            mapping[c] = min(near, key=lambda k: sum((a - b) ** 2 for a, b in zip(rgb(k), v)))
        else:
            centers.append(c); mapping[c] = c
    return {k: mapping[c] for k, c in px.items()}


def _snap(px, palette, tol=6):
    """Aggancia i colori di un frame alla palette di un altro: nelle GIF lo stesso colore 'balla' di 1-2 tra un frame e l'altro."""
    rgb = lambda c: tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))
    pal = [(c, rgb(c)) for c in palette]
    out = {}
    for k, c in px.items():
        v = rgb(c)
        best = min(pal, key=lambda t: sum((a - b) ** 2 for a, b in zip(t[1], v)))
        out[k] = best[0] if max(abs(a - b) for a, b in zip(best[1], v)) <= tol else c
    return out


def _limit_colors(px, n):
    """Al massimo `n` colori: quelli più rari (pochi pixel sparsi) diventano il colore frequente più simile."""
    from collections import Counter
    rgb = lambda c: tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))
    ranked = [c for c, _ in Counter(px.values()).most_common()]
    keep, extra = ranked[:n], ranked[n:]
    near = {c: min(keep, key=lambda k: sum((a - b) ** 2 for a, b in zip(rgb(k), rgb(c)))) for c in extra}
    return {k: near.get(c, c) for k, c in px.items()}


def _subject(grid, spec):
    """Stacca il personaggio da uno sfondo pieno di aura dello stesso colore (es. SSJ3 dorato su esplosione dorata).
    `subject` = colori che compaiono SOLO sul personaggio (contorni, pelle, blu del gi...): fanno da recinto.
    Si riempie dall'esterno passando per tutto il resto; quello che il riempimento non raggiunge è il personaggio.
    Il recinto è allargato di 1 pixel per chiudere i piccoli varchi del contorno, e quell'anello resta come
    filo d'aura originale attorno alla sagoma. Si lavora sull'immagine intera, prima del ritaglio."""
    h, w = len(grid), len(grid[0])
    full = {(x, y): "%02x%02x%02x" % grid[y][x][:3] for y in range(h) for x in range(w)}
    if spec.get("quantize"):
        full = _quantize(full, spec["quantize"])
    wall = {(x + dx, y + dy) for (x, y), c in full.items() if c in spec["subject"] for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    out, stack = set(), [(0, 0)]
    while stack:
        x, y = stack.pop()
        if 0 <= x < w and 0 <= y < h and (x, y) not in out and (x, y) not in wall:
            out.add((x, y))
            stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    keep = set(spec.get("keep", []))     # colori da tenere anche fuori dalla sagoma (es. i fulmini del SSJ2)
    return {k: c for k, c in full.items() if k not in out or c in keep}


def load_pixel_art(spec):
    """Legge la pixel art da sources/ alla sua risoluzione nativa. Restituisce ({(x,y): 'rrggbb'}, w, h)."""
    from PIL import Image
    im = Image.open(ROOT / "sources" / spec["file"])
    if spec.get("frame"):
        im.seek(spec["frame"])
    im = im.convert("RGBA")
    if spec.get("grid") == "auto" or isinstance(spec.get("grid"), (tuple, list)):
        grid = _grid_fractional(im, spec["grid"] if spec.get("grid") != "auto" else None)
    else:
        if not spec.get("crop"):
            im = im.crop(im.getbbox())      # via il margine trasparente
        grid = _grid_integer(im, spec["file"])
    bg = grid[0][0] if spec.get("bg") == "auto" else None
    sticker = (_sticker_bg(grid) if spec.get("bg") == "sticker" else _flood_bg(grid, spec.get("bg_tol", 3)) if spec.get("bg") == "flood"
               else _hue_bg(grid, spec["bg_hsv"], spec.get("largest", False)) if spec.get("bg") == "hsv" else set())
    remap = spec.get("remap", {})
    drop = set(spec.get("drop", []))
    x0, y0, w, h = spec.get("crop") or (0, 0, len(grid[0]), len(grid))
    if not spec.get("crop") and spec.get("rows"):
        h = min(h, spec["rows"])
    if spec.get("subject"):
        px = _subject(grid, spec)
        if bg:   # sfondo rimasto chiuso dentro il recinto (es. tra due ciocche)
            near_bg = lambda c: max(abs(int(c[i:i + 2], 16) - bg[j]) for j, i in enumerate((0, 2, 4))) <= 3
            px = {k: c for k, c in px.items() if not near_bg(c)}
        px = {(x - x0, y - y0): c for (x, y), c in px.items() if x0 <= x < x0 + w and y0 <= y < y0 + h}
        px = {k: remap.get(c, c) for k, c in px.items() if c not in drop}
        if spec.get("max_colors"):
            px = _limit_colors(px, spec["max_colors"])
        return px, w, h
    px = {}
    for y in range(h):
        for x in range(w):
            r, g, b, a = grid[y0 + y][x0 + x]
            if a < 128 or (x0 + x, y0 + y) in sticker:
                continue
            if bg and max(abs(r - bg[0]), abs(g - bg[1]), abs(b - bg[2])) <= 3:   # le GIF hanno lo sfondo che "balla" di 1-2
                continue
            px[(x, y)] = f"{r:02x}{g:02x}{b:02x}"
    if spec.get("quantize"):
        px = _quantize(px, spec["quantize"])
    px = {k: remap.get(c, c) for k, c in px.items() if c not in drop}
    if spec.get("max_colors"):
        px = _limit_colors(px, spec["max_colors"])
    return px, w, h


def pixel_art_frame(base, w, h, spec, frame):
    """Frame 0 = originale. Frame 1 = i colori in `aura`/`glow` pulsano. In entrambi poche scintille in posizioni diverse:
    appena fuori dall'aura se c'è, altrimenti a un pixel di distanza dalla sagoma (nella parte alta, attorno ai capelli)."""
    aura = spec.get("aura")
    glow = dict(spec.get("glow", {}))
    if aura:
        glow[aura] = spec["pulse"]
    f = {k: glow.get(c, c) for k, c in base.items()} if frame == 1 else dict(base)
    if not spec.get("spark"):
        return f
    near = lambda x, y, r: [(x + dx, y + dy) for dx in range(-r, r + 1) for dy in range(-r, r + 1) if (dx, dy) != (0, 0)]
    if aura:
        cand = [(x, y) for y in range(int(h * 0.7)) for x in range(w)
                if (x, y) not in base and any(base.get((x + dx, y + dy)) == aura for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
    else:
        x0, y0, x1, y1 = spec.get("spark_box") or (0, 0, w, int(h * 0.6))   # dove possono comparire (default: metà alta)
        cand = [(x, y) for y in range(y0, y1) for x in range(x0, x1)
                if (x, y) not in base and not any(q in base for q in near(x, y, 1)) and any(q in base for q in near(x, y, 2))]
    cand.sort()
    for k in range(spec.get("spark_n", 6)):
        if cand:
            f[cand[int(noise(k, frame, 11) * len(cand)) % len(cand)]] = spec["spark"]
    return f


def encode(frames, w=CW, h=CH):
    colors = []
    for f in frames:
        for c in f.values():
            if c not in colors:
                colors.append(c)
    if len(colors) > len(ALPHABET):
        raise SystemExit(f"troppi colori in una forma: {len(colors)}")
    idx = {c: i for i, c in enumerate(colors)}
    rows = []
    for f in frames:
        rows.append(["".join(ALPHABET[idx[f[(x, y)]]] if (x, y) in f else "." for x in range(w)) for y in range(h)])
    return colors, rows


def main():
    stages = []
    sheets = []
    for form in FORMS:
        spec = PIXEL_ART.get(form["id"])
        if spec and spec.get("frames"):
            # animazione dell'originale: due frame della GIF, stesso ritaglio, colori agganciati al primo
            bases = [load_pixel_art({**spec, "frame": f}) for f in spec["frames"]]
            w, h = bases[0][1], bases[0][2]
            pal = sorted(set(bases[0][0].values()))
            frames = [bases[0][0]] + [_snap(b[0], pal) for b in bases[1:]]
        elif spec:
            base, w, h = load_pixel_art(spec)
            frames = [pixel_art_frame(base, w, h, spec, k) for k in range(2)]
        else:
            w, h = CW, CH
            frames = [render_frame(form, k) for k in range(2)]
        h += h % 2     # altezza pari: 2 pixel per riga di terminale
        palette, rows = encode(frames, w, h)
        # w,h = dimensioni in pixel di QUESTA forma (possono essere diverse tra le forme)
        stages.append({"id": form["id"], "w": w, "h": h, "palette": palette, "frames": rows})
        sheets.append((frames, w, h))
    maxw, maxh = max(s["w"] for s in stages), max(s["h"] for s in stages)
    # cols/rows della taglia = ingombro massimo (in celle); ogni forma ha poi le sue w/h
    sizes = {"default": {"cols": maxw, "rows": maxh // 2, "stages": stages}}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"version": 3, "sizes": sizes}, separators=(",", ":")), encoding="utf-8")
    print(f"scritto {OUT} ({OUT.stat().st_size // 1024} KB): {len(stages)} forme")
    for s in stages:
        print(f"  {s['id']:<15} {s['w']}x{s['h']} pixel = {s['w']} colonne x {s['h'] // 2} righe" + ("  (da sources/)" if s["id"] in PIXEL_ART else ""))

    if "--preview" in sys.argv:
        from PIL import Image
        S = 10
        cw, chh = maxw * S + 10, maxh * S + 10
        sheet = Image.new("RGB", (len(FORMS) * cw, 2 * chh), (12, 12, 14))
        for i, (frames, w, h) in enumerate(sheets):
            ox, oy = (maxw - w) * S // 2, (maxh - h) * S      # centrato in orizzontale, appoggiato in basso
            for k, f in enumerate(frames):
                for (x, y), c in f.items():
                    rgb = tuple(int(c[j:j + 2], 16) for j in (0, 2, 4))
                    x0, y0 = i * cw + ox + x * S, k * chh + oy + y * S
                    sheet.paste(rgb, (x0, y0, x0 + S, y0 + S))
        sheet.save(ROOT / "assets" / "preview.png")
        print("scritto assets/preview.png")


if __name__ == "__main__":
    main()
