// Multilingual textile vocabulary: the layer that lets "tissu coton fleuri", "floral cotton fabric",
// "tela de algodón floral" and "قماش قطني مورد" mean the same thing. Terms are written naturally and
// normalised at load (lower case, no accents, Arabic letter forms unified).
import type { Lang } from './types.ts';

export type Kind = 'material' | 'colour' | 'pattern' | 'use' | 'prop' | 'season' | 'price';
export interface Concept { id: string; kind: Kind; terms: Partial<Record<Lang, string[]>> }

const C = (id: string, kind: Kind, spec: string): Concept => {
  const terms: Partial<Record<Lang, string[]>> = {};
  for (const part of spec.split('|')) { const [l, list] = part.split(':'); terms[l as Lang] = list.split(',').map(s => s.trim()).filter(Boolean); }
  return { id, kind, terms };
};

export const CONCEPTS: Concept[] = [
  C('cotton', 'material', 'fr:coton,cotonnade,batiste|en:cotton,lawn|es:algodon|de:baumwolle,baumwoll|it:cotone|ar:قطن,قطني'),
  // (« popeline / poplin » are the poplin family's own words since 11 Dec 2026: its fibre is not stated, and the shop sells
  // no cotton, so under cotton they fell back to every fabric and listed the poplins last: the concept `popeline` below)
  // (the Peach fabrics' supplier word is understood nowhere in the shop: no shipped file may spell it, even backwards;
  // release check of 11 Dec 2026. « peau de pêche », « peach »… find them: the concept `peach` below)
  C('linen', 'material', 'fr:lin|en:linen,flax|es:lino|de:leinen|it:lino|ar:كتان,كتاني'),
  C('viscose', 'material', 'fr:viscose,rayonne|en:viscose,rayon,challis|es:viscosa,rayon|de:viskose|it:viscosa|ar:فسكوز,فيسكوز'),
  C('jersey', 'material', 'fr:jersey,maille,molleton,sweat|en:jersey,knit,french terry,sweatshirt|es:punto,jersey,felpa|de:jersey,strick,sweatstoff|it:jersey,maglina,felpa|ar:جيرسي,تريكو'),
  C('silk', 'material', 'fr:soie|en:silk|es:seda|de:seide|it:seta|ar:حرير,حريري'),
  C('satin', 'material', 'fr:satin|en:satin|es:raso,saten|de:satin|it:raso|ar:ساتان,ستان'),
  C('velvet', 'material', 'fr:velours,velours cotele|en:velvet,corduroy,velour|es:terciopelo,pana|de:samt,cord|it:velluto|ar:مخمل,قطيفه'),
  C('chiffon', 'material', 'fr:mousseline,voile,voilage|en:chiffon,voile|es:gasa,muselina|de:chiffon|it:chiffon|ar:شيفون'),
  C('denim', 'material', 'fr:denim,jean,chambray|en:denim,jeans,chambray|es:denim,vaquero,mezclilla|de:denim,jeansstoff|it:denim,jeans|ar:دنيم,جينز'),
  C('wool', 'material', 'fr:laine,drap de laine|en:wool,woollen,coating|es:lana|de:wolle|it:lana|ar:صوف,صوفي'),
  C('lace', 'material', 'fr:dentelle,broderie anglaise|en:lace,eyelet,broderie anglaise|es:encaje,bordado ingles|de:spitze,lochstickerei|it:pizzo,sangallo|ar:دانتيل'),
  C('home', 'material', "fr:ameublement,toile,occultant,jacquard|en:upholstery fabric,canvas,blackout,jacquard|es:tapiceria,lona,opaco|de:dekostoff,canvas,verdunkelung|it:arredo,tela|ar:مفروشات,كانفاس"),
  C('notions', 'material', 'fr:mercerie,fil,fermeture,zip|en:haberdashery,thread,zip,zipper|es:merceria,hilo,cremallera|de:kurzwaren,garn,reissverschluss|it:merceria,filo,cerniera|ar:خيط,سحاب'),
  C('crepe', 'prop', 'fr:crepe|en:crepe|es:crep,crepe|de:krepp|it:crepe|ar:كريب'),

  C('white', 'colour', 'fr:blanc,blanche|en:white|es:blanco,blanca|de:weiss|it:bianco|ar:ابيض'),
  C('ivory', 'colour', 'fr:ivoire,ecru,creme,blanc casse|en:ivory,cream,ecru,off white|es:marfil,crudo,crema|de:elfenbein,creme,naturweiss|it:avorio,panna,ecru|ar:عاجي,كريمي'),
  C('beige', 'colour', 'fr:beige,sable,naturel|en:beige,sand,natural,oatmeal|es:beige,arena,natural|de:beige,sand,natur|it:beige,sabbia,naturale|ar:بيج'),
  C('brown', 'colour', 'fr:marron,brun,camel,terracotta,rouille,caramel,chocolat|en:brown,camel,terracotta,rust,chocolate|es:marron,terracota,camel,caramelo|de:braun,terrakotta,rost|it:marrone,terracotta,ruggine|ar:بني,تيراكوتا'),
  C('black', 'colour', 'fr:noir,noire|en:black|es:negro,negra|de:schwarz|it:nero,nera|ar:اسود'),
  C('grey', 'colour', 'fr:gris,grise,anthracite|en:grey,gray,charcoal|es:gris|de:grau,anthrazit|it:grigio|ar:رمادي'),
  C('red', 'colour', 'fr:rouge,bordeaux,carmin|en:red,burgundy,wine|es:rojo,roja,granate,burdeos|de:rot,bordeaux,weinrot|it:rosso,rossa,bordeaux|ar:احمر,عنابي'),
  C('pink', 'colour', 'fr:rose,vieux rose,poudre,blush|en:pink,rose,blush,dusty pink|es:rosa,palo de rosa|de:rosa,altrosa|it:rosa,cipria|ar:وردي,زهري'),
  C('orange', 'colour', 'fr:orange,corail,abricot|en:orange,coral,apricot|es:naranja,coral|de:orange,koralle|it:arancione,corallo|ar:برتقالي'),
  C('yellow', 'colour', 'fr:jaune,moutarde,ocre,safran|en:yellow,mustard,ochre|es:amarillo,mostaza,ocre|de:gelb,senf,ocker|it:giallo,senape,ocra|ar:اصفر,خردلي'),
  C('green', 'colour', 'fr:vert,verte,kaki,emeraude,sapin|en:green,khaki,emerald,forest green|es:verde,caqui,esmeralda|de:grun,gruen,khaki,smaragd|it:verde,kaki,smeraldo|ar:اخضر'),
  C('sage', 'colour', 'fr:sauge,vert sauge,olive,amande,eucalyptus|en:sage,sage green,olive,mint,eucalyptus|es:salvia,verde salvia,oliva|de:salbei,salbeigrun,oliv|it:salvia,verde salvia,oliva|ar:زيتي,مريمي'),
  C('blue', 'colour', 'fr:bleu,bleue,ciel,azur|en:blue,sky blue|es:azul,celeste|de:blau,hellblau|it:blu,azzurro|ar:ازرق,سماوي'),
  C('navy', 'colour', 'fr:marine,bleu marine,bleu nuit,indigo|en:navy,midnight blue,indigo|es:azul marino,indigo|de:marine,marineblau,indigo|it:blu navy,indaco|ar:كحلي'),
  C('teal', 'colour', 'fr:canard,bleu canard,turquoise,petrole|en:teal,turquoise,petrol|es:turquesa,petroleo|de:petrol,turkis|it:ottanio,turchese|ar:فيروزي'),
  C('purple', 'colour', 'fr:violet,lilas,prune,mauve,lavande|en:purple,lilac,plum,mauve,lavender|es:morado,lila,malva|de:lila,violett,flieder|it:viola,lilla,prugna|ar:بنفسجي,ليلكي'),
  C('gold', 'colour', 'fr:dore,doree,champagne|en:gold,golden,champagne|es:dorado,champan|de:gold,golden,champagner|it:oro,dorato,champagne|ar:ذهبي'),

  C('floral', 'pattern', 'fr:fleur,fleurs,fleuri,fleurie,floral,florale,imprime fleuri|en:floral,flower,flowers,flowery,ditsy|es:flores,floral,flor|de:blumen,geblumt,floral|it:fiori,floreale,fiorato|ar:ورد,ورود,زهور,مورد,مشجر'),
  C('stripe', 'pattern', 'fr:raye,rayee,rayure,rayures,mariniere|en:stripe,striped,stripes,breton|es:rayas,rayado|de:streifen,gestreift|it:righe,rigato|ar:مقلم,خطوط'),
  C('check', 'pattern', 'fr:carreaux,vichy,tartan|en:check,checked,gingham,plaid,tartan|es:cuadros,vichy|de:karo,kariert,vichy|it:quadri,quadretti|ar:مربعات,كاروهات'),
  C('dots', 'pattern', 'fr:pois|en:dots,polka dot,spotty|es:lunares,topos|de:punkte,tupfen|it:pois|ar:منقط,نقاط'),
  C('geometric', 'pattern', 'fr:geometrique,graphique,losange|en:geometric,diamond|es:geometrico|de:geometrisch|it:geometrico|ar:هندسي'),
  C('solid', 'pattern', 'fr:uni,unie|en:plain,solid|es:liso,lisa|de:uni,einfarbig|it:tinta unita|ar:ساده'),
  C('embroidered', 'pattern', 'fr:brode,brodee,broderie|en:embroidered|es:bordado|de:bestickt|it:ricamato|ar:مطرز'),

  C('dress', 'use', 'fr:robe,robes|en:dress,dresses,frock|es:vestido,vestidos|de:kleid,kleider|it:vestito,abito|ar:فستان,فساتين'),
  C('top', 'use', 'fr:haut,blouse,chemise,chemisier,top,tee shirt|en:top,blouse,shirt,tee|es:blusa,camisa,top|de:bluse,hemd,oberteil,shirt|it:camicia,camicetta,maglia|ar:بلوزه,قميص'),
  C('skirt', 'use', 'fr:jupe|en:skirt|es:falda|de:rock|it:gonna|ar:تنوره'),
  C('trousers', 'use', 'fr:pantalon|en:trousers,pants|es:pantalon|de:hose|it:pantaloni|ar:بنطلون,سروال'),
  C('evening', 'use', 'fr:soiree,ceremonie,mariage,mariee,gala,fete,fetes|en:evening,wedding,bridal,gown,occasion,party|es:fiesta,boda,novia,ceremonia|de:abend,hochzeit,braut,festlich|it:sera,matrimonio,sposa,cerimonia|ar:سهره,زفاف,عرس,حفله'),
  C('kids', 'use', 'fr:enfant,enfants,bebe|en:kids,children,baby,child|es:nino,ninos,bebe,infantil|de:kinder,kind,baby|it:bambino,bambini,neonato|ar:اطفال,طفل'),
  C('curtains', 'use', 'fr:rideau,rideaux,voilage|en:curtain,curtains,drapes|es:cortina,cortinas,visillo|de:vorhang,vorhange,gardine,gardinen|it:tenda,tende|ar:ستاره,ستائر'),
  C('cushions', 'use', 'fr:coussin,coussins,housse|en:cushion,cushions,pillow|es:cojin,cojines|de:kissen|it:cuscino,cuscini|ar:وساده,مخده'),
  C('bags', 'use', 'fr:sac,sacs,cabas,tote bag,pochette|en:bag,bags,tote,pouch|es:bolso,bolsa|de:tasche,taschen|it:borsa,borse|ar:حقيبه,شنطه'),
  C('upholstery', 'use', 'fr:fauteuil,canape,tapisserie,siege|en:upholstery,sofa,armchair|es:tapizar,sofa,butaca|de:polster,sofa,sessel|it:tappezzeria,divano,poltrona|ar:تنجيد,كنبه'),
  C('tablecloth', 'use', 'fr:nappe,linge de table,serviette|en:tablecloth,table linen,napkin|es:mantel,servilleta|de:tischdecke,tischwasche|it:tovaglia,tovagliolo|ar:مفرش,مفرش طاوله'),
  C('beginner', 'use', 'fr:debutant,debutante,debuter,facile|en:beginner,easy,first project|es:principiante,facil|de:anfanger,einfach|it:principiante,facile|ar:مبتدئ,سهل'),
  C('coat', 'use', 'fr:manteau,veste,blouson|en:coat,jacket|es:abrigo,chaqueta|de:mantel,jacke|it:cappotto,giacca|ar:معطف,جاكيت'),

  C('flowy', 'prop', 'fr:fluide,souple,tombant,qui tombe bien|en:flowy,fluid,drapey,floaty,flowing|es:fluida,fluido,con caida|de:fliessend,fallend|it:fluido,fluida,morbido|ar:انسيابي'),
  C('light', 'prop', 'fr:leger,legere,fin,fine,leger pour l ete|en:light,lightweight,thin|es:ligero,ligera,fina|de:leicht,dunn|it:leggero,leggera|ar:خفيف'),
  C('heavy', 'prop', 'fr:epais,epaisse,lourd,lourde|en:heavy,thick,heavyweight|es:grueso,gruesa,pesado|de:schwer,dick|it:pesante,spesso|ar:ثقيل,سميك'),
  C('stretch', 'prop', 'fr:extensible,stretch,elasthanne,elastique|en:stretch,stretchy,elastic|es:elastica,elastico,elastan|de:dehnbar,elastisch,stretch|it:elasticizzato,stretch|ar:مطاطي,مرن'),
  C('soft', 'prop', 'fr:doux,douce,toucher doux|en:soft|es:suave|de:weich|it:morbido|ar:ناعم'),
  C('breathable', 'prop', 'fr:respirant,respirante|en:breathable,cool|es:transpirable,fresco|de:atmungsaktiv|it:traspirante,fresco|ar:بارد,منعش'),
  C('sheer', 'prop', 'fr:transparent,transparente,translucide|en:sheer,see through,transparent|es:transparente|de:transparent,durchsichtig|it:trasparente|ar:شفاف'),
  C('opaque', 'prop', 'fr:opaque,occultant,occultante|en:opaque,blackout|es:opaco|de:blickdicht|it:coprente,oscurante|ar:معتم'),
  C('crisp', 'prop', 'fr:structure,tenue,qui se tient|en:crisp,structured|es:estructurado,con cuerpo|de:fest,formstabil|it:strutturato|ar:متماسك'),
  // one word of each language's own name finds it too (finisher review of 10 Dec 2026: « melocotón » was read as cotton)
  C('peach', 'prop', 'fr:peau de peche,peche,peach,fibranne,fibrane|en:peach skin,peachskin,peach|es:piel de melocoton,melocoton,peach|de:pfirsichhaut,pfirsich,peach|it:pelle di pesca,pesca,peach|ar:بيتش,جلد الخوخ,الخوخ,خوخ'),
  C('popeline', 'prop', 'fr:popeline|en:poplin|es:popelin,popelina|de:popeline|it:popeline|ar:بوبلين'),
  C('sheen', 'prop', 'fr:brillant,brillante,satine,lumineux|en:shiny,sheen,glossy,lustrous|es:brillante|de:glanzend|it:lucido,lucida|ar:لامع'),
  C('elegant', 'prop', 'fr:elegant,elegante,chic,luxe,luxueux,haut de gamme|en:elegant,luxurious,premium,luxury|es:elegante,lujo|de:elegant,edel,luxus|it:elegante,lusso|ar:انيق,فاخر'),
  C('cheap', 'prop', 'fr:pas cher,petit prix,economique|en:cheap,affordable,budget|es:barato,economico|de:gunstig,billig|it:economico|ar:رخيص,اقتصادي'),
  C('natural', 'prop', 'fr:fibre naturelle,naturelle,ecologique|en:natural fibre,natural fiber,eco|es:fibra natural,ecologico|de:naturfaser|it:fibra naturale|ar:طبيعي'),
  C('warm', 'prop', 'fr:chaud,chaude|en:warm|es:calido,abrigado|de:warm|it:caldo|ar:دافئ'),
  C('summer', 'season', 'fr:ete,estival,estivale|en:summer|es:verano|de:sommer|it:estate,estivo|ar:صيف,صيفي'),
  C('winter', 'season', 'fr:hiver,hivernal|en:winter|es:invierno|de:winter|it:inverno|ar:شتاء,شتوي'),
  C('spring', 'season', 'fr:printemps|en:spring|es:primavera|de:fruhling|it:primavera|ar:ربيع'),
  C('autumn', 'season', 'fr:automne|en:autumn,fall|es:otono|de:herbst|it:autunno|ar:خريف'),
];

export const STOP: Record<Lang, string[]> = {
  fr: 'je,j,cherche,recherche,un,une,des,du,de,d,la,le,les,l,pour,avec,et,en,qui,que,mon,ma,mes,quel,quelle,tissu,tissus,a,au,aux,veux,voudrais,besoin,faire,coudre,est,sur,metre,metres,mètre,svp,merci,bonjour,puis,peux,peut,pouvez,vous,nous,ce,cette,ces,il,elle,on,pas,ne,combien,comment,ca,mais,tres'.split(','),
  en: 'i,a,an,the,for,with,and,looking,need,want,my,fabric,fabrics,something,to,make,of,in,that,is,some,please,hello,hi,metre,meter,yard'.split(','),
  es: 'busco,un,una,unos,para,con,el,la,los,las,de,del,tela,telas,quiero,necesito,hacer,coser,y,que,por,metro,metros,hola,gracias'.split(','),
  de: 'ich,suche,einen,eine,ein,fur,mit,und,der,die,das,stoff,stoffe,brauche,mochte,nahen,zum,von,meter,hallo,danke'.split(','),
  it: 'cerco,un,una,uno,per,con,il,la,lo,gli,le,di,del,della,tessuto,tessuti,vorrei,fare,cucire,e,metro,metri,ciao,grazie'.split(','),
  ar: 'ابحث,عن,قماش,اقمشه,من,في,اريد,ل,لـ,على,هل,مع,متر,مرحبا,شكرا'.split(','),
};
