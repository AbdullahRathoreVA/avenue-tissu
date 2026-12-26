// Journal article 12: the guide to the Engraved flowers print. Its own text below; the placing, length and facts sections
// are shared by the nine guides (../guide.ts). French is the reference. What is said of the motif was read on the fabric's
// own pictures (3 Dec 2026): large open flowers and veined leaves hatched in one darker ink on a plain coloured ground.
import { guide } from '../guide.ts';

export default guide({
  key: 'fleurs-gravees', order: 12, date: '2026-12-03', next: ['ondes', 'rosiers', 'robe'], products: ['ondes', 'rosiers'],
  t: {
    fr: {
      title: 'Guide de l’imprimé Fleurs gravées : quoi coudre, quel coloris, quel métrage', slug: 'guide-imprime-fleurs-gravees',
      desc: 'L’imprimé Fleurs gravées en {count:colours:fleurs-gravees} coloris : de grandes fleurs dessinées au trait sur un fond de couleur, les robes qui leur laissent de la place, comment placer le dessin et combien de tissu acheter.',
      intro: `De grandes fleurs dessinées au trait, comme une gravure ancienne, sur un fond de couleur unie : c’est notre fleuri le plus graphique, et celui qui change le plus d’un coloris à l’autre. Sur notre tissu, il existe en {count:colours:fleurs-gravees} coloris, du sable discret au turquoise franc. Il se coud en robe chemise, en jupe ample ou en blouse à grandes pièces, et ne demande qu’une chose : choisir, avant de couper, la partie du dessin que l’on verra.`,
      motif: `Le motif n’utilise qu’une encre, plus sombre que le fond. Les fleurs, larges et ouvertes, et leurs grandes feuilles nervurées sont modelées par des hachures fines, serrées dans les ombres, espacées dans les lumières : c’est ce travail de traits qui rappelle la gravure. Entre deux fleurs, le fond reste nu.

C’est l’un des plus grands dessins de notre collection : de loin, on lit de grandes formes ; de près, le détail des hachures. D’un coloris à l’autre, le dessin est le même, mais le rapport entre le trait et le fond change tout : très contrasté sur certains fonds, presque fondu quand les deux tons sont voisins. Regardez l’image du tissu de chaque coloris, agrandie, pour juger ce contraste.`,
      wear: `Un grand dessin au trait veut de grandes pièces, peu coupées.

- **La robe chemise ceinturée.** C’est l’idée de couture montrée en tête de ce guide : un col, une patte de boutonnage, une jupe évasée sous le genou. La jupe offre au dessin sa plus belle surface.
- **La jupe midi évasée ou froncée.** Deux panneaux suffisent, et le motif s’y lit en entier.
- **La blouse ample à manches courtes.** Sans pinces, avec un devant d’une seule pièce : le dessin n’est pas interrompu.
- **La robe droite sans manches.** Deux grandes pièces, devant et dos : la forme la plus simple est celle qui montre le mieux l’imprimé.

Évitez les patrons à nombreuses découpes, les empiècements et les petits volants : ils hachent le dessin. Si votre patron a des pinces, regardez où elles tombent avant de couper, pour qu’elles ne traversent pas le cœur d’une fleur.`,
      colour: `Ici, le coloris est d’abord une couleur de fond. Le sable, au trait brun, est le plus neutre : il se porte comme un beige et s’accorde avec tout. Le gris bleuté, au trait anthracite, est le plus sobre. Le mauve, au trait prune, est doux et lumineux. Le turquoise est le plus franc des cinq : le trait sombre s’y détache nettement, et la robe se remarque. Le bordeaux pose un trait rouge-brun sur un fond beige rosé : c’est le plus chaud, celui de l’arrière-saison. Pour les boutons et la ceinture, reprenez la couleur du trait plutôt que celle du fond. Chaque coloris est montré ci-dessous : le tissu, et l’idée de couture correspondante.`,
      tip: `Pour une robe chemise en taille M, le Studio 3D conseille {buy:dress:M}, soit {cost:dress:M} de tissu, avant la marge de placement indiquée plus haut. Vous aimez le dessin au trait mais préférez un motif abstrait ? Lisez le guide des [Ondes](art:ondes). Et pour un fleuri coloré, plus classique, voyez celui des [Rosiers](art:rosiers).`,
    },
    en: {
      title: 'Guide to the Engraved flowers print: what to sew, which colourway, how much fabric', slug: 'engraved-flowers-print-guide',
      desc: 'The Engraved flowers print in {count:colours:fleurs-gravees} colourways: large flowers drawn in line on a coloured ground, the dresses that give them room, how to place the drawing and how much fabric to buy.',
      intro: `Large flowers drawn in line, like an old engraving, on a plain coloured ground: this is our most graphic floral, and the one that changes most from one colourway to the next. On our fabric it comes in {count:colours:fleurs-gravees} colourways, from a quiet sand to a clear turquoise. It sews up as a shirt dress, a full skirt or a blouse with large pieces, and asks only one thing: choose, before you cut, the part of the drawing that will be seen.`,
      motif: `The motif uses a single ink, darker than the ground. The flowers, wide and open, and their large veined leaves are modelled with fine hatching, close in the shadows and spaced out in the lights: it is this line work that recalls an engraving. Between two flowers the ground is left bare.

It is one of the largest drawings in our collection: from a distance you read large shapes; close up, the detail of the hatching. From one colourway to the next the drawing is the same, but the relation between the line and the ground changes everything: strongly contrasted on some grounds, almost blended when the two tones are close. Look at the picture of the fabric for each colourway, enlarged, to judge that contrast.`,
      wear: `A large line drawing wants large pieces with few seams.

- **The belted shirt dress.** It is the sewing idea shown at the top of this guide: a collar, a button band, a flared skirt below the knee. The skirt offers the drawing its finest surface.
- **The flared or gathered midi skirt.** Two panels are enough, and the motif can be read whole.
- **The loose short-sleeved blouse.** With no darts and a front made from a single pattern piece: the drawing is not interrupted.
- **The sleeveless shift dress.** Two large pieces, front and back: the simplest shape is the one that shows the print best.

Avoid patterns with many panels, yokes and small ruffles: they chop up the drawing. If your pattern has darts, look where they fall before you cut, so that they do not run through the heart of a flower.`,
      colour: `Here the colourway is first of all a ground colour. Sand, with a brown line, is the most neutral: it wears like a beige and goes with everything. Blue grey, with a charcoal line, is the most sober. Mauve, with a plum line, is soft and luminous. Turquoise is the boldest of the five: the dark line stands out sharply on it, and the dress gets noticed. Burgundy sets a red-brown line on a rosy beige ground: it is the warmest, the one for late in the season. For the buttons and the belt, pick up the colour of the line rather than that of the ground. Each colourway is shown below: the fabric, and the matching sewing idea.`,
      tip: `For a shirt dress in size M, the 3D Studio advises {buy:dress:M}, which is {cost:dress:M} of fabric, before the placing allowance given above. Do you like line drawing but prefer an abstract motif? Read the guide to the [Waves](art:ondes). And for a coloured, more classic floral, see the one on [Rose bushes](art:rosiers).`,
    },
    es: {
      title: 'Guía del estampado Flores grabadas: qué coser, qué color, cuánta tela', slug: 'guia-estampado-flores-grabadas',
      desc: 'El estampado Flores grabadas en {count:colours:fleurs-gravees} colores: grandes flores dibujadas a línea sobre un fondo de color, los vestidos que les dejan espacio, cómo colocar el dibujo y cuánta tela comprar.',
      intro: `Grandes flores dibujadas a línea, como un grabado antiguo, sobre un fondo de color liso: es nuestro estampado de flores más gráfico, y el que más cambia de un color a otro. En nuestra tela existe en {count:colours:fleurs-gravees} colores, del arena discreto al turquesa franco. Se cose como vestido camisero, falda amplia o blusa de piezas grandes, y solo pide una cosa: elegir, antes de cortar, la parte del dibujo que se va a ver.`,
      motif: `El motivo utiliza una sola tinta, más oscura que el fondo. Las flores, anchas y abiertas, y sus grandes hojas con nervios están modeladas con un rayado fino, apretado en las sombras y espaciado en las luces: es este trabajo de líneas el que recuerda al grabado. Entre dos flores, el fondo queda desnudo.

Es uno de los dibujos más grandes de nuestra colección: de lejos se leen grandes formas; de cerca, el detalle del rayado. De un color a otro el dibujo es el mismo, pero la relación entre la línea y el fondo lo cambia todo: muy contrastado sobre algunos fondos, casi fundido cuando los dos tonos son vecinos. Mira la imagen de la tela de cada color, ampliada, para juzgar ese contraste.`,
      wear: `Un gran dibujo de líneas quiere piezas grandes y poco cortadas.

- **El vestido camisero con cinturón.** Es la idea de costura que se muestra al principio de esta guía: un cuello, una tapeta de botones y una falda evasé por debajo de la rodilla. La falda ofrece al dibujo su mejor superficie.
- **La falda midi evasé o fruncida.** Bastan dos paños, y el motivo se lee entero.
- **La blusa amplia de manga corta.** Sin pinzas, con un delantero de una sola pieza: el dibujo no se interrumpe.
- **El vestido recto sin mangas.** Dos piezas grandes, delantero y espalda: la forma más sencilla es la que mejor muestra el estampado.

Evita los patrones con muchos cortes, los canesús y los volantes pequeños: trocean el dibujo. Si tu patrón tiene pinzas, mira dónde caen antes de cortar, para que no atraviesen el corazón de una flor.`,
      colour: `Aquí el color es, ante todo, un color de fondo. El arena, con la línea marrón, es el más neutro: se lleva como un beige y combina con todo. El gris azulado, con la línea antracita, es el más sobrio. El malva, con la línea ciruela, es suave y luminoso. El turquesa es el más franco de los cinco: la línea oscura destaca con nitidez y el vestido se hace notar. El burdeos pone una línea marrón rojiza sobre un fondo beige rosado: es el más cálido, el de finales de temporada. Para los botones y el cinturón, retoma el color de la línea antes que el del fondo. Cada color se muestra más abajo: la tela y su idea de costura.`,
      tip: `Para un vestido camisero en talla M, el Estudio 3D aconseja {buy:dress:M}, es decir, {cost:dress:M} de tela, antes del margen de colocación indicado más arriba. ¿Te gusta el dibujo de líneas pero prefieres un motivo abstracto? Lee la guía de las [Ondas](art:ondes). Y para un estampado de flores con color, más clásico, mira la de los [Rosales](art:rosiers).`,
    },
    de: {
      title: 'Ratgeber zum Muster Gravierte Blüten: was nähen, welche Farbe, wie viel Stoff', slug: 'gravierte-blueten-ratgeber',
      desc: 'Das Muster Gravierte Blüten in {count:colours:fleurs-gravees} Farbvarianten: große, in Linien gezeichnete Blüten auf farbigem Grund, welche Kleider ihnen Platz lassen, wie man die Zeichnung platziert und wie viel Stoff Sie brauchen.',
      intro: `Große Blüten, in Linien gezeichnet wie ein alter Kupferstich, auf einem einfarbigen Grund: Das ist unser grafischster Blumendruck und derjenige, der sich von einer Farbvariante zur nächsten am stärksten verändert. Auf unserem Stoff gibt es das Muster in {count:colours:fleurs-gravees} Farbvarianten, vom zurückhaltenden Sand bis zum klaren Türkis. Es lässt sich als Hemdblusenkleid, als weiter Rock oder als Bluse mit großen Teilen nähen und verlangt nur eines: vor dem Zuschneiden den Teil der Zeichnung auszuwählen, den man sehen wird.`,
      motif: `Das Muster verwendet nur eine Farbe, die dunkler ist als der Grund. Die breiten, offenen Blüten und ihre großen, geäderten Blätter sind durch feine Schraffuren geformt, eng in den Schatten und weit in den Lichtern: Diese Arbeit mit Linien erinnert an einen Kupferstich. Zwischen zwei Blüten bleibt der Grund frei.

Es ist eine der größten Zeichnungen unserer Kollektion: Von weitem liest man große Formen, aus der Nähe die Einzelheiten der Schraffur. Von einer Farbvariante zur nächsten ist die Zeichnung dieselbe, aber das Verhältnis zwischen Linie und Grund verändert alles: sehr kontrastreich auf manchen Gründen, fast verschmolzen, wenn die beiden Töne nah beieinanderliegen. Sehen Sie sich das Bild des Stoffes für jede Farbvariante vergrößert an, um diesen Kontrast zu beurteilen.`,
      wear: `Eine große Linienzeichnung will große Teile mit wenigen Nähten.

- **Das Hemdblusenkleid mit Gürtel.** Das ist die Nähidee, die oben in diesem Ratgeber zu sehen ist: ein Kragen, eine Knopfleiste und ein ausgestellter Rock bis unter das Knie. Der Rock bietet der Zeichnung ihre schönste Fläche.
- **Der ausgestellte oder gekräuselte Midirock.** Zwei Bahnen genügen, und das Muster ist als Ganzes zu lesen.
- **Die weite kurzärmelige Bluse.** Ohne Abnäher und mit einem Vorderteil aus einem Stück: Die Zeichnung wird nicht unterbrochen.
- **Das gerade ärmellose Kleid.** Zwei große Teile, vorn und hinten: Die einfachste Form ist die, die das Muster am deutlichsten zeigt.

Meiden Sie Schnitte mit vielen Teilungsnähten, Passen und kleinen Volants: Sie zerhacken die Zeichnung. Wenn Ihr Schnittmuster Abnäher hat, sehen Sie vor dem Zuschneiden nach, wohin sie fallen, damit sie nicht mitten durch eine Blüte laufen.`,
      colour: `Hier ist die Farbvariante zuerst eine Grundfarbe. Sand mit brauner Linie ist am neutralsten: Man trägt es wie ein Beige, und es passt zu allem. Blaugrau mit anthrazitfarbener Linie ist am nüchternsten. Mauve mit pflaumenfarbener Linie ist weich und leuchtend. Türkis ist die kräftigste der fünf Varianten: Die dunkle Linie hebt sich darauf deutlich ab, und das Kleid fällt auf. Bordeauxrot setzt eine rotbraune Linie auf einen rosigen beigen Grund: Es ist die wärmste Variante, die für die späte Saison. Für die Knöpfe und den Gürtel greifen Sie besser die Farbe der Linie auf als die des Grundes. Jede Farbvariante sehen Sie unten: den Stoff und die passende Nähidee.`,
      tip: `Für ein Hemdblusenkleid in Größe M empfiehlt das 3D-Studio {buy:dress:M}, das sind {cost:dress:M} Stoff, vor der oben genannten Zugabe für das Platzieren. Mögen Sie die Linienzeichnung, wünschen sich aber ein abstraktes Muster? Lesen Sie den Ratgeber zu den [Wellen](art:ondes). Und für einen farbigen, klassischeren Blumendruck sehen Sie sich den zu den [Rosenranken](art:rosiers) an.`,
    },
    it: {
      title: 'Guida alla stampa Fiori incisi: che cosa cucire, quale colore, quanto tessuto', slug: 'guida-stampa-fiori-incisi',
      desc: 'La stampa Fiori incisi in {count:colours:fleurs-gravees} varianti di colore: grandi fiori disegnati al tratto su un fondo colorato, gli abiti che lasciano loro spazio, come posizionare il disegno e quanto tessuto comprare.',
      intro: `Grandi fiori disegnati al tratto, come un’incisione antica, su un fondo in tinta unita: è la nostra stampa a fiori più grafica, e quella che cambia di più da una variante all’altra. Sul nostro tessuto esiste in {count:colours:fleurs-gravees} varianti di colore, dal sabbia discreto al turchese deciso. Si cuce come abito chemisier, gonna ampia o blusa a grandi pezzi, e chiede una cosa sola: scegliere, prima di tagliare, la parte del disegno che si vedrà.`,
      motif: `Il motivo usa un solo inchiostro, più scuro del fondo. I fiori, larghi e aperti, e le loro grandi foglie con le nervature sono modellati da un tratteggio fine, fitto nelle ombre e rado nelle luci: è questo lavoro di linee a ricordare l’incisione. Tra un fiore e l’altro il fondo resta nudo.

È uno dei disegni più grandi della nostra collezione: da lontano si leggono grandi forme; da vicino, il dettaglio del tratteggio. Da una variante all’altra il disegno è lo stesso, ma il rapporto tra il tratto e il fondo cambia tutto: molto contrastato su alcuni fondi, quasi fuso quando i due toni sono vicini. Guarda l’immagine del tessuto di ogni variante, ingrandita, per giudicare questo contrasto.`,
      wear: `Un grande disegno al tratto vuole pezzi grandi, poco tagliati.

- **L’abito chemisier con cintura.** È l’idea di cucito mostrata in apertura di questa guida: un colletto, un’abbottonatura, una gonna svasata sotto il ginocchio. La gonna offre al disegno la sua superficie più bella.
- **La gonna midi svasata o arricciata.** Bastano due teli, e il motivo si legge per intero.
- **La blusa ampia a maniche corte.** Senza pinces, con un davanti in un solo pezzo: il disegno non viene interrotto.
- **L’abito dritto senza maniche.** Due pezzi grandi, davanti e dietro: la forma più semplice è quella che mostra meglio la stampa.

Evita i cartamodelli con molti tagli, gli sproni e i piccoli volant: spezzano il disegno. Se il tuo cartamodello ha delle pinces, guarda dove cadono prima di tagliare, perché non attraversino il cuore di un fiore.`,
      colour: `Qui la variante è prima di tutto un colore di fondo. Il sabbia, con il tratto marrone, è il più neutro: si porta come un beige e sta con tutto. Il grigio azzurro, con il tratto antracite, è il più sobrio. Il malva, con il tratto prugna, è dolce e luminoso. Il turchese è il più deciso dei cinque: il tratto scuro vi risalta con nettezza, e l’abito si fa notare. Il bordeaux posa un tratto rosso-bruno su un fondo beige rosato: è il più caldo, quello di fine stagione. Per i bottoni e la cintura, riprendi il colore del tratto piuttosto che quello del fondo. Ogni variante è mostrata qui sotto: il tessuto, e la sua idea di cucito.`,
      tip: `Per un abito chemisier in taglia M, lo Studio 3D consiglia {buy:dress:M}, cioè {cost:dress:M} di tessuto, prima del margine di posizionamento indicato più sopra. Ti piace il disegno al tratto ma preferisci un motivo astratto? Leggi la guida alle [Onde](art:ondes). E per una stampa a fiori colorata, più classica, guarda quella dei [Roseti](art:rosiers).`,
    },
    ar: {
      title: 'دليل نقشة الزهور المحفورة: ماذا تخيطين، أي لون تختارين، وكم يلزم من القماش', slug: 'engraved-flowers-print-guide',
      desc: 'نقشة الزهور المحفورة في {count:colours:fleurs-gravees} ألوان: أزهار كبيرة مرسومة بالخطوط على خلفية ملونة، الفساتين التي تترك لها مكاناً، كيف يوزَّع الرسم، وكم تشترين من القماش.',
      intro: `أزهار كبيرة مرسومة بالخطوط، كلوحة محفورة قديمة، على خلفية بلون واحد: هذه أوضح نقشاتنا المزهرة خطوطاً، وأكثرها تغيراً من لون إلى آخر. في قماشنا تتوفر في {count:colours:fleurs-gravees} ألوان، من الرملي الهادئ إلى الفيروزي الصريح. تُخاط فستاناً قميصاً أو تنورة واسعة أو بلوزة بقطع كبيرة، ولا تطلب إلا شيئاً واحداً: أن تختاري قبل القص الجزء الذي سيُرى من الرسم.`,
      motif: `النقشة تستعمل حبراً واحداً أغمق من الخلفية. الأزهار العريضة المتفتحة وأوراقها الكبيرة ذات العروق مشكّلة بخطوط تظليل رفيعة، متقاربة في الظلال ومتباعدة في الأضواء: وهذا العمل بالخطوط هو ما يذكّر بالحفر. وبين زهرة وأخرى تبقى الخلفية خالية.

إنه من أكبر الرسوم في مجموعتنا: من بعيد تُقرأ أشكال كبيرة، ومن قريب تفاصيل التظليل. ومن لون إلى آخر يبقى الرسم نفسه، لكن العلاقة بين الخط والخلفية تغيّر كل شيء: تباين قوي على بعض الخلفيات، وشبه ذوبان حين تتقارب الدرجتان. انظري إلى صورة القماش لكل لون، مكبّرة، لتقدّري هذا التباين.`,
      wear: `الرسم الكبير بالخطوط يريد قطعاً كبيرة قليلة القصّات.

- **الفستان القميص بحزام.** هو فكرة الخياطة المعروضة في أعلى هذا الدليل: ياقة، ومردّ أزرار، وتنورة متسعة تحت الركبة. التنورة تمنح الرسم أجمل مساحة له.
- **التنورة الميدي المتسعة أو المزمومة.** تكفي قطعتان، ويُقرأ الرسم كاملاً.
- **البلوزة الواسعة بأكمام قصيرة.** بلا بنسات وبصدر من قطعة واحدة: فلا ينقطع الرسم.
- **الفستان المستقيم بلا أكمام.** قطعتان كبيرتان، أمام وخلف: أبسط الأشكال هو أكثرها إظهاراً للنقشة.

تجنبي الباترونات الكثيرة القصّات والسفرات والكشاكش الصغيرة: فهي تقطّع الرسم. وإن كان في الباترون بنسات، فانظري أين تقع قبل القص، حتى لا تمرّ في قلب زهرة.`,
      colour: `اللون هنا هو أولاً لون الخلفية. الرملي بخطه البني هو الأكثر حياداً: يُلبس كالبيج ويتماشى مع كل شيء. الرمادي المزرق بخطه الفحمي هو الأكثر رصانة. الموف بخطه البرقوقي ناعم ومضيء. الفيروزي هو الأجرأ بين الخمسة: يبرز الخط الداكن عليه بوضوح، ويلفت الفستان النظر. العنابي يضع خطاً بنياً مائلاً إلى الأحمر على خلفية بيج وردية: هو الأدفأ، لون أواخر الموسم. وللأزرار والحزام، خذي لون الخط لا لون الخلفية. كل لون معروض في الأسفل: القماش، وفكرة الخياطة الخاصة به.`,
      tip: `لفستان قميص بمقاس M ينصح الاستوديو ثلاثي الأبعاد بـ {buy:dress:M}، أي ما ثمنه {cost:dress:M} من القماش، قبل هامش التوزيع المذكور في الأعلى. تحبين الرسم بالخطوط لكنك تفضلين نقشة تجريدية؟ اقرئي دليل [الأمواج](art:ondes). ولنقشة مزهرة ملونة أكثر كلاسيكية، انظري دليل [شجيرات الورد](art:rosiers).`,
    },
  },
});
