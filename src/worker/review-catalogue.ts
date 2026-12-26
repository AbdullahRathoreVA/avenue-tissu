// The published catalogue as the reviews need it (worker/reviews.ts and worker/review-invites.ts): which fabrics exist,
// the fabric of each colour, each fabric's own facts (name, width, unit, colours shown: the invites name the fabrics) and
// the address of each fabric page in each language. Read from the shop's server catalogue.
import type { Env } from './chat.ts';
import type { Lang } from '../core/types.ts';

/** A fabric's own facts, as the catalogue gives them. */
export type FabricFacts = { name: Partial<Record<Lang, string>>; widthCm: number; unit?: string; status?: string; colours: Partial<Record<Lang, string>>[] };

type Raw = { products?: { id: string; status?: string; unit?: string; widthCm?: number; name?: Partial<Record<Lang, string>>; variants?: { id: string; colour?: string; colourName?: Partial<Record<Lang, string>> }[] }[]; paths?: Record<string, string>; fabricSeg?: Partial<Record<Lang, string>> };
export type ReviewCatalogue = { at: number; ids: Set<string>; byVariant: Map<string, string>; facts: Map<string, FabricFacts>; paths: Record<string, string>; seg: Partial<Record<Lang, string>> };

// the shop's one server catalogue (worker/live-catalogue.ts: the build's fabrics with the owner's changes since), so a
// fabric published from the admin after the build takes reviews and invites too
let cat: ReviewCatalogue | null = null, from: unknown = null;
export async function reviewCatalogue(env: Env, base: string): Promise<ReviewCatalogue> {
  const { shopCatalogue } = await import('./live-catalogue.ts');
  const j = await shopCatalogue(env, base).catch(() => ({})) as Raw;
  if (cat && cat.at && from === j.products) return cat;
  from = j.products;
  const byVariant = new Map<string, string>(), facts = new Map<string, FabricFacts>();
  for (const p of j.products || []) {
    for (const v of p.variants || []) byVariant.set(v.id, p.id);
    facts.set(p.id, { name: p.name || {}, widthCm: Number(p.widthCm) || 0, unit: p.unit || 'm', status: p.status, colours: (p.variants || []).map(v => v.colourName || (v.colour ? { fr: v.colour } : {})) });
  }
  // an empty answer (the catalogue could not be read) is not kept: the next request asks again
  cat = { at: (j.products || []).length ? Date.now() : 0, ids: new Set((j.products || []).map(p => p.id)), byVariant, facts, paths: j.paths || {}, seg: j.fabricSeg || {} };
  return cat;
}

/** The address of a fabric page in a language (the French one when the language has none), or '' when it is gone. */
export function fabricUrl(c: ReviewCatalogue, site: string, lang: Lang, product: string): string {
  const l = c.paths[`${lang}:${product}`] && c.seg[lang] ? lang : 'fr', path = c.paths[`${l}:${product}`], seg = c.seg[l];
  return path && seg ? `${site}/${l}/${seg}/${path}/` : '';
}
