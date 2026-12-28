"""JPEG pictures for the Meta catalogue (28 Dec 2026).

Meta's catalogue takes pictures in JPEG or PNG only, at least 500 x 500 px and under 8 MB (Meta Business Help,
« Product data specifications for catalogs in Commerce Manager », read 28 Dec 2026), and the shop serves WebP.
After the build, this writes a JPEG of every real colour's roll picture (the first « photo » of its gallery: the picture
its page and its structured data show first, core/design.ts galleryOf) beside it in <dist>/media, and the list the feed
reads, <dist>/data/meta-images.json (WebP address -> JPEG address and size: worker/meta-catalogue.ts).
A JPEG's name carries a digest of its picture: Meta keeps an image by its address, so a new picture gets a new address.
Run by scripts/deploy.cmd after the build: any failure stops the deploy.
Usage: python scripts/meta-images.py [dist]
"""
import hashlib
import io
import json
import os
import sys

from PIL import Image

MIN_PX, MAX_BYTES = 500, 8 * 1024 * 1024


def jpeg(data):
    img = Image.open(io.BytesIO(data))
    img.load()
    if img.mode != 'RGB':
        rgba = img.convert('RGBA')
        img = Image.new('RGB', rgba.size, (255, 255, 255))
        img.paste(rgba, mask=rgba.split()[3])
    buf = io.BytesIO()
    img.save(buf, 'JPEG', quality=88, optimize=True, progressive=True)
    return buf.getvalue()


def main(dist):
    with open(os.path.join(dist, 'data', 'catalog.json'), encoding='utf-8') as f:
        cat = json.load(f)
    out, colours, missing = {}, 0, []
    for p in cat.get('products', []):
        if not p.get('real') or p.get('sample'):
            continue
        for v in p.get('variants', []):
            colours += 1
            photo = next((m for m in (v.get('media') or []) if m.get('kind') == 'photo'), None)
            src = str((photo or {}).get('src', ''))
            if not src.startswith('/media/') or '..' in src:
                missing.append(str(v.get('sku') or v.get('id')))
                continue
            if src in out:
                continue
            with open(os.path.join(dist, *src.lstrip('/').split('/')), 'rb') as f:
                data = f.read()
            jpg = jpeg(data)
            check = Image.open(io.BytesIO(jpg))
            w, h = check.size
            if check.format != 'JPEG' or w < MIN_PX or h < MIN_PX or len(jpg) >= MAX_BYTES:
                sys.exit(f'meta-images: {src} gives a {check.format} of {w} x {h} px and {len(jpg)} bytes, which Meta refuses')
            name = f"{os.path.splitext(os.path.basename(src))[0]}-meta-{hashlib.sha256(data).hexdigest()[:10]}.jpg"
            with open(os.path.join(dist, 'media', name), 'wb') as f:
                f.write(jpg)
            out[src] = {'src': '/media/' + name, 'w': w, 'h': h}
    if colours and not out:
        sys.exit('meta-images: no roll picture for any colour')
    with open(os.path.join(dist, 'data', 'meta-images.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, separators=(',', ':'), sort_keys=True)
    print(f'meta-images: {len(out)} JPEG pictures for {colours} colours' + (f'; no roll picture: {", ".join(missing)}' if missing else ''))


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'dist')
