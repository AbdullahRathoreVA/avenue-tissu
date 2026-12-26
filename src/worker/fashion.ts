import { json, type Env, type Ctx } from './chat.ts';
import { designId, fromBase64, imageBytes, putPhoto, rows, run } from './designs.ts';
import { FASHION_KINDS, type DesignRecord, type FashionKind } from '../core/design.ts';

const MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const styles: Record<FashionKind, string> = {
  fabric: 'Folded fabric on a clean, warm cream studio set, softly lit.',
  detail: 'Close drape of the material, with softly shadowed folds on a neutral surface.',
  model: 'Fictional adult woman with her face visible, wearing an elegantly finished French-style midi wrap dress, full-length editorial photographed in a cream studio.',
  alternative: 'Fictional adult woman with her face visible, wearing a tailored blouse or a skirt from the same material, elegant European editorial in a cream studio.',
  hybrid: 'Fictional adult model in a French-inspired dress alongside a matching folded fabric sample, clean warm-neutral commercial set.',
};
async function bytesFrom(result: unknown) {
  const value = result as { image?: string; result?: { image?: string } };
  const encoded = value?.image || value?.result?.image;
  if (!encoded || encoded.length > 1_200_000) throw new Error('invalid image result');
  return fromBase64(encoded);
}

export async function generateFashion(req: Request, env: Env, ctx: Ctx, record: DesignRecord) {
  if (!env.AI || !env.DB || env.FASHION_ENABLED !== '1') return json({ error: 'image generation is disabled' }, 503);
  const db = env.DB, body = await req.json() as { variant?: string; kind?: FashionKind; id?: string };
  const variant = record.draft.colours.find(c => c.id === body.variant);
  if (!variant?.original || !body.kind || !FASHION_KINDS.includes(body.kind) || !designId(body.id)) return json({ error: 'select a saved colourway with an original photograph' }, 400);
  const { kind, id } = body;
  const file = await imageBytes(db, variant.original);
  const [meta] = await rows<{ mime: string }>(db, 'SELECT mime FROM apparel_photo WHERE id = ?', variant.original);
  if (!file || !meta || file.length > 900_000) return json({ error: 'original photograph unavailable' }, 409);
  const t = Date.now(), day = Date.parse(new Date(t).toISOString().slice(0, 10)), month = Date.parse(new Date(t).toISOString().slice(0, 7) + '-01');
  const claimed = await rows(db, `INSERT OR IGNORE INTO apparel_jobs (id, design, variant, source, kind, state, started)
SELECT ?, ?, ?, ?, ?, 'generating', ? WHERE
(SELECT COUNT(*) FROM apparel_jobs WHERE started >= ?) < 4
AND (SELECT COUNT(*) FROM apparel_jobs WHERE started >= ?) < 30
AND (SELECT COUNT(*) FROM apparel_jobs WHERE design = ?) < 40
AND NOT EXISTS (SELECT 1 FROM apparel_jobs WHERE state = 'generating' AND started >= ?)
RETURNING id`, body.id, record.id, variant.id, variant.original, body.kind, t, day, month, record.id, t - 180_000);
  if (!claimed.length) return json({ error: 'job already submitted or generation limit reached' }, 409);
  const complete = async () => {
    try {
      const form = new FormData();
    form.set('prompt', styles[kind] + ' Use image 0 as the sole textile reference. Match its ground color, motif, motif colors, approximate scale and spacing. Keep the pattern visible. Do not add embroidery, logos, text, accessories made from unrelated prints, or home furnishings.');
    form.set('width', '512'); form.set('height', '768');
    form.set('input_image_0', new Blob([file], { type: meta.mime }), 'fabric');
    const multipart = new Response(form);
    const result = await env.AI!.run(MODEL, { multipart: { body: multipart.body, contentType: multipart.headers.get('content-type') } });
    // picture rules: an image-model picture stays in the admin, it is never published (design-facts.ts)
    const photo = await putPhoto(db, record.id, variant.id, kind, variant.original, await bytesFrom(result), true, 'image-model');
    if (!photo) throw new Error('image could not be stored');
    await run(db, "UPDATE apparel_jobs SET state = 'review' WHERE id = ?", id);
    } catch {
      await run(db, "UPDATE apparel_jobs SET state = 'failed' WHERE id = ?", id);
    }
  };
  ctx.waitUntil(complete());
  return json({ id: body.id, state: 'generating' }, 202);
}
