// A short, honest word of praise for a fabric's material, drafted in six languages for staff to edit (owner's order of
// 4 Dec 2026). It may only speak in general terms about how such a material feels and sews: never an origin, a
// certification, a weight or a figure staff did not give. A draft that breaks the rule is dropped in code, whatever the
// model wrote; staff see an empty box for that language and write it themselves.
import { PROVIDERS, budgetLeft, json, spend, type Env } from './chat.ts';
import { LANG_LIST } from '../core/i18n.ts';
import type { L10n, Lang } from '../core/types.ts';
import { isPrivateMaterial, isPrivateWord, PRIVATE_WORDS } from './private-material.ts';
import { materialKey } from '../core/design.ts';

const LANG_NAME: Record<Lang, string> = { fr: 'French', en: 'English', es: 'Spanish', de: 'German', it: 'Italian', ar: 'Arabic' };
// origin, certification, weight, superlatives and AI, in the six languages
const BANNED = [
  /\b(oeko|gots|certifi|zertifi|certific|labels?\b|bio\b|biolog|organic|ökolog)/i,
  /\b(made in|fabriqué (?:en|au|à)|origine?\b|origen|provenan|herkunft|hergestellt|importé|imported|italie|italy|italia|france|frankreich|francia|turquie|turkey|türkei|turquía|turchia|inde\b|india|indien|chine|china|cina|pakistan|japon|japan|giappone|europe|europa)/i,
  /\b(gramm|grammes?|grams?|g\/m|gsm|poids|weight|gewicht|peso|grammatura)/i,
  /\b(meilleur|best|beste|mejor|migliore|n°\s?1|number one|unique au monde)/i,
  /\b(IA|AI|KI)\b/, /(intelligence artificielle|artificial intelligence|künstliche|inteligencia artificial|intelligenza artificiale)/i,
  /(وزن|غرام|شهادة|معتمد|عضوي|صنع في|مصدر|الأفضل|ذكاء اصطناعي)/,
  // « Privmat » is never public (owner's rule, 5 Dec 2026), whatever the model knows about such fabrics
  PRIVATE_WORDS,
];
/** The draft is short, free of every banned claim, and every number in it is one staff gave (composition, width). */
export function praiseOk(text: string, given: string): boolean {
  const s = text.trim();
  if (s.length < 20 || s.length > 320 || /[<>{}]|https?:/i.test(s)) return false;
  if (BANNED.some(re => re.test(s))) return false;
  const allowed = new Set(given.match(/\d+(?:[.,]\d+)?/g) || []);
  return (s.match(/\d+(?:[.,]\d+)?/g) || []).every(n => allowed.has(n));
}
type Facts = { family: string; material: string; composition: string; widthCm: number | null };
const factsOf = (v: Record<string, unknown>): Facts => ({
  family: String(v.family || '').slice(0, 60), material: String(v.material || '').slice(0, 100),
  composition: String(v.composition || '').slice(0, 100), widthCm: Number.isInteger(v.widthCm) && (v.widthCm as number) > 0 && (v.widthCm as number) <= 600 ? v.widthCm as number : null,
});
const givenOf = (f: Facts) => `${f.composition} ${f.widthCm ?? ''} ${f.widthCm ? f.widthCm / 100 : ''} ${String(f.widthCm ? (f.widthCm / 100).toFixed(2) : '').replace('.', ',')} ${f.family} ${f.material}`;

/** The facts a draft may use. A material the shop never names in public (« Privmat ») is not given to the model. */
export const factsText = (f: Facts) => [f.family && `family: ${f.family}`, f.material && !isPrivateMaterial(materialKey(f.material)) && !isPrivateWord(f.material) && `material: ${f.material}`, f.composition && `composition: ${f.composition}`, f.widthCm && `width: ${f.widthCm} cm`].filter(Boolean).join('; ');

async function draft(env: Env, f: Facts, l: Lang, left: number): Promise<string | null> {
  const facts = factsText(f);
  const messages = [
    { role: 'system' as const, content: `You write one or two short sentences (at most 200 characters) in ${LANG_NAME[l]} praising a dress fabric's material for a fabric shop's product page. Use only these facts: ${facts}. Speak in general, modest terms about how this kind of material usually feels, drapes or sews. Never state a country, an origin, a certification or label, a weight, a percentage or any number that is not in the facts. No price, no superlative such as "the best", no mention of AI. Reply with the text only, without quotes.` },
    { role: 'user' as const, content: facts },
  ];
  for (const p of PROVIDERS) {
    if (!p.on(env) || (p.workersAi && left <= 0)) continue;
    try {
      const out = (await p.call(env, messages)).replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^["«“]\s?|\s?["»”]$/g, '');
      if (p.workersAi) await spend(env, messages.map(m => m.content).join(' ').length, out.length);
      if (praiseOk(out, givenOf(f))) return out;
    } catch { /* next model */ }
  }
  return null;
}
/** POST /api/admin/designs/praise {family, material, composition, widthCm}: {texts, missing}. Nothing is saved here. */
export async function praise(req: Request, env: Env): Promise<Response> {
  const v = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!v) return json({ error: 'bad request' }, 400);
  const f = factsOf(v);
  if (!f.family && !f.material) return json({ error: 'choose the family or type the material first' }, 400);
  const left = await budgetLeft(env), texts: L10n = {};
  const out = await Promise.all(LANG_LIST.map(l => draft(env, f, l as Lang, left)));
  LANG_LIST.forEach((l, i) => { if (out[i]) texts[l as Lang] = out[i]!; });
  return json({ texts, missing: LANG_LIST.filter(l => !texts[l as Lang]) });
}
