// The Journal's articles. A new article is one module here and one line below; the order of reading is each
// article's own `order`.
import type { Article } from '../types.ts';
import robe from './robe.ts';
import metrage from './metrage.ts';
import entretien from './entretien.ts';
import fetes from './fetes.ts';
import leopard from './leopard.ts';
import pois from './pois.ts';
import roses from './roses.ts';
import tachesBrossees from './taches-brossees.ts';
import fraises from './fraises.ts';
import cerises from './cerises.ts';
import rosiers from './rosiers.ts';
import fleursGravees from './fleurs-gravees.ts';
import ondes from './ondes.ts';
import jupe from './jupe.ts';

export const ARTICLES: Article[] = [robe, metrage, entretien, fetes, leopard, pois, roses, tachesBrossees, fraises, cerises, rosiers, fleursGravees, ondes, jupe];
