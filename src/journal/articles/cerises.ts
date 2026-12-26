// Journal article 10: the guide to the Cherries print. Its own text below; the placing, length and facts sections are
// shared by the nine guides (../guide.ts). French is the reference. What is said of the motif was read on the fabric's
// own pictures (3 Dec 2026): single and twin cherries on curved golden-olive stalks, well apart, on a pale ground.
import { guide } from '../guide.ts';

export default guide({
  key: 'cerises', order: 10, date: '2026-12-03', next: ['fraises', 'pois', 'metrage'], products: ['fraises', 'roses'],
  t: {
    fr: {
      title: 'Guide de l’imprimé Cerises : quoi coudre, quel coloris, quel métrage', slug: 'guide-imprime-cerises',
      desc: 'L’imprimé Cerises en {count:colours:cerises} coloris : des cerises légères sur fond clair, les robes et blouses qui le portent bien, comment le couper sans raccord et combien de tissu acheter.',
      intro: `Des cerises posées çà et là sur un fond clair, seules ou par deux, avec leur queue : c’est un imprimé léger, plus aéré qu’un fleuri, qui donne tout de suite un air de vacances à une robe simple. Sur notre tissu, il existe en {count:colours:cerises} coloris, du rouge cerise aux versions bleue, violette, verte ou framboise. Il se coud en robe sans manches, en blouse ou en jupe, et pardonne presque tout à la coupe : les fruits sont petits, espacés et tournés dans tous les sens.`,
      motif: `Le dessin tient en trois traits : un fruit rond avec un petit éclat de lumière, une queue fine et courbe, parfois une seconde cerise attachée à la même queue. Les cerises simples et les cerises jumelles alternent sans ordre apparent, et beaucoup de fond les sépare : c’est l’un de nos imprimés les plus aérés.

La queue donne à chaque fruit une direction, mais ces directions changent d’une cerise à l’autre : aucune ligne, aucune rangée ne se dessine. D’un coloris à l’autre, seule la couleur du fruit change ; la queue reste dans un ton doré, proche de l’olive, qui réchauffe l’ensemble. Regardez l’image du tissu de chaque coloris, agrandie, pour juger l’espace entre les fruits : c’est lui qui fait la légèreté du motif.`,
      wear: `Un motif aussi aéré demande des surfaces calmes pour se lire.

- **La robe sans manches à taille nouée.** C’est l’idée de couture montrée en tête de ce guide : un corsage simple, une jupe évasée sous le genou, un lien noué à la taille. Les cerises tombent librement d’un bout à l’autre.
- **La blouse à manches courtes.** Un col rond, quelques boutons : une pièce qui se porte avec un jean ou une jupe unie.
- **La jupe évasée ou froncée.** L’ampleur fait bouger les fruits ; c’est aussi le projet le plus rapide.
- **La robe chemise.** Plus habillée ; il suffit de regarder où tombent les cerises le long de la patte de boutonnage.

Comme le fond est clair et très présent, vérifiez l’opacité avant de choisir le modèle : tenez le tissu devant une fenêtre et prévoyez, si besoin, une doublure ou un fond de robe.`,
      colour: `Le rouge est le classique : on pense tout de suite à l’été, et une paire de chaussures blanches suffit. Le framboise en est la version plus douce, un rose soutenu, moins vif. Le bleu est le plus frais et se marie sans effort avec le denim. Le violet est le plus inattendu, très juste avec du gris ou du lilas. Le vert, profond, est le plus calme des cinq : il se porte toute l’année avec un gilet marine ou écru. Pour les boutons et le lien de taille, reprenez la couleur du fruit plutôt que celle de la queue. Chaque coloris est montré ci-dessous : le tissu, et l’idée de couture correspondante.`,
      tip: `Pour une robe sans manches en taille M, partez de {buy:dress-sl:M}, soit {cost:dress-sl:M} de tissu ; une jupe froncée au genou demande {buy:skirt}. Vous préférez un fruit plus serré, plus coloré ? Lisez le guide des [Fraises](art:fraises). Et pour un motif tout aussi simple à couper mais plus graphique, voyez celui des [Pois](art:pois).`,
    },
    en: {
      title: 'Guide to the Cherries print: what to sew, which colourway, how much fabric', slug: 'cherries-print-guide',
      desc: 'The Cherries print in {count:colours:cerises} colourways: light cherries on a pale ground, the dresses and blouses that wear it well, how to cut it with no matching and how much fabric to buy.',
      intro: `Cherries dropped here and there on a light ground, alone or in pairs, with their stalks: this is a light print, more open than a floral, that gives a simple dress a holiday air at once. On our fabric it comes in {count:colours:cerises} colourways, from cherry red to blue, purple, green and raspberry versions. It sews up as a sleeveless dress, a blouse or a skirt, and forgives almost anything at the cutting table: the fruits are small, spaced out and turned in every direction.`,
      motif: `The drawing comes down to three strokes: a round fruit with a small glint of light, a fine curved stalk, sometimes a second cherry joined to the same stalk. Single cherries and twin cherries alternate in no visible order, and a lot of ground separates them: it is one of our most open prints.

The stalk gives each fruit a direction, but those directions change from one cherry to the next: no line and no row appears. From one colourway to another only the colour of the fruit changes; the stalk stays in a golden tone, close to olive, that warms the whole. Look at the picture of the fabric for each colourway, enlarged, to judge the space between the fruits: that space is what makes the motif so light.`,
      wear: `Such an open motif needs calm surfaces to be read.

- **The sleeveless dress with a tied waist.** It is the sewing idea shown at the top of this guide: a simple bodice, a flared skirt below the knee, a tie knotted at the waist. The cherries fall freely from one end to the other.
- **The short-sleeved blouse.** A round collar, a few buttons: a piece to wear with jeans or a plain skirt.
- **The flared or gathered skirt.** The fullness makes the fruits move; it is also the quickest project.
- **The shirt dress.** Dressier; you only need to look where the cherries fall along the button band.

As the ground is light and very present, check the opacity before you choose the style: hold the fabric up to a window and plan a lining or a slip if needed.`,
      colour: `Red is the classic: you think of summer at once, and a pair of white shoes is enough. Raspberry is its softer version, a deep pink that is less bright. Blue is the freshest and goes with denim with no effort. Purple is the most unexpected, just right with grey or lilac. Green, a deep one, is the calmest of the five: it can be worn all year with a navy or ecru cardigan. For the buttons and the waist tie, pick up the colour of the fruit rather than that of the stalk. Each colourway is shown below: the fabric, and the matching sewing idea.`,
      tip: `For a sleeveless dress in size M, start from {buy:dress-sl:M}, which is {cost:dress-sl:M} of fabric; a gathered knee-length skirt takes {buy:skirt}. Would you rather have a closer, more colourful fruit? Read the guide to the [Strawberries](art:fraises). And for a motif that is just as simple to cut but more graphic, see the one on [Polka dots](art:pois).`,
    },
    es: {
      title: 'Guía del estampado Cerezas: qué coser, qué color, cuánta tela', slug: 'guia-estampado-cerezas',
      desc: 'El estampado Cerezas en {count:colours:cerises} colores: cerezas ligeras sobre fondo claro, los vestidos y blusas que mejor lo llevan, cómo cortarlo sin casar y cuánta tela comprar.',
      intro: `Cerezas colocadas aquí y allá sobre un fondo claro, solas o de dos en dos, con su rabito: es un estampado ligero, más despejado que uno de flores, que da enseguida un aire de vacaciones a un vestido sencillo. En nuestra tela existe en {count:colours:cerises} colores, del rojo cereza a las versiones azul, morada, verde o frambuesa. Se cose como vestido sin mangas, blusa o falda, y lo perdona casi todo al cortar: los frutos son pequeños, están separados y miran en todas las direcciones.`,
      motif: `El dibujo se resume en tres trazos: un fruto redondo con un pequeño brillo de luz, un rabito fino y curvo y, a veces, una segunda cereza unida al mismo rabito. Las cerezas sueltas y las cerezas gemelas se alternan sin orden aparente, y las separa mucho fondo: es uno de nuestros estampados más despejados.

El rabito da a cada fruto una dirección, pero esas direcciones cambian de una cereza a otra: no se dibuja ninguna línea ni ninguna fila. De un color a otro solo cambia el color del fruto; el rabito se mantiene en un tono dorado, cercano al oliva, que da calidez al conjunto. Mira la imagen de la tela de cada color, ampliada, para juzgar el espacio entre los frutos: es él quien da ligereza al motivo.`,
      wear: `Un motivo tan despejado pide superficies tranquilas para leerse.

- **El vestido sin mangas con lazada en la cintura.** Es la idea de costura que se muestra al principio de esta guía: un cuerpo sencillo, una falda evasé por debajo de la rodilla y una cinta anudada en la cintura. Las cerezas caen libremente de un extremo a otro.
- **La blusa de manga corta.** Un cuello redondo, unos pocos botones: una prenda para llevar con vaqueros o con una falda lisa.
- **La falda evasé o fruncida.** El vuelo hace que los frutos se muevan; es también el proyecto más rápido.
- **El vestido camisero.** Más vestido; basta con mirar dónde caen las cerezas a lo largo de la tapeta de botones.

Como el fondo es claro y muy presente, comprueba la opacidad antes de elegir el modelo: pon la tela delante de una ventana y prevé, si hace falta, un forro o una combinación.`,
      colour: `El rojo es el clásico: se piensa enseguida en el verano, y basta un par de zapatos blancos. El frambuesa es su versión más suave, un rosa intenso, menos vivo. El azul es el más fresco y combina sin esfuerzo con el vaquero. El morado es el más inesperado, perfecto con gris o con lila. El verde, profundo, es el más tranquilo de los cinco: se lleva todo el año con una chaqueta de punto marino o cruda. Para los botones y la cinta de la cintura, retoma el color del fruto antes que el del rabito. Cada color se muestra más abajo: la tela y su idea de costura.`,
      tip: `Para un vestido sin mangas en talla M, parte de {buy:dress-sl:M}, es decir, {cost:dress-sl:M} de tela; una falda fruncida a la rodilla pide {buy:skirt}. ¿Prefieres un fruto más junto y con más color? Lee la guía de las [Fresas](art:fraises). Y para un motivo igual de fácil de cortar pero más gráfico, mira la de los [Lunares](art:pois).`,
    },
    de: {
      title: 'Ratgeber zum Kirschenmuster: was nähen, welche Farbe, wie viel Stoff', slug: 'kirschenmuster-ratgeber',
      desc: 'Das Kirschenmuster in {count:colours:cerises} Farbvarianten: leichte Kirschen auf hellem Grund, welche Kleider und Blusen es gut tragen, wie man es ohne Musteranpassung zuschneidet und wie viel Stoff Sie brauchen.',
      intro: `Kirschen, hier und da auf einen hellen Grund gesetzt, einzeln oder zu zweit, mit ihrem Stiel: Das ist ein leichtes Muster, luftiger als ein Blumendruck, das einem schlichten Kleid sofort etwas von Ferien gibt. Auf unserem Stoff gibt es das Muster in {count:colours:cerises} Farbvarianten, vom Kirschrot bis zu Varianten in Blau, Violett, Grün oder Himbeere. Es lässt sich als ärmelloses Kleid, als Bluse oder als Rock nähen und verzeiht beim Zuschneiden fast alles: Die Früchte sind klein, stehen weit auseinander und zeigen in alle Richtungen.`,
      motif: `Die Zeichnung besteht aus drei Strichen: einer runden Frucht mit einem kleinen Lichtreflex, einem feinen, gebogenen Stiel und manchmal einer zweiten Kirsche am selben Stiel. Einzelne Kirschen und Zwillingskirschen wechseln sich ohne erkennbare Ordnung ab, und viel Grund trennt sie voneinander: Es ist eines unserer luftigsten Muster.

Der Stiel gibt jeder Frucht eine Richtung, aber diese Richtungen wechseln von einer Kirsche zur nächsten: Es entsteht keine Linie und keine Reihe. Von einer Farbvariante zur anderen ändert sich nur die Farbe der Frucht; der Stiel bleibt in einem goldenen Ton nahe am Oliv, der das Ganze wärmt. Sehen Sie sich das Bild des Stoffes für jede Farbvariante vergrößert an, um den Abstand zwischen den Früchten zu beurteilen: Er ist es, der das Muster so leicht macht.`,
      wear: `Ein so luftiges Muster braucht ruhige Flächen, um gelesen zu werden.

- **Das ärmellose Kleid mit gebundener Taille.** Das ist die Nähidee, die oben in diesem Ratgeber zu sehen ist: ein schlichtes Oberteil, ein ausgestellter Rock bis unter das Knie und ein Band, das in der Taille geknotet wird. Die Kirschen fallen frei von einem Ende zum anderen.
- **Die kurzärmelige Bluse.** Ein runder Kragen, ein paar Knöpfe: ein Teil, das man zu Jeans oder zu einem einfarbigen Rock trägt.
- **Der ausgestellte oder gekräuselte Rock.** Die Weite bringt die Früchte in Bewegung; es ist auch das schnellste Projekt.
- **Das Hemdblusenkleid.** Etwas eleganter; es genügt, darauf zu achten, wohin die Kirschen entlang der Knopfleiste fallen.

Da der Grund hell und sehr präsent ist, prüfen Sie die Blickdichte, bevor Sie das Modell wählen: Halten Sie den Stoff vor ein Fenster und planen Sie bei Bedarf ein Futter oder ein Unterkleid ein.`,
      colour: `Rot ist der Klassiker: Man denkt sofort an den Sommer, und ein Paar weiße Schuhe genügt. Himbeere ist die sanftere Variante davon, ein kräftiges Rosa, das weniger leuchtet. Blau ist am frischesten und passt mühelos zu Denim. Violett ist am überraschendsten und genau richtig zu Grau oder Flieder. Das tiefe Grün ist die ruhigste der fünf Varianten: Man trägt es das ganze Jahr mit einer Strickjacke in Marine oder Ecru. Für die Knöpfe und das Taillenband greifen Sie besser die Farbe der Frucht auf als die des Stiels. Jede Farbvariante sehen Sie unten: den Stoff und die passende Nähidee.`,
      tip: `Für ein ärmelloses Kleid in Größe M gehen Sie von {buy:dress-sl:M} aus, das sind {cost:dress-sl:M} Stoff; ein knielanger Kräuselrock braucht {buy:skirt}. Mögen Sie die Frucht lieber dichter und farbiger? Lesen Sie den Ratgeber zu den [Erdbeeren](art:fraises). Und für ein Muster, das sich ebenso einfach zuschneiden lässt, aber grafischer wirkt, sehen Sie sich den zu den [Punkten](art:pois) an.`,
    },
    it: {
      title: 'Guida alla stampa Ciliegie: che cosa cucire, quale colore, quanto tessuto', slug: 'guida-stampa-ciliegie',
      desc: 'La stampa Ciliegie in {count:colours:cerises} varianti di colore: ciliegie leggere su fondo chiaro, gli abiti e le bluse che la portano bene, come tagliarla senza far combaciare nulla e quanto tessuto comprare.',
      intro: `Ciliegie posate qua e là su un fondo chiaro, sole o a coppie, con il loro picciolo: è una stampa leggera, più ariosa di una fantasia a fiori, che dà subito un’aria di vacanza a un abito semplice. Sul nostro tessuto esiste in {count:colours:cerises} varianti di colore, dal rosso ciliegia alle versioni blu, viola, verde o lampone. Si cuce come abito senza maniche, blusa o gonna, e perdona quasi tutto al taglio: i frutti sono piccoli, distanziati e girati in ogni direzione.`,
      motif: `Il disegno sta in tre tratti: un frutto tondo con un piccolo riflesso di luce, un picciolo sottile e curvo, a volte una seconda ciliegia attaccata allo stesso picciolo. Le ciliegie singole e le ciliegie gemelle si alternano senza un ordine apparente, e molto fondo le separa: è una delle nostre stampe più ariose.

Il picciolo dà a ogni frutto una direzione, ma queste direzioni cambiano da una ciliegia all’altra: non si disegna nessuna linea, nessuna fila. Da una variante all’altra cambia solo il colore del frutto; il picciolo resta in un tono dorato, vicino all’oliva, che scalda l’insieme. Guarda l’immagine del tessuto di ogni variante, ingrandita, per giudicare lo spazio tra i frutti: è lui a dare leggerezza al motivo.`,
      wear: `Un motivo così arioso chiede superfici tranquille per farsi leggere.

- **L’abito senza maniche annodato in vita.** È l’idea di cucito mostrata in apertura di questa guida: un corpino semplice, una gonna svasata sotto il ginocchio, una fascia annodata in vita. Le ciliegie cadono libere da un capo all’altro.
- **La blusa a maniche corte.** Un colletto tondo, qualche bottone: un capo da portare con i jeans o con una gonna in tinta unita.
- **La gonna svasata o arricciata.** L’ampiezza fa muovere i frutti; è anche il progetto più veloce.
- **L’abito chemisier.** Più elegante; basta guardare dove cadono le ciliegie lungo l’abbottonatura.

Poiché il fondo è chiaro e molto presente, controlla la coprenza prima di scegliere il modello: tieni il tessuto davanti a una finestra e, se serve, prevedi una fodera o una sottoveste.`,
      colour: `Il rosso è il classico: si pensa subito all’estate, e basta un paio di scarpe bianche. Il lampone ne è la versione più dolce, un rosa intenso, meno acceso. Il blu è il più fresco e si abbina senza sforzo al denim. Il viola è il più inatteso, perfetto con il grigio o il lilla. Il verde, profondo, è il più calmo dei cinque: si porta tutto l’anno con un cardigan blu navy o écru. Per i bottoni e la fascia in vita, riprendi il colore del frutto piuttosto che quello del picciolo. Ogni variante è mostrata qui sotto: il tessuto, e la sua idea di cucito.`,
      tip: `Per un abito senza maniche in taglia M, parti da {buy:dress-sl:M}, cioè {cost:dress-sl:M} di tessuto; una gonna arricciata al ginocchio richiede {buy:skirt}. Preferisci un frutto più fitto, più colorato? Leggi la guida alle [Fragole](art:fraises). E per un motivo altrettanto semplice da tagliare ma più grafico, guarda quella dei [Pois](art:pois).`,
    },
    ar: {
      title: 'دليل نقشة الكرز: ماذا تخيطين، أي لون تختارين، وكم يلزم من القماش', slug: 'cherries-print-guide',
      desc: 'نقشة الكرز في {count:colours:cerises} ألوان: حبات كرز خفيفة على خلفية فاتحة، الفساتين والبلوزات التي تليق بها، كيف تُقص من غير مطابقة، وكم تشترين من القماش.',
      intro: `حبات كرز موزعة هنا وهناك على خلفية فاتحة، مفردة أو مزدوجة، مع سيقانها: هذه نقشة خفيفة، أكثر تباعداً من النقشات المزهرة، تمنح الفستان البسيط جوّ العطلة فوراً. في قماشنا تتوفر في {count:colours:cerises} ألوان، من الأحمر الكرزي إلى نسخ بالأزرق والبنفسجي والأخضر ولون التوت. تُخاط فستاناً بلا أكمام أو بلوزة أو تنورة، وتغفر كل شيء تقريباً عند القص: فالثمار صغيرة ومتباعدة ومتجهة إلى كل الجهات.`,
      motif: `الرسم يتلخص في ثلاثة خطوط: ثمرة مستديرة عليها لمعة ضوء صغيرة، ساق رفيعة منحنية، وأحياناً حبة كرز ثانية معلقة بالساق نفسها. حبات الكرز المفردة والحبات التوأم تتناوب من غير ترتيب ظاهر، وتفصل بينها مساحة واسعة من الخلفية: إنها من أكثر نقشاتنا تباعداً.

الساق تعطي كل ثمرة اتجاهاً، لكن هذه الاتجاهات تتغير من حبة إلى أخرى: فلا يرتسم خط ولا صف. ومن لون إلى آخر يتغير لون الثمرة فقط؛ أما الساق فتبقى بدرجة ذهبية قريبة من الزيتوني تضفي دفئاً على المجموع. انظري إلى صورة القماش لكل لون، مكبّرة، لتقدّري المسافة بين الثمار: فهي التي تمنح النقشة خفتها.`,
      wear: `نقشة بهذا التباعد تحتاج إلى مساحات هادئة حتى تُقرأ.

- **الفستان بلا أكمام المعقود عند الخصر.** هو فكرة الخياطة المعروضة في أعلى هذا الدليل: صدر بسيط، تنورة متسعة تحت الركبة، ورباط معقود عند الخصر. تتساقط حبات الكرز بحرية من أول القطعة إلى آخرها.
- **البلوزة بأكمام قصيرة.** ياقة مستديرة وبضعة أزرار: قطعة تُلبس مع الجينز أو مع تنورة سادة.
- **التنورة المتسعة أو المزمومة.** الاتساع يحرّك الثمار؛ وهي أيضاً أسرع المشاريع.
- **الفستان القميص.** أكثر أناقة؛ ويكفي أن تنظري أين تقع حبات الكرز على طول مردّ الأزرار.

ولأن الخلفية فاتحة وحاضرة بقوة، تحققي من الشفافية قبل اختيار الموديل: أمسكي القماش أمام نافذة، وإن لزم فاحسبي حساب بطانة أو قميص داخلي.`,
      colour: `الأحمر هو الكلاسيكي: يخطر الصيف في البال فوراً، ويكفي معه حذاء أبيض. لون التوت هو نسخته الأنعم، وردي غامق أقل توهجاً. الأزرق هو الأكثر انتعاشاً ويتماشى مع الدنيم بلا عناء. البنفسجي هو الأقل توقعاً، ويليق به الرمادي أو الليلكي تماماً. الأخضر العميق هو أهدأ الخمسة: يُلبس طوال السنة مع سترة محبوكة كحلية أو عاجية. وللأزرار ورباط الخصر، خذي لون الثمرة لا لون الساق. كل لون معروض في الأسفل: القماش، وفكرة الخياطة الخاصة به.`,
      tip: `لفستان بلا أكمام بمقاس M انطلقي من {buy:dress-sl:M}، أي ما ثمنه {cost:dress-sl:M} من القماش؛ والتنورة المزمومة حتى الركبة تحتاج إلى {buy:skirt}. تفضلين ثمرة أكثر تقارباً وأغنى لوناً؟ اقرئي دليل [الفراولة](art:fraises). ولنقشة سهلة القص مثلها لكنها أوضح خطوطاً، انظري دليل [النقشة المنقّطة](art:pois).`,
    },
  },
});
