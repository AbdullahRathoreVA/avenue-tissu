# Dev-time tool (not part of the shop, not a runtime dependency): turns the owner's WhatsApp roll photos into
# the web renditions the catalogue stores in D1. Needs Python 3 with Pillow (WebP support).
#
#   python scripts/real-media.py <spec.json> <out dir>            crop, make renditions, pick swatch colours
#   python scripts/real-media.py <spec.json> <out dir> --review   same, plus a review sheet (review.png)
#
# A colourway's fabric picture is its crop of the roll photo, or, when the spec names one (colours[].photo), its clean
# product photo, used whole.
#
# Model images (AI, one per colourway): the spec's designs[].model plus every entry of the models index
# (spec "models", default models/index.json next to the spec). Renditions are made for all of them; the seed
# (scripts/seed-real.ts) attaches only the approved ones. Run this again only when a model FILE is added or changed.
# A model may say which garment it shows ("garment": dress | skirt | blouse | trousers, on the spec's model and on
# index entries; the "See it as" choice of the shop): the word is checked here and carried into media.json.
#
# The spec lives OUTSIDE the repository (it names private files and holds private prices); see
# docs/REAL_CATALOGUE.md for its shape. Nothing private is written here: this script only reads the spec.
# Renditions: display 1200 px (the photo itself), thumb 480, ai under 512, swatch 160, and zoom up to 2000 px when the
# source is bigger than 1200 px (the full-screen viewer of the product page).
# Crops are axis-aligned rectangles taken from the original pixels (never upscaled, never retouched);
# EXIF data (GPS, device) is dropped from every output.
import json, sys, os, hashlib, colorsys
from PIL import Image, ImageOps, ImageDraw

DISPLAY, THUMB, AI, SWATCH = 1200, 480, 511, 160
# a camisole (a shameez, which poplin makes: Abdullah, 18 Dec 2026) is a picture garment; the shop counts it as a top
GARMENTS = ('dress', 'skirt', 'blouse', 'trousers', 'camisole')
# The full-screen viewer's copy (3 Dec 2026): up to 2000 px, made only when the picture is bigger than DISPLAY (never upscaled).
ZOOM = 2000

def fit(img, box):
    w, h = img.size
    s = min(1.0, box / max(w, h))
    return img if s >= 1 else img.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)

def save(img, path, fmt, q):
    if fmt == 'WEBP': img.save(path, 'WEBP', quality=q, method=6)
    else: img.save(path, 'JPEG', quality=q, optimize=True, progressive=True)
    with open(path, 'rb') as f: data = f.read()
    return {'file': os.path.basename(path), 'w': img.size[0], 'h': img.size[1], 'mime': 'image/webp' if fmt == 'WEBP' else 'image/jpeg', 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

def renditions(img, base, ai_fmt='JPEG'):
    out = {'display': save(fit(img, DISPLAY), base + '-display.webp', 'WEBP', 84)}
    out['thumb'] = save(fit(img, THUMB), base + '-thumb.webp', 'WEBP', 80)
    out['ai'] = save(fit(img, AI), base + '-ai.jpg', ai_fmt, 90)
    if max(img.size) > DISPLAY: out['zoom'] = save(fit(img, ZOOM), base + '-zoom.webp', 'WEBP', 82)
    return out

def swatch(img, base):
    w, h = img.size
    s = min(w, h)
    sq = img.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s))
    return save(fit(sq, SWATCH), base + '-swatch.jpg', 'JPEG', 82)

# ---------- swatch colours: the ground and the colour that names the colourway ----------
def lab(rgb):
    def lin(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(x) for x in rgb)
    x, y, z = (r * .4124 + g * .3576 + b * .1805) / .95047, r * .2126 + g * .7152 + b * .0722, (r * .0193 + g * .1192 + b * .9505) / 1.08883
    f = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    return (116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z)))

def de(a, b): return sum((p - q) ** 2 for p, q in zip(a, b)) ** .5
def chroma(l): return (l[1] ** 2 + l[2] ** 2) ** .5
def hexof(rgb): return '#%02X%02X%02X' % tuple(int(round(v)) for v in rgb)

# Reference colours for the words owners use in colourway names. The swatch colour is never this reference:
# it is the photo's own colour cluster that comes closest to it (the motif of "Rouge", the ground of "Marine").
WORDS = {
    'framboise': '#C72C48', 'violet': '#6E3A8C', 'bleu': '#2F5DA8', 'rouge': '#C0282D', 'prune': '#5E2750', 'vert': '#2E7D5B',
    'gris': '#7E7E80', 'lilas': '#A48CC8', 'cuivre': '#B8733A', 'fuchsia': '#C2185B', 'olive': '#6F6B4A', 'mauve': '#A97BA0',
    'sable': '#D3BE96', 'turquoise': '#4FC6B8', 'bleuté': '#71859A', 'bordeaux': '#6D1A2A', 'ocre': '#B9862F', 'ardoise': '#4C5562',
    'rouille': '#9C3F1E', 'rose': '#DE97B0', 'beige': '#D5BFA2', 'terracotta': '#BF6A52', 'moutarde': '#C49A2A', 'marine': '#1E2747',
    'noir': '#151515', 'écru': '#ECE4D3', 'ecru': '#ECE4D3', 'brun': '#5B3F33', 'bruns': '#5B3F33', 'verts': '#2E7D5B', 'clairs': '#ECE8DE',
}
def refs(name):
    """Main and secondary reference colours from a name: 'Gris olive', 'Bleu et moutarde', 'Écru à pois verts'."""
    words = name.lower().replace(' à pois ', ' et ').split(' et ')
    def one(part):
        hits = [WORDS[w] for w in part.split() if w in WORDS]
        return hits[-1] if hits else None
    main = one(words[0])
    return main, (one(words[1]) if len(words) > 1 else None)

def rgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

def colours(img, name):
    """(hex, hex2): measured photo colours. hex names the colourway: the median of the photo's own pixels whose
    hue (or, for greys, black and ecru, lightness) is closest to the name's colour word; hex2 is the second colour
    the name gives ('… et vert', '… à pois clairs'), else None. Plastic glare never counts."""
    from math import atan2, pi
    small = fit(img, 400).convert('RGB')
    px = list(small.get_flattened_data() if hasattr(small, 'get_flattened_data') else small.getdata())
    labs = [lab(p) for p in px]
    ok = [(p, l) for p, l in zip(px, labs) if not (l[0] > 90 and chroma(l) < 6)]
    def median(group):
        return tuple(sorted(p[i] for p in group)[len(group) // 2] for i in range(3))
    def pick(ref):
        r = lab(rgb(ref))
        if chroma(r) >= 28:
            # a vivid colour word: the typical pixel of that hue (the printed motif without its darkest outlines)
            rh = atan2(r[2], r[1])
            cand = [p for p, l in ok if chroma(l) >= 15 and 28 <= l[0] <= 80 and abs((atan2(l[2], l[1]) - rh + pi) % (2 * pi) - pi) <= .5]
            if len(cand) >= 12: return median(cand)
        # a quiet colour word (greys, beige, navy, ecru, black): the closest of the photo's dominant colours
        q = small.quantize(colors=24, method=Image.Quantize.MEDIANCUT)
        pal, total = q.getpalette(), small.size[0] * small.size[1]
        cl = [(n / total, tuple(pal[i * 3:i * 3 + 3])) for n, i in q.getcolors()]
        cl = [(a, c) for a, c in cl if a >= .01 and not (lab(c)[0] > 90 and chroma(lab(c)) < 6)]
        return min(cl, key=lambda x: de(lab(x[1]), r) - 8 * min(x[0] * 10, 1))[1]
    main, second = refs(name)
    if not main: raise SystemExit(f'no colour word in "{name}": add "hex" to the spec')
    return hexof(pick(main)), hexof(pick(second)) if second else None

def sha_file(p):
    with open(p, 'rb') as f: return hashlib.sha256(f.read()).hexdigest()

def model_list(spec, root, path):
    """Every model image a colourway can carry: the design's approved model in the spec (designs[].model) and every
    entry of the models index (spec "models", default models/index.json), whatever its review state: the seed attaches
    only approved ones, so approving an image later needs no new renditions.
    Entry: (key, colour 0-based, file, review, garment or None)."""
    out = []
    def garment(value, what):
        if value in (None, ''): return None
        if value not in GARMENTS: raise SystemExit(f'{what}: unknown garment "{value}" ({", ".join(GARMENTS)})')
        return value
    for d in spec['designs']:
        if d.get('model'): out.append((d['key'], d['model']['colour'], path(d['model']['file']), 'approved', garment(d['model'].get('garment'), d['model']['file'])))
    idx = path(spec.get('models', 'models/index.json'))
    if os.path.exists(idx):
        base = os.path.dirname(idx)
        for e in json.load(open(idx, encoding='utf-8')):
            f = e['file'] if os.path.isabs(e['file']) else os.path.join(base, e['file'])
            if not any(k == e['design'] and c == e['colour'] and os.path.samefile(p, f) for k, c, p, _, _ in out if os.path.exists(p) and os.path.exists(f)):
                out.append((e['design'], e['colour'], f, e.get('review', 'pending'), garment(e.get('garment'), e['file'])))
    return out

def main():
    spec_path, out = sys.argv[1], sys.argv[2]
    review = '--review' in sys.argv
    spec = json.load(open(spec_path, encoding='utf-8'))
    root = os.path.dirname(os.path.abspath(spec_path))
    path = lambda p: p if os.path.isabs(p) else os.path.join(root, p)
    os.makedirs(out, exist_ok=True)
    media = {'designs': []}
    sheet = []
    models = model_list(spec, root, path)
    keys = {d['key'] for d in spec['designs']}
    for k, c, f, _, _ in models:
        if k not in keys: raise SystemExit(f'model {f}: unknown design "{k}"')
        if not os.path.exists(f): raise SystemExit(f'model file missing: {f}')
    for d in spec['designs']:
        src_path = os.path.join(path(spec['originals']), d['photo'])
        src = ImageOps.exif_transpose(Image.open(src_path)).convert('RGB')
        # sha256 of the ORIGINAL file: photo ids follow it (and the crop), never the re-encoded bytes, so they stay stable
        entry = {'key': d['key'], 'sourceSha': sha_file(src_path), 'source': save(src, os.path.join(out, d['key'] + '-source.jpg'), 'JPEG', 90), 'colours': [], 'models': []}
        for n, c in enumerate(d['colours'], 1):
            extra = {}
            if c.get('photo'):
                # the colourway's clean product photo (owner, 3 Dec 2026: raw roll photos are never public once these
                # exist): the whole file, never cropped or upscaled; its id follows the file (photoSha), not the crop
                pf = path(c['photo'])
                if not os.path.exists(pf): raise SystemExit(f"{d['key']} colour {n}: product photo missing: {pf}")
                crop = ImageOps.exif_transpose(Image.open(pf)).convert('RGB')
                extra = {'photo': os.path.basename(pf), 'photoSha': sha_file(pf)}
                # swatch and colour words from the middle of the picture (the fabric, not the studio background)
                w, h = crop.size
                meas = crop.crop((w // 4, h // 4, w - w // 4, h - h // 4))
            else:
                x0, y0, x1, y1 = c['crop']
                if not (0 <= x0 < x1 <= src.size[0] and 0 <= y0 < y1 <= src.size[1]): raise SystemExit(f"{d['key']} colour {n}: crop outside the photo {src.size}")
                crop = src.crop((x0, y0, x1, y1))
                meas = crop
            base = os.path.join(out, f"{d['key']}-{n:02d}")
            if c.get('tile'):
                # the flat fabric as a seamless tile for the 3D dress form (peach/bolts/make_tiles.py, 20 px per cm), never shown
                tf = path(c['tile'])
                if not os.path.exists(tf): raise SystemExit(f"{d['key']} colour {n}: fabric tile missing: {tf}")
                extra['tile'] = save(Image.open(tf).convert('RGB'), base + '-tile.jpg', 'JPEG', 88)
            hx, hx2 = colours(meas, c['name']) if not c.get('hex') else (c['hex'], c.get('hex2'))
            entry['colours'].append({'name': c['name'], **renditions(crop, base), 'swatch': swatch(meas, base), 'hex': c.get('hex', hx), 'hex2': c.get('hex2', hx2), 'crop': c.get('crop'), **extra})
            sheet.append((d['key'], c['name'], crop, c.get('hex', hx), c.get('hex2', hx2)))
        for k, colour, f, state, wears in models:
            if k != d['key']: continue
            if not 0 <= colour < len(d['colours']): raise SystemExit(f'model {f}: colour {colour} outside {k} (0 to {len(d["colours"]) - 1})')
            sha = sha_file(f)
            m = ImageOps.exif_transpose(Image.open(f)).convert('RGB')
            entry['models'].append({'colour': colour, 'file': os.path.basename(f), 'sha': sha, 'review': state, **({'garment': wears} if wears else {}), **renditions(m, os.path.join(out, f"{d['key']}-{colour + 1:02d}-model-{sha[:8]}"))})
        media['designs'].append(entry)
        print(d['key'], len(entry['colours']), 'colourways,', len(entry['models']), 'model images')
    json.dump(media, open(os.path.join(out, 'media.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    if review:
        cols, cw, ch = 5, 300, 150
        rows = (len(sheet) + cols - 1) // cols
        im = Image.new('RGB', (cols * cw, rows * (ch + 40)), (246, 241, 231))
        dr = ImageDraw.Draw(im)
        for i, (k, name, crop, h1, h2) in enumerate(sheet):
            x, y = (i % cols) * cw, (i // cols) * (ch + 40)
            t = crop.copy(); t.thumbnail((cw - 10, ch))
            im.paste(t, (x + 5, y))
            for j, h in enumerate([x for x in (h1, h2) if x]):
                dr.ellipse((x + 6 + j * 26, y + ch + 6, x + 28 + j * 26, y + ch + 28), fill=h, outline=(0, 0, 0))
            dr.text((x + 62, y + ch + 10), f'{k} / {name}', fill=(0, 0, 0))
        im.save(os.path.join(out, 'review.png'))

if __name__ == '__main__':
    main()
