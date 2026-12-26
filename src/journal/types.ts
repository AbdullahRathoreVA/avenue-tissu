// The Journal (package B of Project Omega).
// One article = one module in ./articles/ with its six languages side by side. The body is written in a small
// markdown (./blocks.ts turns it into structured blocks); every length and amount is a placeholder computed at
// build time from src/core/calculator.ts and the catalogue (./figures.ts), never typed by hand.
import type { Lang, ProductPublic, PublicVariant } from '../core/types.ts';
import type { Ctx } from '../views/site.ts';

export type L6 = Record<Lang, string>;
/** A garment as the calculator names it. `top` is shown as "Blouse et chemise" (contract C1 calls its image `blouse`). */
export type Garment = 'dress' | 'skirt' | 'top' | 'trousers';
export const GARMENTS: Garment[] = ['dress', 'skirt', 'top', 'trousers'];
export type Size = 'S' | 'M' | 'L' | 'XL' | 'XXL';
export const SIZES: Size[] = ['S', 'M', 'L', 'XL', 'XXL'];

export type Block =
  | { k: 'p' | 'h3' | 'note'; md: string }
  | { k: 'h2'; md: string; id: string }
  | { k: 'ul' | 'ol'; items: string[] }
  /** A directive (`::name arg arg | text`): a computed table, a figure, a diagram, a product row. */
  | { k: 'x'; name: string; args: string[]; text: string };

export interface ArticleText { title: string; desc: string; slug: string; body: string }
export type ArticleKind = 'core' | 'print' | 'season' | 'project';
export interface Article {
  id: string; kind: ArticleKind; order: number;
  /** First publication and last real change of the text (YYYY-MM-DD): the page shows them and the structured data carries them. */
  date: string; updated?: string;
  /** Print guides: the key of the print in ./prints.ts. The guide exists only when that print is in the catalogue. */
  print?: string;
  /** Prints whose model image may lead the article, best first (the first one found in the catalogue is used). */
  lead?: string[];
  /** The fabrics shown as cards under the text: print keys first, then filled with real fabrics that suit `garment`. */
  products?: string[];
  /** The garment a product link opens with (`?g=`), when the article is about one. */
  garment?: Garment;
  /** A seasonal article leads the cards on the shop's pages between these two days of the year (MM-DD), ends included. */
  featured?: { from: string; to: string };
  /** What to read next (article ids). */
  next: string[];
  t: Record<Lang, ArticleText>;
}

/** The quality's confirmed facts, read from the real fabrics of the catalogue. */
export interface Quality { widthCm: number; priceMinor: number; minCm: number; incCm: number; fromCatalogue: boolean }
/** A print of ./prints.ts found in this build's catalogue. */
export interface FoundPrint { key: string; p: ProductPublic; v: PublicVariant }
/** Everything a block needs to be rendered in one language. */
export interface Env {
  c: Ctx; lang: Lang; q: Quality; a: Article;
  /** The articles this build publishes (a print guide is absent when its print is not in the catalogue). */
  all: Article[];
  print?: FoundPrint;
}
