// Each delivery country as a sentence says it, with its preposition, in the six languages (re-test 3, 4 Dec 2026: the AI
// advisor wrote « En Luxembourg » where French says « au Luxembourg »). The advisor's prompt carries these forms.
import type { Lang } from './types.ts';

const IN: Record<string, Record<Lang, string>> = {
  FR: { fr: 'en France', en: 'in France', es: 'a Francia', de: 'nach Frankreich', it: 'in Francia', ar: 'إلى فرنسا' },
  BE: { fr: 'en Belgique', en: 'in Belgium', es: 'a Bélgica', de: 'nach Belgien', it: 'in Belgio', ar: 'إلى بلجيكا' },
  LU: { fr: 'au Luxembourg', en: 'in Luxembourg', es: 'a Luxemburgo', de: 'nach Luxemburg', it: 'in Lussemburgo', ar: 'إلى لوكسمبورغ' },
  DE: { fr: 'en Allemagne', en: 'in Germany', es: 'a Alemania', de: 'nach Deutschland', it: 'in Germania', ar: 'إلى ألمانيا' },
  ES: { fr: 'en Espagne', en: 'in Spain', es: 'a España', de: 'nach Spanien', it: 'in Spagna', ar: 'إلى إسبانيا' },
  IT: { fr: 'en Italie', en: 'in Italy', es: 'a Italia', de: 'nach Italien', it: 'in Italia', ar: 'إلى إيطاليا' },
  NL: { fr: 'aux Pays-Bas', en: 'in the Netherlands', es: 'a los Países Bajos', de: 'in die Niederlande', it: 'nei Paesi Bassi', ar: 'إلى هولندا' },
  PT: { fr: 'au Portugal', en: 'in Portugal', es: 'a Portugal', de: 'nach Portugal', it: 'in Portogallo', ar: 'إلى البرتغال' },
  IE: { fr: 'en Irlande', en: 'in Ireland', es: 'a Irlanda', de: 'nach Irland', it: 'in Irlanda', ar: 'إلى أيرلندا' },
  CH: { fr: 'en Suisse', en: 'in Switzerland', es: 'a Suiza', de: 'in die Schweiz', it: 'in Svizzera', ar: 'إلى سويسرا' },
  SA: { fr: 'en Arabie saoudite', en: 'in Saudi Arabia', es: 'a Arabia Saudí', de: 'nach Saudi-Arabien', it: 'in Arabia Saudita', ar: 'إلى السعودية' },
  AE: { fr: 'aux Émirats arabes unis', en: 'in the United Arab Emirates', es: 'a los Emiratos Árabes Unidos', de: 'in die Vereinigten Arabischen Emirate', it: 'negli Emirati Arabi Uniti', ar: 'إلى الإمارات العربية المتحدة' },
  QA: { fr: 'au Qatar', en: 'in Qatar', es: 'a Catar', de: 'nach Katar', it: 'in Qatar', ar: 'إلى قطر' },
  OM: { fr: 'à Oman', en: 'in Oman', es: 'a Omán', de: 'nach Oman', it: 'in Oman', ar: 'إلى عُمان' },
  JO: { fr: 'en Jordanie', en: 'in Jordan', es: 'a Jordania', de: 'nach Jordanien', it: 'in Giordania', ar: 'إلى الأردن' },
  LB: { fr: 'au Liban', en: 'in Lebanon', es: 'a Líbano', de: 'in den Libanon', it: 'in Libano', ar: 'إلى لبنان' },
  MA: { fr: 'au Maroc', en: 'in Morocco', es: 'a Marruecos', de: 'nach Marokko', it: 'in Marocco', ar: 'إلى المغرب' },
  TN: { fr: 'en Tunisie', en: 'in Tunisia', es: 'a Túnez', de: 'nach Tunesien', it: 'in Tunisia', ar: 'إلى تونس' },
};
/** « au Luxembourg », « aux Pays-Bas », « nach Deutschland »: delivery to a country, as the language writes it. */
export function inCountry(cc: string, l: Lang): string {
  const x = IN[cc.toUpperCase()];
  return x ? x[l] || x.en : cc;
}
