// The reviews section of a fabric page as HTML (client/reviews.ts puts it on the page and wires the form). Pure: no
// page, no network, so the tests read it as a visitor would. What the law asks next to the reviews (Code de la
// consommation L111-7-2 and D111-17) is all here:
// - how reviews are collected: its first lines always visible (each review is read before publication, within the
//   maximum delay; where « Achat vérifié » comes from), the rest one tap away (the form, reviews copied in by the shop,
//   the order and the dates, how long reviews stay, how to learn why one was refused);
// - on each review its publication date and, when known, its date of experience; « Avis sur invitation » and « Achat
//   vérifié » only when the server says so; a review the shop copied in says how it came (by message, in the shop, by
//   phone) and that Avenue Tissu copied it with the customer's agreement.
// Only real reviews: the shop shows no sample review (owner, 18 Dec 2026).
export type PublicReview = { close?: boolean; tr?: { from: string; body: string; reply?: string }; product?: string; fabric?: string; url?: string; id: string; rating: number; name: string; body: string; lang: string; at: string; published?: string; experience?: string; via?: '' | 'message' | 'shop' | 'phone' | 'other'; verified: boolean; invited: boolean; featured: boolean; reply: string };
export type ReviewData = { reviews: PublicReview[]; count: number; average: number | null; fabrics?: { id: string; name: string }[] };
type T = (k: string, v?: Record<string, string | number>) => string;

/** Always visible, next to the reviews (D111-17 I): each review is read before publication and within how long, where
 * « Achat vérifié » comes from, and the order the reviews are listed in. */
export const HOW_LEAD = ['rv.howCheck', 'rv.howInvite', 'rv.howOrder'];
/** One tap away, under « Comment les avis sont recueillis »: the form, copied reviews, how long a review stays,
 * how to learn why one was refused. */
export const HOW_MORE = ['rv.howOpen', 'rv.howCopied', 'rv.howTranslate', 'rv.howClose', 'rv.howKeep', 'rv.howRefusal'];
const VIA = { message: 'rv.viaMessage', shop: 'rv.viaShop', phone: 'rv.viaPhone', other: 'rv.viaOther' } as const;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const starRow = (n: number, label: string) => `<span class="rv-stars-show" role="img" aria-label="${esc(label)}"><span aria-hidden="true">${'★'.repeat(Math.round(n))}${'☆'.repeat(5 - Math.round(n))}</span></span>`;
const monthAt = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 15));

/** The months a visitor may pick as the date of experience: this month back to three years ago. */
export function lastMonths(now: Date, n = 36) {
  const out: string[] = [];
  for (let i = 0, y = now.getUTCFullYear(), m = now.getUTCMonth(); i < n; i++, m--) { if (m < 0) { m = 11; y--; } out.push(`${y}-${String(m + 1).padStart(2, '0')}`); }
  return out;
}

export function reviewsHtml(d: ReviewData, t: T, o: { intl: string; token: string; email: string; now?: Date; all?: boolean; allUrl?: string; fabrics?: { id: string; name: string }[] }): string {
  // the language a translated review was written in, in the reader's words
  const langName = (code: string) => { try { return new Intl.DisplayNames([o.intl], { type: 'language' }).of(code) || code; } catch { return code; } };
  const day = (s: string) => { try { return new Intl.DateTimeFormat(o.intl, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${s.slice(0, 10)}T12:00:00Z`)); } catch { return s; } };
  const month = (ym: string) => { try { return new Intl.DateTimeFormat(o.intl, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(monthAt(ym)); } catch { return ym; } };
  const card = (r: PublicReview) => {
    const published = r.published || r.at, via = r.via && VIA[r.via], tr = r.tr;
    // on the reviews page, what each review is about: a fabric (its page) or the shop
    const about = !o.all ? '' : r.product === 'shop' ? `<p class="rv-dates">${esc(t('rv.aboutShop'))}</p>` : r.fabric ? `<p class="rv-dates">${r.url ? `<a href="${esc(r.url)}">${esc(t('rv.onFabric', { name: r.fabric }))}</a>` : esc(t('rv.onFabric', { name: r.fabric }))}</p>` : '';
    // a review in another language: the machine translation, said as such, and the original one tap away
    const text = tr ? `<p dir="auto">${esc(tr.body).replace(/\n/g, '<br>')}</p><p class="rv-via">${esc(t('rv.translated', { lang: langName(tr.from) }))}</p><div class="rv-how"><details><summary>${esc(t('rv.original'))}</summary><p dir="auto" lang="${esc(tr.from)}">${esc(r.body).replace(/\n/g, '<br>')}</p>${tr.reply ? `<b>${esc(t('rv.reply'))}</b><p dir="auto">${esc(r.reply)}</p>` : ''}</details></div>` : `<p dir="auto" lang="${esc(r.lang)}">${esc(r.body).replace(/\n/g, '<br>')}</p>`;
    return `<li class="rv${r.featured ? ' rv-featured' : ''}"><header>${starRow(r.rating, t('rv.star', { n: r.rating }))}<b>${esc(r.name)}</b>${r.invited ? `<span class="rv-invited-tag">${esc(t('rv.invitedTag'))}</span>` : ''}${r.verified ? `<span class="rv-verified">${esc(t('rv.verified'))}</span>` : ''}${r.close ? `<span class="rv-invited-tag">${esc(t('rv.close'))}</span>` : ''}</header>
<p class="rv-dates"><time datetime="${esc(published)}">${esc(t('rv.published', { date: day(published) }))}</time>${r.experience ? `<span>${esc(t('rv.experience', { month: month(r.experience) }))}</span>` : ''}</p>
${about}${via ? `<p class="rv-via">${esc(t(via))}</p>` : ''}${text}${r.reply ? `<div class="rv-reply"><b>${esc(t('rv.reply'))}</b><p dir="auto">${esc(tr?.reply || r.reply)}</p></div>` : ''}</li>`;
  };
  const months = lastMonths(o.now || new Date());
  return `${o.all ? '' : `<div class="section-head"><h2 id="rv-h">${esc(t('rv.title'))}</h2></div>`}
${d.count ? `<p class="rv-sum">${starRow(d.average || 0, t('rv.star', { n: String(d.average) }))} <b>${esc(new Intl.NumberFormat(o.intl, { maximumFractionDigits: 1 }).format(d.average || 0))}</b> <span>${esc(t(d.count === 1 ? 'rv.one' : 'rv.count', { n: d.count }))}</span></p>
<ol class="rv-list">${d.reviews.map(card).join('')}</ol>` : `<p class="rv-none">${esc(t('rv.none'))}</p>`}
<div class="rv-how">${HOW_LEAD.map(k => `<p>${esc(t(k))}</p>`).join('')}<details><summary>${esc(t('rv.howTitle'))}</summary><ul>${HOW_MORE.map(k => `<li>${esc(t(k, { email: o.email }))}</li>`).join('')}</ul></details></div>
<p><button type="button" class="btn btn-ghost rv-open" data-rv-open aria-expanded="false" aria-controls="rv-form">${esc(t('rv.write'))}</button></p>
${o.allUrl ? `<p class="rv-all"><a href="${esc(o.allUrl)}">${esc(t('rv.seeAll'))}</a></p>` : ''}
<form class="rv-form" id="rv-form" hidden novalidate>
${o.token ? `<p class="rv-invited">${esc(t('rv.invited'))}</p>` : ''}
${o.fabrics ? `<label class="rv-field"><span>${esc(t('rv.fabric'))}</span><select name="product" required><option value="">—</option><option value="shop">${esc(t('rv.shopOption'))}</option>${o.fabrics.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select></label>` : ''}
<fieldset class="rv-rate"><legend>${esc(t('rv.rating'))}</legend><div class="stars-in">${[5, 4, 3, 2, 1].map(n => `<input type="radio" id="rv${n}" name="rating" value="${n}"><label for="rv${n}"><span aria-hidden="true">★</span><span class="sr">${esc(t('rv.star', { n }))}</span></label>`).join('')}</div></fieldset>
<label class="rv-field"><span>${esc(t('rv.name'))}</span><input name="name" maxlength="40" autocomplete="given-name" required></label>
<label class="rv-field"><span>${esc(t('rv.text'))}</span><textarea name="body" rows="4" maxlength="1200" required placeholder="${esc(t('rv.textPh'))}"></textarea></label>
${o.token ? '' : `<label class="rv-field"><span>${esc(t('rv.month'))}</span><select name="month"><option value="">—</option>${months.map(m => `<option value="${m}">${esc(month(m))}</option>`).join('')}</select></label>`}
<div class="sr" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
<p class="rv-note">${esc(t('rv.note'))}</p>
<button class="btn btn-primary">${esc(t('rv.send'))}</button><p class="rv-msg" role="status" aria-live="polite"></p></form>`;
}
