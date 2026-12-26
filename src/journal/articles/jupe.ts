// Journal article 15 (written for the owner stage of package B, 3 Dec 2026): a first project, the
// gathered skirt, step by step. It answers the beginner's question the other articles point to ("which first garment,
// and how?"), with the shop's own calculator for the length: two panels across the width, a waistband strip, an elastic.
// French is the reference; the five other languages are full translations with the same blocks in the same order.
// No figure is typed by hand: lengths and prices are computed, and the sewing measurements are formatted figures.
import type { Article } from '../types.ts';

const a: Article = {
  id: 'jupe', kind: 'project', order: 15, date: '2026-12-03', lead: ['leopard', 'fraises', 'pois'], products: ['leopard', 'fraises', 'pois', 'taches-brossees'], garment: 'skirt', next: ['metrage', 'entretien', 'leopard'],
  t: {
    fr: {
      title: 'Un premier projet : coudre une jupe froncée, pas à pas', slug: 'coudre-une-jupe-froncee',
      desc: 'Deux rectangles, une ceinture élastiquée, aucun patron : la jupe froncée pas à pas, avec {buy:skirt} de notre tissu de {width} de large, de la coupe à l’ourlet.',
      body: `Pour un premier vêtement, la jupe froncée est un choix sûr : elle se coupe dans deux rectangles, se monte en quelques coutures droites et pardonne un centimètre d’écart. Il ne faut pas de patron, seulement vos mesures. Sur notre tissu de {width} de large, une jupe au genou demande {buy:skirt}, soit {cost:skirt} de tissu, pour un tour de taille jusqu’à {waistmax}. Voici la méthode complète, de la coupe à l’ourlet, avec une ceinture élastiquée qui s’enfile sans fermeture.

## De quoi avez-vous besoin ?

- **Le tissu.** {buy:skirt} pour une jupe au genou ; le tableau plus bas donne les autres longueurs.
- **Un élastique** de {cm:2.5} de large, un peu plus long que votre tour de taille.
- **Du fil assorti**, un ton plus foncé que le fond du tissu : il se fond mieux dans la couture.
- **Le matériel de base** : épingles, ciseaux de couture, mètre ruban, craie tailleur, une épingle de sûreté et un fer à repasser.

## Prendre deux mesures

Mesurez votre tour de taille à l’endroit où la jupe se portera, puis votre tour de hanches à l’endroit le plus large. Le premier sert à couper l’élastique. Le second vérifie que la ceinture passera : elle s’enfile par-dessus les hanches avant que l’élastique ne la resserre.

Choisissez ensuite la longueur, en mesurant de la taille jusqu’à l’endroit où l’ourlet doit tomber. Le [Studio 3D (Mon métrage)](calc:skirt) compte une jupe de {cm:60}, qui tombe près du genou sur beaucoup de silhouettes. Pour une autre longueur, ce tableau donne le métrage exact.

::table skirt

## Laver, puis couper

Lavez et repassez le tissu avant de le couper, comme vous laverez la jupe : il rétrécit ainsi avant la coupe, et non après. Notre [routine prudente](art:entretien) explique comment faire, et comment mesurer ce retrait sur un petit carré.

Coupez ensuite trois rectangles, bien d’équerre et dans le sens du droit-fil :

- **Deux panneaux de jupe**, de toute la largeur du tissu, d’une lisière à l’autre. Leur hauteur est la longueur voulue plus {cm:7} : de quoi faire la couture de ceinture et l’ourlet, avec un peu de marge.
- **Une bande de ceinture**, de toute la largeur du tissu, haute de {cm:10}.

::diagram skirt | Deux largeurs de tissu coupées à la longueur de la jupe, ourlet compris, et une bande pour la ceinture.

La bande fait toute la largeur du tissu : une fois fermée en anneau, elle passe des hanches jusqu’à environ {cm:100} de tour. Si vos hanches mesurent davantage, coupez une seconde bande, assemblez les deux et recoupez à la bonne longueur ; prévoyez alors {cm:10} de tissu en plus.

## Assembler et froncer

1. Posez les deux panneaux endroit contre endroit et piquez les deux côtés à {cm:1.5} du bord. Surfilez chaque bord au point zigzag, puis ouvrez les coutures au fer.
2. En haut de la jupe, faites deux rangs de points longs, à {cm:1} et à {cm:1.3} du bord, sans point arrière, en laissant de longs fils. Faites-les en deux fois, devant puis dos : un fil trop long casse plus facilement.
3. Marquez d’une épingle le milieu devant, le milieu dos et les deux coutures de côté.
4. Tirez doucement les deux fils de canette ensemble jusqu’à ce que le haut de la jupe ait la longueur de la ceinture, puis répartissez les fronces avec les doigts, régulières d’un repère à l’autre.

## Poser la ceinture et l’élastique

1. Fermez la bande en anneau : endroit contre endroit, piquez ses petits côtés à {cm:1.5}, puis ouvrez la couture au fer.
2. Pliez l’anneau en deux dans la hauteur, envers contre envers, et repassez la pliure.
3. Enfilez l’anneau sur la jupe retournée à l’endroit, bords bruts ensemble, sa couture sur un côté. Épinglez en suivant les repères, puis piquez à {cm:1.5} sur tout le tour, en laissant une ouverture de {cm:5} au dos.
4. Accrochez l’élastique à l’épingle de sûreté et faites-le passer dans la ceinture par l’ouverture. Essayez la jupe : l’élastique doit tenir sans serrer. Faites chevaucher ses extrémités de {cm:2} et cousez-les solidement.
5. Fermez l’ouverture, puis surfilez ensemble les bords de la jupe et de la ceinture. Répartissez les fronces le long de l’élastique.

## L’ourlet

Essayez la jupe devant un miroir et vérifiez sa longueur. Repliez le bas sur l’envers de {cm:1}, repassez, puis repliez encore de {cm:3}, repassez et épinglez. Piquez au ras de la première pliure, sur l’envers. Un dernier coup de fer sur les coutures, et la jupe est finie.

## Quel imprimé pour une première jupe ?

Les fronces aiment les petits motifs répétés partout : ils cachent une fronce un peu irrégulière et ne demandent aucun placement. Les [Pois](art:pois), les [Fraises](art:fraises) et les [Cerises](art:cerises) se coupent sans réfléchir. Le [Léopard](art:leopard) et les [Taches brossées](art:taches-brossees) couvrent tout le tissu et donnent du caractère à une forme très simple.

Pour un premier essai, évitez plutôt un très grand motif ou un motif à sens unique : il faudrait couper les deux panneaux dans le même sens et décider où tombent les fleurs. Et jugez la couleur sur l’image du tissu lui-même, que chaque coloris montre à côté de son idée couture.

## Ce que coûte votre jupe

Avec {buy:skirt} à {price} le mètre, le tissu d’une jupe au genou revient à {cost:skirt}. Nous coupons à la longueur demandée, en mètres entiers, à partir de {min} : pour une jupe plus longue, prenez la ligne du tableau plus haut et arrondissez-la au mètre supérieur. Le Studio 3D refait le compte pour votre taille, en mètres entiers.

::calc skirt

La deuxième jupe se coud plus vite que la première. Changez d’imprimé, de longueur ou d’ampleur : la méthode reste la même. Et pour passer ensuite à la robe, notre guide [Quel tissu choisir pour coudre une robe ?](art:robe) reprend les critères un par un.`,
    },
    en: {
      title: 'A first project: sewing a gathered skirt, step by step', slug: 'sew-a-gathered-skirt',
      desc: 'Two rectangles, an elastic waistband, no pattern: the gathered skirt step by step, with {buy:skirt} of our {width} wide fabric, from cutting to hem.',
      body: `For a first garment, a gathered skirt is a safe choice: it is cut from two rectangles, put together with a few straight seams, and it forgives a centimetre out here and there. You need no pattern, only your measurements. On our fabric, {width} wide, a knee-length skirt takes {buy:skirt}, that is {cost:skirt} of fabric, for a waist of up to {waistmax}. Here is the whole method, from cutting to hem, with an elastic waistband that pulls on without a fastening.

## What do you need?

- **The fabric.** {buy:skirt} for a knee-length skirt; the table further down gives the other lengths.
- **Elastic**, {cm:2.5} wide, a little longer than your waist measurement.
- **Matching thread**, one shade darker than the ground of the fabric: it disappears better into the seam.
- **The basic kit**: pins, sewing scissors, a tape measure, tailor’s chalk, a safety pin and an iron.

## Take two measurements

Measure your waist where the skirt will sit, then your hips at the widest point. The first is for cutting the elastic. The second checks that the waistband will fit over: it slips on over the hips before the elastic draws it in.

Then choose the length, measuring from the waist to where the hem should fall. The [3D Studio (My length)](calc:skirt) works with a skirt of {cm:60}, which falls near the knee on many figures. For another length, this table gives the exact amount of fabric.

::table skirt

## Wash, then cut

Wash and press the fabric before you cut it, the way you will wash the skirt: that way it shrinks before cutting and not after. Our [cautious routine](art:entretien) explains how, and how to measure the shrinkage on a small square.

Then cut three rectangles, square and along the grain:

- **Two skirt panels**, the full width of the fabric, from one selvedge to the other. Their height is the length you want plus {cm:7}: enough for the waistband seam and the hem, with a little to spare.
- **One waistband strip**, the full width of the fabric, {cm:10} high.

::diagram skirt | Two widths of fabric cut to the length of the skirt, hem included, and a strip for the waistband.

The strip is the full width of the fabric: once closed into a ring, it goes over hips of up to about {cm:100} round. If your hips measure more, cut a second strip, join the two and trim to the right length; then allow {cm:10} more fabric.

## Join and gather

1. Lay the two panels right sides together and stitch both sides {cm:1.5} from the edge. Finish each edge with a zigzag stitch, then press the seams open.
2. Along the top of the skirt, sew two rows of long stitches, at {cm:1} and {cm:1.3} from the edge, without backstitching, leaving long threads. Do it in two goes, front then back: a very long thread breaks more easily.
3. Mark the centre front, the centre back and both side seams with a pin.
4. Gently pull the two bobbin threads together until the top of the skirt is the length of the waistband, then spread the gathers with your fingers, even from one mark to the next.

## Fit the waistband and the elastic

1. Close the strip into a ring: right sides together, stitch its short ends at {cm:1.5}, then press the seam open.
2. Fold the ring in half along its height, wrong sides together, and press the fold.
3. Slip the ring over the skirt turned right side out, raw edges together, its seam on one side. Pin it to the marks, then stitch all round at {cm:1.5}, leaving a gap of {cm:5} at the back.
4. Fasten the elastic to the safety pin and thread it through the waistband by the gap. Try the skirt on: the elastic should hold without pinching. Overlap its ends by {cm:2} and sew them firmly.
5. Close the gap, then finish the edges of the skirt and the waistband together. Spread the gathers along the elastic.

## The hem

Try the skirt on in front of a mirror and check its length. Turn the bottom edge to the wrong side by {cm:1}, press, then turn it again by {cm:3}, press and pin. Stitch close to the first fold, from the wrong side. One last press over the seams, and the skirt is finished.

## Which print for a first skirt?

Gathers love small motifs repeated all over: they hide a slightly uneven gather and need no placing. [Polka dots](art:pois), [Strawberries](art:fraises) and [Cherries](art:cerises) can be cut without thinking. [Leopard](art:leopard) and [Brushstrokes](art:taches-brossees) cover the whole fabric and give character to a very simple shape.

For a first try, rather avoid a very large motif or a one-way motif: you would have to cut both panels in the same direction and decide where the flowers land. And judge the colour on the picture of the fabric itself, which every colourway shows beside its sewing idea.

## What your skirt costs

With {buy:skirt} at {price} a metre, the fabric for a knee-length skirt comes to {cost:skirt}. We cut to the length you ask for, in whole metres, from {min}: for a longer skirt, take the line of the table above and round it up to the next metre. The 3D Studio redoes the sum for your size, in whole metres.

::calc skirt

The second skirt is quicker to sew than the first. Change the print, the length or the fullness: the method stays the same. And when you move on to a dress, our guide [Which fabric should you choose to sew a dress?](art:robe) goes through the criteria one by one.`,
    },
    es: {
      title: 'Un primer proyecto: coser una falda fruncida, paso a paso', slug: 'coser-una-falda-fruncida',
      desc: 'Dos rectángulos, una cinturilla elástica, ningún patrón: la falda fruncida paso a paso, con {buy:skirt} de nuestra tela de {width} de ancho, del corte al dobladillo.',
      body: `Para una primera prenda, la falda fruncida es una elección segura: se corta en dos rectángulos, se monta con unas pocas costuras rectas y perdona un centímetro de diferencia. No hace falta patrón, solo tus medidas. En nuestra tela de {width} de ancho, una falda a la rodilla necesita {buy:skirt}, es decir {cost:skirt} de tela, para un contorno de cintura de hasta {waistmax}. Este es el método completo, del corte al dobladillo, con una cinturilla elástica que se pone sin cierre.

## ¿Qué necesitas?

- **La tela.** {buy:skirt} para una falda a la rodilla; la tabla de más abajo da los otros largos.
- **Un elástico** de {cm:2.5} de ancho, un poco más largo que tu contorno de cintura.
- **Hilo a juego**, un tono más oscuro que el fondo de la tela: se disimula mejor en la costura.
- **El material básico**: alfileres, tijeras de costura, cinta métrica, jaboncillo de sastre, un imperdible y una plancha.

## Tomar dos medidas

Mide tu contorno de cintura donde se llevará la falda y, después, tu contorno de cadera en la parte más ancha. La primera sirve para cortar el elástico. La segunda comprueba que la cinturilla pasará: se pone por encima de la cadera antes de que el elástico la ajuste.

Elige después el largo, midiendo desde la cintura hasta donde debe caer el dobladillo. El [Estudio 3D (Mi metraje)](calc:skirt) cuenta con una falda de {cm:60}, que cae cerca de la rodilla en muchas siluetas. Para otro largo, esta tabla da el metraje exacto.

::table skirt

## Lavar y luego cortar

Lava y plancha la tela antes de cortarla, como lavarás la falda: así encoge antes del corte y no después. Nuestra [rutina prudente](art:entretien) explica cómo hacerlo y cómo medir ese encogimiento en un pequeño cuadrado.

Corta después tres rectángulos, bien a escuadra y siguiendo el hilo:

- **Dos paños de falda**, de todo el ancho de la tela, de un orillo al otro. Su alto es el largo deseado más {cm:7}: lo justo para la costura de la cinturilla y el dobladillo, con un poco de margen.
- **Una tira de cinturilla**, de todo el ancho de la tela, de {cm:10} de alto.

::diagram skirt | Dos anchos de tela cortados al largo de la falda, dobladillo incluido, y una tira para la cinturilla.

La tira tiene todo el ancho de la tela: una vez cerrada en anillo, pasa por caderas de hasta unos {cm:100} de contorno. Si tu cadera mide más, corta una segunda tira, une las dos y recorta al largo adecuado; en ese caso, prevé {cm:10} más de tela.

## Unir y fruncir

1. Coloca los dos paños derecho contra derecho y cose los dos costados a {cm:1.5} del borde. Remata cada borde con punto zigzag y abre las costuras con la plancha.
2. En la parte de arriba de la falda, haz dos pasadas de puntadas largas, a {cm:1} y a {cm:1.3} del borde, sin remate, dejando hilos largos. Hazlas en dos veces, delantero y luego espalda: un hilo demasiado largo se rompe con más facilidad.
3. Marca con un alfiler el centro delantero, el centro de la espalda y las dos costuras laterales.
4. Tira con suavidad de los dos hilos de la canilla a la vez hasta que la parte de arriba de la falda tenga el largo de la cinturilla, y reparte el frunce con los dedos, regular de una marca a la siguiente.

## Poner la cinturilla y el elástico

1. Cierra la tira en anillo: derecho contra derecho, cose sus lados cortos a {cm:1.5} y abre la costura con la plancha.
2. Dobla el anillo por la mitad a lo alto, revés contra revés, y plancha el doblez.
3. Pasa el anillo sobre la falda puesta del derecho, bordes sueltos juntos, con su costura en un costado. Prende con alfileres siguiendo las marcas y cose a {cm:1.5} todo alrededor, dejando una abertura de {cm:5} en la espalda.
4. Engancha el elástico al imperdible y pásalo por dentro de la cinturilla por la abertura. Pruébate la falda: el elástico debe sujetar sin apretar. Superpón sus extremos {cm:2} y cósalos con firmeza.
5. Cierra la abertura y remata juntos los bordes de la falda y de la cinturilla. Reparte el frunce a lo largo del elástico.

## El dobladillo

Pruébate la falda delante de un espejo y comprueba el largo. Dobla el bajo hacia el revés {cm:1}, plancha, vuelve a doblar {cm:3}, plancha y prende con alfileres. Cose al ras del primer doblez, por el revés. Un último planchado sobre las costuras y la falda está terminada.

## ¿Qué estampado para una primera falda?

El frunce se lleva bien con los motivos pequeños repetidos por toda la tela: disimulan un frunce algo irregular y no exigen ninguna colocación. Los [Lunares](art:pois), las [Fresas](art:fraises) y las [Cerezas](art:cerises) se cortan sin pensar. El [Leopardo](art:leopard) y las [Pinceladas](art:taches-brossees) cubren toda la tela y dan carácter a una forma muy sencilla.

Para un primer intento, mejor evita un motivo muy grande o un motivo en una sola dirección: habría que cortar los dos paños en el mismo sentido y decidir dónde caen las flores. Y juzga el color en la imagen de la propia tela, que cada color muestra junto a su idea de costura.

## Lo que cuesta tu falda

Con {buy:skirt} a {price} el metro, la tela de una falda a la rodilla sale por {cost:skirt}. Cortamos al largo que pides, en metros enteros, desde {min}: para una falda más larga, toma la línea de la tabla de arriba y redondéala al metro superior. El Estudio 3D rehace la cuenta para tu talla, en metros enteros.

::calc skirt

La segunda falda se cose más deprisa que la primera. Cambia de estampado, de largo o de vuelo: el método es el mismo. Y para pasar después al vestido, nuestra guía [¿Qué tela elegir para coser un vestido?](art:robe) repasa los criterios uno a uno.`,
    },
    de: {
      title: 'Ein erstes Projekt: einen Kräuselrock nähen, Schritt für Schritt', slug: 'kraeuselrock-naehen',
      desc: 'Zwei Rechtecke, ein Gummibund, kein Schnittmuster: der Kräuselrock Schritt für Schritt, mit {buy:skirt} unseres {width} breiten Stoffs, vom Zuschnitt bis zum Saum.',
      body: `Für ein erstes Kleidungsstück ist der Kräuselrock eine sichere Wahl: Er wird aus zwei Rechtecken zugeschnitten, mit wenigen geraden Nähten zusammengesetzt und verzeiht einen Zentimeter Abweichung. Sie brauchen kein Schnittmuster, nur Ihre Maße. Bei unserem {width} breiten Stoff braucht ein knielanger Rock {buy:skirt}, also {cost:skirt} Stoff, für einen Taillenumfang bis {waistmax}. Hier ist die ganze Methode, vom Zuschnitt bis zum Saum, mit einem Gummibund, der sich ohne Verschluss anziehen lässt.

## Was brauchen Sie?

- **Den Stoff.** {buy:skirt} für einen knielangen Rock; die Tabelle weiter unten nennt die anderen Längen.
- **Ein Gummiband**, {cm:2.5} breit, etwas länger als Ihr Taillenumfang.
- **Passendes Garn**, einen Ton dunkler als der Grund des Stoffs: Es verschwindet besser in der Naht.
- **Die Grundausstattung**: Stecknadeln, eine Stoffschere, ein Maßband, Schneiderkreide, eine Sicherheitsnadel und ein Bügeleisen.

## Zwei Maße nehmen

Messen Sie Ihren Taillenumfang dort, wo der Rock sitzen soll, dann Ihren Hüftumfang an der breitesten Stelle. Das erste Maß dient zum Zuschneiden des Gummibands. Das zweite zeigt, ob der Bund passt: Er wird über die Hüften gezogen, bevor das Gummiband ihn zusammenzieht.

Wählen Sie dann die Länge und messen Sie dafür von der Taille bis dorthin, wo der Saum fallen soll. Das [3D-Studio (Meine Länge)](calc:skirt) rechnet mit einem Rock von {cm:60}, der bei vielen Figuren nahe am Knie endet. Für eine andere Länge nennt diese Tabelle die genaue Stoffmenge.

::table skirt

## Erst waschen, dann zuschneiden

Waschen und bügeln Sie den Stoff vor dem Zuschneiden so, wie Sie den Rock waschen werden: So läuft er vor dem Zuschnitt ein und nicht danach. Unsere [vorsichtige Routine](art:entretien) erklärt, wie es geht und wie man das Einlaufen an einem kleinen Quadrat misst.

Schneiden Sie dann drei Rechtecke zu, rechtwinklig und im Fadenlauf:

- **Zwei Rockbahnen**, über die ganze Breite des Stoffs, von einer Webkante zur anderen. Ihre Höhe ist die gewünschte Länge plus {cm:7}: genug für die Bundnaht und den Saum, mit etwas Reserve.
- **Einen Bundstreifen**, über die ganze Breite des Stoffs, {cm:10} hoch.

::diagram skirt | Zwei Stoffbreiten in der Länge des Rocks, Saum inbegriffen, und ein Streifen für den Bund.

Der Streifen hat die ganze Breite des Stoffs: Zum Ring geschlossen, passt er über Hüften bis etwa {cm:100} Umfang. Wenn Ihre Hüften mehr messen, schneiden Sie einen zweiten Streifen zu, nähen beide zusammen und kürzen auf die richtige Länge; planen Sie dann {cm:10} Stoff mehr ein.

## Zusammennähen und kräuseln

1. Legen Sie die beiden Bahnen rechts auf rechts und steppen Sie beide Seiten {cm:1.5} vom Rand. Versäubern Sie jede Kante mit Zickzackstich und bügeln Sie die Nähte auseinander.
2. Nähen Sie oben am Rock zwei Reihen langer Stiche, {cm:1} und {cm:1.3} vom Rand, ohne Rückstich, und lassen Sie lange Fäden hängen. Arbeiten Sie in zwei Abschnitten, Vorderteil und dann Rückenteil: Ein sehr langer Faden reißt leichter.
3. Markieren Sie die vordere Mitte, die hintere Mitte und die beiden Seitennähte mit einer Stecknadel.
4. Ziehen Sie die beiden Unterfäden vorsichtig gemeinsam an, bis die Oberkante des Rocks so lang ist wie der Bund, und verteilen Sie die Falten mit den Fingern gleichmäßig von einer Markierung zur nächsten.

## Bund und Gummiband anbringen

1. Schließen Sie den Streifen zum Ring: rechts auf rechts, die kurzen Seiten mit {cm:1.5} steppen, dann die Naht auseinanderbügeln.
2. Falten Sie den Ring der Höhe nach zur Hälfte, links auf links, und bügeln Sie den Bruch.
3. Ziehen Sie den Ring über den Rock, der auf rechts gewendet ist, offene Kanten aufeinander, seine Naht an einer Seite. Stecken Sie ihn an den Markierungen fest und steppen Sie rundherum mit {cm:1.5}; lassen Sie hinten eine Öffnung von {cm:5}.
4. Befestigen Sie das Gummiband an der Sicherheitsnadel und ziehen Sie es durch die Öffnung in den Bund ein. Probieren Sie den Rock an: Das Gummiband soll halten, ohne einzuschnüren. Legen Sie die Enden {cm:2} übereinander und nähen Sie sie fest.
5. Schließen Sie die Öffnung und versäubern Sie die Kanten von Rock und Bund zusammen. Verteilen Sie die Falten entlang des Gummibands.

## Der Saum

Probieren Sie den Rock vor einem Spiegel an und prüfen Sie die Länge. Schlagen Sie die Unterkante {cm:1} nach links um, bügeln Sie, schlagen Sie sie noch einmal {cm:3} um, bügeln und stecken Sie. Steppen Sie knapp an der ersten Bruchkante, von links. Ein letztes Bügeln über die Nähte, und der Rock ist fertig.

## Welcher Druck für einen ersten Rock?

Kräuselfalten mögen kleine Motive, die sich überall wiederholen: Sie verbergen eine etwas ungleichmäßige Falte und verlangen keine Platzierung. [Punkte](art:pois), [Erdbeeren](art:fraises) und [Kirschen](art:cerises) lassen sich ohne Nachdenken zuschneiden. [Leopard](art:leopard) und [Pinselstriche](art:taches-brossees) bedecken den ganzen Stoff und geben einer sehr einfachen Form Charakter.

Für einen ersten Versuch meiden Sie lieber ein sehr großes Motiv oder ein Motiv mit Laufrichtung: Sie müssten beide Bahnen in derselben Richtung zuschneiden und entscheiden, wohin die Blüten fallen. Und beurteilen Sie die Farbe am Bild des Stoffs selbst, das jede Farbe neben ihrer Nähidee zeigt.

## Was Ihr Rock kostet

Mit {buy:skirt} zu {price} pro Meter kostet der Stoff für einen knielangen Rock {cost:skirt}. Wir schneiden auf die gewünschte Länge zu, in ganzen Metern, ab {min}: Für einen längeren Rock nehmen Sie die Zeile der Tabelle oben und runden auf den nächsten Meter auf. Das 3D-Studio rechnet für Ihre Größe neu, in ganzen Metern.

::calc skirt

Der zweite Rock ist schneller genäht als der erste. Wechseln Sie Druck, Länge oder Weite: Die Methode bleibt dieselbe. Und wenn Sie danach ein Kleid nähen möchten, geht unser Ratgeber [Welchen Stoff für ein Kleid wählen?](art:robe) die Kriterien eins nach dem anderen durch.`,
    },
    it: {
      title: 'Un primo progetto: cucire una gonna arricciata, passo dopo passo', slug: 'cucire-una-gonna-arricciata',
      desc: 'Due rettangoli, una cintura elastica, nessun cartamodello: la gonna arricciata passo dopo passo, con {buy:skirt} del nostro tessuto alto {width}, dal taglio all’orlo.',
      body: `Per un primo capo, la gonna arricciata è una scelta sicura: si taglia in due rettangoli, si monta con poche cuciture dritte e perdona un centimetro di differenza. Non serve un cartamodello, bastano le tue misure. Sul nostro tessuto alto {width}, una gonna al ginocchio richiede {buy:skirt}, cioè {cost:skirt} di tessuto, per un giro vita fino a {waistmax}. Ecco il metodo completo, dal taglio all’orlo, con una cintura elastica che si indossa senza chiusura.

## Di che cosa hai bisogno?

- **Il tessuto.** {buy:skirt} per una gonna al ginocchio; la tabella più in basso indica le altre lunghezze.
- **Un elastico** largo {cm:2.5}, un po’ più lungo del tuo giro vita.
- **Filo in tinta**, un tono più scuro del fondo del tessuto: si confonde meglio nella cucitura.
- **L’occorrente di base**: spilli, forbici da sarta, metro a nastro, gessetto da sarta, una spilla da balia e un ferro da stiro.

## Prendere due misure

Misura il giro vita nel punto in cui porterai la gonna, poi il giro fianchi nel punto più largo. La prima misura serve per tagliare l’elastico. La seconda verifica che la cintura passi: si infila dai fianchi prima che l’elastico la stringa.

Scegli poi la lunghezza, misurando dalla vita fino al punto in cui deve cadere l’orlo. Lo [Studio 3D (Il mio metraggio)](calc:skirt) conta una gonna di {cm:60}, che su molte figure arriva vicino al ginocchio. Per un’altra lunghezza, questa tabella indica il metraggio esatto.

::table skirt

## Lavare, poi tagliare

Lava e stira il tessuto prima di tagliarlo, come laverai la gonna: così si restringe prima del taglio e non dopo. La nostra [routine prudente](art:entretien) spiega come fare e come misurare il restringimento su un piccolo quadrato.

Taglia poi tre rettangoli, ben in squadra e in drittofilo:

- **Due teli di gonna**, per tutta l’altezza del tessuto, da una cimosa all’altra. La loro altezza è la lunghezza voluta più {cm:7}: quanto basta per la cucitura della cintura e per l’orlo, con un po’ di margine.
- **Una striscia per la cintura**, per tutta l’altezza del tessuto, alta {cm:10}.

::diagram skirt | Due altezze di tessuto tagliate alla lunghezza della gonna, orlo compreso, e una striscia per la cintura.

La striscia ha tutta l’altezza del tessuto: una volta chiusa ad anello, passa su fianchi fino a circa {cm:100} di circonferenza. Se i tuoi fianchi misurano di più, taglia una seconda striscia, uniscile e rifila alla lunghezza giusta; in quel caso prevedi {cm:10} di tessuto in più.

## Unire e arricciare

1. Appoggia i due teli dritto contro dritto e cuci i due fianchi a {cm:1.5} dal bordo. Rifinisci ogni bordo a punto zigzag, poi apri le cuciture con il ferro.
2. In cima alla gonna, fai due file di punti lunghi, a {cm:1} e a {cm:1.3} dal bordo, senza punto indietro, lasciando fili lunghi. Falle in due volte, davanti e poi dietro: un filo troppo lungo si rompe più facilmente.
3. Segna con uno spillo il centro davanti, il centro dietro e le due cuciture laterali.
4. Tira piano insieme i due fili della spolina finché il bordo superiore della gonna ha la lunghezza della cintura, poi distribuisci le arricciature con le dita, regolari da un segno all’altro.

## Montare la cintura e l’elastico

1. Chiudi la striscia ad anello: dritto contro dritto, cuci i lati corti a {cm:1.5}, poi apri la cucitura con il ferro.
2. Piega l’anello a metà nel senso dell’altezza, rovescio contro rovescio, e stira la piega.
3. Infila l’anello sulla gonna rivoltata sul dritto, bordi vivi insieme, con la sua cucitura su un fianco. Appunta seguendo i segni, poi cuci a {cm:1.5} tutto intorno, lasciando un’apertura di {cm:5} dietro.
4. Aggancia l’elastico alla spilla da balia e fallo passare nella cintura dall’apertura. Prova la gonna: l’elastico deve tenere senza stringere. Sovrapponi le estremità di {cm:2} e cucile con cura.
5. Chiudi l’apertura, poi rifinisci insieme i bordi della gonna e della cintura. Distribuisci le arricciature lungo l’elastico.

## L’orlo

Prova la gonna davanti a uno specchio e controlla la lunghezza. Ripiega il fondo sul rovescio di {cm:1}, stira, poi ripiega ancora di {cm:3}, stira e appunta. Cuci rasente la prima piega, dal rovescio. Un’ultima stiratura sulle cuciture, e la gonna è finita.

## Quale stampa per una prima gonna?

Le arricciature amano i piccoli motivi ripetuti ovunque: nascondono un’arricciatura un po’ irregolare e non chiedono alcun piazzamento. I [Pois](art:pois), le [Fragole](art:fraises) e le [Ciliegie](art:cerises) si tagliano senza pensarci. Il [Leopardo](art:leopard) e le [Pennellate](art:taches-brossees) coprono tutto il tessuto e danno carattere a una forma molto semplice.

Per una prima prova, meglio evitare un motivo molto grande o un motivo a senso unico: bisognerebbe tagliare i due teli nello stesso verso e decidere dove cadono i fiori. E giudica il colore sull’immagine del tessuto stesso, che ogni variante mostra accanto alla sua idea di cucito.

## Quanto costa la tua gonna

Con {buy:skirt} a {price} al metro, il tessuto di una gonna al ginocchio costa {cost:skirt}. Tagliamo alla lunghezza richiesta, a metri interi, da {min}: per una gonna più lunga, prendi la riga della tabella più in alto e arrotondala al metro superiore. Lo Studio 3D rifà il conto per la tua taglia, a metri interi.

::calc skirt

La seconda gonna si cuce più in fretta della prima. Cambia stampa, lunghezza o ampiezza: il metodo resta lo stesso. E per passare poi all’abito, la nostra guida [Quale tessuto scegliere per cucire un abito?](art:robe) riprende i criteri uno per uno.`,
    },
    ar: {
      title: 'مشروع أول: خياطة تنورة مزمومة خطوة بخطوة', slug: 'sew-a-gathered-skirt',
      desc: 'مستطيلان وحزام مطاطي ومن دون باترون: التنورة المزمومة خطوة بخطوة، بـ{buy:skirt} من قماشنا بعرض {width}، من القص حتى الحاشية السفلية.',
      body: `لأول قطعة ملابس، التنورة المزمومة خيار آمن: تُقص من مستطيلين، وتُجمع ببضع درزات مستقيمة، وتتسامح مع فرق سنتيمتر هنا أو هناك. لا تحتاجين إلى باترون، بل إلى مقاساتك فقط. على قماشنا بعرض {width}، تحتاج تنورة إلى الركبة إلى {buy:skirt}، أي {cost:skirt} من القماش، لمحيط خصر حتى {waistmax}. إليك الطريقة كاملة، من القص حتى الحاشية، مع حزام مطاطي يُلبس من دون سحّاب أو زر.

## ما الذي تحتاجين إليه؟

- **القماش.** {buy:skirt} لتنورة إلى الركبة؛ والجدول أدناه يعطي الأطوال الأخرى.
- **شريط مطاطي** بعرض {cm:2.5}، أطول قليلاً من محيط خصرك.
- **خيط مناسب**، أغمق بدرجة من أرضية القماش: فهو يختفي أفضل في الدرزة.
- **الأدوات الأساسية**: دبابيس، ومقص خياطة، وشريط قياس، وطبشور خياطة، ودبوس أمان، ومكواة.

## خذي مقاسين

قيسي محيط خصرك حيث ستجلس التنورة، ثم محيط وركيك عند أعرض نقطة. الأول لقص الشريط المطاطي. والثاني للتأكد من أن الحزام سيمر: فهو يُلبس من فوق الوركين قبل أن يشدّه المطاط.

ثم اختاري الطول، بالقياس من الخصر حتى المكان الذي يجب أن تقع عنده الحاشية. [استوديو المتجر ثلاثي الأبعاد](calc:skirt) يحسب تنورة بطول {cm:60}، وهي تصل قرب الركبة عند كثير من القامات. ولطول آخر، يعطي هذا الجدول كمية القماش بدقة.

::table skirt

## اغسلي ثم قصّي

اغسلي القماش واكويه قبل قصه، كما ستغسلين التنورة: هكذا ينكمش قبل القص لا بعده. [روتيننا الحذر](art:entretien) يشرح الطريقة، وكيف يُقاس هذا الانكماش على مربع صغير.

ثم قصّي ثلاثة مستطيلات، بزوايا قائمة وفي اتجاه النسيج:

- **قطعتان للتنورة**، بعرض القماش كله، من حاشية إلى أخرى. ارتفاع كل منهما هو الطول المطلوب مع {cm:7}: ما يكفي لدرزة الحزام وللحاشية، مع هامش صغير.
- **شريط للحزام**، بعرض القماش كله، وبارتفاع {cm:10}.

::diagram skirt | عرضان من القماش مقصوصان بطول التنورة مع الحاشية، وشريط للحزام.

الشريط بعرض القماش كله: وعندما يُغلق على شكل حلقة، يمر فوق وركين يصل محيطهما إلى نحو {cm:100}. إذا كان محيط وركيك أكبر، فقصّي شريطاً ثانياً، واجمعي الاثنين، ثم قصّيهما بالطول المناسب؛ وفي هذه الحالة احسبي {cm:10} إضافية من القماش.

## التجميع والزمّ

1. ضعي القطعتين وجهاً لوجه، وادرزي الجانبين على بعد {cm:1.5} من الحافة. أنهي كل حافة بغرزة متعرجة، ثم افتحي الدرزات بالمكواة.
2. في أعلى التنورة، اخيطي صفين من الغرز الطويلة، على بعد {cm:1} و{cm:1.3} من الحافة، من دون غرزة رجوع، واتركي خيوطاً طويلة. اعملي ذلك على مرتين، الأمام ثم الخلف: فالخيط الطويل جداً ينقطع بسهولة أكبر.
3. علّمي بدبوس منتصف الأمام ومنتصف الخلف ودرزتي الجانبين.
4. اسحبي خيطي المكوك معاً برفق حتى يصبح أعلى التنورة بطول الحزام، ثم وزّعي الزمّات بأصابعك بانتظام من علامة إلى أخرى.

## تركيب الحزام والمطاط

1. أغلقي الشريط على شكل حلقة: وجهاً لوجه، ادرزي طرفيه القصيرين على بعد {cm:1.5}، ثم افتحي الدرزة بالمكواة.
2. اطوي الحلقة إلى نصفين في اتجاه الارتفاع، ظهراً لظهر، واكوي الطيّة.
3. أدخلي الحلقة فوق التنورة وهي على وجهها، والحواف الخام معاً، ودرزتها على أحد الجانبين. ثبّتيها بالدبابيس عند العلامات، ثم ادرزي على بعد {cm:1.5} على طول الدائرة، مع ترك فتحة بطول {cm:5} في الخلف.
4. علّقي الشريط المطاطي بدبوس الأمان، ومرّريه داخل الحزام من الفتحة. جرّبي التنورة: يجب أن يثبت المطاط من دون أن يضغط. ضعي طرفيه فوق بعضهما بمقدار {cm:2} واخيطيهما بإحكام.
5. أغلقي الفتحة، ثم أنهي حواف التنورة والحزام معاً. وزّعي الزمّات على طول المطاط.

## الحاشية

جرّبي التنورة أمام مرآة وتأكدي من طولها. اطوي الحافة السفلية نحو الظهر بمقدار {cm:1}، واكويها، ثم اطويها مرة أخرى بمقدار {cm:3}، واكويها وثبّتيها بالدبابيس. ادرزي بمحاذاة الطيّة الأولى من جهة الظهر. كيّة أخيرة على الدرزات، وتصبح التنورة جاهزة.

## أي نقشة لأول تنورة؟

الزمّات تحب النقوش الصغيرة المتكررة في كل مكان: فهي تخفي زمّة غير منتظمة قليلاً ولا تتطلب أي توزيع للنقشة. [المنقّط](art:pois) و[الفراولة](art:fraises) و[الكرز](art:cerises) تُقص من دون تفكير. أما [النمر](art:leopard) و[ضربات الفرشاة](art:taches-brossees) فتغطي القماش كله وتمنح شكلاً بسيطاً جداً طابعاً مميزاً.

في التجربة الأولى، يُستحسن تجنب نقشة كبيرة جداً أو نقشة باتجاه واحد: إذ يجب حينها قص القطعتين في الاتجاه نفسه وتحديد مكان وقوع الزهور. واحكمي على اللون من صورة القماش نفسه، التي يعرضها كل لون إلى جانب فكرة الخياطة.

## كم تكلّف تنورتك

مع {buy:skirt} بسعر {price} للمتر، يكلّف قماش تنورة إلى الركبة {cost:skirt}. نقصّ بالطول الذي تطلبينه، بالأمتار الكاملة، ابتداءً من {min}: ولتنورة أطول، خذي سطر الجدول أعلاه وقرّبيه إلى المتر الأعلى. والاستوديو ثلاثي الأبعاد يعيد الحساب بحسب مقاسك، بالأمتار الكاملة.

::calc skirt

التنورة الثانية تُخاط أسرع من الأولى. غيّري النقشة أو الطول أو الاتساع: الطريقة تبقى نفسها. وللانتقال بعدها إلى الفستان، يستعرض دليلنا [أي قماش تختارين لخياطة فستان؟](art:robe) المعايير واحداً تلو الآخر.`,
    },
  },
};
export default a;
