// Journal article 5: the guide to the Leopard print. Its own text below; the placing, length and facts sections are
// shared by the nine guides (../guide.ts). French is the reference.
import { guide } from '../guide.ts';

export default guide({
  key: 'leopard', order: 5, date: '2026-12-03', next: ['taches-brossees', 'jupe', 'metrage'], products: ['taches-brossees', 'pois'],
  t: {
    fr: {
      title: 'Guide de l’imprimé Léopard : quoi coudre, quel coloris, quel métrage', slug: 'guide-imprime-leopard',
      desc: 'L’imprimé Léopard en {count:colours:leopard} coloris : les vêtements qui le portent bien, comment le couper sans raccord, avec quoi l’associer et combien de tissu acheter.',
      intro: `Le léopard se coud comme un uni et se porte comme un bijou : une seule pièce suffit à faire une tenue. Sur notre tissu, il existe en {count:colours:leopard} coloris, du beige classique au bleu inattendu. Il convient à une jupe froncée, à une blouse ou à une robe chemise, et c’est l’un des motifs les plus faciles à couper : il n’y a rien à raccorder.`,
      motif: `Le motif est celui que tout le monde reconnaît : des taches sombres, irrégulières, posées serré sur un fond de couleur. Aucune n’est identique à sa voisine, et c’est ce désordre qui rend l’imprimé si facile à vivre : une couture, un pli ou une pince s’y perdent.

Ce qui change d’un coloris à l’autre, c’est le fond. En beige ou en moutarde, le léopard reste proche de l’animal ; en bleu, en rose ou en terracotta, il devient un imprimé graphique, plus doux qu’on ne l’imagine. Regardez l’image du tissu de chaque coloris pour juger la taille des taches et la couleur du fond.`,
      wear: `Le léopard aime les formes simples : c’est le motif qui fait le travail.

- **La jupe froncée.** Deux panneaux, une ceinture, et le motif fait le reste. C’est l’idée de couture montrée en tête de ce guide, et un excellent premier projet.
- **La blouse ample ou la chemise.** Portée avec un jean ou un pantalon uni, elle suffit à habiller une tenue.
- **La robe chemise.** Ceinturée, à manches longues ou retroussées, elle traverse les saisons.

Évitez seulement de le multiplier : un seul vêtement léopard par tenue, et des accessoires unis. Pour une première fois, la jupe est le choix le plus sûr : loin du visage, elle se porte sans y penser.`,
      colour: `Le fond décide de tout. Le beige et le moutarde sont les plus classiques et s’accordent avec le noir, le blanc et le camel. Le terracotta réchauffe une tenue d’automne. Le rose et le bleu sont les plus inattendus : ils se portent comme une couleur, avec du denim, du gris ou du blanc. Chaque coloris est montré ci-dessous : le tissu, et l’idée de couture correspondante.`,
      tip: `Pour commencer, prenez de quoi coudre une jupe froncée : {buy:skirt} suffisent, soit {cost:skirt} de tissu, et le projet tient en un après-midi. [Notre pas-à-pas de la jupe froncée](art:jupe) le détaille. Si vous hésitez encore entre deux motifs couvrants, lisez aussi le guide des [Taches brossées](art:taches-brossees).`,
    },
    en: {
      title: 'Guide to the Leopard print: what to sew, which colourway, how much fabric', slug: 'leopard-print-guide',
      desc: 'The Leopard print in {count:colours:leopard} colourways: the garments that wear it well, how to cut it with nothing to match, what to pair it with and how much fabric to buy.',
      intro: `Leopard sews like a plain fabric and wears like a piece of jewellery: one garment is enough to make an outfit. On our fabric it comes in {count:colours:leopard} colourways, from classic beige to an unexpected blue. It suits a gathered skirt, a blouse or a shirt dress, and it is one of the easiest motifs to cut: there is nothing to match.`,
      motif: `The motif is the one everybody recognises: dark, irregular spots set close together on a coloured ground. No spot is the same as its neighbour, and that disorder is what makes the print so easy to live with: a seam, a pleat or a dart disappears into it.

What changes from one colourway to the next is the ground. In beige or mustard, the leopard stays close to the animal; in blue, pink or terracotta it becomes a graphic print, softer than you would expect. Look at the picture of the fabric for each colourway to judge the size of the spots and the colour of the ground.`,
      wear: `Leopard likes simple shapes: the motif does the work.

- **The gathered skirt.** Two panels, a waistband, and the motif does the rest. It is the sewing idea shown at the top of this guide, and an excellent first project.
- **The loose blouse or the shirt.** Worn with jeans or plain trousers, it is enough to dress an outfit.
- **The shirt dress.** Belted, with long or rolled sleeves, it goes through every season.

Just avoid multiplying it: one leopard garment per outfit, and plain accessories. For a first time, the skirt is the safest choice: far from the face, it can be worn without a second thought.`,
      colour: `The ground decides everything. Beige and mustard are the most classic and go with black, white and camel. Terracotta warms up an autumn outfit. Pink and blue are the most unexpected: wear them as you would a colour, with denim, grey or white. Each colourway is shown below: the fabric, and the matching sewing idea.`,
      tip: `To begin, buy enough for a gathered skirt: {buy:skirt} is enough, which is {cost:skirt} of fabric, and the project fits into an afternoon. [Our step-by-step gathered skirt](art:jupe) walks through it. If you are still choosing between two all-over motifs, read the guide to [Brushstrokes](art:taches-brossees) as well.`,
    },
    es: {
      title: 'Guía del estampado Leopardo: qué coser, qué color, cuánta tela', slug: 'guia-estampado-leopardo',
      desc: 'El estampado Leopardo en {count:colours:leopard} colores: las prendas que mejor lo llevan, cómo cortarlo sin casar nada, con qué combinarlo y cuánta tela comprar.',
      intro: `El leopardo se cose como un liso y se lleva como una joya: una sola prenda basta para hacer un conjunto. En nuestra tela existe en {count:colours:leopard} colores, del beige clásico al azul inesperado. Va bien en una falda fruncida, una blusa o un vestido camisero, y es uno de los motivos más fáciles de cortar: no hay nada que casar.`,
      motif: `El motivo es el que todos reconocen: manchas oscuras, irregulares, muy juntas sobre un fondo de color. Ninguna es igual a la de al lado, y ese desorden es lo que hace el estampado tan fácil de llevar: una costura, un pliegue o una pinza se pierden en él.

Lo que cambia de un color a otro es el fondo. En beige o en mostaza, el leopardo se mantiene cerca del animal; en azul, en rosa o en terracota se convierte en un estampado gráfico, más suave de lo que uno imagina. Mira la imagen de la tela de cada color para juzgar el tamaño de las manchas y el color del fondo.`,
      wear: `Al leopardo le gustan las formas sencillas: el trabajo lo hace el motivo.

- **La falda fruncida.** Dos paños, una cinturilla, y el motivo hace el resto. Es la idea de costura que abre esta guía, y un excelente primer proyecto.
- **La blusa amplia o la camisa.** Con unos vaqueros o un pantalón liso, basta para vestir un conjunto.
- **El vestido camisero.** Con cinturón, de manga larga o remangada, sirve para todas las estaciones.

Evita solo multiplicarlo: una única prenda de leopardo por conjunto, y accesorios lisos. Para una primera vez, la falda es la elección más segura: lejos de la cara, se lleva sin pensarlo.`,
      colour: `El fondo lo decide todo. El beige y el mostaza son los más clásicos y combinan con negro, blanco y camel. El terracota da calidez a un conjunto de otoño. El rosa y el azul son los más inesperados: se llevan como un color, con vaquero, gris o blanco. Cada color se muestra abajo: la tela, y su idea de costura.`,
      tip: `Para empezar, compra lo necesario para una falda fruncida: bastan {buy:skirt}, es decir, {cost:skirt} de tela, y el proyecto cabe en una tarde. [Nuestro paso a paso de la falda fruncida](art:jupe) lo explica. Si aún dudas entre dos motivos que lo cubren todo, lee también la guía de [Pinceladas](art:taches-brossees).`,
    },
    de: {
      title: 'Ratgeber zum Leopardenmuster: was nähen, welche Farbe, wie viel Stoff', slug: 'leopardenmuster-ratgeber',
      desc: 'Das Leopardenmuster in {count:colours:leopard} Farbvarianten: welche Kleidungsstücke es gut tragen, wie man es ohne Musteranpassung zuschneidet, wozu es passt und wie viel Stoff Sie brauchen.',
      intro: `Leopard näht sich wie ein Unistoff und trägt sich wie ein Schmuckstück: Ein einziges Teil genügt für ein Outfit. Auf unserem Stoff gibt es ihn in {count:colours:leopard} Farbvarianten, vom klassischen Beige bis zum unerwarteten Blau. Er eignet sich für einen Kräuselrock, eine Bluse oder ein Hemdblusenkleid und gehört zu den Mustern, die sich am leichtesten zuschneiden lassen: Es muss nichts zusammenpassen.`,
      motif: `Das Motiv erkennt jeder: dunkle, unregelmäßige Flecken, dicht gesetzt auf einem farbigen Grund. Kein Fleck gleicht seinem Nachbarn, und genau diese Unordnung macht den Druck so unkompliziert: Eine Naht, eine Falte oder ein Abnäher verschwinden darin.

Was sich von Farbe zu Farbe ändert, ist der Grund. In Beige oder Senf bleibt der Leopard nah am Tier; in Blau, Rosa oder Terrakotta wird er zu einem grafischen Druck, sanfter, als man denkt. Sehen Sie sich das Bild des Stoffes jeder Farbvariante an, um die Größe der Flecken und die Farbe des Grundes zu beurteilen.`,
      wear: `Leopard mag einfache Formen: Die Arbeit übernimmt das Muster.

- **Der Kräuselrock.** Zwei Bahnen, ein Bund, und das Muster erledigt den Rest. Das ist die Nähidee, die oben in diesem Ratgeber zu sehen ist, und ein ausgezeichnetes erstes Projekt.
- **Die weite Bluse oder das Hemd.** Zu Jeans oder einer einfarbigen Hose getragen, genügt sie für ein ganzes Outfit.
- **Das Hemdblusenkleid.** Mit Gürtel, mit langen oder hochgekrempelten Ärmeln, passt es in jede Jahreszeit.

Vermeiden Sie nur, ihn zu vervielfachen: ein einziges Leopardenteil pro Outfit und einfarbige Accessoires. Für das erste Mal ist der Rock die sicherste Wahl: Weit weg vom Gesicht trägt er sich ganz selbstverständlich.`,
      colour: `Der Grund entscheidet alles. Beige und Senf sind am klassischsten und passen zu Schwarz, Weiß und Camel. Terrakotta wärmt ein Herbst-Outfit. Rosa und Blau sind am überraschendsten: Sie werden wie eine Farbe getragen, zu Denim, Grau oder Weiß. Jede Farbvariante sehen Sie unten: den Stoff und die passende Nähidee.`,
      tip: `Kaufen Sie für den Anfang genug für einen Kräuselrock: {buy:skirt} reichen, das sind {cost:skirt} Stoff, und das Projekt ist an einem Nachmittag genäht. [Unsere Schritt-für-Schritt-Anleitung zum Kräuselrock](art:jupe) erklärt es. Wenn Sie noch zwischen zwei flächigen Mustern schwanken, lesen Sie auch den Ratgeber zu den [Pinselstrichen](art:taches-brossees).`,
    },
    it: {
      title: 'Guida alla stampa Leopardo: che cosa cucire, quale colore, quanto tessuto', slug: 'guida-stampa-leopardo',
      desc: 'La stampa Leopardo in {count:colours:leopard} varianti di colore: i capi che la portano bene, come tagliarla senza far combaciare nulla, con che cosa abbinarla e quanto tessuto comprare.',
      intro: `Il leopardo si cuce come una tinta unita e si porta come un gioiello: un solo capo basta a fare un look. Sul nostro tessuto esiste in {count:colours:leopard} varianti di colore, dal beige classico al blu inatteso. Sta bene su una gonna arricciata, una blusa o un abito chemisier, ed è uno dei motivi più facili da tagliare: non c’è nulla da far combaciare.`,
      motif: `Il motivo è quello che tutti riconoscono: macchie scure, irregolari, fitte su un fondo colorato. Nessuna è uguale alla vicina, ed è questo disordine a rendere la stampa così facile da vivere: una cucitura, una piega o una pince vi si perdono.

Ciò che cambia da un colore all’altro è il fondo. In beige o in senape, il leopardo resta vicino all’animale; in blu, in rosa o in terracotta diventa una stampa grafica, più dolce di quanto si immagini. Guarda l’immagine del tessuto di ogni variante per giudicare la grandezza delle macchie e il colore del fondo.`,
      wear: `Il leopardo ama le forme semplici: il lavoro lo fa il motivo.

- **La gonna arricciata.** Due teli, una cintura, e il motivo fa il resto. È l’idea di cucito mostrata in apertura di questa guida, e un ottimo primo progetto.
- **La blusa ampia o la camicia.** Con un paio di jeans o pantaloni in tinta unita, basta a vestire un look.
- **L’abito chemisier.** Con la cintura, a maniche lunghe o arrotolate, attraversa le stagioni.

Evita soltanto di moltiplicarlo: un solo capo leopardato per look, e accessori in tinta unita. Per la prima volta, la gonna è la scelta più sicura: lontana dal viso, si porta senza pensarci.`,
      colour: `Il fondo decide tutto. Il beige e il senape sono i più classici e si abbinano a nero, bianco e cammello. Il terracotta scalda un look d’autunno. Il rosa e il blu sono i più inattesi: si portano come un colore, con il denim, il grigio o il bianco. Ogni variante è mostrata qui sotto: il tessuto, e la sua idea di cucito.`,
      tip: `Per cominciare, compra quanto basta per una gonna arricciata: bastano {buy:skirt}, cioè {cost:skirt} di tessuto, e il progetto sta in un pomeriggio. [La nostra gonna arricciata passo dopo passo](art:jupe) lo spiega. Se sei ancora indecisa tra due motivi coprenti, leggi anche la guida alle [Pennellate](art:taches-brossees).`,
    },
    ar: {
      title: 'دليل نقشة النمر: ماذا تخيطين، أي لون تختارين، وكم يلزم من القماش', slug: 'leopard-print-guide',
      desc: 'نقشة النمر في {count:colours:leopard} ألوان: القطع التي تليق بها، طريقة قصّها دون مطابقة، ما يناسبها من ألوان، وكم تشترين من القماش.',
      intro: `نقشة النمر تُخاط كالقماش السادة وتُلبس كقطعة حلي: قطعة واحدة تكفي لتصنع إطلالة كاملة. في قماشنا تتوفر في {count:colours:leopard} ألوان، من البيج الكلاسيكي إلى الأزرق غير المتوقع. تناسب التنورة المزمومة والبلوزة وفستان القميص، وهي من أسهل النقشات قصّاً: لا شيء فيها يحتاج إلى مطابقة.`,
      motif: `النقشة يعرفها الجميع: بقع داكنة غير منتظمة، متقاربة على خلفية ملوّنة. لا بقعة تشبه جارتها، وهذه الفوضى هي ما يجعل النقشة سهلة اللبس: الخياطة والطيّة والبنسة تختفي فيها.

ما يتغير من لون إلى آخر هو الخلفية. بالبيج أو الخردلي يبقى النمر قريباً من الحيوان؛ وبالأزرق أو الوردي أو التيراكوتا يصبح نقشة هندسية الطابع، أنعم مما تتخيلين. انظري إلى صورة القماش لكل لون لتقدّري حجم البقع ولون الخلفية.`,
      wear: `نقشة النمر تحب الأشكال البسيطة: النقشة هي التي تقوم بالعمل.

- **التنورة المزمومة.** قطعتان وحزام، والنقشة تتكفل بالباقي. هي فكرة الخياطة المعروضة في أعلى هذا الدليل، ومشروع أول ممتاز.
- **البلوزة الواسعة أو القميص.** مع جينز أو بنطال سادة تكفي لتكوّن إطلالة.
- **فستان القميص.** بحزام، وبأكمام طويلة أو مرفوعة، يصلح لكل الفصول.

تجنبي فقط الإكثار منها: قطعة واحدة بنقشة النمر في الإطلالة، مع إكسسوارات سادة. وللمرة الأولى، التنورة هي الاختيار الأضمن: بعيدة عن الوجه وتُلبس دون تردد.`,
      colour: `الخلفية تحسم كل شيء. البيج والخردلي هما الأكثر كلاسيكية ويتناسقان مع الأسود والأبيض والجملي. التيراكوتا يدفّئ إطلالة الخريف. والوردي والأزرق هما الأقل توقعاً: يُلبسان كلون، مع الدنيم أو الرمادي أو الأبيض. كل لون معروض في الأسفل: القماش، وفكرة الخياطة الخاصة به.`,
      tip: `للبداية، اشتري ما يكفي لتنورة مزمومة: يكفي {buy:skirt}، أي ما ثمنه {cost:skirt} من القماش، والمشروع ينتهي في فترة بعد الظهر. [شرحنا للتنورة المزمومة خطوة بخطوة](art:jupe) يفصّل ذلك. وإن كنتِ مترددة بين نقشتين تغطيان القماش، فاقرئي أيضاً دليل [ضربات الفرشاة](art:taches-brossees).`,
    },
  },
});
