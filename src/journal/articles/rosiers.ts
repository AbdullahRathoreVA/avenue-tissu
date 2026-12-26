// Journal article 11: the guide to the Rose bushes print. Its own text below; the placing, length and facts sections are
// shared by the nine guides (../guide.ts). French is the reference. What is said of the motif was read on the fabric's
// own pictures (3 Dec 2026): open roses on crossing stems with dark foliage, close together on a white ground.
import { guide } from '../guide.ts';

export default guide({
  key: 'rosiers', order: 11, date: '2026-12-03', next: ['roses', 'robe', 'metrage'], products: ['roses', 'fleurs-gravees'],
  t: {
    fr: {
      title: 'Guide de l’imprimé Rosiers : quoi coudre, quel coloris, quel métrage', slug: 'guide-imprime-rosiers',
      desc: 'L’imprimé Rosiers en {count:colours:rosiers} coloris : des roses serrées sur leurs tiges, les robes à jupe ample qui le mettent en valeur, où placer les fleurs et combien de tissu acheter.',
      intro: `Des roses portées par leurs tiges, serrées comme dans un massif : les Rosiers sont notre fleuri le plus généreux, celui qui remplit une jupe ample sans laisser de vide. Sur notre tissu, il existe en {count:colours:rosiers} coloris, où la fleur prend la couleur et le feuillage reste sombre. Il se coud d’abord en robe, à taille marquée et jupe froncée, mais aussi en blouse ou en jupe, et demande la même attention que tout fleuri : décider où tombent les fleurs avant de couper.`,
      motif: `Chaque rose est dessinée ouverte, avec ses pétales ombrés, et tient à une tige qui porte des feuilles et parfois un bouton. Les tiges se croisent et partent dans plusieurs directions, si bien que les fleurs se touchent presque : le fond blanc n’apparaît que par éclats, entre les feuilles. De loin, l’imprimé se lit comme une masse de couleur animée ; de près, on suit chaque branche.

C’est ce qui le distingue de notre imprimé [Roses](art:roses), plus aéré : ici, le feuillage compte autant que la fleur. Il est sombre, gris ou olive, dans tous les coloris, et donne au dessin son relief, un peu comme l’ombre dans une gravure. Regardez l’image du tissu de chaque coloris, agrandie, pour juger la densité du motif et la part de blanc qui reste.`,
      wear: `Un fleuri dense demande de grandes surfaces et peu de découpes.

- **La robe à taille marquée et jupe froncée.** C’est l’idée de couture montrée en tête de ce guide : un corsage ajusté, de petites manches ballon, une jupe ample sous le genou. La jupe donne aux rosiers la place de se déployer.
- **La robe portefeuille.** Le croisé suit le mouvement des tiges ; prévoyez seulement un peu plus de tissu.
- **La blouse à manches courtes.** Portée avec un bas uni, elle suffit : l’imprimé fait tout le travail.
- **La jupe froncée ou la jupe midi évasée.** Le projet le plus simple, et celui qui montre le mieux la densité du motif.

Sur un imprimé aussi rempli, les détails se perdent : inutile d’ajouter des volants, des poches plaquées ou des surpiqûres contrastées. Gardez la ligne simple et laissez parler les fleurs.`,
      colour: `C’est la couleur de la fleur qui donne le ton ; le feuillage sombre l’accompagne partout. Le rouge est le plus classique, celui d’une robe que l’on remarque. Le fuchsia est plus vif et plus moderne, très juste avec du noir ou du gris. Le bleu, franc, est le plus facile au quotidien : il se porte avec du denim ou du blanc. Le vert tire vers l’émeraude et se marie bien avec les tons naturels, beige, écru ou cuir. Le gris olive est le plus discret des cinq : fleurs et feuilles y sont presque de la même famille, et l’imprimé se lit de loin comme un camaïeu. Chaque coloris est montré ci-dessous : le tissu, et l’idée de couture correspondante.`,
      tip: `Une robe à jupe froncée consomme du tissu : en taille M, partez de {buy:dress:M}, soit {cost:dress:M}, puis vérifiez le métrage de votre patron. Vous préférez un fleuri plus aéré, plus facile à placer ? Lisez le guide des [Roses](art:roses). Et pour un grand dessin au trait, d’une seule couleur sur le fond, voyez celui des [Fleurs gravées](art:fleurs-gravees).`,
    },
    en: {
      title: 'Guide to the Rose bushes print: what to sew, which colourway, how much fabric', slug: 'rose-bushes-print-guide',
      desc: 'The Rose bushes print in {count:colours:rosiers} colourways: roses close together on their stems, the full-skirted dresses that show it off, where to place the flowers and how much fabric to buy.',
      intro: `Roses carried on their stems, packed together as in a flower bed: Rose bushes is our most generous floral, the one that fills a full skirt and leaves no gap. On our fabric it comes in {count:colours:rosiers} colourways, in which the flower takes the colour and the foliage stays dark. It is first of all a dress print, with a defined waist and a gathered skirt, but it also makes a blouse or a skirt, and it asks for the same care as any floral: decide where the flowers fall before you cut.`,
      motif: `Each rose is drawn open, with shaded petals, and sits on a stem that carries leaves and sometimes a bud. The stems cross and set off in several directions, so the flowers almost touch: the white ground only shows in flashes, between the leaves. From a distance the print reads as a lively mass of colour; close up, you can follow each branch.

That is what sets it apart from our [Roses](art:roses) print, which is more open: here the foliage matters as much as the flower. It is dark, grey or olive, in every colourway, and gives the drawing its depth, a little like the shadow in an engraving. Look at the picture of the fabric for each colourway, enlarged, to judge the density of the motif and how much white is left.`,
      wear: `A dense floral asks for large surfaces and few seams.

- **The dress with a defined waist and a gathered skirt.** It is the sewing idea shown at the top of this guide: a fitted bodice, small puffed sleeves, a full skirt below the knee. The skirt gives the rose bushes room to spread.
- **The wrap dress.** The crossover follows the movement of the stems; simply allow a little more fabric.
- **The short-sleeved blouse.** Worn with a plain bottom, it is enough: the print does all the work.
- **The gathered skirt or the flared midi skirt.** The simplest project, and the one that best shows the density of the motif.

On a print this full, details get lost: there is no point in adding ruffles, patch pockets or contrast topstitching. Keep the line simple and let the flowers speak.`,
      colour: `The colour of the flower sets the tone; the dark foliage goes with it everywhere. Red is the most classic, the one for a dress that gets noticed. Fuchsia is brighter and more modern, just right with black or grey. Blue, a clear one, is the easiest for every day: wear it with denim or white. Green leans towards emerald and goes well with natural tones, beige, ecru or leather. Olive grey is the quietest of the five: flowers and leaves are almost of the same family there, and from a distance the print reads as shades of one colour. Each colourway is shown below: the fabric, and the matching sewing idea.`,
      tip: `A dress with a gathered skirt uses a lot of fabric: in size M, start from {buy:dress:M}, which is {cost:dress:M}, then check the length your pattern gives. Would you rather have a more open floral that is easier to place? Read the guide to the [Roses](art:roses). And for a large line drawing, in a single colour on the ground, see the one on [Engraved flowers](art:fleurs-gravees).`,
    },
    es: {
      title: 'Guía del estampado Rosales: qué coser, qué color, cuánta tela', slug: 'guia-estampado-rosales',
      desc: 'El estampado Rosales en {count:colours:rosiers} colores: rosas apretadas sobre sus tallos, los vestidos de falda amplia que lo realzan, dónde colocar las flores y cuánta tela comprar.',
      intro: `Rosas sostenidas por sus tallos, apretadas como en un macizo: los Rosales son nuestro estampado de flores más generoso, el que llena una falda amplia sin dejar huecos. En nuestra tela existe en {count:colours:rosiers} colores, en los que la flor lleva el color y el follaje se queda oscuro. Se cose ante todo como vestido, de cintura marcada y falda fruncida, pero también como blusa o falda, y pide la misma atención que cualquier estampado de flores: decidir dónde caen las flores antes de cortar.`,
      motif: `Cada rosa está dibujada abierta, con sus pétalos sombreados, y va unida a un tallo que lleva hojas y a veces un capullo. Los tallos se cruzan y salen en varias direcciones, de modo que las flores casi se tocan: el fondo blanco solo aparece a destellos, entre las hojas. De lejos, el estampado se lee como una masa de color animada; de cerca, se sigue cada rama.

Es lo que lo distingue de nuestro estampado [Rosas](art:roses), más despejado: aquí el follaje cuenta tanto como la flor. Es oscuro, gris u oliva, en todos los colores, y da relieve al dibujo, un poco como la sombra en un grabado. Mira la imagen de la tela de cada color, ampliada, para juzgar la densidad del motivo y cuánto blanco queda.`,
      wear: `Un estampado de flores denso pide superficies grandes y pocos cortes.

- **El vestido de cintura marcada y falda fruncida.** Es la idea de costura que se muestra al principio de esta guía: un cuerpo ajustado, pequeñas mangas abullonadas y una falda amplia por debajo de la rodilla. La falda da a los rosales espacio para desplegarse.
- **El vestido cruzado.** El cruce sigue el movimiento de los tallos; solo hay que prever un poco más de tela.
- **La blusa de manga corta.** Con una prenda lisa abajo, basta: el estampado hace todo el trabajo.
- **La falda fruncida o la falda midi evasé.** El proyecto más sencillo, y el que mejor muestra la densidad del motivo.

En un estampado tan lleno, los detalles se pierden: no hace falta añadir volantes, bolsillos de parche ni pespuntes en contraste. Mantén la línea sencilla y deja hablar a las flores.`,
      colour: `El color de la flor marca el tono; el follaje oscuro lo acompaña en todos. El rojo es el más clásico, el de un vestido que se hace notar. El fucsia es más vivo y más moderno, perfecto con negro o con gris. El azul, franco, es el más fácil para el día a día: se lleva con vaquero o con blanco. El verde tira hacia el esmeralda y combina bien con los tonos naturales, beige, crudo o cuero. El gris oliva es el más discreto de los cinco: flores y hojas son casi de la misma familia, y de lejos el estampado se lee como matices de un solo color. Cada color se muestra más abajo: la tela y su idea de costura.`,
      tip: `Un vestido de falda fruncida gasta bastante tela: en talla M, parte de {buy:dress:M}, es decir, {cost:dress:M}, y comprueba después la cantidad que indica tu patrón. ¿Prefieres un estampado de flores más despejado y más fácil de colocar? Lee la guía de las [Rosas](art:roses). Y para un gran dibujo de líneas, de un solo color sobre el fondo, mira la de las [Flores grabadas](art:fleurs-gravees).`,
    },
    de: {
      title: 'Ratgeber zum Rosenranken-Muster: was nähen, welche Farbe, wie viel Stoff', slug: 'rosenranken-muster-ratgeber',
      desc: 'Das Rosenranken-Muster in {count:colours:rosiers} Farbvarianten: dicht stehende Rosen an ihren Stielen, welche Kleider mit weitem Rock es zur Geltung bringen, wohin die Blüten gehören und wie viel Stoff Sie brauchen.',
      intro: `Rosen an ihren Stielen, dicht wie in einem Beet: Die Rosenranken sind unser üppigster Blumendruck, der einen weiten Rock füllt, ohne eine Lücke zu lassen. Auf unserem Stoff gibt es das Muster in {count:colours:rosiers} Farbvarianten, bei denen die Blüte die Farbe trägt und das Laub dunkel bleibt. Es ist zuerst ein Muster für Kleider mit betonter Taille und gekräuseltem Rock, eignet sich aber auch für eine Bluse oder einen Rock und verlangt dieselbe Aufmerksamkeit wie jeder Blumendruck: vor dem Zuschneiden entscheiden, wohin die Blüten fallen.`,
      motif: `Jede Rose ist geöffnet gezeichnet, mit schattierten Blütenblättern, und sitzt an einem Stiel, der Blätter und manchmal eine Knospe trägt. Die Stiele kreuzen sich und laufen in mehrere Richtungen, sodass sich die Blüten fast berühren: Der weiße Grund blitzt nur zwischen den Blättern hervor. Von weitem liest sich das Muster als lebendige Farbfläche, aus der Nähe kann man jedem Zweig folgen.

Das unterscheidet es von unserem luftigeren [Rosenmuster](art:roses): Hier zählt das Laub ebenso viel wie die Blüte. Es ist in allen Farbvarianten dunkel, grau oder oliv, und gibt der Zeichnung ihre Tiefe, ein wenig wie der Schatten in einem Kupferstich. Sehen Sie sich das Bild des Stoffes für jede Farbvariante vergrößert an, um die Dichte des Musters zu beurteilen und zu sehen, wie viel Weiß übrig bleibt.`,
      wear: `Ein dichter Blumendruck verlangt große Flächen und wenige Teilungsnähte.

- **Das Kleid mit betonter Taille und gekräuseltem Rock.** Das ist die Nähidee, die oben in diesem Ratgeber zu sehen ist: ein anliegendes Oberteil, kleine Puffärmel und ein weiter Rock bis unter das Knie. Der Rock gibt den Rosenranken Platz, sich zu entfalten.
- **Das Wickelkleid.** Der Wickel folgt der Bewegung der Stiele; planen Sie nur etwas mehr Stoff ein.
- **Die kurzärmelige Bluse.** Zu einem einfarbigen Unterteil getragen, genügt sie: Das Muster übernimmt die ganze Arbeit.
- **Der Kräuselrock oder der ausgestellte Midirock.** Das einfachste Projekt und jenes, das die Dichte des Musters am deutlichsten zeigt.

Auf einem so vollen Muster gehen Details verloren: Es lohnt sich nicht, Volants, aufgesetzte Taschen oder Ziernähte in Kontrastfarbe hinzuzufügen. Halten Sie die Linie schlicht und lassen Sie die Blüten sprechen.`,
      colour: `Die Farbe der Blüte gibt den Ton an; das dunkle Laub begleitet sie überall. Rot ist am klassischsten, die Farbe für ein Kleid, das auffällt. Fuchsia ist lebhafter und moderner und passt genau zu Schwarz oder Grau. Das klare Blau ist im Alltag am einfachsten: Man trägt es zu Denim oder Weiß. Grün geht ins Smaragd und verträgt sich gut mit Naturtönen wie Beige, Ecru oder Leder. Olivgrau ist die zurückhaltendste der fünf Varianten: Blüten und Blätter gehören dort fast zur selben Farbfamilie, und von weitem liest sich das Muster wie Abstufungen einer einzigen Farbe. Jede Farbvariante sehen Sie unten: den Stoff und die passende Nähidee.`,
      tip: `Ein Kleid mit gekräuseltem Rock braucht viel Stoff: Gehen Sie in Größe M von {buy:dress:M} aus, das sind {cost:dress:M}, und prüfen Sie dann die Angabe in Ihrem Schnittmuster. Mögen Sie lieber einen luftigeren Blumendruck, der sich leichter platzieren lässt? Lesen Sie den Ratgeber zum [Rosenmuster](art:roses). Und für eine große Linienzeichnung in einer einzigen Farbe auf dem Grund sehen Sie sich den zu den [Gravierten Blüten](art:fleurs-gravees) an.`,
    },
    it: {
      title: 'Guida alla stampa Roseti: che cosa cucire, quale colore, quanto tessuto', slug: 'guida-stampa-roseti',
      desc: 'La stampa Roseti in {count:colours:rosiers} varianti di colore: rose fitte sui loro steli, gli abiti con gonna ampia che la valorizzano, dove far cadere i fiori e quanto tessuto comprare.',
      intro: `Rose portate dai loro steli, fitte come in un’aiuola: i Roseti sono la nostra stampa a fiori più generosa, quella che riempie una gonna ampia senza lasciare vuoti. Sul nostro tessuto esiste in {count:colours:rosiers} varianti di colore, in cui il fiore prende il colore e il fogliame resta scuro. Si cuce prima di tutto come abito, con la vita segnata e la gonna arricciata, ma anche come blusa o gonna, e chiede la stessa attenzione di ogni stampa a fiori: decidere dove cadono i fiori prima di tagliare.`,
      motif: `Ogni rosa è disegnata aperta, con i petali ombreggiati, ed è attaccata a uno stelo che porta foglie e a volte un bocciolo. Gli steli si incrociano e partono in più direzioni, così che i fiori quasi si toccano: il fondo bianco compare solo a sprazzi, tra le foglie. Da lontano la stampa si legge come una massa di colore animata; da vicino si segue ogni ramo.

È ciò che la distingue dalla nostra stampa [Rose](art:roses), più ariosa: qui il fogliame conta quanto il fiore. È scuro, grigio o oliva, in tutte le varianti, e dà rilievo al disegno, un po’ come l’ombra in un’incisione. Guarda l’immagine del tessuto di ogni variante, ingrandita, per giudicare la densità del motivo e quanto bianco rimane.`,
      wear: `Una stampa a fiori fitta chiede grandi superfici e pochi tagli.

- **L’abito con la vita segnata e la gonna arricciata.** È l’idea di cucito mostrata in apertura di questa guida: un corpino aderente, piccole maniche a sbuffo, una gonna ampia sotto il ginocchio. La gonna dà ai roseti lo spazio per distendersi.
- **L’abito a portafoglio.** L’incrocio segue il movimento degli steli; basta prevedere un po’ più di tessuto.
- **La blusa a maniche corte.** Portata con un capo in tinta unita sotto, basta da sola: la stampa fa tutto il lavoro.
- **La gonna arricciata o la gonna midi svasata.** Il progetto più semplice, e quello che mostra meglio la densità del motivo.

Su una stampa così piena i dettagli si perdono: è inutile aggiungere volant, tasche applicate o impunture a contrasto. Tieni la linea semplice e lascia parlare i fiori.`,
      colour: `È il colore del fiore a dare il tono; il fogliame scuro lo accompagna ovunque. Il rosso è il più classico, quello di un abito che si fa notare. Il fucsia è più vivace e più moderno, perfetto con il nero o il grigio. Il blu, deciso, è il più facile per tutti i giorni: si porta con il denim o il bianco. Il verde vira allo smeraldo e sta bene con i toni naturali, beige, écru o cuoio. Il grigio oliva è il più discreto dei cinque: fiori e foglie sono quasi della stessa famiglia, e da lontano la stampa si legge come sfumature di un solo colore. Ogni variante è mostrata qui sotto: il tessuto, e la sua idea di cucito.`,
      tip: `Un abito con la gonna arricciata consuma parecchio tessuto: in taglia M, parti da {buy:dress:M}, cioè {cost:dress:M}, poi controlla il metraggio del tuo cartamodello. Preferisci una stampa a fiori più ariosa, più facile da posizionare? Leggi la guida alle [Rose](art:roses). E per un grande disegno al tratto, in un solo colore sul fondo, guarda quella dei [Fiori incisi](art:fleurs-gravees).`,
    },
    ar: {
      title: 'دليل نقشة شجيرات الورد: ماذا تخيطين، أي لون تختارين، وكم يلزم من القماش', slug: 'rose-bushes-print-guide',
      desc: 'نقشة شجيرات الورد في {count:colours:rosiers} ألوان: ورود متقاربة على سيقانها، الفساتين ذات التنورة الواسعة التي تُبرزها، أين توضع الأزهار، وكم تشترين من القماش.',
      intro: `ورود محمولة على سيقانها، متقاربة كما في حوض الأزهار: شجيرات الورد هي أغنى نقشاتنا المزهرة، تلك التي تملأ تنورة واسعة من غير أن تترك فراغاً. في قماشنا تتوفر في {count:colours:rosiers} ألوان، تأخذ فيها الزهرة اللون وتبقى الأوراق داكنة. تُخاط أولاً فستاناً بخصر محدد وتنورة مزمومة، وتصلح أيضاً للبلوزة أو التنورة، وتطلب العناية نفسها التي تطلبها كل نقشة مزهرة: أن تقرري أين تقع الأزهار قبل القص.`,
      motif: `كل وردة مرسومة متفتحة ببتلاتها المظللة، ومتصلة بساق تحمل أوراقاً وأحياناً برعماً. السيقان تتقاطع وتنطلق في عدة اتجاهات، فتكاد الأزهار تتلامس: ولا تظهر الخلفية البيضاء إلا لمحات بين الأوراق. من بعيد تُقرأ النقشة ككتلة لون حيّة، ومن قريب تتتبعين كل غصن.

وهذا ما يميزها عن نقشة [الورود](art:roses) الأكثر تباعداً عندنا: هنا الأوراق مهمة بقدر الزهرة. وهي داكنة، رمادية أو زيتونية، في كل الألوان، وتعطي الرسم عمقه، كالظل في لوحة محفورة تقريباً. انظري إلى صورة القماش لكل لون، مكبّرة، لتقدّري كثافة النقشة وما يبقى من البياض.`,
      wear: `النقشة المزهرة الكثيفة تطلب مساحات كبيرة وقصّات قليلة.

- **الفستان بخصر محدد وتنورة مزمومة.** هو فكرة الخياطة المعروضة في أعلى هذا الدليل: صدر مضبوط، أكمام صغيرة منفوخة، وتنورة واسعة تحت الركبة. التنورة تمنح شجيرات الورد مكاناً لتنبسط.
- **الفستان الملفوف.** التقاطع يتبع حركة السيقان؛ احسبي فقط قليلاً من القماش الإضافي.
- **البلوزة بأكمام قصيرة.** مع قطعة سفلية سادة تكفي وحدها: النقشة تقوم بكل العمل.
- **التنورة المزمومة أو التنورة الميدي المتسعة.** أبسط المشاريع، وأكثرها إظهاراً لكثافة النقشة.

في نقشة ممتلئة كهذه تضيع التفاصيل: لا فائدة من إضافة كشاكش أو جيوب خارجية أو درزات ظاهرة بلون مخالف. أبقي الخط بسيطاً ودعي الأزهار تتكلم.`,
      colour: `لون الزهرة هو الذي يحدد النبرة؛ والأوراق الداكنة ترافقه في كل الألوان. الأحمر هو الأكثر كلاسيكية، لون فستان يلفت النظر. الفوشيا أكثر حيوية وحداثة، ويليق تماماً بالأسود أو الرمادي. الأزرق الصريح هو الأسهل للأيام العادية: يُلبس مع الدنيم أو الأبيض. الأخضر يميل إلى الزمردي ويتماشى مع الألوان الطبيعية، البيج أو العاجي أو لون الجلد. الرمادي الزيتوني هو الأهدأ بين الخمسة: الأزهار والأوراق فيه تكاد تكون من عائلة واحدة، ومن بعيد تُقرأ النقشة كدرجات من لون واحد. كل لون معروض في الأسفل: القماش، وفكرة الخياطة الخاصة به.`,
      tip: `الفستان بتنورة مزمومة يستهلك قماشاً كثيراً: بمقاس M انطلقي من {buy:dress:M}، أي ما ثمنه {cost:dress:M}، ثم تحققي من الطول المذكور في الباترون. تفضلين نقشة مزهرة أكثر تباعداً وأسهل توزيعاً؟ اقرئي دليل [الورود](art:roses). ولرسم كبير بالخطوط، بلون واحد على الخلفية، انظري دليل [الزهور المحفورة](art:fleurs-gravees).`,
    },
  },
});
