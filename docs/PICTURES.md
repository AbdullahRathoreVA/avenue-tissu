# Pictures: the standard, the gate, the checklist

27 December 2026. The owner looked at the shop and said the fabric pictures were « just okay » and the clothes on the
models « look fake ». Every picture was made again. This page is how they are made now, what stops a weak one from
going live, and what to look at by eye. It applies to every fabric, the ones on the shop and every one added later.

## The standard

1. **It is exactly our fabric.** Colour, print, scale, texture and sheen come from the colour's own seamless tile (its
   real cloth at 20 px per cm, cut from that colour's own photo). Nothing about the cloth is drawn, guessed or taken
   from another colour.
2. **A bolt looks like a photograph of our roll.** Rolled bolt lying flat, white background, soft shadow, roll end on
   the right, the same framing for every colour (the look the owner approved on 10 Dec 2026).
3. **A garment looks like real clothes.** A real cut with seams, hems, folds and drape, on a real body. It is sewn
   like one: the print breaks at every seam (placket, sleeves, cuffs, waistband, belt) and the garment keeps its
   fastenings (buttons, metal snaps, a ring or a buckle). The print is at life size: a motif measures the same in
   centimetres on the garment as on the bolt beside it. The person's face, pose and background may change, and so may
   the garment from one fabric to the next (any garment that cloth can really make); the fabric's design may not.
   The backdrop is a plain light studio one. Under the model pictures the product page says that many other garments can be made with the fabric
   and that the models are only ideas (`pdp.idea.more`, six languages, guarded by `tests/studio-pictures.test.ts`),
   never that a garment is for sale, that the shop sews, or that it is easy to sew.
   A printed fabric shows **one cold-season idea first and one warm-season idea second** (owner, 27 Dec 2026: France is
   cold): long sleeves and layers for winter, a sleeveless or short garment for summer; a summer cloth may keep summer
   garments, and a garment the cloth cannot really make (a coat from a light cloth) is refused.
4. **Printed and patterned fabrics show a bolt and models on every colour. Dyed and tone-on-tone fabrics show the bolt
   only** (`tests/printed-pictures.test.ts` lists the bolt-only ones by number).
5. **One frame shape per kind**: a bolt is 1200 x 1200 with a zoom, a model picture 768 x 960.
6. Never: a raw roll photo, a close-up of a swatch card as the product picture, a supplier's name or card, a fibre,
   weight or composition nobody confirmed, a statement that a picture was made by a machine.

## How a picture is made

The tools live in the private media repository (`linore-private-media/studio`, never in this one: they read private
files). They read the pulled catalogue (`.real/`) and write nothing to the shop.

- **Bolt.** One physically based render per kind of cloth (matte, satin, velvet) gives the light, the folds and the
  shadow of a rolled bolt as separate passes. `compose_bolt.py` lays the colour's tile on it at true size, so the
  light is a photograph's and the cloth is the colour's own. The lit top face of the bolt must show the tile's colour.
- **Model.** A real photograph of a real plain garment (free-licence stock photographs, faces left out of the frame),
  dressed by `garment.py`: the garment is found in the photograph, its relief and folds are measured, the tile is laid
  along them at life size and the photograph's own light falls on it. Each base photograph has a small settings file
  (`studio/bases/<id>.json`) that says what a machine cannot see:
  - **its scale**, measured by hand on the whole photograph (`px_per_cm`, with the measurement written out in
    `scale_note`). Use vertical measures: stature from the top of the skull to the floor less the sole or the heel,
    the spacing of the buttons, the depth of a cuff, the height of the head. Widths mislead when the model stands
    turned, and a near camera makes the head read larger than the body;
  - **its pieces** (`panels`): the placket, each sleeve and cuff, a waistband, a belt. The print is moved (and, for a
    belt, turned) inside each piece, so it breaks at the seams as it does on a sewn garment;
  - **its fastenings**: `buttons` are drawn where the photograph has them, tone on tone with the print's ground and lit
    like the photograph; `keep` leaves metal snaps, a ring or a buckle exactly as photographed;
  - **its light**, for a shiny cloth (`klass` satin). `high` is the level of the photograph's light at which the cloth
    shows its own colour fully lit, read once on a banded map of that light. Up to 1.25 times that level the cloth is
    lit like any cloth; only its hottest spots (above `glint`) take a sheen, part lamp white and part the cloth's own
    dye. `white_pct` moves the reference white of a low-key photograph, which would make every cloth read too dark,
    and `denoise` keeps the grain of a dark photograph out of the shading.
- **Which garments a fabric wears** is a choice per fabric (`WEAR` in `studio.py`), from the garments the shop knows
  (`GARMENT_TAGS` in `src/core/design.ts`). Changing a colour's garments needs `--regarment` on the loader.
  Today, the cold-season idea first: viscose and crinkle prints wear a long-sleeved shirt, then a belted dress;
  broderie anglaise a long-sleeved shirt, then a skirt; satin and satin jacquard a long-sleeved blouse, then a midi
  skirt; printed velvet, a cold-season cloth, a long-sleeved dress only. The first nine prints keep the garments each
  colour already showed. A new kind of fabric gets its line in `KLASS` (how it takes the light) and in `WEAR`.
- `studio.py make <ref>` makes a colour's pictures and its `qa.json` (the measured numbers, each file's size and
  SHA-256, the tile they came from). `studio.py sheet <ref>` lays the live and the new pictures side by side;
  `check_sheet.py` lays every new picture of several fabrics on one sheet for the by-eye check.
- A base photograph may be calmed once (`tone_base.py`: loud trousers become dark navy). Only the photograph around
  the garment changes, never the cloth.

## The gate (automatic)

`studio.py gate` and, again and finally, `scripts/swap-pictures.ts` refuse a colour unless:

| Check | Limit |
| --- | --- |
| Bolt: lit top face against the colour's tile, CIEDE2000 in linear light | mean and median at most 2 |
| Garment, lit cloth (`de_lit`): where the photograph's light is the reference white, the picture as it is against the tile | at most 2 |
| Garment, cast (`de_cast`): the whole garment with its light divided out against the tile; folds with no light left are left out | at most 2 |
| Bolt shape | 1200 x 1200, square zoom of 1500 px or more, a swatch cut from the lit face, the colour's tile |
| Model shape | 768 x 960 |
| Garment scale | the base photograph's scale was measured (`px_per_cm` and `scale_note`); an estimate alone is refused |
| Garments | the ones the colour shows today, same order (with `--fewer`: some of them, never none; with `--regarment`: other garments the shop knows, none twice, at least one); none on a bolt-only fabric |
| Nothing changed underneath | the colour still shows the pictures the new ones replace |
| Files | each is the file that was measured (bytes, SHA-256, size), within what the Worker accepts |

`whole_l` in a colour's `qa.json` says how much lighter or darker the whole garment reads than the cloth. It is told,
not gated: a low-key photograph reads darker, and that is the photograph, not the cloth.

A picture made from another tile than the colour's own today is not accepted: its record is discarded and it has to be
made again. One failure anywhere and nothing is written for any colour of the run.

## The checklist (by eye, on the before/after sheet, before a round goes live)

- [ ] Bolt: no cut-off motif fragments, no layer poking through, no dents; the shadow is soft; the roll end is on the right.
- [ ] Bolt: a large print reads at its real size (compare the tile); a dark cloth is not grey, a white one not blue.
- [ ] Satin shines along the roll, velvet is deep with a lighter rim, matte cloth has no gloss.
- [ ] Garment: the print follows the folds and gets narrower where the cloth turns away; no smear at a hem or a cuff.
- [ ] Garment: the outline is clean (no white rim, no stair steps), hands, hair and belt lie over the cloth.
- [ ] Garment: nothing of the photograph's own garment colour shows through; the skin is untouched.
- [ ] Garment: the buttons or snaps sit on the placket and read as real ones; the print breaks at the placket, the
      sleeves, the cuffs, the waistband and the belt.
- [ ] Garment: the print is the size it is on the bolt (compare one motif); a base's check picture
      (`bases/<id>-check.jpg`) shows a 5 cm grid on the garment, its pieces in blue and its fastenings.
- [ ] A new garment base was tried on the darkest and on the lightest colour first, each beside its roll: no milky
      patch and no pale veil on a dark cloth, no grey on a light one.
- [ ] Every colour of the product was looked at, not only the first.
- [ ] The tile itself is clean (no seam, no patchwork). A bad tile is repaired first: every picture and the 3D bolt read it.

## Putting a round on the shop

0. While `D:\.tmp\linore-quiet.txt` exists someone is measuring speed on this PC: start no render, test, build or
   browser until it is gone.
1. `python studio.py make <refs>`, `python studio.py gate <refs>`, look at the sheets, `python studio.py stage <round> <refs>`.
2. Wait for `D:\.tmp\linore-window.txt` to be free, write your line in it.
3. Export D1 (the backup, and the copy to rehearse on): `npx.cmd --yes wrangler@4 d1 export linore-demo-chats --remote --output=D:/backups/<name>.sql`.
4. Rehearse on a SQLite copy of that export: `node scripts/swap-pictures.ts --manifest=<swap.json> --sqlite=<copy> --apply`,
   then `--verify`, then `node scripts/pull-real.ts --sqlite=<copy> --out=<dir>` and the tests.
5. Live: `node scripts/swap-pictures.ts --manifest=<swap.json> --apply --backup=<export>`, then `--verify`.
   The shop shows the new pictures from this moment (the live catalogue overlay), so go straight on.
6. `node scripts/pull-real.ts`, `npm test`, `scripts\deploy.cmd` (never `--catalogue=real`, never `build:live`),
   `npx wrangler@4 deployments list`, then the live pages in the six languages.
7. `undo.sql` beside `swap.sql` puts everything back (snapshots, review states, rows) if a round has to be withdrawn.
8. When the round is live and checked: `node scripts/swap-pictures.ts --manifest=<swap.json> --drop-old --apply --backup=<export>`
   deletes the pictures it replaced (the owner's yes of 27 Dec 2026). The database is on a plan that stops at 500 MB
   and held 359 MB before the remake (392 MB after it, with every fabric remade), so a round's old pictures have to go before the next round is loaded. After it
   `undo.sql` is void: the export is the way back. Run `--verify` once more.

Keep a round small enough for the database: `swap-pictures.ts` prints how much it adds, `--drop-old` how much it frees.

Steps 2 to 8 are scripted in the private studio (`studio/tools/golive/`): `rehearse.sh` for step 4 and `golive.sh` for
the rest. It waits for the window and for the quiet file, exports, loads, verifies and deletes round by round, then
runs the tests, commits the guard's ranges, pushes, deploys and reads the live pages; it stops at the first failure
and says where. `finish.sh` takes over a round whose commit is made but not pushed or deployed.

Who reads a picture (check each after a change): the product page gallery and its zoom, the 3D bolt on the product page
and the home panel (the tile), the colour cards and listings, the season and home panels, Open Graph images and
JSON-LD, the PDF item list and the cutting ticket (the swatch), the back office.

## The admin's own studio

« Créer les photos du studio » (Catalogue, under every colour; `src/client/admin-studio.ts`) makes the same pictures as
the PC studio, in the browser, from the same code ported line for line (`src/core/studio-pictures.ts`: `roll()` is
`compose_bolt.py`, `dress()` is `garment.py`, `gate()` is `studio.py gate_of`, with Pillow's LANCZOS, OpenCV's cubic,
remap and distance transform reproduced exactly).

1. The owner frames a square of flat cloth on the colour's photo (or takes another photo, which stays on the device),
   says how many cm the square shows and the fabric's width.
2. `tileFromCrop()` works on at most 80 cm of cloth (the browser reads the crop at most 2048 px a side), brings it to
   20 px per cm, refuses glare and a photo whose dark side gets more than 2.5 times less light (too dark to bring back),
   flattens the light measured on the print's ground only, and refuses blur. It finds the print's own repeat (every
   size from 8 to 66 cm, the largest that matches itself as well as the best one), refuses a square where the print
   does not repeat (`repeat`: a roll, a fold or its plastic bends it, or less than two repeats), judges the light left
   after flattening, and wraps the tile with a least-error seam. A joint that would show (over 1.5 times the cloth's own
   contrast) is refused: a wrong repeat would change the print's layout.
   - **Blur** (`sharpnessOf`): fine detail (L* minus its 1 px Gaussian) against the detail between 1 and 6 px, on the
     flattened cloth at 20 px per cm, or at the photo's own resolution when it has fewer pixels. Calibrated on 28 Dec
     2026 on all 432 live tiles: printed 0.198 at the least (No. 17-02; No. 7 « Taches brossées » 0.258), plain 0.381;
     the same tiles blurred with sigma 3 px 0.106 at the most (plain 0.126), sigma 5 px 0.070. Limit 0.14.
   - **Light left after flattening** (`lightResidual`): the photo averaged over one period of the print is its light
     alone, whatever the print; a smooth light (a window's falloff, vignetting) fits a quadratic surface and is what the
     flattening corrects, what does not fit (a hard shadow, a band of reflection) is refused above 15 %. Synthetic
     checks: flat 1.000, a falloff to 60 % 1.006, a shadow at 85 % 1.18, at 72 % 1.41, a wrapped roll's reflection band
     1.26; each design's live tile laid 2 x 2 reads 1.000. A narrow fold can hide the print's period along its axis and
     is not promised.
   - **Glare** (burnt white over 0.4 % of a cloth whose ground is under L* 88): white that is thin (60 % or more of it
     touching unburnt cloth), spread over all 16 cells of a 4 x 4 grid and found again one period of the print away
     (`clipRepeat` 0.5 or more) is the cloth's own embroidery, not a reflection. Checked on 28 Dec 2026 on the live tiles
     of No. 28-30 (broderie anglaise) laid 2 x 2: 4 of 15 colours had been refused as glare, flat and evenly lit; all
     15 now pass when the square holds two repeats (No. 28-01 and 29-01 repeat every 40 cm down the cloth, so they need
     about 80 cm; with less they are still refused). A reflection patch, and random white flecks, are still refused.
   - What the 11 owner photos of rolls in their plastic got (`peach/owner-photos`, one roll framed each): 1, 4, 6, 8
     `repeat` (the curved roll bends the print), 2, 3, 5 `small` (a roll 7 cm wide on the photo), 7, 9, 10 `uneven` (a
     side 3.1 to 4.4 times darker), 11 `small` (a screenshot, 8 px per cm). None was accepted.
3. The bolt (1800 px master, renditions as `real-media.py`), then the garments in the fabric's order (`studioWear`, the
   rule of `studio.py WEAR`: cold season first, printed velvet one long-sleeved dress, a plain fabric its bolt only;
   `tests/studio-pictures.test.ts` checks every live colour against it), then the gate. Nothing is saved before the
   owner's yes; the server checks the gate again on every picture (`studioRefusal`, worker/designs.ts) and gives it the
   version digit 9.
4. Saving is all or nothing: every picture is uploaded first without being the colour's (a garment names its new bolt
   and waits unapproved), then one call (`POST /api/admin/designs/<id>/studio`) makes the bolt and its garments the
   colour's pictures in one D1 batch, refused unless the set is complete for the fabric's rule. On any failure before it
   the uploads are discarded (`{ discard }`, which never removes a picture a colour shows) and the colour keeps its
   pictures exactly as they were.
5. A refusal says why, in the admin's language, and which photo would work (the cloth out of its plastic and laid flat,
   daylight, no flash, the phone parallel to the cloth, at least one full repeat in the photo); the colour is marked « à faire par le studio » (origin
   `studio-todo`): its roll photo stays private and the PC studio makes its pictures.

The bases (the bolt's light passes and the six garment photographs) are private packs, never in Git or the public mirror:

    cd linore-private-media/studio/tools
    python studio.py export-packs D:/.tmp/packs             # 9 files, 24.8 MB (at most 25 MB)
    python parity_admin.py <shop checkout> D:/.tmp/packs D:/.tmp/parity     # Python against the shop's code
    node scripts/studio-packs.ts D:/.tmp/packs D:/.tmp/studio-packs.sql    # in the shop
    back up D1, then: npx wrangler d1 execute linore-demo-chats --remote --yes --file=D:/.tmp/studio-packs.sql

Parity on 27 Dec 2026 (four real colours, matte, satin and velvet; bolt and every garment): at least 99.995 % of pixels
within 2/255, the largest single difference 6/255, CIEDE2000 of the mean colours at most 0.02, every colour-check
number equal. Re-run `parity_admin.py` after any change to `compose_bolt.py`, `garment.py` or the packs.

## What went wrong before (do not repeat)

- A flat recoloured cut-out is not a garment: the print must follow the cloth's folds and scale.
- A cloth's mottling taken from the whole print turns the print's layout into colour patches: take it from the ground only.
- A re-rendered picture reaches the shop only through new renditions and a new photo id (a photo id never changes content).
- The first remade shirts had no buttons and no seams: the print ran across the placket like paint, and the owner saw
  it at once. A garment base now names its pieces and its fastenings.
- A garment's scale was first taken from the person's apparent height inside the crop, then « corrected » from
  widths; both were wrong (a print a third too large). It is measured on the whole photograph now, written down, and
  the gate refuses a base without that note.
- A colour check that compared a large print's lit face with the whole tile failed good bolts: compare with the cloth
  actually laid on those pixels.
- A close-up of the swatch card went live as the product picture for sixteen fabrics (20 Dec 2026): the gate and
  `tests/printed-pictures.test.ts` exist for that.
- A satin check that divided the light out passed a washed-out cloth: the highlights had been whitened over two
  thirds of a skirt and the numbers still read well. The lit-cloth check now compares the picture as it is, and a
  shiny cloth's sheen starts only above its measured `glint`.
- A printed velvet's sheen was set once per roll from the tile's mean colour: exact for a plain velvet, 2.5 to 5.7
  off for a dark ground with bright motifs. It is set per pixel.
- A near-black cloth in a deep fold failed the cast check by arithmetic alone (a division by almost nothing): folds
  with no light left are left out of that check.
- Three tiles of the first prints were flawed (No. 3 Gris olive, No. 7 Rouille, No. 8 Moutarde: fold-line dashes, glare
  clouds, a grid of patches from the roll photo). Matching a sibling's inks by lightness order lost the hue of inks
  close in lightness. They were remade the same night (`studio/tools/tile-repair`): No. 3 from the clean Rouge tile of
  the same screen, recoloured role by role (roses, leaves, ground) to its own inks; No. 7 and No. 8 quilted from the
  colour's own strip at 20 px per cm and painted in inks measured on the owner's roll photo, because cleaning the strip
  had tinted its ground. A repaired tile lives in `studio/tiles/<sku>.jpg`, which `studio.tile_of` prefers, and reaches
  the shop as the bolt's tile rendition (the 3D bolt reads it).
- Two jobs on one PC: a speed measurement and a render cannot run together. The quiet file is checked before every
  heavy step, and a long job says in the window file what it is doing.
