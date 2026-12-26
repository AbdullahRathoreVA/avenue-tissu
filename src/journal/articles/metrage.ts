// Journal article 2: how much fabric to buy. Every length and amount is a placeholder computed from the shop's calculator.
import type { Article } from '../types.ts';

const a: Article = {
  id: 'metrage', kind: 'core', order: 2, date: '2026-12-03', lead: ['cerises', 'pois', 'leopard'], products: ['pois', 'leopard', 'cerises', 'ondes'], next: ['robe', 'entretien', 'fetes'],
  t: {
    fr: {
      title: 'Combien de tissu acheter ? Le métrage expliqué, en mètres entiers', slug: 'combien-de-tissu-acheter',
      desc: 'Robe, blouse, jupe froncée : le métrage à acheter par projet et par taille pour un tissu de {width} de large, ce qui le fait varier, et le Studio 3D pour vérifier.',
      body: `Le métrage dépend de quatre choses : le vêtement, votre taille, la largeur du tissu et le motif. Sur notre tissu de {width} de large, comptez {buy:dress:M} pour une robe au genou avec manches en taille M, {buy:top:M} pour une blouse et {buy:skirt} pour une jupe froncée. Les tableaux ci-dessous donnent le détail, et le Studio 3D refait le compte pour votre projet.

## Pourquoi la laize change-t-elle tout ?

La laize est la largeur du tissu, d’une lisière à l’autre. Sur un tissu large, le devant et le dos d’une robe tiennent souvent côte à côte ; sur un tissu plus étroit, il faut les placer l’un derrière l’autre, et la longueur à acheter augmente d’autant. Un métrage lu sur un patron ou dans un tutoriel n’a donc de sens qu’avec la laize qui l’accompagne.

Notre tissu mesure {width} de large, et tous les chiffres de cet article sont calculés pour cette laize.

::diagram layout | Sur un tissu plié en deux, le devant et le dos se posent sur la pliure, puis vient la manche : c’est la longueur occupée par les pièces qui fait le métrage.

## Le tableau par projet et par taille

Ces longueurs viennent du [Studio 3D (Mon métrage)](calc:dress). Pour une robe ou une blouse, il part de la fourchette habituelle du vêtement, l’ajuste à la laize et à la taille, puis arrondit au mètre entier supérieur. Le chiffre du tableau est la longueur conseillée à l’achat ; la petite ligne en dessous est son prix à {price} le mètre.

::table garments

Le Studio 3D donne le même métrage en S et en M : entre ces deux tailles, les pièces changent surtout en largeur, pas en longueur. À partir du L, elles grandissent assez pour qu’il faille en prévoir davantage.

## Longueur et manches : ce qui fait varier le compte

Une robe longue demande plus de tissu qu’une robe au genou, et des manches ajoutent une pièce entière à placer. Voici les variantes les plus courantes en taille M, avec la fourchette donnée par le Studio 3D.

::table options

La fourchette existe parce que deux patrons de la même robe ne se ressemblent pas : une jupe très ample, des poches, un col ou une ceinture à nouer changent le compte. Si votre patron annonce un métrage pour une laize proche de {width}, c’est lui qui a raison.

## La jupe froncée : un calcul exact

La jupe froncée est le seul de ces vêtements dont le métrage se calcule sans fourchette, parce qu’elle est faite de rectangles. Il faut assez de largeurs de tissu pour couvrir le tour de taille multiplié par l’ampleur des fronces, chaque largeur étant coupée à la longueur de la jupe plus ses ourlets, et une bande pour la ceinture.

::diagram skirt | Deux largeurs de tissu coupées à la longueur de la jupe, ourlets compris, et une bande pour la ceinture.

::table skirt

Sur notre laize, deux largeurs suffisent jusqu’à un tour de taille de {waistmax}. Au-delà, le Studio 3D ajoute une troisième largeur.

## Vérifier avec votre patron : la méthode du sol

Le moyen le plus sûr de connaître votre métrage est de le mesurer. Au sol ou sur une grande table, tracez deux lignes parallèles écartées de {halfwidth} : c’est la largeur de notre tissu une fois plié en deux. Posez-y les pièces du patron comme vous les couperez, celles qui se coupent au pli contre l’une des lignes, toutes dans le sens du droit-fil. Mesurez la longueur occupée, ajoutez une petite marge, puis arrondissez au mètre entier supérieur. Vous obtenez le métrage de votre patron, dans votre taille, sans rien deviner.

## Quels suppléments prévoir ?

- **Un motif à sens unique.** Si toutes les fleurs ou tous les fruits pointent dans la même direction, toutes les pièces se coupent dans le même sens : le Studio 3D ajoute alors {pct:10}.
- **Les raccords.** Un grand motif qu’on veut centrer ou aligner sur les coutures demande un peu de marge. Nos guides d’imprimés disent, motif par motif, si cela en vaut la peine.
- **Le lavage.** Un tissu peut rétrécir au premier lavage. Lavez-le toujours avant de couper, et lisez notre [routine prudente](art:entretien) : elle explique comment mesurer ce retrait sur un petit carré.
- **Votre marge.** Une erreur de coupe arrive à tout le monde. Quelques dizaines de centimètres en plus coûtent moins cher qu’un second achat.

## Une coupe au plus juste

Nous vendons le tissu en mètres entiers, à partir de {min}. Le métrage d’un vêtement s’arrondit donc au mètre supérieur : si votre projet demande {low:top:M} à {buy:top:M} de tissu, nous coupons {buy:top:M}, et chaque mètre de plus coûte {costm:100}. Le mètre entier laisse en général un peu de marge pour placer les pièces.

::calc

## En résumé

Notez la laize, choisissez la ligne du tableau qui ressemble à votre projet, ajoutez ce que demandent le motif et votre prudence, puis vérifiez dans le Studio 3D. Et si votre patron donne son propre métrage, suivez-le. Pour choisir le tissu lui-même, notre guide [Quel tissu choisir pour coudre une robe ?](art:robe) reprend les critères un par un.`,
    },
    en: {
      title: 'How much fabric should you buy? Lengths explained, in whole metres', slug: 'how-much-fabric-to-buy',
      desc: 'Dress, blouse, gathered skirt: the length to buy by project and size for a fabric {width} wide, what makes it vary, and the 3D Studio to check.',
      body: `The length you need depends on four things: the garment, your size, the width of the fabric and the motif. On our fabric, {width} wide, allow {buy:dress:M} for a knee-length dress with sleeves in size M, {buy:top:M} for a blouse and {buy:skirt} for a gathered skirt. The tables below give the detail, and the 3D Studio redoes the sum for your project.

## Why does the width change everything?

The width is measured from one selvedge to the other. On a wide fabric, the front and back of a dress often fit side by side; on a narrower fabric they have to go one behind the other, and the length to buy grows accordingly. A length read on a pattern or in a tutorial therefore only makes sense with the width that goes with it.

Our fabric is {width} wide, and every figure in this article is worked out for that width.

::diagram layout | On fabric folded in half, the front and the back sit on the fold, then comes the sleeve: the length the pieces take up is the length you buy.

## The table by project and size

These lengths come from the [3D Studio (My length)](calc:dress). For a dress or a blouse, it starts from the usual range for the garment, adjusts it to the width and the size, then rounds up to the next whole metre. The figure in the table is the length we advise buying; the small line under it is its cost at {price} a metre.

::table garments

The 3D Studio gives the same length for S and M: between those two sizes, the pieces change mostly in width, not in length. From L upwards they grow enough to need more.

## Length and sleeves: what moves the total

A long dress takes more fabric than a knee-length one, and sleeves add a whole piece to place. Here are the most common variants in size M, with the range given by the 3D Studio.

::table options

The range exists because two patterns for the same dress are never alike: a very full skirt, pockets, a collar or a tie belt change the total. If your pattern states a length for a width close to {width}, the pattern is right.

## The gathered skirt: an exact sum

The gathered skirt is the only one of these garments whose length can be worked out without a range, because it is made of rectangles. You need enough widths of fabric to cover the waist measurement multiplied by the fullness of the gathers, each width cut to the length of the skirt plus its hems, and a strip for the waistband.

::diagram skirt | Two widths of fabric cut to the length of the skirt, hems included, and a strip for the waistband.

::table skirt

On our width, two widths are enough up to a waist of {waistmax}. Beyond that, the 3D Studio adds a third width.

## Check with your pattern: the floor method

The surest way to know your length is to measure it. On the floor or on a large table, mark two parallel lines {halfwidth} apart: that is the width of our fabric once folded in half. Lay the pattern pieces between them as you will cut them, those cut on the fold against one of the lines, all following the straight grain. Measure the length they take up, add a small margin, then round up to the next whole metre. You get the length for your pattern, in your size, with nothing left to guess.

## What extras should you allow for?

- **A one-way motif.** If every flower or fruit points the same way, every piece is cut in the same direction: the 3D Studio then adds {pct:10}.
- **Matching.** A large motif that you want centred or lined up across the seams needs a little margin. Our print guides say, motif by motif, whether it is worth it.
- **Washing.** A fabric can shrink in its first wash. Always wash it before cutting, and read our [cautious routine](art:entretien): it explains how to measure that shrinkage on a small square.
- **Your own margin.** A cutting mistake happens to everyone. A few extra tens of centimetres cost less than a second purchase.

## Cut as close as you need

We sell the fabric in whole metres, from {min}. The length for a garment is therefore rounded up to the next metre: if your project takes {low:top:M} to {buy:top:M} of fabric, we cut {buy:top:M}, and each extra metre costs {costm:100}. The whole metre usually leaves a little margin for laying out the pieces.

::calc

## In short

Note the width, pick the line of the table that looks like your project, add what the motif and your caution ask for, then check in the 3D Studio. And if your pattern gives its own length, follow it. To choose the fabric itself, our guide [Which fabric should you choose to sew a dress?](art:robe) goes through the criteria one by one.`,
    },
    es: {
      title: '¿Cuánta tela comprar? El metraje explicado, en metros enteros', slug: 'cuanta-tela-comprar',
      desc: 'Vestido, blusa, falda fruncida: el metraje a comprar por proyecto y talla para una tela de {width} de ancho, lo que lo hace variar y el Estudio 3D para comprobarlo.',
      body: `El metraje depende de cuatro cosas: la prenda, tu talla, el ancho de la tela y el motivo. En nuestra tela, de {width} de ancho, cuenta {buy:dress:M} para un vestido a la rodilla con mangas en talla M, {buy:top:M} para una blusa y {buy:skirt} para una falda fruncida. Las tablas de abajo dan el detalle, y el Estudio 3D rehace la cuenta para tu proyecto.

## ¿Por qué el ancho lo cambia todo?

El ancho se mide de un orillo al otro. En una tela ancha, el delantero y la espalda de un vestido suelen caber uno al lado del otro; en una tela más estrecha hay que colocarlos uno detrás del otro, y el largo a comprar aumenta en consecuencia. Un metraje leído en un patrón o en un tutorial solo tiene sentido con el ancho que lo acompaña.

Nuestra tela mide {width} de ancho, y todas las cifras de este artículo están calculadas para ese ancho.

::diagram layout | Sobre una tela doblada por la mitad, el delantero y la espalda se colocan en el doblez y después va la manga: el largo que ocupan las piezas es el metraje.

## La tabla por proyecto y por talla

Estos largos salen del [Estudio 3D (Mi metraje)](calc:dress). Para un vestido o una blusa, parte de la horquilla habitual de la prenda, la ajusta al ancho y a la talla, y redondea al metro entero superior. La cifra de la tabla es el largo que aconsejamos comprar; la línea pequeña de debajo es su precio a {price} el metro.

::table garments

El Estudio 3D da el mismo metraje en S y en M: entre esas dos tallas, las piezas cambian sobre todo a lo ancho, no a lo largo. A partir de la L crecen lo bastante como para prever más.

## Largo y mangas: lo que hace variar la cuenta

Un vestido largo pide más tela que uno a la rodilla, y las mangas añaden una pieza entera que colocar. Estas son las variantes más habituales en talla M, con la horquilla que da el Estudio 3D.

::table options

La horquilla existe porque dos patrones del mismo vestido no se parecen: una falda con mucho vuelo, bolsillos, un cuello o un cinturón de lazo cambian la cuenta. Si tu patrón indica un metraje para un ancho cercano a {width}, el que tiene razón es el patrón.

## La falda fruncida: un cálculo exacto

La falda fruncida es la única de estas prendas cuyo metraje se calcula sin horquilla, porque está hecha de rectángulos. Hacen falta anchos de tela suficientes para cubrir el contorno de cintura multiplicado por el vuelo del fruncido, cada ancho cortado al largo de la falda más sus dobladillos, y una tira para la cinturilla.

::diagram skirt | Dos anchos de tela cortados al largo de la falda, dobladillos incluidos, y una tira para la cinturilla.

::table skirt

Con nuestro ancho, dos anchos bastan hasta un contorno de cintura de {waistmax}. Más allá, el Estudio 3D añade un tercer ancho.

## Comprobar con tu patrón: el método del suelo

La forma más segura de conocer tu metraje es medirlo. En el suelo o sobre una mesa grande, marca dos líneas paralelas separadas {halfwidth}: es el ancho de nuestra tela una vez doblada por la mitad. Coloca entre ellas las piezas del patrón tal como las cortarás, las que se cortan al doblez contra una de las líneas, todas siguiendo el recto hilo. Mide el largo que ocupan, añade un pequeño margen y redondea hacia arriba al siguiente metro entero. Obtienes el metraje de tu patrón, en tu talla, sin adivinar nada.

## ¿Qué extras conviene prever?

- **Un motivo con sentido único.** Si todas las flores o todas las frutas apuntan en la misma dirección, todas las piezas se cortan en el mismo sentido: el Estudio 3D añade entonces {pct:10}.
- **Los casados.** Un motivo grande que se quiere centrar o alinear en las costuras pide algo de margen. Nuestras guías de estampados dicen, motivo a motivo, si merece la pena.
- **El lavado.** Una tela puede encoger en el primer lavado. Lávala siempre antes de cortar y lee nuestra [rutina prudente](art:entretien): explica cómo medir ese encogimiento en un cuadrado pequeño.
- **Tu margen.** Un error de corte le pasa a cualquiera. Unas decenas de centímetros de más cuestan menos que una segunda compra.

## Un corte a la medida justa

Vendemos la tela en metros enteros, a partir de {min}. El metraje de una prenda se redondea, pues, al metro superior: si tu proyecto pide entre {low:top:M} y {buy:top:M} de tela, cortamos {buy:top:M}, y cada metro más cuesta {costm:100}. El metro entero suele dejar algo de margen para colocar las piezas.

::calc

## En resumen

Anota el ancho, elige la línea de la tabla que se parece a tu proyecto, añade lo que pidan el motivo y tu prudencia, y comprueba con el Estudio 3D. Y si tu patrón da su propio metraje, síguelo. Para elegir la tela en sí, nuestra guía [¿Qué tela elegir para coser un vestido?](art:robe) repasa los criterios uno por uno.`,
    },
    de: {
      title: 'Wie viel Stoff kaufen? Der Stoffverbrauch erklärt, in ganzen Metern', slug: 'wie-viel-stoff-kaufen',
      desc: 'Kleid, Bluse, Kräuselrock: die zu kaufende Länge nach Projekt und Größe für einen {width} breiten Stoff, was sie verändert, und das 3D-Studio zum Nachprüfen.',
      body: `Die nötige Länge hängt von vier Dingen ab: dem Kleidungsstück, Ihrer Größe, der Stoffbreite und dem Motiv. Bei unserem {width} breiten Stoff rechnen Sie mit {buy:dress:M} für ein knielanges Kleid mit Ärmeln in Größe M, {buy:top:M} für eine Bluse und {buy:skirt} für einen Kräuselrock. Die Tabellen unten zeigen die Einzelheiten, und das 3D-Studio rechnet für Ihr Projekt neu.

## Warum verändert die Stoffbreite alles?

Die Breite wird von einer Webkante zur anderen gemessen. Auf einem breiten Stoff passen Vorder- und Rückenteil eines Kleides oft nebeneinander; auf einem schmaleren Stoff müssen sie hintereinander liegen, und die zu kaufende Länge wächst entsprechend. Eine Längenangabe aus einem Schnittmuster oder einer Anleitung ergibt deshalb nur zusammen mit der zugehörigen Breite Sinn.

Unser Stoff ist {width} breit, und alle Zahlen in diesem Artikel sind für diese Breite berechnet.

::diagram layout | Auf doppelt gelegtem Stoff liegen Vorder- und Rückenteil am Stoffbruch, dann folgt der Ärmel: Die Länge, die die Teile belegen, ist die Länge, die Sie kaufen.

## Die Tabelle nach Projekt und Größe

Diese Längen stammen aus dem [3D-Studio (Meine Länge)](calc:dress). Für ein Kleid oder eine Bluse geht es von der üblichen Spanne des Kleidungsstücks aus, passt sie an Breite und Größe an und rundet auf den nächsten ganzen Meter auf. Die Zahl in der Tabelle ist die Länge, die wir zum Kauf empfehlen; die kleine Zeile darunter ist ihr Preis bei {price} pro Meter.

::table garments

Das 3D-Studio nennt für S und M dieselbe Länge: Zwischen diesen beiden Größen ändern sich die Teile vor allem in der Breite, nicht in der Länge. Ab L werden sie groß genug, um mehr einzuplanen.

## Länge und Ärmel: was die Rechnung verändert

Ein langes Kleid braucht mehr Stoff als ein knielanges, und Ärmel bringen ein ganzes Teil dazu, das aufgelegt werden muss. Hier die häufigsten Varianten in Größe M, mit der Spanne des 3D-Studios.

::table options

Die Spanne gibt es, weil zwei Schnittmuster für dasselbe Kleid nie gleich sind: Ein sehr weiter Rock, Taschen, ein Kragen oder ein Bindegürtel verändern die Rechnung. Nennt Ihr Schnittmuster eine Länge für eine Breite nahe {width}, dann hat das Schnittmuster recht.

## Der Kräuselrock: eine exakte Rechnung

Der Kräuselrock ist das einzige dieser Kleidungsstücke, dessen Länge sich ohne Spanne berechnen lässt, weil er aus Rechtecken besteht. Sie brauchen genug Stoffbahnen, um den Taillenumfang mal die Kräuselweite abzudecken, jede Bahn auf Rocklänge plus Säume zugeschnitten, und einen Streifen für den Bund.

::diagram skirt | Zwei Stoffbahnen, auf Rocklänge einschließlich Säumen zugeschnitten, und ein Streifen für den Bund.

::table skirt

Bei unserer Breite reichen zwei Bahnen bis zu einem Taillenumfang von {waistmax}. Darüber fügt das 3D-Studio eine dritte Bahn hinzu.

## Mit Ihrem Schnittmuster prüfen: die Bodenmethode

Am sichersten erfahren Sie Ihren Stoffbedarf, indem Sie ihn messen. Markieren Sie auf dem Boden oder auf einem großen Tisch zwei parallele Linien im Abstand von {halfwidth}: Das ist die Breite unseres Stoffes, wenn er zur Hälfte gefaltet ist. Legen Sie die Schnittteile so dazwischen, wie Sie sie zuschneiden werden, die Teile im Stoffbruch an eine der Linien, alle im Fadenlauf. Messen Sie die belegte Länge, geben Sie eine kleine Reserve dazu und runden Sie auf den nächsten ganzen Meter auf. So erhalten Sie den Bedarf für Ihr Schnittmuster in Ihrer Größe, ohne etwas zu raten.

## Welche Zugaben sollten Sie einplanen?

- **Ein Motiv mit Richtung.** Zeigen alle Blüten oder Früchte in dieselbe Richtung, werden alle Teile in derselben Richtung zugeschnitten: Das 3D-Studio schlägt dann {pct:10} auf.
- **Musteranpassung.** Ein großes Motiv, das mittig sitzen oder an den Nähten fortlaufen soll, braucht etwas Spielraum. Unsere Ratgeber zu den Drucken sagen Motiv für Motiv, ob sich das lohnt.
- **Die Wäsche.** Ein Stoff kann bei der ersten Wäsche einlaufen. Waschen Sie ihn immer vor dem Zuschneiden und lesen Sie unsere [vorsichtige Routine](art:entretien): Sie erklärt, wie Sie das Einlaufen an einem kleinen Quadrat messen.
- **Ihre Reserve.** Ein Schnittfehler passiert jedem. Ein paar Zehnzentimeter-Schritte mehr kosten weniger als ein zweiter Kauf.

## Ein Zuschnitt nach Maß

Wir verkaufen den Stoff in ganzen Metern, ab {min}. Der Bedarf für ein Kleidungsstück wird also auf den nächsten Meter aufgerundet: Braucht Ihr Projekt {low:top:M} bis {buy:top:M} Stoff, schneiden wir {buy:top:M} zu, und jeder weitere Meter kostet {costm:100}. Der ganze Meter lässt meist etwas Spielraum zum Auflegen der Teile.

::calc

## Kurz gesagt

Notieren Sie die Breite, wählen Sie die Tabellenzeile, die Ihrem Projekt ähnelt, rechnen Sie hinzu, was Motiv und Vorsicht verlangen, und prüfen Sie mit dem 3D-Studio nach. Und wenn Ihr Schnittmuster eine eigene Länge nennt, folgen Sie ihm. Für die Wahl des Stoffes selbst geht unser Ratgeber [Welchen Stoff wählen, um ein Kleid zu nähen?](art:robe) die Kriterien einzeln durch.`,
    },
    it: {
      title: 'Quanto tessuto comprare? Il metraggio spiegato, a metri interi', slug: 'quanto-tessuto-comprare',
      desc: 'Abito, blusa, gonna arricciata: il metraggio da comprare per progetto e taglia per un tessuto alto {width}, che cosa lo fa variare e lo Studio 3D per verificare.',
      body: `Il metraggio dipende da quattro cose: il capo, la tua taglia, l’altezza del tessuto e il motivo. Sul nostro tessuto, alto {width}, calcola {buy:dress:M} per un abito al ginocchio con maniche in taglia M, {buy:top:M} per una blusa e {buy:skirt} per una gonna arricciata. Le tabelle qui sotto danno il dettaglio, e lo Studio 3D rifà il conto per il tuo progetto.

## Perché l’altezza cambia tutto?

L’altezza si misura da una cimosa all’altra. Su un tessuto alto, il davanti e il dietro di un abito stanno spesso fianco a fianco; su un tessuto più stretto bisogna metterli uno dietro l’altro, e la lunghezza da comprare aumenta di conseguenza. Un metraggio letto su un cartamodello o in un tutorial ha quindi senso solo insieme all’altezza a cui si riferisce.

Il nostro tessuto è alto {width}, e tutti i numeri di questo articolo sono calcolati per questa altezza.

::diagram layout | Su un tessuto piegato a metà, il davanti e il dietro si appoggiano alla piega, poi viene la manica: la lunghezza occupata dai pezzi è il metraggio.

## La tabella per progetto e per taglia

Queste lunghezze vengono dallo [Studio 3D (Il mio metraggio)](calc:dress). Per un abito o una blusa parte dall’intervallo abituale del capo, lo adatta all’altezza e alla taglia, poi arrotonda al metro intero superiore. Il numero in tabella è la lunghezza che consigliamo di comprare; la riga piccola sotto è il suo prezzo a {price} al metro.

::table garments

Lo Studio 3D dà lo stesso metraggio in S e in M: tra queste due taglie i pezzi cambiano soprattutto in larghezza, non in lunghezza. Dalla L in su crescono abbastanza da doverne prevedere di più.

## Lunghezza e maniche: che cosa fa variare il conto

Un abito lungo richiede più tessuto di uno al ginocchio, e le maniche aggiungono un pezzo intero da disporre. Ecco le varianti più comuni in taglia M, con l’intervallo dato dallo Studio 3D.

::table options

L’intervallo esiste perché due cartamodelli dello stesso abito non si somigliano: una gonna molto ampia, le tasche, un colletto o una cintura da annodare cambiano il conto. Se il tuo cartamodello indica un metraggio per un’altezza vicina a {width}, ha ragione il cartamodello.

## La gonna arricciata: un calcolo esatto

La gonna arricciata è l’unico di questi capi il cui metraggio si calcola senza intervallo, perché è fatta di rettangoli. Servono abbastanza teli di tessuto da coprire il giro vita moltiplicato per l’ampiezza dell’arricciatura, ogni telo tagliato alla lunghezza della gonna più gli orli, e una striscia per la cintura.

::diagram skirt | Due teli di tessuto tagliati alla lunghezza della gonna, orli compresi, e una striscia per la cintura.

::table skirt

Con la nostra altezza, due teli bastano fino a un giro vita di {waistmax}. Oltre, lo Studio 3D aggiunge un terzo telo.

## Verificare con il tuo cartamodello: il metodo del pavimento

Il modo più sicuro per conoscere il tuo metraggio è misurarlo. Sul pavimento o su un tavolo grande, traccia due linee parallele distanti {halfwidth}: è l’altezza del nostro tessuto una volta piegato a metà. Disponi tra le due i pezzi del cartamodello come li taglierai, quelli da tagliare in piega contro una delle linee, tutti in drittofilo. Misura la lunghezza occupata, aggiungi un piccolo margine, poi arrotonda per eccesso al metro intero successivo. Ottieni il metraggio del tuo cartamodello, nella tua taglia, senza indovinare nulla.

## Quali extra prevedere?

- **Un motivo a senso unico.** Se tutti i fiori o tutti i frutti puntano nella stessa direzione, tutti i pezzi si tagliano nello stesso verso: lo Studio 3D aggiunge allora {pct:10}.
- **Gli abbinamenti.** Un motivo grande che vuoi centrare o allineare sulle cuciture richiede un po’ di margine. Le nostre guide alle stampe dicono, motivo per motivo, se ne vale la pena.
- **Il lavaggio.** Un tessuto può restringersi al primo lavaggio. Lavalo sempre prima di tagliare e leggi la nostra [routine prudente](art:entretien): spiega come misurare questo restringimento su un piccolo quadrato.
- **Il tuo margine.** Un errore di taglio capita a tutti. Qualche decina di centimetri in più costa meno di un secondo acquisto.

## Un taglio su misura

Vendiamo il tessuto a metri interi, a partire da {min}. Il metraggio di un capo si arrotonda quindi al metro superiore: se il tuo progetto richiede da {low:top:M} a {buy:top:M} di tessuto, tagliamo {buy:top:M}, e ogni metro in più costa {costm:100}. Il metro intero lascia di solito un po’ di margine per disporre i pezzi.

::calc

## In breve

Annota l’altezza, scegli la riga della tabella che somiglia al tuo progetto, aggiungi quello che chiedono il motivo e la tua prudenza, poi verifica con lo Studio 3D. E se il tuo cartamodello dà un suo metraggio, seguilo. Per scegliere il tessuto in sé, la nostra guida [Quale tessuto scegliere per cucire un abito?](art:robe) ripercorre i criteri uno per uno.`,
    },
    ar: {
      title: 'كم تشترين من القماش؟ شرح حساب الطول بالأمتار الكاملة', slug: 'how-much-fabric-to-buy',
      desc: 'فستان، بلوزة، تنورة مزمومة: الطول المطلوب بحسب المشروع والمقاس لقماش عرضه {width}، وما الذي يغيّره، والاستوديو ثلاثي الأبعاد للتحقق.',
      body: `الطول المطلوب يتوقف على أربعة أمور: القطعة، مقاسك، عرض القماش والنقشة. على قماشنا الذي عرضه {width}، احسبي {buy:dress:M} لفستان إلى الركبة بأكمام بمقاس M، و{buy:top:M} لبلوزة، و{buy:skirt} لتنورة مزمومة. الجداول أدناه تعطي التفاصيل، والاستوديو ثلاثي الأبعاد يعيد الحساب لمشروعك.

## لماذا يغيّر العرض كل شيء؟

العرض يُقاس من حاشية إلى الحاشية الأخرى. على قماش عريض، يتّسع الأمام والخلف من الفستان غالباً جنباً إلى جنب؛ وعلى قماش أضيق يجب وضعهما واحداً خلف الآخر، فيزيد الطول المطلوب تبعاً لذلك. لذلك لا معنى لطول مذكور في باترون أو في درس إلا مع العرض المرافق له.

عرض قماشنا {width}، وكل أرقام هذا المقال محسوبة لهذا العرض.

::diagram layout | على قماش مطوي نصفين، يوضع الأمام والخلف على الطيّة ثم يأتي الكم: الطول الذي تشغله القطع هو الطول الذي تشترينه.

## الجدول بحسب المشروع والمقاس

هذه الأطوال من [استوديو المتجر ثلاثي الأبعاد](calc:dress). للفستان أو البلوزة ينطلق من النطاق المعتاد للقطعة، يعدّله بحسب العرض والمقاس، ثم يقرّب إلى المتر الكامل الأعلى. الرقم في الجدول هو الطول الذي ننصح بشرائه؛ والسطر الصغير تحته ثمنه بسعر {price} للمتر.

::table garments

الاستوديو ثلاثي الأبعاد يعطي الطول نفسه لمقاسَي S و M: بين هذين المقاسين تتغير القطع في العرض أساساً لا في الطول. وابتداءً من L تكبر بما يكفي لتحتاجي أكثر.

## الطول والأكمام: ما الذي يغيّر الحساب

الفستان الطويل يحتاج قماشاً أكثر من فستان إلى الركبة، والأكمام تضيف قطعة كاملة يجب وضعها. هذه أكثر الخيارات شيوعاً بمقاس M، مع النطاق الذي يعطيه الاستوديو ثلاثي الأبعاد.

::table options

النطاق موجود لأن باترونين للفستان نفسه لا يتشابهان: تنورة واسعة جداً، جيوب، ياقة أو حزام يُربط، كلها تغيّر الحساب. إذا ذكر الباترون طولاً لعرض قريب من {width} فالباترون هو الصحيح.

## التنورة المزمومة: حساب دقيق

التنورة المزمومة هي الوحيدة بين هذه القطع التي يُحسب طولها دون نطاق، لأنها مصنوعة من مستطيلات. تحتاجين عدداً كافياً من عروض القماش لتغطية محيط الخصر مضروباً في مقدار الزمّ، وكل عرض يُقص على طول التنورة مع الثنيات، وشريطاً للحزام.

::diagram skirt | عرضان من القماش مقصوصان على طول التنورة مع الثنيات، وشريط للحزام.

::table skirt

على عرض قماشنا يكفي عرضان حتى محيط خصر {waistmax}. وبعد ذلك يضيف الاستوديو ثلاثي الأبعاد عرضاً ثالثاً.

## التحقق بباترونك: طريقة الأرضية

أضمن طريقة لمعرفة الطول الذي تحتاجينه هي أن تقيسيه. على الأرض أو على طاولة كبيرة، ارسمي خطين متوازيين تفصل بينهما مسافة {halfwidth}: هذا عرض قماشنا بعد طيّه نصفين. ضعي بينهما قطع الباترون كما ستقصّينها، والقطع التي تُقص على الطيّة ملاصقة لأحد الخطين، وكلها باتجاه خيط النسيج. قيسي الطول الذي تشغله، أضيفي هامشاً صغيراً، ثم قرّبي صعوداً إلى أقرب متر كامل. هكذا تحصلين على طول باترونك، بمقاسك، دون أي تخمين.

## ما الإضافات التي يجب حسابها؟

- **نقشة باتجاه واحد.** إذا كانت كل الأزهار أو الفواكه تشير إلى الاتجاه نفسه فكل القطع تُقص في الاتجاه نفسه: عندها يضيف الاستوديو ثلاثي الأبعاد {pct:10}.
- **مطابقة النقشة.** النقشة الكبيرة التي تريدين توسيطها أو محاذاتها عند الدرزات تحتاج هامشاً صغيراً. أدلة نقشاتنا تقول، نقشة بنقشة، إن كان ذلك يستحق.
- **الغسل.** قد ينكمش القماش في أول غسلة. اغسليه دائماً قبل القص، واقرئي [الروتين الحذر](art:entretien): يشرح كيف تقيسين هذا الانكماش على مربع صغير.
- **هامشك الخاص.** خطأ القص يحدث للجميع. بضع عشرات من السنتيمترات الإضافية أرخص من شراء ثانٍ.

## قصّ على قدر الحاجة

نبيع القماش بالأمتار الكاملة، ابتداءً من {min}. لذلك يُقرَّب طول القطعة إلى المتر الأعلى: إذا احتاج مشروعك من {low:top:M} إلى {buy:top:M} من القماش، نقصّ {buy:top:M}، وكل متر إضافي يكلّف {costm:100}. والمتر الكامل يترك عادةً هامشاً صغيراً لوضع القطع.

::calc

## باختصار

دوّني العرض، اختاري سطر الجدول الأقرب إلى مشروعك، أضيفي ما تطلبه النقشة وحذرك، ثم تحققي بالاستوديو ثلاثي الأبعاد. وإذا أعطى الباترون طوله الخاص فاتبعيه. ولاختيار القماش نفسه، يستعرض دليلنا [أي قماش تختارين لخياطة فستان؟](art:robe) المعايير واحداً واحداً.`,
    },
  },
};
export default a;
