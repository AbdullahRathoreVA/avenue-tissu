// Journal article 1: which fabric for a dress. French is the reference; the five other languages are full translations
// with the same blocks in the same order (tests/journal.test.ts compares the shapes). No figure is typed by hand.
import type { Article } from '../types.ts';

const a: Article = {
  id: 'robe', kind: 'core', order: 1, date: '2026-12-03', lead: ['rosiers', 'roses', 'fraises', 'pois'], products: ['roses', 'pois', 'fraises', 'rosiers'], garment: 'dress', next: ['metrage', 'entretien', 'pois'],
  t: {
    fr: {
      title: 'Quel tissu choisir pour coudre une robe ?', slug: 'quel-tissu-choisir-pour-une-robe',
      desc: 'Tombé, poids, opacité, laize, échelle du motif : les critères qui comptent pour choisir le tissu d’une robe, et ce que nous savons vraiment du nôtre.',
      body: `Le bon tissu pour une robe est celui que demande votre patron : assez souple pour la jupe, assez stable pour le corsage, assez opaque pour se porter sans y penser. Pour une première robe, choisissez un tissé léger qui ne glisse pas sous l’aiguille, avec un petit motif qui se place tout seul, et vérifiez sa laize avant de calculer le métrage. La suite détaille ces critères, et dit honnêtement où se situe notre tissu.

## Partir du patron, pas du coup de cœur

Chaque patron indique les tissus conseillés, et ce n’est pas une formalité. Une robe portefeuille ou une jupe froncée ont besoin d’un tissu qui tombe et qui accompagne le mouvement. Une robe chemise, un corsage ajusté ou un col demandent un tissu qui garde sa forme sans être raide. Lisez cette ligne en premier, puis cherchez le tissu : dans l’autre sens, on finit avec un beau coupon dont aucun patron ne veut.

Si vous hésitez entre deux modèles, prenez le plus simple. Une robe à corsage cintré et jupe froncée, sans doublure, se coud en un week-end et met en valeur presque tous les imprimés.

## Quatre questions à poser à un tissu

### Comment tombe-t-il ?

Le tombé, c’est la façon dont le tissu se comporte quand on le laisse pendre. Un tissu fluide dessine des plis souples et suit le corps ; un tissu qui a de la tenue garde le volume qu’on lui donne. Sur une photo, regardez les plis : nombreux et arrondis, le tissu est souple ; rares et cassés, il a de la tenue.

### Quel est son poids ?

Les tissus légers conviennent aux blouses, aux robes d’été et aux jupes amples. Les tissus moyens font des robes structurées et des jupes droites. Quand le poids est indiqué, il l’est en grammes par mètre carré ; quand il ne l’est pas, ne le devinez pas : prenez un petit métrage et jugez sur pièce.

### Est-il opaque ?

Un tissu clair et fin laisse souvent passer la lumière. Le test est simple : posez le tissu sur votre main, devant une fenêtre. Si vous distinguez nettement vos doigts, prévoyez une doublure, un fond de robe ou un coloris plus soutenu.

### Quelle est sa laize ?

La laize est la largeur du tissu, d’une lisière à l’autre. Elle décide du métrage : plus le tissu est étroit, plus il faut de longueur pour y placer les mêmes pièces. C’est le chiffre à connaître avant d’ouvrir le Studio 3D.

## Uni ou imprimé : l’échelle du motif

Un petit motif semé, comme des pois ou des fruits, pardonne tout : il se coupe sans réfléchir et cache les petites irrégularités de couture. Un grand motif demande qu’on décide où il tombera sur le corsage, et parfois un peu de tissu en plus. Un motif à sens unique oblige à couper toutes les pièces dans la même direction.

La couleur compte autant que le motif. Un fond foncé se porte toute l’année et laisse moins voir ce qu’il y a dessous ; un fond clair éclaire le visage, mais demande de vérifier l’opacité. Et comme un écran ne rend jamais deux fois la même teinte, jugez la couleur sur l’image du tissu plutôt que sur l’idée de couture : chaque coloris a la sienne, à agrandir en plein écran.

Nos guides d’imprimés détaillent ce travail motif par motif : [Pois](art:pois) pour débuter sans risque, [Roses](art:roses) pour une robe portefeuille, [Léopard](art:leopard) si vous aimez le caractère.

::figure roses dress | une robe portefeuille, l’un des modèles que ce motif met bien en valeur

## Notre tissu Peach : ce que nous savons, et ce que nous ne savons pas encore

Peach est le nom de notre première qualité : un tissé au toucher peau de pêche, doux sous la main. Voici ce que nous pouvons affirmer aujourd’hui.

- Il mesure {width} de large.
- Il coûte {price} le mètre, pour chacun de nos {count:prints} imprimés et de leurs {count:colours} coloris.
- Il se vend en mètres entiers, à partir de {min} : la coupe se fait à la longueur demandée.
- Chaque coloris est montré deux fois : le tissu lui-même, puis une idée de couture.

Ce que nous ne publions pas encore : son poids au mètre et sa composition exacte, que nous attendons par écrit de notre fournisseur. Nous préférons une ligne vide à un chiffre inventé. En attendant, la méthode la plus sûre reste la plus ancienne : prenez {min}, soit {mincost} de tissu, touchez-le, lavez-le, tenez-le devant la fenêtre. Vous saurez vite s’il convient à votre patron.

## Combien en acheter ?

Pour une robe au genou avec manches, en taille M, sur un tissu de {width}, le [Studio 3D (Mon métrage)](calc:dress) donne une fourchette de {range:dress:M} et conseille d’acheter {buy:dress:M}, soit {cost:dress:M} de tissu. Sans manches, comptez {buy:dress-sl:M}. Notre article [Combien de tissu acheter ?](art:metrage) explique d’où viennent ces chiffres et donne le tableau complet par taille.

::calc dress

## Avant de couper

Trois gestes évitent la plupart des déceptions. Lavez le tissu comme vous laverez la robe, pour qu’il rétrécisse avant la coupe et non après : la [routine prudente](art:entretien) tient en quelques lignes. Repassez-le sur l’envers, à fer doux. Puis vérifiez le droit-fil en alignant les lisières avant d’épingler le patron.

Une robe réussie, c’est d’abord un tissu bien choisi. Le reste, c’est une ligne droite après l’autre.`,
    },
    en: {
      title: 'Which fabric should you choose to sew a dress?', slug: 'which-fabric-for-a-dress',
      desc: 'Drape, weight, opacity, width, scale of the print: the criteria that matter when choosing fabric for a dress, and what we really know about ours.',
      body: `The right fabric for a dress is the one your pattern asks for: supple enough for the skirt, stable enough for the bodice, opaque enough to wear without a second thought. For a first dress, choose a light woven fabric that does not slip under the needle, with a small print that places itself, and check its width before you work out the length. The rest of this article goes through those criteria, and says honestly where our fabric stands.

## Start from the pattern, not from a crush

Every pattern lists the fabrics it recommends, and that line is not a formality. A wrap dress or a gathered skirt needs a fabric that falls and moves with you. A shirt dress, a fitted bodice or a collar needs a fabric that holds its shape without being stiff. Read that line first, then look for the fabric: the other way round, you end up with a lovely length that no pattern wants.

If you are torn between two styles, take the simpler one. A dress with a fitted bodice and a gathered skirt, unlined, can be sewn in a weekend and flatters almost every print.

## Four questions to ask a fabric

### How does it fall?

Drape is the way a fabric behaves when you let it hang. A fluid fabric makes soft folds and follows the body; a fabric with body keeps the volume you give it. In a photo, look at the folds: many and rounded, the fabric is supple; few and sharp, it has body.

### How heavy is it?

Light fabrics suit blouses, summer dresses and full skirts. Medium fabrics make structured dresses and straight skirts. When weight is stated, it is given in grams per square metre; when it is not, do not guess: take a small length and judge it in your hands.

### Is it opaque?

A pale, fine fabric often lets light through. The test is simple: lay the fabric over your hand in front of a window. If you can clearly make out your fingers, plan a lining, a slip or a deeper colour.

### How wide is it?

The width is measured from one selvedge to the other. It decides the length you need: the narrower the fabric, the more length it takes to fit the same pieces. It is the figure to know before you open the 3D Studio.

## Plain or printed: the scale of the motif

A small scattered motif, such as dots or fruit, forgives everything: you can cut it without thinking and it hides small sewing irregularities. A large motif asks you to decide where it will land on the bodice, and sometimes needs a little extra fabric. A one-way motif means cutting every piece in the same direction.

Colour matters as much as the motif. A dark ground can be worn all year and shows less of what is underneath; a light ground brightens the face, but calls for an opacity check. And since no two screens show the same shade, judge the colour from the picture of the fabric rather than from the sewing idea: every colourway has its own, and it opens full screen.

Our print guides walk through this work motif by motif: [Polka dots](art:pois) to start without risk, [Roses](art:roses) for a wrap dress, [Leopard](art:leopard) if you like character.

::figure roses dress | a wrap dress, one of the styles this motif shows off well

## Our Peach fabric: what we know, and what we do not know yet

Peach is the name of our first quality: a woven fabric with a peach-skin feel, soft to the hand. Here is what we can state today.

- It is {width} wide.
- It costs {price} a metre, for each of our {count:prints} prints and their {count:colours} colourways.
- It is sold in whole metres, from {min}: it is cut to the length you ask for.
- Every colourway is shown twice: the fabric itself, then a sewing idea.

What we do not publish yet: its weight per metre and its exact composition, which we are waiting to receive in writing from our supplier. We prefer an empty line to an invented figure. Until then, the safest method is still the oldest one: take {min}, that is {mincost} of fabric, touch it, wash it, hold it up to the window. You will soon know whether it suits your pattern.

## How much should you buy?

For a knee-length dress with sleeves, in size M, on a fabric {width} wide, the [3D Studio (My length)](calc:dress) gives a range of {range:dress:M} and advises buying {buy:dress:M}, that is {cost:dress:M} of fabric. Without sleeves, allow {buy:dress-sl:M}. Our article [How much fabric should you buy?](art:metrage) explains where these figures come from and gives the full table by size.

::calc dress

## Before you cut

Three habits prevent most disappointments. Wash the fabric the way you will wash the dress, so that it shrinks before cutting and not after: the [cautious routine](art:entretien) takes only a few lines. Press it on the wrong side with a cool iron. Then check the grain by lining up the selvedges before you pin the pattern.

A successful dress is first of all a well-chosen fabric. The rest is one straight line after another.`,
    },
    es: {
      title: '¿Qué tela elegir para coser un vestido?', slug: 'que-tela-elegir-para-un-vestido',
      desc: 'Caída, peso, opacidad, ancho, escala del estampado: los criterios que cuentan al elegir la tela de un vestido, y lo que sabemos de verdad de la nuestra.',
      body: `La tela adecuada para un vestido es la que pide tu patrón: lo bastante flexible para la falda, lo bastante estable para el cuerpo, lo bastante opaca para llevarla sin pensarlo. Para un primer vestido, elige un tejido ligero que no resbale bajo la aguja, con un estampado pequeño que se coloca solo, y comprueba su ancho antes de calcular el metraje. El resto del artículo repasa estos criterios y dice con honestidad dónde se sitúa nuestra tela.

## Partir del patrón, no del flechazo

Cada patrón indica las telas recomendadas, y no es un trámite. Un vestido cruzado o una falda fruncida necesitan una tela que caiga y acompañe el movimiento. Un vestido camisero, un cuerpo entallado o un cuello piden una tela que mantenga su forma sin ser rígida. Lee esa línea primero y busca la tela después: al revés, se acaba con un corte precioso que ningún patrón quiere.

Si dudas entre dos modelos, quédate con el más sencillo. Un vestido de cuerpo entallado y falda fruncida, sin forro, se cose en un fin de semana y favorece a casi todos los estampados.

## Cuatro preguntas que hacerle a una tela

### ¿Cómo cae?

La caída es la manera en que la tela se comporta cuando se deja colgar. Una tela fluida forma pliegues suaves y sigue el cuerpo; una tela con cuerpo conserva el volumen que se le da. En una foto, fíjate en los pliegues: muchos y redondeados, la tela es flexible; pocos y marcados, tiene cuerpo.

### ¿Cuánto pesa?

Las telas ligeras convienen a blusas, vestidos de verano y faldas con vuelo. Las telas medias hacen vestidos estructurados y faldas rectas. Cuando se indica el peso, se da en gramos por metro cuadrado; cuando no, no lo adivines: toma un metraje pequeño y júzgalo con las manos.

### ¿Es opaca?

Una tela clara y fina suele dejar pasar la luz. La prueba es sencilla: pon la tela sobre tu mano, delante de una ventana. Si distingues claramente los dedos, prevé un forro, una enagua o un color más intenso.

### ¿Qué ancho tiene?

El ancho se mide de un orillo al otro. Decide el metraje: cuanto más estrecha es la tela, más largo hace falta para colocar las mismas piezas. Es la cifra que hay que conocer antes de abrir el Estudio 3D.

## Liso o estampado: la escala del motivo

Un motivo pequeño y disperso, como lunares o frutas, lo perdona todo: se corta sin pensar y disimula las pequeñas irregularidades de costura. Un motivo grande pide decidir dónde caerá sobre el cuerpo, y a veces un poco más de tela. Un motivo con sentido único obliga a cortar todas las piezas en la misma dirección.

El color cuenta tanto como el motivo. Un fondo oscuro se lleva todo el año y deja ver menos lo que hay debajo; un fondo claro ilumina la cara, pero pide comprobar la opacidad. Y como una pantalla nunca muestra dos veces el mismo tono, juzga el color por la imagen de la tela y no por la idea de costura: cada color tiene la suya, y se amplía a pantalla completa.

Nuestras guías de estampados detallan este trabajo motivo a motivo: [Lunares](art:pois) para empezar sin riesgo, [Rosas](art:roses) para un vestido cruzado, [Leopardo](art:leopard) si te gusta el carácter.

::figure roses dress | un vestido cruzado, uno de los modelos que este motivo realza bien

## Nuestra tela Peach: lo que sabemos y lo que aún no sabemos

Peach es el nombre de nuestra primera calidad: un tejido con tacto piel de melocotón, suave en la mano. Esto es lo que podemos afirmar hoy.

- Mide {width} de ancho.
- Cuesta {price} el metro, para cada uno de nuestros {count:prints} estampados y sus {count:colours} colores.
- Se vende en metros enteros, a partir de {min}: el corte se hace al largo pedido.
- Cada color se muestra dos veces: la tela misma y, después, una idea de costura.

Lo que todavía no publicamos: su peso por metro y su composición exacta, que esperamos recibir por escrito de nuestro proveedor. Preferimos una línea vacía a una cifra inventada. Mientras tanto, el método más seguro sigue siendo el más antiguo: toma {min}, es decir {mincost} de tela, tócala, lávala, ponla delante de la ventana. Sabrás pronto si conviene a tu patrón.

## ¿Cuánta comprar?

Para un vestido a la rodilla con mangas, en talla M, sobre una tela de {width}, el [Estudio 3D (Mi metraje)](calc:dress) da una horquilla de {range:dress:M} y aconseja comprar {buy:dress:M}, es decir {cost:dress:M} de tela. Sin mangas, cuenta {buy:dress-sl:M}. Nuestro artículo [¿Cuánta tela comprar?](art:metrage) explica de dónde salen estas cifras y da la tabla completa por talla.

::calc dress

## Antes de cortar

Tres gestos evitan la mayoría de las decepciones. Lava la tela como lavarás el vestido, para que encoja antes del corte y no después: la [rutina prudente](art:entretien) cabe en unas líneas. Plánchala por el revés, con la plancha suave. Después comprueba el recto hilo alineando los orillos antes de prender el patrón con alfileres.

Un vestido logrado es, ante todo, una tela bien elegida. Lo demás es una línea recta tras otra.`,
    },
    de: {
      title: 'Welchen Stoff wählen, um ein Kleid zu nähen?', slug: 'welcher-stoff-fuer-ein-kleid',
      desc: 'Fall, Gewicht, Blickdichte, Breite, Größe des Musters: die Kriterien, die bei der Stoffwahl für ein Kleid zählen, und was wir über unseren Stoff wirklich wissen.',
      body: `Der richtige Stoff für ein Kleid ist der, den Ihr Schnittmuster verlangt: weich genug für den Rock, stabil genug für das Oberteil, blickdicht genug, um ihn unbeschwert zu tragen. Für ein erstes Kleid wählen Sie einen leichten Webstoff, der unter der Nadel nicht rutscht, mit einem kleinen Muster, das sich von selbst platziert, und prüfen Sie seine Breite, bevor Sie die Länge berechnen. Der Rest dieses Artikels geht diese Kriterien durch und sagt ehrlich, wo unser Stoff steht.

## Vom Schnittmuster ausgehen, nicht vom Herzklopfen

Jedes Schnittmuster nennt die empfohlenen Stoffe, und das ist keine Formsache. Ein Wickelkleid oder ein gekräuselter Rock braucht einen Stoff, der fällt und die Bewegung mitmacht. Ein Hemdblusenkleid, ein tailliertes Oberteil oder ein Kragen verlangt einen Stoff, der seine Form hält, ohne steif zu sein. Lesen Sie diese Zeile zuerst und suchen Sie dann den Stoff: Andersherum endet man mit einem hübschen Stück, das kein Schnittmuster haben will.

Wenn Sie zwischen zwei Modellen schwanken, nehmen Sie das einfachere. Ein Kleid mit tailliertem Oberteil und gekräuseltem Rock, ohne Futter, ist an einem Wochenende genäht und bringt fast jedes Muster zur Geltung.

## Vier Fragen an einen Stoff

### Wie fällt er?

Der Fall ist die Art, wie sich ein Stoff verhält, wenn man ihn hängen lässt. Ein fließender Stoff bildet weiche Falten und folgt dem Körper; ein Stoff mit Stand behält das Volumen, das man ihm gibt. Achten Sie auf einem Foto auf die Falten: viele und runde, der Stoff ist weich; wenige und kantige, er hat Stand.

### Wie schwer ist er?

Leichte Stoffe eignen sich für Blusen, Sommerkleider und weite Röcke. Mittelschwere Stoffe ergeben strukturierte Kleider und gerade Röcke. Wird das Gewicht angegeben, dann in Gramm pro Quadratmeter; wird es nicht angegeben, raten Sie nicht: Nehmen Sie ein kleines Stück und urteilen Sie mit den Händen.

### Ist er blickdicht?

Ein heller, feiner Stoff lässt oft Licht durch. Der Test ist einfach: Legen Sie den Stoff über Ihre Hand, vor ein Fenster. Wenn Sie Ihre Finger deutlich erkennen, planen Sie ein Futter, ein Unterkleid oder eine kräftigere Farbe ein.

### Wie breit ist er?

Die Breite wird von einer Webkante zur anderen gemessen. Sie entscheidet über die Länge: Je schmaler der Stoff, desto mehr Länge braucht man, um dieselben Teile aufzulegen. Diese Zahl sollten Sie kennen, bevor Sie das 3D-Studio öffnen.

## Uni oder gemustert: die Größe des Motivs

Ein kleines Streumuster wie Punkte oder Früchte verzeiht alles: Es lässt sich ohne Nachdenken zuschneiden und versteckt kleine Unregelmäßigkeiten beim Nähen. Ein großes Motiv verlangt, dass man entscheidet, wo es auf dem Oberteil sitzt, und manchmal etwas mehr Stoff. Ein Motiv mit Richtung zwingt dazu, alle Teile in dieselbe Richtung zuzuschneiden.

Die Farbe zählt ebenso wie das Motiv. Ein dunkler Grund lässt sich das ganze Jahr tragen und zeigt weniger von dem, was darunter liegt; ein heller Grund lässt das Gesicht strahlen, verlangt aber einen Blick auf die Blickdichte. Und weil kein Bildschirm denselben Farbton zweimal gleich zeigt, beurteilen Sie die Farbe am Bild des Stoffes und nicht an der Nähidee: Jede Farbvariante hat ihr eigenes, und es lässt sich im Vollbild vergrößern.

Unsere Ratgeber zu den Drucken gehen diese Arbeit Motiv für Motiv durch: [Punkte](art:pois) für einen Einstieg ohne Risiko, [Rosen](art:roses) für ein Wickelkleid, [Leopard](art:leopard), wenn Sie Charakter mögen.

::figure roses dress | ein Wickelkleid, eines der Modelle, die dieses Motiv gut zur Geltung bringen

## Unser Stoff Peach: was wir wissen und was wir noch nicht wissen

Peach heißt unsere erste Qualität: ein Webstoff mit Pfirsichhaut-Griff, weich in der Hand. Das können wir heute sagen.

- Er ist {width} breit.
- Er kostet {price} pro Meter, für jeden unserer {count:prints} Drucke und ihre {count:colours} Farbstellungen.
- Er wird in ganzen Metern ab {min} verkauft: Zugeschnitten wird auf die gewünschte Länge.
- Jede Farbstellung wird zweimal gezeigt: der Stoff selbst, dann eine Nähidee.

Was wir noch nicht veröffentlichen: sein Gewicht pro Meter und seine genaue Zusammensetzung, die wir schriftlich von unserem Lieferanten erwarten. Uns ist eine leere Zeile lieber als eine erfundene Zahl. Bis dahin bleibt die sicherste Methode die älteste: Nehmen Sie {min}, also Stoff für {mincost}, fassen Sie ihn an, waschen Sie ihn, halten Sie ihn ans Fenster. Sie wissen dann schnell, ob er zu Ihrem Schnittmuster passt.

## Wie viel kaufen?

Für ein knielanges Kleid mit Ärmeln in Größe M, bei einem {width} breiten Stoff, nennt das [3D-Studio (Meine Länge)](calc:dress) eine Spanne von {range:dress:M} und rät zum Kauf von {buy:dress:M}, also Stoff für {cost:dress:M}. Ohne Ärmel rechnen Sie mit {buy:dress-sl:M}. Unser Artikel [Wie viel Stoff kaufen?](art:metrage) erklärt, woher diese Zahlen kommen, und zeigt die ganze Tabelle nach Größe.

::calc dress

## Vor dem Zuschneiden

Drei Handgriffe ersparen die meisten Enttäuschungen. Waschen Sie den Stoff so, wie Sie das Kleid waschen werden, damit er vor dem Zuschnitt einläuft und nicht danach: Die [vorsichtige Routine](art:entretien) passt in wenige Zeilen. Bügeln Sie ihn von links, mit niedriger Temperatur. Prüfen Sie dann den Fadenlauf, indem Sie die Webkanten aufeinanderlegen, bevor Sie das Schnittmuster feststecken.

Ein gelungenes Kleid ist zuerst ein gut gewählter Stoff. Der Rest ist eine gerade Naht nach der anderen.`,
    },
    it: {
      title: 'Quale tessuto scegliere per cucire un abito?', slug: 'quale-tessuto-scegliere-per-un-abito',
      desc: 'Caduta, peso, opacità, altezza, scala della stampa: i criteri che contano per scegliere il tessuto di un abito, e ciò che sappiamo davvero del nostro.',
      body: `Il tessuto giusto per un abito è quello che chiede il tuo cartamodello: abbastanza morbido per la gonna, abbastanza stabile per il corpino, abbastanza coprente da portarlo senza pensarci. Per un primo abito scegli un tessuto leggero a navetta che non scivoli sotto l’ago, con una stampa piccola che si posiziona da sola, e controlla la sua altezza prima di calcolare il metraggio. Il resto dell’articolo ripercorre questi criteri e dice con onestà dove si colloca il nostro tessuto.

## Partire dal cartamodello, non dal colpo di fulmine

Ogni cartamodello indica i tessuti consigliati, e non è una formalità. Un abito a portafoglio o una gonna arricciata hanno bisogno di un tessuto che cada e accompagni il movimento. Uno chemisier, un corpino aderente o un colletto chiedono un tessuto che tenga la forma senza essere rigido. Leggi prima quella riga, poi cerca il tessuto: al contrario, si finisce con un bel taglio che nessun cartamodello vuole.

Se sei indecisa tra due modelli, prendi il più semplice. Un abito con corpino sagomato e gonna arricciata, senza fodera, si cuce in un fine settimana e valorizza quasi tutte le stampe.

## Quattro domande da fare a un tessuto

### Come cade?

La caduta è il modo in cui il tessuto si comporta quando lo si lascia pendere. Un tessuto fluido disegna pieghe morbide e segue il corpo; un tessuto con sostegno conserva il volume che gli si dà. In una foto guarda le pieghe: tante e arrotondate, il tessuto è morbido; poche e nette, ha sostegno.

### Quanto pesa?

I tessuti leggeri sono adatti a bluse, abiti estivi e gonne ampie. I tessuti medi fanno abiti strutturati e gonne dritte. Quando il peso è indicato, è espresso in grammi al metro quadrato; quando non lo è, non tirare a indovinare: prendi un piccolo metraggio e giudica con le mani.

### È coprente?

Un tessuto chiaro e sottile lascia spesso passare la luce. La prova è semplice: appoggia il tessuto sulla mano, davanti a una finestra. Se distingui chiaramente le dita, prevedi una fodera, una sottoveste o un colore più intenso.

### Quanto è alto?

L’altezza si misura da una cimosa all’altra. Decide il metraggio: più il tessuto è stretto, più lunghezza serve per disporre gli stessi pezzi. È il numero da conoscere prima di aprire lo Studio 3D.

## Tinta unita o stampato: la scala del motivo

Un motivo piccolo e sparso, come pois o frutti, perdona tutto: si taglia senza pensarci e nasconde le piccole irregolarità di cucitura. Un motivo grande chiede di decidere dove cadrà sul corpino, e a volte un po’ di tessuto in più. Un motivo a senso unico obbliga a tagliare tutti i pezzi nella stessa direzione.

Il colore conta quanto il motivo. Un fondo scuro si porta tutto l’anno e lascia vedere meno ciò che c’è sotto; un fondo chiaro illumina il viso, ma chiede di verificare l’opacità. E poiché uno schermo non rende mai due volte la stessa tinta, giudica il colore dall’immagine del tessuto e non dall’idea di cucito: ogni variante di colore ha la sua, e si ingrandisce a tutto schermo.

Le nostre guide alle stampe spiegano questo lavoro motivo per motivo: [Pois](art:pois) per iniziare senza rischi, [Rose](art:roses) per un abito a portafoglio, [Leopardo](art:leopard) se ti piace il carattere.

::figure roses dress | un abito a portafoglio, uno dei modelli che questo motivo valorizza bene

## Il nostro tessuto Peach: cosa sappiamo e cosa non sappiamo ancora

Peach è il nome della nostra prima qualità: un tessuto con mano pelle di pesca, morbido al tatto. Ecco che cosa possiamo affermare oggi.

- È alto {width}.
- Costa {price} al metro, per ognuna delle nostre {count:prints} stampe e delle loro {count:colours} varianti di colore.
- Si vende a metri interi, a partire da {min}: il taglio si fa alla lunghezza richiesta.
- Ogni variante è mostrata due volte: il tessuto stesso, poi un’idea di cucito.

Che cosa non pubblichiamo ancora: il suo peso al metro e la sua composizione esatta, che aspettiamo per iscritto dal nostro fornitore. Preferiamo una riga vuota a un numero inventato. Nel frattempo il metodo più sicuro resta il più antico: prendi {min}, cioè {mincost} di tessuto, toccalo, lavalo, mettilo davanti alla finestra. Saprai presto se è adatto al tuo cartamodello.

## Quanto comprarne?

Per un abito al ginocchio con maniche, in taglia M, su un tessuto alto {width}, lo [Studio 3D (Il mio metraggio)](calc:dress) dà un intervallo di {range:dress:M} e consiglia di comprare {buy:dress:M}, cioè {cost:dress:M} di tessuto. Senza maniche, calcola {buy:dress-sl:M}. Il nostro articolo [Quanto tessuto comprare?](art:metrage) spiega da dove vengono questi numeri e dà la tabella completa per taglia.

::calc dress

## Prima di tagliare

Tre gesti evitano la maggior parte delle delusioni. Lava il tessuto come laverai l’abito, perché si restringa prima del taglio e non dopo: la [routine prudente](art:entretien) sta in poche righe. Stiralo sul rovescio, con il ferro tiepido. Poi controlla il drittofilo allineando le cimose prima di appuntare il cartamodello.

Un abito riuscito è prima di tutto un tessuto scelto bene. Il resto è una linea dritta dopo l’altra.`,
    },
    ar: {
      title: 'أي قماش تختارين لخياطة فستان؟', slug: 'which-fabric-for-a-dress',
      desc: 'الانسدال، الوزن، درجة الشفافية، العرض وحجم النقشة: المعايير المهمة لاختيار قماش الفستان، وما نعرفه حقاً عن قماشنا.',
      body: `القماش المناسب للفستان هو الذي يطلبه الباترون: ليّن بما يكفي للتنورة، ثابت بما يكفي للصدر، وغير شفاف بما يكفي لتلبسيه دون تفكير. لأول فستان، اختاري قماشاً منسوجاً خفيفاً لا ينزلق تحت الإبرة، بنقشة صغيرة تتوزّع وحدها، وتحققي من عرضه قبل حساب الطول. بقية هذا المقال تشرح هذه المعايير، وتقول بصدق أين يقف قماشنا.

## ابدئي من الباترون لا من الإعجاب

كل باترون يذكر الأقمشة الموصى بها، وهذا السطر ليس شكلياً. الفستان الملفوف أو التنورة المزمومة يحتاجان قماشاً ينسدل ويرافق الحركة. فستان القميص أو الصدر المضبوط أو الياقة تحتاج قماشاً يحفظ شكله دون أن يكون قاسياً. اقرئي هذا السطر أولاً ثم ابحثي عن القماش: بالعكس، ينتهي الأمر بقطعة جميلة لا يريدها أي باترون.

إذا ترددتِ بين موديلين فخذي الأبسط. فستان بصدر مضبوط وتنورة مزمومة، بلا بطانة، يُخاط في عطلة نهاية الأسبوع ويُبرز معظم النقشات.

## أربعة أسئلة تطرحينها على القماش

### كيف ينسدل؟

الانسدال هو طريقة تصرّف القماش حين يُترك معلّقاً. القماش الانسيابي يرسم ثنيات ناعمة ويتبع الجسم؛ والقماش المتماسك يحتفظ بالحجم الذي يُعطى له. في الصورة، انظري إلى الثنيات: إن كانت كثيرة ومستديرة فالقماش ليّن؛ وإن كانت قليلة وحادة فهو متماسك.

### ما وزنه؟

الأقمشة الخفيفة تناسب البلوزات وفساتين الصيف والتنانير الواسعة. والأقمشة المتوسطة تصنع فساتين مهيكلة وتنانير مستقيمة. حين يُذكر الوزن يكون بالغرام للمتر المربع؛ وحين لا يُذكر فلا تخمّني: خذي طولاً صغيراً واحكمي عليه بيديك.

### هل هو غير شفاف؟

القماش الفاتح الرقيق يسمح غالباً بمرور الضوء. الاختبار بسيط: ضعي القماش على يدك أمام نافذة. إذا ميّزتِ أصابعك بوضوح فخططي لبطانة أو قميص داخلي أو لون أغمق.

### ما عرضه؟

العرض يُقاس من حاشية إلى الحاشية الأخرى. وهو الذي يحدد الطول المطلوب: كلما كان القماش أضيق احتجتِ طولاً أكثر لوضع القطع نفسها. إنه الرقم الذي يجب معرفته قبل فتح الاستوديو ثلاثي الأبعاد.

## سادة أم منقوش: حجم النقشة

النقشة الصغيرة المتناثرة، مثل النقاط أو الفواكه، تسامح في كل شيء: تُقص دون تفكير وتخفي عيوب الخياطة الصغيرة. النقشة الكبيرة تطلب أن تقرري أين ستقع على الصدر، وأحياناً قليلاً من القماش الإضافي. والنقشة ذات الاتجاه الواحد تفرض قص كل القطع في الاتجاه نفسه.

اللون مهم بقدر النقشة. الخلفية الداكنة تُلبس طوال السنة وتُظهر أقل مما تحتها؛ والخلفية الفاتحة تنير الوجه لكنها تستدعي التحقق من عدم الشفافية. ولأن الشاشات لا تعرض الدرجة نفسها مرتين، احكمي على اللون من صورة القماش لا من فكرة الخياطة: لكل لون صورته، وتُكبَّر بملء الشاشة.

أدلة نقشاتنا تشرح هذا العمل نقشة بنقشة: [المنقّط](art:pois) للبدء دون مخاطرة، [الورود](art:roses) لفستان ملفوف، و[النمر](art:leopard) إن كنتِ تحبين الطابع القوي.

::figure roses dress | فستان ملفوف، أحد الموديلات التي تُبرزها هذه النقشة جيداً

## قماشنا Peach: ما نعرفه وما لا نعرفه بعد

Peach هو اسم أول نوعية لدينا: قماش منسوج بملمس الخوخ، ناعم في اليد. هذا ما نستطيع تأكيده اليوم.

- عرضه {width}.
- سعره {price} للمتر، لكل نقشة من نقشاتنا الـ{count:prints} وألوانها الـ{count:colours}.
- يُباع بالأمتار الكاملة، ابتداءً من {min}: يُقص على الطول المطلوب.
- كل لون معروض مرتين: القماش نفسه، ثم فكرة للخياطة.

ما لا ننشره بعد: وزنه للمتر وتركيبه الدقيق، وننتظرهما مكتوبين من المورّد. نفضّل سطراً فارغاً على رقم مختلَق. وإلى ذلك الحين تبقى أضمن طريقة هي الأقدم: خذي {min}، أي قماشاً بقيمة {mincost}، المسيه، اغسليه، وارفعيه أمام النافذة. ستعرفين سريعاً إن كان يناسب الباترون.

## كم تشترين منه؟

لفستان إلى الركبة بأكمام، بمقاس M، على قماش عرضه {width}، يعطي [استوديو المتجر ثلاثي الأبعاد](calc:dress) نطاقاً من {range:dress:M} وينصح بشراء {buy:dress:M}، أي قماشاً بقيمة {cost:dress:M}. بلا أكمام، احسبي {buy:dress-sl:M}. مقالنا [كم تشترين من القماش؟](art:metrage) يشرح مصدر هذه الأرقام ويعطي الجدول الكامل بحسب المقاس.

::calc dress

## قبل القص

ثلاث خطوات تجنّبك معظم خيبات الأمل. اغسلي القماش كما ستغسلين الفستان، لينكمش قبل القص لا بعده: [الروتين الحذر](art:entretien) يُشرح في بضعة أسطر. اكويه على الوجه الخلفي بمكواة فاترة. ثم تحققي من اتجاه النسيج بمطابقة الحاشيتين قبل تثبيت الباترون بالدبابيس.

الفستان الناجح هو أولاً قماش أُحسن اختياره. والباقي خط مستقيم بعد خط.`,
    },
  },
};
export default a;
