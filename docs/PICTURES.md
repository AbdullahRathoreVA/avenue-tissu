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
    like the photograph; `keep` leaves metal snaps, a ring or a buckle exactly as photographed.
- **Which garments a fabric wears** is a choice per fabric (`WEAR` in `studio.py`), from the garments the shop knows
  (`GARMENT_TAGS` in `src/core/design.ts`). Changing a colour's garments needs `--regarment` on the loader.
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
| Garment: lit cloth, and the whole garment without its light, against the tile | each at most 2 |
| Bolt shape | 1200 x 1200, square zoom of 1500 px or more, a swatch cut from the lit face, the colour's tile |
| Model shape | 768 x 960 |
| Garment scale | the base photograph's scale was measured (`px_per_cm` and `scale_note`); an estimate alone is refused |
| Garments | the ones the colour shows today, same order (with `--fewer`: some of them, never none; with `--regarment`: other garments the shop knows, none twice, at least one); none on a bolt-only fabric |
| Nothing changed underneath | the colour still shows the pictures the new ones replace |
| Files | each is the file that was measured (bytes, SHA-256, size), within what the Worker accepts |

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
   and held 359 MB before the remake, so a round's old pictures have to go before the next round is loaded. After it
   `undo.sql` is void: the export is the way back. Run `--verify` once more.

Keep a round small enough for the database: `swap-pictures.ts` prints how much it adds, `--drop-old` how much it frees.

Who reads a picture (check each after a change): the product page gallery and its zoom, the 3D bolt on the product page
and the home panel (the tile), the colour cards and listings, the season and home panels, Open Graph images and
JSON-LD, the PDF item list and the cutting ticket (the swatch), the back office.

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
