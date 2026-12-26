// Journal article 4: sewing ideas for the festive season (gifts to sew, and fabric as a gift for someone who sews).
// French is the reference; the five other languages are full translations with the same blocks in the same order.
// Every length and amount is a placeholder computed at build time. No date, no deadline, no stock wording, no place
// name: delivery is linked (the help page), never described. Only fabrics the shop really sells are named.
import type { Article } from '../types.ts';

const a: Article = {
  id: 'fetes', kind: 'season', order: 4, date: '2026-12-03', lead: ['roses', 'pois', 'leopard'], products: ['pois', 'roses', 'leopard', 'cerises'],
  featured: { from: '11-01', to: '12-31' }, next: ['metrage', 'pois', 'jupe', 'entretien'],
  t: {
    fr: {
      title: 'Idées couture pour les fêtes : cadeaux à coudre et cadeaux pour celles qui cousent', slug: 'idees-couture-fetes-cadeaux',
      desc: 'Des cadeaux à coudre en une soirée ou en un week-end, et le bon métrage à offrir à quelqu’un qui coud : idées, longueurs et prix calculés pour un tissu de {width}.',
      body: `Le plus beau cadeau cousu est celui que l’on finit à temps : choisissez un projet à la mesure des soirées qu’il vous reste. Une soirée suffit pour des chouchous, un foulard ou un pochon ; un week-end pour une jupe froncée ou une blouse. Et pour quelqu’un qui coud, offrez le tissu lui-même, coupé à la bonne longueur : {buy:skirt} pour une jupe, {buy:top:M} pour une blouse, {buy:dress:M} pour une robe.

## Trois cadeaux à coudre en une soirée

Ces petits projets se coupent dans très peu de tissu. Notre coupe minimale, {min}, coûte {mincost} et suffit pour chacun d’eux, avec des chutes pour le suivant.

- **Les chouchous.** Une bande de tissu, un élastique, deux coutures droites. Dans {min} de tissu, on en coupe plusieurs : de quoi en glisser un dans chaque paquet.
- **Le foulard carré.** Un carré de {cm:55} de côté, ourlé finement, se noue dans les cheveux, au cou ou à l’anse d’un sac. Prenez {min}, soit {mincost} : le carré y tient largement, et il reste de quoi coudre des chouchous.
- **Le pochon cadeau.** Un rectangle plié, une coulisse, un ruban : il emballe le cadeau, puis se garde pour le linge fin ou les voyages.

### Le chouchou, pas à pas

1. Coupez une bande de {cm:50} sur {cm:10}.
2. Pliez-la en deux dans la longueur, endroit contre endroit, et piquez le grand côté à {cm:1} du bord.
3. Retournez le tube, enfilez {cm:20} d’élastique à l’aide d’une épingle de sûreté et nouez-le.
4. Rentrez une extrémité dans l’autre et fermez d’une piqûre.

Un petit motif convient mieux à ces formats : les [Pois](art:pois) et le [Léopard](art:leopard) restent lisibles même sur une bande de quelques centimètres.

## Un cadeau à coudre en un week-end

Si vous connaissez bien la personne, un vêtement simple reste le cadeau qui touche le plus.

- **La jupe froncée.** Deux panneaux et une ceinture, élastiquée au dos si vous n’êtes pas sûre du tour de taille. Il faut {buy:skirt}, soit {cost:skirt} de tissu.
- **La blouse ample.** Une coupe droite pardonne un centimètre d’écart. Comptez {buy:top:M} en taille M, soit {cost:top:M}.

Évitez les vêtements ajustés pour une surprise : sans essayage, mieux vaut une forme ample et une taille élastiquée. Et lavez le tissu avant de le couper, en suivant [la routine prudente](art:entretien) : un cadeau qui change de taille au premier lavage n’en est plus un.

::figure leopard skirt | une jupe froncée, le cadeau cousu main le plus rapide

## Comment offrir du tissu à quelqu’un qui coud ?

Pour une personne qui coud, un beau métrage vaut tous les paquets : c’est la promesse d’un projet. Le seul risque est d’en offrir trop peu. Ce tableau donne la longueur à offrir selon le projet, calculée pour notre tissu.

::table print

Si vous ne connaissez ni son projet ni sa taille, visez {buy:dress:M} : c’est assez pour une robe au genou en taille M, et largement pour une blouse ou une jupe froncée. À {price} le mètre, cela représente {cost:dress:M}. Glissez dans le paquet l’adresse de [notre guide du métrage](art:metrage) : elle saura quoi en faire.

## Composer un coffret pour une débutante

Pour quelqu’un qui commence, le tissu seul peut intimider. Ajoutez de quoi se lancer dès le lendemain.

- **Le tissu, déjà calculé.** {buy:skirt} pour une première jupe froncée : c’est le projet le plus indulgent.
- **Le fil assorti.** Choisissez-le un ton plus foncé que le fond du tissu : il se fond mieux dans la couture.
- **Une carte écrite à la main.** Notez-y la largeur du tissu, {width}, la longueur offerte et le conseil qui évite la première déception : laver avant de couper.

Nous ne vendons que le tissu ; le fil, les aiguilles et l’élastique se trouvent dans toutes les merceries.

## Comment choisir l’imprimé pour quelqu’un d’autre ?

On choisit plus facilement pour une autre en regardant ce qu’elle porte déjà.

- **Elle porte surtout de l’uni.** Restez discrète : des [Pois](art:pois) sur fond sombre, ou un coloris gris ou bleu.
- **Elle aime les fleurs.** Les [Roses](art:roses) sur fond clair font une robe ou une blouse pour les beaux jours.
- **Elle ose.** Le [Léopard](art:leopard) ou les [Taches brossées](art:taches-brossees), en jupe ou en chemise.
- **Vous hésitez.** Prenez un fond sombre : il va à tout le monde et se porte toute l’année.

::products pois roses leopard cerises

## Emballer sans papier

Le tissu fait son propre emballage. Pliez le métrage en rectangle, posez-le au centre d’un carré de tissu ou d’un foulard, puis nouez les coins opposés deux à deux. Comptez un carré dont la diagonale mesure environ trois fois le plus grand côté du paquet. Le nœud tient sans ruban adhésif, le paquet se défait d’un geste, et l’emballage est déjà un second cadeau.

## Ce que nous promettons, et rien de plus

Nous coupons à la longueur demandée, en mètres entiers, à partir de {min}. Chaque coloris est montré deux fois, le tissu lui-même puis une idée de couture, pour que vous sachiez ce que vous offrez. Nos tissus sont choisis avec soin, et nous n’écrivons que ce que nous savons : la composition exacte et le poids seront publiés quand notre fournisseur les aura confirmés par écrit. Pour la livraison, tout est expliqué sur [la page d’aide](help).

::calc`,
    },
    en: {
      title: 'Festive sewing ideas: gifts to sew and gifts for people who sew', slug: 'festive-sewing-gift-ideas',
      desc: 'Gifts to sew in an evening or a weekend, and the right length to give someone who sews: ideas, lengths and prices worked out for a fabric {width} wide.',
      body: `The loveliest handmade gift is the one you finish in time: choose a project that fits the evenings you have left. One evening is enough for scrunchies, a scarf or a drawstring bag; a weekend for a gathered skirt or a blouse. And for someone who sews, give the fabric itself, cut to the right length: {buy:skirt} for a skirt, {buy:top:M} for a blouse, {buy:dress:M} for a dress.

## Three gifts to sew in an evening

These small projects are cut from very little fabric. Our minimum cut, {min}, costs {mincost} and is enough for each of them, with offcuts for the next.

- **Scrunchies.** A strip of fabric, a piece of elastic, two straight seams. From {min} of fabric you can cut several: enough to slip one into every parcel.
- **The square scarf.** A square {cm:55} across, with a fine hem, ties in the hair, at the neck or on the handle of a bag. Buy {min}, which is {mincost}: the square fits with room to spare, and there is enough left for scrunchies.
- **The gift bag.** A folded rectangle, a casing, a ribbon: it wraps the present, then stays in use for delicate laundry or travel.

### The scrunchie, step by step

1. Cut a strip {cm:50} by {cm:10}.
2. Fold it in half lengthways, right sides together, and stitch the long side {cm:1} from the edge.
3. Turn the tube right side out, thread {cm:20} of elastic through with a safety pin and knot it.
4. Tuck one end into the other and close with a line of stitching.

A small motif suits these sizes better: [Polka dots](art:pois) and [Leopard](art:leopard) stay readable even on a strip a few centimetres wide.

## A gift to sew in a weekend

If you know the person well, a simple garment is still the gift that touches most.

- **The gathered skirt.** Two panels and a waistband, elasticated at the back if you are not sure of the waist measurement. It takes {buy:skirt}, which is {cost:skirt} of fabric.
- **The loose blouse.** A straight cut forgives a centimetre either way. Allow {buy:top:M} in size M, which is {cost:top:M}.

Avoid fitted garments for a surprise: with no fitting, a loose shape and an elasticated waist are the safer choice. And wash the fabric before you cut it, following [the cautious routine](art:entretien): a gift that changes size in its first wash is no longer a gift.

::figure leopard skirt | a gathered skirt, the quickest handmade gift

## How do you give fabric to someone who sews?

For someone who sews, a good length of fabric beats any parcel: it is the promise of a project. The only risk is giving too little. This table gives the length to give for each project, worked out for our fabric.

::table print

If you know neither the project nor the size, aim for {buy:dress:M}: that is enough for a knee-length dress in size M, and plenty for a blouse or a gathered skirt. At {price} a metre, it comes to {cost:dress:M}. Slip the address of [our guide to fabric lengths](art:metrage) into the parcel: she will know what to do with it.

## Putting together a box for a beginner

For someone just starting out, fabric on its own can be daunting. Add what she needs to begin the very next day.

- **The fabric, already worked out.** {buy:skirt} for a first gathered skirt: it is the most forgiving project.
- **Matching thread.** Choose it one shade darker than the ground of the fabric: it blends into the seam better.
- **A handwritten card.** Note the width of the fabric, {width}, the length you are giving and the advice that spares the first disappointment: wash before you cut.

We sell the fabric only; thread, needles and elastic can be found in any haberdashery.

## How do you choose the print for someone else?

It is easier to choose for another person by looking at what she already wears.

- **She mostly wears plains.** Stay discreet: [Polka dots](art:pois) on a dark ground, or a grey or blue colourway.
- **She loves flowers.** [Roses](art:roses) on a light ground make a dress or a blouse for fine days.
- **She is bold.** [Leopard](art:leopard) or [Brushstrokes](art:taches-brossees), as a skirt or a shirt.
- **You cannot decide.** Take a dark ground: it suits everyone and is worn all year round.

::products pois roses leopard cerises

## Wrapping without paper

Fabric makes its own wrapping. Fold the length into a rectangle, lay it in the middle of a square of fabric or a scarf, then knot the opposite corners in pairs. Allow a square whose diagonal is about three times the longest side of the parcel. The knot holds without sticky tape, the parcel opens in one movement, and the wrapping is already a second gift.

## What we promise, and nothing more

We cut to the length you ask for, in whole metres, from {min}. Every colourway is shown twice, the fabric itself and then a sewing idea, so that you know what you are giving. Our fabrics are chosen with care, and we only write what we know: the exact composition and the weight will be published once our supplier has confirmed them in writing. For delivery, everything is explained on [the help page](help).

::calc`,
    },
    es: {
      title: 'Ideas de costura para las fiestas: regalos para coser y regalos para quien cose', slug: 'ideas-costura-fiestas-regalos',
      desc: 'Regalos para coser en una tarde o en un fin de semana, y el metraje adecuado para regalar a alguien que cose: ideas, largos y precios calculados para una tela de {width}.',
      body: `El regalo cosido más bonito es el que se termina a tiempo: elige un proyecto a la medida de las tardes que te quedan. Una tarde basta para unos coleteros, un pañuelo o una bolsita; un fin de semana, para una falda fruncida o una blusa. Y a quien cose, regálale la tela misma, cortada al largo adecuado: {buy:skirt} para una falda, {buy:top:M} para una blusa, {buy:dress:M} para un vestido.

## Tres regalos para coser en una tarde

Estos pequeños proyectos se cortan con muy poca tela. Nuestro corte mínimo, {min}, cuesta {mincost} y basta para cada uno de ellos, con retales para el siguiente.

- **Los coleteros.** Una tira de tela, una goma, dos costuras rectas. De {min} de tela salen varios: suficientes para meter uno en cada paquete.
- **El pañuelo cuadrado.** Un cuadrado de {cm:55} de lado, con un dobladillo fino, se anuda en el pelo, al cuello o en el asa de un bolso. Compra {min}, es decir, {mincost}: el cuadrado cabe de sobra y queda tela para unos coleteros.
- **La bolsita de regalo.** Un rectángulo doblado, una jareta, una cinta: envuelve el regalo y después se guarda para la ropa delicada o los viajes.

### El coletero, paso a paso

1. Corta una tira de {cm:50} por {cm:10}.
2. Dóblala por la mitad a lo largo, derecho con derecho, y cose el lado largo a {cm:1} del borde.
3. Da la vuelta al tubo, pasa {cm:20} de goma con un imperdible y anúdala.
4. Mete un extremo dentro del otro y cierra con un pespunte.

Un motivo pequeño va mejor con estos tamaños: los [Lunares](art:pois) y el [Leopardo](art:leopard) se leen bien incluso en una tira de pocos centímetros.

## Un regalo para coser en un fin de semana

Si conoces bien a la persona, una prenda sencilla sigue siendo el regalo que más llega.

- **La falda fruncida.** Dos paños y una cinturilla, con goma en la espalda si no estás segura del contorno de cintura. Hacen falta {buy:skirt}, es decir, {cost:skirt} de tela.
- **La blusa amplia.** Un corte recto perdona un centímetro de diferencia. Cuenta {buy:top:M} en talla M, es decir, {cost:top:M}.

Evita las prendas ajustadas para una sorpresa: sin prueba, es mejor una forma amplia y una cintura con goma. Y lava la tela antes de cortarla, siguiendo [la rutina prudente](art:entretien): un regalo que cambia de talla en el primer lavado deja de ser un regalo.

::figure leopard skirt | una falda fruncida, el regalo hecho a mano más rápido

## ¿Cómo regalar tela a alguien que cose?

Para quien cose, un buen metraje vale más que cualquier paquete: es la promesa de un proyecto. El único riesgo es quedarse corta. Esta tabla indica el largo que conviene regalar según el proyecto, calculado para nuestra tela.

::table print

Si no conoces ni su proyecto ni su talla, apunta a {buy:dress:M}: alcanza para un vestido a la rodilla en talla M, y de sobra para una blusa o una falda fruncida. A {price} el metro, son {cost:dress:M}. Mete en el paquete la dirección de [nuestra guía del metraje](art:metrage): sabrá qué hacer con ella.

## Preparar una caja para una principiante

Para quien empieza, la tela sola puede imponer. Añade lo necesario para ponerse manos a la obra al día siguiente.

- **La tela, ya calculada.** {buy:skirt} para una primera falda fruncida: es el proyecto más indulgente.
- **El hilo a juego.** Elígelo un tono más oscuro que el fondo de la tela: se funde mejor en la costura.
- **Una tarjeta escrita a mano.** Anota el ancho de la tela, {width}, el largo regalado y el consejo que evita la primera decepción: lavar antes de cortar.

Nosotros solo vendemos la tela; el hilo, las agujas y la goma se encuentran en cualquier mercería.

## ¿Cómo elegir el estampado para otra persona?

Se elige mejor para otra persona fijándose en lo que ya lleva.

- **Lleva sobre todo lisos.** Sé discreta: unos [Lunares](art:pois) sobre fondo oscuro, o un color gris o azul.
- **Le gustan las flores.** Las [Rosas](art:roses) sobre fondo claro hacen un vestido o una blusa para los días de buen tiempo.
- **Se atreve.** El [Leopardo](art:leopard) o las [Pinceladas](art:taches-brossees), en falda o en camisa.
- **Dudas.** Elige un fondo oscuro: le sienta bien a cualquiera y se lleva todo el año.

::products pois roses leopard cerises

## Envolver sin papel

La tela es su propio envoltorio. Dobla el metraje en rectángulo, colócalo en el centro de un cuadrado de tela o de un pañuelo y anuda las esquinas opuestas de dos en dos. Calcula un cuadrado cuya diagonal mida unas tres veces el lado más largo del paquete. El nudo aguanta sin cinta adhesiva, el paquete se deshace con un gesto, y el envoltorio ya es un segundo regalo.

## Lo que prometemos, y nada más

Cortamos al largo que pidas, en metros enteros, a partir de {min}. Cada color se muestra dos veces, la tela misma y después una idea de costura, para que sepas lo que regalas. Nuestras telas están elegidas con cuidado, y solo escribimos lo que sabemos: la composición exacta y el peso se publicarán cuando nuestro proveedor los confirme por escrito. Para la entrega, todo está explicado en [la página de ayuda](help).

::calc`,
    },
    de: {
      title: 'Nähideen für die Festtage: Geschenke zum Nähen und Geschenke für alle, die nähen', slug: 'naehideen-festtage-geschenke',
      desc: 'Geschenke, die an einem Abend oder an einem Wochenende genäht sind, und die richtige Stofflänge für alle, die nähen: Ideen, Längen und Preise, berechnet für einen {width} breiten Stoff.',
      body: `Das schönste genähte Geschenk ist das, das rechtzeitig fertig wird: Wählen Sie ein Projekt, das zu den Abenden passt, die Ihnen bleiben. Ein Abend genügt für Haargummis, ein Tuch oder einen Beutel; ein Wochenende für einen Kräuselrock oder eine Bluse. Und wer selbst näht, freut sich über den Stoff selbst, in der richtigen Länge zugeschnitten: {buy:skirt} für einen Rock, {buy:top:M} für eine Bluse, {buy:dress:M} für ein Kleid.

## Drei Geschenke, die an einem Abend genäht sind

Diese kleinen Projekte brauchen sehr wenig Stoff. Unser kleinster Zuschnitt, {min}, kostet {mincost} und reicht für jedes davon, mit Resten für das nächste.

- **Die Haargummis.** Ein Stoffstreifen, ein Gummiband, zwei gerade Nähte. Aus {min} Stoff lassen sich mehrere zuschneiden: genug, um in jedes Päckchen eines zu legen.
- **Das quadratische Tuch.** Ein Quadrat mit {cm:55} Seitenlänge, fein gesäumt, lässt sich im Haar, um den Hals oder am Henkel einer Tasche binden. Kaufen Sie {min}, das sind {mincost}: Das Quadrat passt bequem hinein, und es bleibt genug für Haargummis.
- **Der Geschenkbeutel.** Ein gefaltetes Rechteck, ein Tunnelzug, ein Band: Er verpackt das Geschenk und dient danach für feine Wäsche oder auf Reisen.

### Das Haargummi, Schritt für Schritt

1. Schneiden Sie einen Streifen von {cm:50} mal {cm:10} zu.
2. Falten Sie ihn der Länge nach rechts auf rechts und steppen Sie die lange Seite {cm:1} vom Rand entfernt.
3. Wenden Sie den Schlauch, ziehen Sie {cm:20} Gummiband mit einer Sicherheitsnadel ein und verknoten Sie es.
4. Stecken Sie ein Ende in das andere und schließen Sie es mit einer Naht.

Ein kleines Muster passt besser zu diesen Formaten: Die [Punkte](art:pois) und der [Leopard](art:leopard) bleiben selbst auf einem wenige Zentimeter breiten Streifen lesbar.

## Ein Geschenk, das an einem Wochenende genäht ist

Wenn Sie die Person gut kennen, bleibt ein einfaches Kleidungsstück das Geschenk, das am meisten berührt.

- **Der Kräuselrock.** Zwei Bahnen und ein Bund, hinten mit Gummizug, wenn Sie den Taillenumfang nicht genau kennen. Sie brauchen {buy:skirt}, das sind {cost:skirt} Stoff.
- **Die weite Bluse.** Ein gerader Schnitt verzeiht einen Zentimeter Abweichung. Rechnen Sie in Größe M mit {buy:top:M}, das sind {cost:top:M}.

Vermeiden Sie für eine Überraschung eng anliegende Kleidungsstücke: Ohne Anprobe sind eine weite Form und ein Gummizug in der Taille die sicherere Wahl. Und waschen Sie den Stoff vor dem Zuschnitt, nach [der vorsichtigen Routine](art:entretien): Ein Geschenk, das bei der ersten Wäsche die Größe ändert, ist keines mehr.

::figure leopard skirt | ein Kräuselrock, das schnellste selbst genähte Geschenk

## Wie verschenkt man Stoff an jemanden, der näht?

Wer näht, freut sich über eine schöne Stofflänge mehr als über jedes Päckchen: Sie ist das Versprechen eines Projekts. Das einzige Risiko ist, zu wenig zu schenken. Diese Tabelle nennt die Länge, die sich je nach Projekt verschenken lässt, berechnet für unseren Stoff.

::table print

Wenn Sie weder das Projekt noch die Größe kennen, peilen Sie {buy:dress:M} an: Das reicht für ein knielanges Kleid in Größe M und erst recht für eine Bluse oder einen Kräuselrock. Bei {price} pro Meter sind das {cost:dress:M}. Legen Sie die Adresse von [unserem Ratgeber zum Stoffbedarf](art:metrage) mit ins Päckchen: Sie wird wissen, was sie damit anfängt.

## Ein Set für eine Anfängerin zusammenstellen

Für jemanden, der gerade anfängt, kann Stoff allein einschüchternd wirken. Legen Sie dazu, was sie braucht, um gleich am nächsten Tag loszulegen.

- **Der Stoff, schon berechnet.** {buy:skirt} für einen ersten Kräuselrock: Das ist das nachsichtigste Projekt.
- **Das passende Garn.** Wählen Sie es einen Ton dunkler als den Grund des Stoffes: Es verschwindet besser in der Naht.
- **Eine handgeschriebene Karte.** Notieren Sie darauf die Stoffbreite, {width}, die geschenkte Länge und den Rat, der die erste Enttäuschung erspart: vor dem Zuschnitt waschen.

Wir verkaufen nur den Stoff; Garn, Nadeln und Gummiband gibt es in jedem Kurzwarengeschäft.

## Wie wählt man den Druck für jemand anderen?

Für eine andere Person wählt es sich leichter, wenn man darauf achtet, was sie schon trägt.

- **Sie trägt vor allem Unifarben.** Bleiben Sie zurückhaltend: [Punkte](art:pois) auf dunklem Grund oder eine graue oder blaue Farbvariante.
- **Sie liebt Blumen.** Die [Rosen](art:roses) auf hellem Grund ergeben ein Kleid oder eine Bluse für schöne Tage.
- **Sie traut sich etwas.** Der [Leopard](art:leopard) oder die [Pinselstriche](art:taches-brossees), als Rock oder als Hemd.
- **Sie sind unsicher.** Nehmen Sie einen dunklen Grund: Er steht allen und lässt sich das ganze Jahr tragen.

::products pois roses leopard cerises

## Verpacken ohne Papier

Der Stoff ist seine eigene Verpackung. Falten Sie die Stofflänge zu einem Rechteck, legen Sie es in die Mitte eines Stoffquadrats oder eines Tuchs und verknoten Sie dann die gegenüberliegenden Ecken paarweise. Rechnen Sie mit einem Quadrat, dessen Diagonale etwa dreimal so lang ist wie die längste Seite des Päckchens. Der Knoten hält ohne Klebeband, das Päckchen öffnet sich mit einem Handgriff, und die Verpackung ist schon ein zweites Geschenk.

## Was wir versprechen, und nicht mehr

Wir schneiden auf die gewünschte Länge zu, in ganzen Metern, ab {min}. Jede Farbvariante wird zweimal gezeigt, der Stoff selbst und dann eine Nähidee, damit Sie wissen, was Sie verschenken. Unsere Stoffe sind mit Sorgfalt ausgewählt, und wir schreiben nur, was wir wissen: Die genaue Zusammensetzung und das Gewicht veröffentlichen wir, sobald unser Lieferant sie schriftlich bestätigt hat. Zur Lieferung ist alles auf [der Hilfeseite](help) erklärt.

::calc`,
    },
    it: {
      title: 'Idee di cucito per le feste: regali da cucire e regali per chi cuce', slug: 'idee-cucito-feste-regali',
      desc: 'Regali da cucire in una sera o in un fine settimana, e il metraggio giusto da regalare a chi cuce: idee, lunghezze e prezzi calcolati per un tessuto alto {width}.',
      body: `Il regalo cucito più bello è quello che si finisce in tempo: scegli un progetto a misura delle serate che ti restano. Una sera basta per degli elastici per capelli, un foulard o un sacchetto; un fine settimana per una gonna arricciata o una blusa. E a chi cuce, regala il tessuto stesso, tagliato alla lunghezza giusta: {buy:skirt} per una gonna, {buy:top:M} per una blusa, {buy:dress:M} per un abito.

## Tre regali da cucire in una sera

Questi piccoli progetti si tagliano in pochissimo tessuto. Il nostro taglio minimo, {min}, costa {mincost} e basta per ciascuno di essi, con dei ritagli per il successivo.

- **Gli elastici per capelli.** Una striscia di tessuto, un elastico, due cuciture dritte. Da {min} di tessuto se ne tagliano diversi: abbastanza per infilarne uno in ogni pacchetto.
- **Il foulard quadrato.** Un quadrato di {cm:55} di lato, con un orlo sottile, si annoda tra i capelli, al collo o al manico di una borsa. Compra {min}, cioè {mincost}: il quadrato ci sta comodamente e avanza stoffa per qualche elastico.
- **Il sacchetto regalo.** Un rettangolo piegato, una coulisse, un nastro: avvolge il regalo, poi si tiene per la biancheria delicata o per i viaggi.

### L’elastico per capelli, passo dopo passo

1. Taglia una striscia di {cm:50} per {cm:10}.
2. Piegala a metà nel senso della lunghezza, dritto contro dritto, e cuci il lato lungo a {cm:1} dal bordo.
3. Rivolta il tubo, infila {cm:20} di elastico con una spilla da balia e annodalo.
4. Infila un’estremità nell’altra e chiudi con una cucitura.

Un motivo piccolo si adatta meglio a questi formati: i [Pois](art:pois) e il [Leopardo](art:leopard) restano leggibili anche su una striscia di pochi centimetri.

## Un regalo da cucire in un fine settimana

Se conosci bene la persona, un capo semplice resta il regalo che colpisce di più.

- **La gonna arricciata.** Due teli e una cintura, con l’elastico dietro se non sei sicura del giro vita. Servono {buy:skirt}, cioè {cost:skirt} di tessuto.
- **La blusa ampia.** Un taglio dritto perdona un centimetro di differenza. Calcola {buy:top:M} in taglia M, cioè {cost:top:M}.

Evita i capi aderenti per una sorpresa: senza prova, è meglio una forma ampia e una vita elasticizzata. E lava il tessuto prima di tagliarlo, seguendo [la routine prudente](art:entretien): un regalo che cambia taglia al primo lavaggio non è più un regalo.

::figure leopard skirt | una gonna arricciata, il regalo fatto a mano più rapido

## Come regalare del tessuto a chi cuce?

Per chi cuce, un bel metraggio vale più di qualsiasi pacchetto: è la promessa di un progetto. L’unico rischio è regalarne troppo poco. Questa tabella indica la lunghezza da regalare secondo il progetto, calcolata per il nostro tessuto.

::table print

Se non conosci né il suo progetto né la sua taglia, punta su {buy:dress:M}: bastano per un abito al ginocchio in taglia M, e abbondantemente per una blusa o una gonna arricciata. A {price} al metro, sono {cost:dress:M}. Metti nel pacchetto l’indirizzo della [nostra guida al metraggio](art:metrage): saprà che cosa farne.

## Comporre una scatola per una principiante

Per chi comincia, il tessuto da solo può intimidire. Aggiungi il necessario per partire già il giorno dopo.

- **Il tessuto, già calcolato.** {buy:skirt} per una prima gonna arricciata: è il progetto più indulgente.
- **Il filo in tinta.** Sceglilo di un tono più scuro del fondo del tessuto: si confonde meglio nella cucitura.
- **Un biglietto scritto a mano.** Annota l’altezza del tessuto, {width}, la lunghezza regalata e il consiglio che evita la prima delusione: lavare prima di tagliare.

Noi vendiamo soltanto il tessuto; filo, aghi ed elastico si trovano in qualsiasi merceria.

## Come scegliere la stampa per un’altra persona?

Si sceglie più facilmente per un’altra guardando che cosa porta già.

- **Porta soprattutto tinte unite.** Resta discreta: dei [Pois](art:pois) su fondo scuro, oppure una variante grigia o blu.
- **Ama i fiori.** Le [Rose](art:roses) su fondo chiaro fanno un abito o una blusa per le belle giornate.
- **Osa.** Il [Leopardo](art:leopard) o le [Pennellate](art:taches-brossees), in gonna o in camicia.
- **Sei indecisa.** Prendi un fondo scuro: sta bene a tutte e si porta tutto l’anno.

::products pois roses leopard cerises

## Incartare senza carta

Il tessuto è la sua stessa confezione. Piega il metraggio a rettangolo, appoggialo al centro di un quadrato di tessuto o di un foulard, poi annoda gli angoli opposti a due a due. Calcola un quadrato la cui diagonale misuri circa tre volte il lato più lungo del pacchetto. Il nodo tiene senza nastro adesivo, il pacchetto si apre con un gesto, e la confezione è già un secondo regalo.

## Che cosa promettiamo, e niente di più

Tagliamo alla lunghezza richiesta, a metri interi, a partire da {min}. Ogni variante è mostrata due volte, il tessuto stesso e poi un’idea di cucito, perché tu sappia che cosa regali. I nostri tessuti sono scelti con cura, e scriviamo soltanto ciò che sappiamo: la composizione esatta e il peso saranno pubblicati quando il nostro fornitore li avrà confermati per iscritto. Per la consegna, è tutto spiegato nella [pagina di aiuto](help).

::calc`,
    },
    ar: {
      title: 'أفكار خياطة لموسم الأعياد: هدايا تُخاط وهدايا لمن تخيط', slug: 'festive-sewing-gift-ideas',
      desc: 'هدايا تُخاط في أمسية أو في عطلة نهاية الأسبوع، والطول المناسب لإهدائه لمن تخيط: أفكار وأطوال وأسعار محسوبة لقماش عرضه {width}.',
      body: `أجمل هدية مخيطة هي التي تنتهي في وقتها: اختاري مشروعاً على قدر الأمسيات الباقية لديك. أمسية واحدة تكفي لربطات شعر أو وشاح أو كيس صغير؛ وعطلة نهاية الأسبوع تكفي لتنورة مزمومة أو بلوزة. ولمن تخيط، أهدي القماش نفسه مقصوصاً بالطول المناسب: {buy:skirt} لتنورة، و{buy:top:M} لبلوزة، و{buy:dress:M} لفستان.

## ثلاث هدايا تُخاط في أمسية

هذه المشاريع الصغيرة تُقص من قماش قليل جداً. أقل قصّة عندنا، {min}، ثمنها {mincost} وتكفي لكل واحد منها، مع قصاصات للمشروع التالي.

- **ربطات الشعر.** شريط قماش ومطاط وخياطتان مستقيمتان. من {min} من القماش تُقص عدة ربطات: ما يكفي لوضع واحدة في كل هدية.
- **الوشاح المربع.** مربع طول ضلعه {cm:55} بذيل رفيع، يُعقد في الشعر أو حول العنق أو على يد الحقيبة. اشتري {min}، أي ما ثمنه {mincost}: يتسع للمربع بسهولة، ويبقى ما يكفي لربطات شعر.
- **كيس الهدية.** مستطيل مطوي ومجرى للشريط وشريط: يغلّف الهدية ثم يُحتفظ به للملابس الرقيقة أو للسفر.

### ربطة الشعر خطوة بخطوة

1. قصّي شريطاً مقاسه {cm:50} في {cm:10}.
2. اطويه نصفين بالطول، الوجه على الوجه، واخيطي الجانب الطويل على بعد {cm:1} من الحافة.
3. اقلبي الأنبوب، أدخلي {cm:20} من المطاط بمساعدة دبوس أمان واعقديه.
4. أدخلي أحد الطرفين في الآخر وأغلقيه بخياطة.

النقشة الصغيرة أنسب لهذه المقاسات: [النقشة المنقّطة](art:pois) ونقشة [النمر](art:leopard) تبقيان واضحتين حتى على شريط عرضه بضعة سنتيمترات.

## هدية تُخاط في عطلة نهاية الأسبوع

إن كنتِ تعرفين صاحبة الهدية جيداً، فقطعة ملابس بسيطة تبقى الهدية الأكثر تأثيراً.

- **التنورة المزمومة.** قطعتان وحزام، بمطاط في الخلف إن لم تكوني متأكدة من محيط الخصر. يلزمها {buy:skirt}، أي ما ثمنه {cost:skirt} من القماش.
- **البلوزة الواسعة.** القصّة المستقيمة تتسامح مع فرق سنتيمتر. احسبي {buy:top:M} بمقاس M، أي ما ثمنه {cost:top:M}.

تجنبي القطع الضيقة في هدية مفاجئة: من دون قياس، الشكل الواسع والخصر المطاطي أضمن. واغسلي القماش قبل قصّه باتباع [الروتين الحذر](art:entretien): الهدية التي يتغير مقاسها في أول غسلة لا تبقى هدية.

::figure leopard skirt | تنورة مزمومة، أسرع هدية مصنوعة باليد

## كيف تهدين القماش لمن تخيط؟

لمن تخيط، طول جميل من القماش أثمن من أي علبة: إنه وعد بمشروع. الخطر الوحيد أن يكون الطول أقل من اللازم. هذا الجدول يبيّن الطول المناسب للإهداء بحسب المشروع، محسوباً لقماشنا.

::table print

إن لم تعرفي مشروعها ولا مقاسها، فاستهدفي {buy:dress:M}: يكفي لفستان إلى الركبة بمقاس M، ويزيد عن حاجة بلوزة أو تنورة مزمومة. بسعر {price} للمتر يكون الثمن {cost:dress:M}. ضعي في الهدية عنوان [دليلنا لحساب الطول](art:metrage): ستعرف ماذا تصنع به.

## تجهيز علبة لمبتدئة

لمن تبدأ، قد يبدو القماش وحده مخيفاً. أضيفي ما يلزم لتبدأ من اليوم التالي.

- **القماش محسوباً سلفاً.** {buy:skirt} لأول تنورة مزمومة: هو المشروع الأكثر تسامحاً.
- **الخيط المناسب.** اختاريه أغمق بدرجة من خلفية القماش: يختفي في الخياطة أفضل.
- **بطاقة مكتوبة بخط اليد.** اكتبي عليها عرض القماش، {width}، والطول المُهدى، والنصيحة التي تجنّب أول خيبة: الغسل قبل القص.

نحن نبيع القماش فقط؛ أما الخيط والإبر والمطاط فتوجد في أي محل لوازم خياطة.

## كيف تختارين النقشة لشخص آخر؟

يسهل الاختيار لغيرك حين تنظرين إلى ما تلبسه أصلاً.

- **تلبس السادة غالباً.** ابقي على الهادئ: [نقاط](art:pois) على خلفية داكنة، أو لون رمادي أو أزرق.
- **تحب الأزهار.** [الورود](art:roses) على خلفية فاتحة تصنع فستاناً أو بلوزة للأيام المشمسة.
- **تحب الجرأة.** نقشة [النمر](art:leopard) أو [ضربات الفرشاة](art:taches-brossees)، تنورةً أو قميصاً.
- **أنتِ مترددة.** خذي خلفية داكنة: تليق بالجميع وتُلبس طوال السنة.

::products pois roses leopard cerises

## تغليف بلا ورق

القماش يصنع غلافه بنفسه. اطوي القماش على شكل مستطيل، ضعيه في وسط مربع من القماش أو وشاح، ثم اعقدي الزوايا المتقابلة اثنتين اثنتين. احسبي مربعاً يبلغ قُطره نحو ثلاثة أضعاف أطول ضلع في الهدية. العقدة تثبت بلا شريط لاصق، والهدية تُفتح بحركة واحدة، والغلاف هدية ثانية.

## ما نعد به، ولا شيء أكثر

نقصّ بالطول المطلوب، بالأمتار الكاملة، ابتداءً من {min}. كل لون معروض مرتين، القماش نفسه ثم فكرة للخياطة، لتعرفي ما الذي تهدينه. أقمشتنا مختارة بعناية، ولا نكتب إلا ما نعرفه: التركيبة الدقيقة والوزن سيُنشران حين يؤكدهما المورّد كتابةً. وعن التوصيل، كل شيء مشروح في [صفحة المساعدة](help).

::calc`,
    },
  },
};
export default a;
