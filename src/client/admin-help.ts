// Help: the back-office guide (src/core/help.ts, the same text the Help AI answers from) and a question box. The AI
// answers in the language and alphabet of the question, only from the guide; without it, the matching topics open.
import { HELP, HELP_SECTIONS, searchHelp, type HelpTopic } from '../core/help.ts';
import { esc } from './admin-ui.ts';
import { api } from './live.ts';
import { signInAgain } from './admin-session.ts';
import { alang } from './admin-i18n.ts';
import type { Page } from './admin.ts';
import { bindExamplePapers, examplePapersHtml } from './admin-items.ts';

const topicHtml = (t: HelpTopic) => `<details class="help-topic" id="help-${t.id}" data-topic="${t.id}"><summary><b>${esc(t.title)}</b><span>${esc(t.summary)}</span></summary>
${(t.body || []).map(p => `<p>${esc(p)}</p>`).join('')}${t.steps?.length ? `<ol>${t.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}${(t.notes || []).map(n => `<p class="note">${esc(n)}</p>`).join('')}</details>`;

export function helpPage(live: boolean): Page {
  return { title: 'Help', html: `<section class="panel help-ask"><h2>Ask a question</h2>
<p class="muted">Write it in any language. The answer comes only from this guide, in the language and alphabet of your question.</p>
<form class="help-form" data-ask><label class="f"><span>Your question</span><input name="q" maxlength="500" required autocomplete="off" placeholder="How do I add a staff member?"></label><button class="btn">Ask</button></form>
<div data-answer aria-live="polite"></div></section>
${examplePapersHtml()}
<section class="panel"><div class="help-head"><h2>The guide</h2><label class="f help-filter"><span>Find a topic</span><input type="search" data-filter autocomplete="off"></label></div>
${HELP_SECTIONS.map(s => `<div class="help-section" data-section><h3>${esc(s)}</h3>${HELP.filter(t => t.section === s).map(topicHtml).join('')}</div>`).join('')}
<p class="muted" data-nohit hidden>No topic matches these words. Ask the question above instead.</p></section>`,
    bind: root => {
      bindExamplePapers(root);
      const form = root.querySelector<HTMLFormElement>('[data-ask]')!, out = root.querySelector<HTMLElement>('[data-answer]')!, filter = root.querySelector<HTMLInputElement>('[data-filter]')!;
      const openTopics = (ids: string[]) => {
        for (const id of ids) { const d = root.querySelector<HTMLDetailsElement>(`#help-${CSS.escape(id)}`); if (d) d.open = true; }
        return ids.map(id => HELP.find(t => t.id === id)).filter((t): t is HelpTopic => !!t);
      };
      const links = (ts: HelpTopic[]) => ts.length ? `<p class="help-links"><span>Read more:</span> ${ts.map(t => `<a href="#/help" data-goto="${t.id}">${esc(t.title)}</a>`).join(' · ')}</p>` : '';
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const q = (form.elements.namedItem('q') as HTMLInputElement).value.trim(), button = form.querySelector('button')!;
        if (q.length < 2) return;
        button.disabled = true; out.innerHTML = '<p class="muted">Looking in the guide…</p>';
        try {
          if (!live) throw Object.assign(new Error('offline'), { status: 0 });
          const r = await api<{ answer: string | null; by: string; topics: { id: string }[] }>('/api/admin/help', { method: 'POST', body: { q, lang: alang() } });
          const ts = openTopics(r.topics.map(t => t.id));
          out.innerHTML = r.answer
            ? `<div class="help-answer"><p class="help-by">Answer from the Help AI, based on this guide only</p><div class="help-text" data-no-tr dir="auto">${esc(r.answer).replace(/\n/g, '<br>')}</div>${links(ts)}</div>`
            : ts.length ? `<div class="help-answer"><p class="help-by">The AI is not available right now. These guide topics match your question:</p>${links(ts)}</div>` : '<p class="muted">The AI is not available right now and no guide topic matches these words. Try other words, or browse the guide below.</p>';
        } catch (err) {
          const status = (err as { status?: number }).status;
          if (status === 401) { out.innerHTML = signInAgain('expired'); return; }
          // offline or no server: the guide's own search
          const ts = openTopics(searchHelp(q, 4).map(t => t.id));
          out.innerHTML = ts.length ? `<div class="help-answer"><p class="help-by">These guide topics match your question:</p>${links(ts)}</div>` : '<p class="muted">No guide topic matches these words. Try other words, or browse the guide below.</p>';
        } finally { button.disabled = false; }
      });
      root.addEventListener('click', e => {
        const a = (e.target as Element).closest<HTMLElement>('[data-goto]');
        if (!a) return;
        e.preventDefault();
        const d = root.querySelector<HTMLDetailsElement>(`#help-${CSS.escape(a.dataset.goto!)}`);
        if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); d.querySelector('summary')?.focus(); }
      });
      filter.addEventListener('input', () => {
        const q = filter.value.trim(), hits = q.length > 1 ? new Set(searchHelp(q, HELP.length).map(t => t.id)) : null;
        let any = false;
        root.querySelectorAll<HTMLElement>('[data-topic]').forEach(d => { const show = !hits || hits.has(d.dataset.topic!); d.hidden = !show; any ||= show; });
        root.querySelectorAll<HTMLElement>('[data-section]').forEach(s => { s.hidden = !s.querySelector('[data-topic]:not([hidden])'); });
        root.querySelector<HTMLElement>('[data-nohit]')!.hidden = any;
      });
    } };
}
