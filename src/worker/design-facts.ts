// Contract C1, the writer's half in the Worker: two additive facts on a published design snapshot.
// - weightGm: grams per running metre (1 to 2000), present only when the owner entered it in the editor;
// - colours[].images[].garment on model images ('dress' | 'skirt' | 'blouse' | 'trousers' | 'camisole'), read from the table
//   apparel_photo_tag, so the tags the seed attached survive every publish from the admin.
// publicDesign() (core/design.ts) stays the allowlist of everything else; nothing private passes through here.
import type { D1 } from './chat.ts';

export const GARMENTS = ['dress', 'skirt', 'blouse', 'trousers'] as const;
export type Garment = typeof GARMENTS[number];
/** The garments a clothing fabric can be ticked "ideal for" (the use `top` is shown as "Blouse et chemise"). */
export const IDEAL_USES = ['dress', 'skirt', 'top', 'trousers'] as const;
export const GARMENT_OF_USE: Record<string, Garment> = { dress: 'dress', skirt: 'skirt', top: 'blouse', trousers: 'trousers' };
export const PHOTO_TAG_DDL = 'CREATE TABLE IF NOT EXISTS apparel_photo_tag (photo TEXT PRIMARY KEY, garment TEXT NOT NULL)';
export const isGarment = (v: unknown): v is Garment => typeof v === 'string' && (GARMENTS as readonly string[]).includes(v);
/** A model picture may also show a camisole (a shameez, which poplin makes: Abdullah, 18 Dec 2026); the shop counts it as a top. */
export const PICTURE_GARMENTS = [...GARMENTS, 'camisole'] as const;
export type PictureGarment = typeof PICTURE_GARMENTS[number];
export const isPictureGarment = (v: unknown): v is PictureGarment => typeof v === 'string' && (PICTURE_GARMENTS as readonly string[]).includes(v);
/** Grams per running metre as the owner typed it: a whole number from 1 to 2000, else nothing. */
export const weightOf = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 2000 ? n : undefined;
};

type Snapshot = { colours: { images: { id: string; kind: string; garment?: string }[] }[]; weightGm?: number };
/** The snapshot with the weight and the garment tags applied (a copy; the input is not changed). */
export function withFacts<T extends Snapshot>(snapshot: T, weightGm: unknown, tags: ReadonlyMap<string, string>): T {
  const w = weightOf(weightGm);
  const out = { ...snapshot, colours: snapshot.colours.map(c => ({ ...c, images: c.images.map(i => {
    const { garment: _old, ...rest } = i, g = i.kind === 'model' ? tags.get(i.id) : undefined;
    return isPictureGarment(g) ? { ...rest, garment: g } : rest;
  }) })) } as T;
  delete out.weightGm;
  if (w) out.weightGm = w;
  return out;
}
export async function photoTags(db: D1, design: string): Promise<Map<string, string>> {
  await db.exec(PHOTO_TAG_DDL);
  const r = await db.prepare('SELECT t.photo, t.garment FROM apparel_photo_tag t JOIN apparel_photo p ON p.id = t.photo WHERE p.design = ?').bind(design).all() as { results: { photo: string; garment: string }[] };
  return new Map((r.results || []).map(x => [x.photo, x.garment]));
}
export async function tagPhoto(db: D1, photo: string, garment: PictureGarment | null) {
  await db.exec(PHOTO_TAG_DDL);
  if (garment) await db.prepare('INSERT INTO apparel_photo_tag (photo, garment) VALUES (?, ?) ON CONFLICT(photo) DO UPDATE SET garment = excluded.garment').bind(photo, garment).run();
  else await db.prepare('DELETE FROM apparel_photo_tag WHERE photo = ?').bind(photo).run();
}

// ---------- picture rules (owner, 3 December 2026) ----------
// The shop shows two kinds of picture only: the product picture made in code from the roll photo (seeded by the
// picture pipeline) and the model pictures already approved. So the Worker remembers where a photo added from the
// admin came from, and keeps two kinds out of every published snapshot:
// - 'roll': a raw roll photo uploaded in the editor (under plastic, with glare). It stays private as the source; the
//   colourway is published without a fabric picture and the admin shows it as waiting for its product picture;
// - 'image-model': a picture the Worker's image model made. It stays in the admin as an internal idea.
// A photo with no row here (everything the seed wrote, a photo staff took themselves) is published as before.
export const PHOTO_ORIGIN_DDL = 'CREATE TABLE IF NOT EXISTS apparel_photo_origin (photo TEXT PRIMARY KEY, origin TEXT NOT NULL, at TEXT NOT NULL)';
// studio-todo: a roll photo the admin's own studio refused (client/admin-studio.ts): private like any roll photo, and the
// colour waits for the PC studio
export const PHOTO_ORIGINS = ['roll', 'image-model', 'studio-todo'] as const;
export type PhotoOrigin = typeof PHOTO_ORIGINS[number];
export async function photoOrigins(db: D1, design: string): Promise<Map<string, PhotoOrigin>> {
  await db.exec(PHOTO_ORIGIN_DDL);
  const r = await db.prepare('SELECT o.photo, o.origin FROM apparel_photo_origin o JOIN apparel_photo p ON p.id = o.photo WHERE p.design = ?').bind(design).all() as { results: { photo: string; origin: string }[] };
  return new Map((r.results || []).filter(x => (PHOTO_ORIGINS as readonly string[]).includes(x.origin)).map(x => [x.photo, x.origin as PhotoOrigin]));
}
type Pictured = { colours: { original: string; photo?: unknown; images: { id: string }[] }[] };
/** The snapshot as the shop may show it (a copy): no raw roll photo, no image-model picture. */
export function withPictureRules<T extends Pictured>(snapshot: T, origins: ReadonlyMap<string, string>): T {
  if (!origins.size) return snapshot;
  return { ...snapshot, colours: snapshot.colours.map(c => {
    const images = c.images.filter(i => origins.get(i.id) !== 'image-model');
    if (!isRollPhoto(origins.get(c.original))) return images.length === c.images.length ? c : { ...c, images };
    const { photo: _raw, ...rest } = c;
    return { ...rest, original: '', images };
  }) } as T;
}
/** The colourways of a draft that wait for their product picture: their photo is a raw roll photo from the admin. */
export const waitingForPicture = (colours: { id: string; original: string }[], origins: ReadonlyMap<string, string>) => colours.filter(c => isRollPhoto(origins.get(c.original))).map(c => c.id);
/** A raw roll photo from the admin, waiting for its product picture (refused by the admin's studio or not). */
export const isRollPhoto = (origin?: string) => origin === 'roll' || origin === 'studio-todo';
