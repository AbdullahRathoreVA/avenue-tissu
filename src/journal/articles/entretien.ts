// Journal article 3: caring for peach-skin fabric. The composition of our cloth is not confirmed in writing, so the
// article teaches the routine that is safe for both fibres the supplier names, and how to test a square. It gives no
// percentage, shrinkage rate or care symbol for our own fabric: those arrive when the owners have tested a piece.
import type { Article } from '../types.ts';

const a: Article = {
  id: 'entretien', kind: 'core', order: 3, date: '2026-12-03', lead: ['fleurs-gravees', 'ondes', 'rosiers'], products: ['fleurs-gravees', 'ondes', 'rosiers', 'taches-brossees'], next: ['metrage', 'robe', 'fetes'],
  t: {
    fr: {
      title: 'Entretenir un tissu peau de pêche : la routine prudente et le test du carré', slug: 'entretenir-un-tissu-peau-de-peche',
      desc: 'Lavage frais et délicat, séchage à l’air, fer doux sur l’envers : la routine sûre pour un tissu peau de pêche, et le test du carré pour mesurer le retrait avant de couper.',
      body: `Un tissu peau de pêche se lave à l’eau fraîche, sur un programme délicat, sèche à l’air et se repasse à fer doux sur l’envers. Et, comme tout tissu, il se lave une première fois avant d’être coupé. Cette routine est volontairement prudente : elle convient aux deux fibres que notre fournisseur annonce pour notre tissu, en attendant que nous ayons fait nos propres essais.

## Qu’est-ce qu’une finition peau de pêche ?

On appelle « peau de pêche » un tissu dont la surface a été très légèrement grattée après le tissage. Ce traitement relève un duvet minuscule qui donne au tissu son toucher doux, proche de la peau du fruit. C’est une affaire de finition, pas de fibre : c’est pourquoi le nom seul ne dit pas comment laver le tissu.

Ce duvet est aussi ce qu’il faut protéger. Il n’aime ni les frottements répétés, ni la chaleur forte, ni un fer posé directement sur l’endroit.

## Ce que nous savons de notre tissu, et ce que nous attendons encore

Notre fournisseur ne décrit pas toujours la qualité Peach de la même façon ; l’une de ses descriptions parle d’une fibranne, c’est-à-dire une viscose. Nous attendons la composition exacte par écrit, et nous n’avons pas encore lavé et repassé nous-mêmes une pièce d’essai. Tant que ce n’est pas fait, nous ne publions ni pourcentages de fibres, ni taux de retrait, ni symboles d’entretien.

La routine qui suit est donc prudente : elle convient même à une viscose, qui supporte mal la chaleur et les frottements. Dès que notre essai sera fait, nos consignes vérifiées remplaceront ces précautions.

## La routine prudente, étape par étape

1. **Lavez le tissu avant de le couper.** S’il doit rétrécir, qu’il le fasse avant, pas une fois la robe cousue.
2. **Programme délicat, eau fraîche.** Pas plus de {deg:30}, avec une lessive douce, sans javel ni agent blanchissant.
3. **Essorage modéré.** Un essorage fort marque les plis et fatigue la surface.
4. **Séchage à l’air.** À plat ou sur un cintre, à l’abri du soleil direct. Pas de sèche-linge.
5. **Fer doux, sur l’envers.** Au réglage le plus bas, sans vapeur forte. Sur l’endroit, intercalez toujours un linge fin.
6. **Sur une chute d’abord.** Avant de repasser une pièce entière, essayez le fer sur un coin.

## Le test du carré

Quelques minutes de travail suffisent pour savoir comment votre tissu se comporte, avant d’y engager un vêtement entier.

Sur une chute, tracez au crayon ou au fil un carré de {cm:10} de côté, en restant à quelques centimètres des bords pour qu’ils puissent s’effilocher sans fausser la mesure. Lavez et séchez la chute exactement comme vous laverez le vêtement, repassez-la, puis mesurez de nouveau le carré dans les deux sens.

::diagram square | Exemple : si le côté de {cm:10} n’en mesure plus que {less:10:5}, le tissu a perdu {pct:5} dans ce sens.

Un retrait de {pct:5} n’a l’air de rien sur un carré ; sur {m:300} de tissu, il représente {part:300:5}. C’est exactement pour cela qu’on lave avant de couper, et qu’on ajoute un peu de marge au moment de l’achat. Le [Studio 3D](calc:dress) donne la longueur à acheter pour votre projet.

Profitez du même essai pour regarder trois autres choses : l’eau de lavage a-t-elle pris de la couleur, la surface est-elle restée douce, et le fer a-t-il laissé une trace brillante ? Si le fer a marqué, baissez la température et gardez le linge intercalé.

## Lire les symboles d’entretien

Quand un tissu ou un vêtement porte une étiquette, cinq dessins suffisent à la lire. Le baquet parle du lavage, et le nombre qu’il contient est la température à ne pas dépasser. Le triangle concerne le blanchiment ; barré, il l’interdit. Le carré décrit le séchage, et un cercle à l’intérieur désigne le sèche-linge. Le fer indique le repassage : un point pour un fer doux, deux pour un fer moyen, trois pour un fer chaud. Le cercle seul s’adresse au nettoyage professionnel. Un symbole barré d’une croix veut toujours dire non. Nous publierons ceux de notre tissu dès que notre essai sera fait.

## Au quotidien

- Lavez le vêtement sur l’envers, avec des couleurs proches.
- Fermez les fermetures à glissière et les bandes auto-agrippantes des autres pièces de la machine : ce sont elles qui abîment un duvet.
- Ne laissez pas le linge mouillé en tas ; étendez-le dès la fin du programme, les plis seront moins marqués.
- Rangez-le sur un cintre plutôt que plié serré.

## En cas de tache

Tamponnez avec un linge propre et de l’eau fraîche, sans frotter : frotter couche le duvet et laisse une marque plus visible que la tache. Essayez tout détachant sur une couture intérieure avant de l’utiliser.

## Et pour la couture ?

Une aiguille fine et neuve, un fil polyester ordinaire et un point droit de longueur moyenne conviennent à la plupart des tissés légers. Épinglez dans les marges de couture, et essayez toujours votre réglage sur une chute pliée en deux avant de coudre le vêtement. Pour savoir combien de tissu prévoir, marge de lavage comprise, voyez [Combien de tissu acheter ?](art:metrage)`,
    },
    en: {
      title: 'Caring for peach-skin fabric: the cautious routine and the square test', slug: 'caring-for-peach-skin-fabric',
      desc: 'A cool, gentle wash, air drying, a cool iron on the wrong side: the safe routine for peach-skin fabric, and the square test to measure shrinkage before you cut.',
      body: `Peach-skin fabric is washed in cool water on a delicate cycle, dried in the air and pressed with a cool iron on the wrong side. And, like any fabric, it is washed once before it is cut. This routine is cautious on purpose: it suits both fibres our supplier names for our fabric, until we have run our own tests.

## What is a peach-skin finish?

“Peach skin” describes a fabric whose surface has been very lightly brushed after weaving. The treatment raises a tiny nap that gives the fabric its soft touch, close to the skin of the fruit. It is a matter of finish, not of fibre: that is why the name alone does not tell you how to wash the fabric.

That nap is also what needs protecting. It dislikes repeated rubbing, strong heat and an iron placed straight on the right side.

## What we know about our fabric, and what we are still waiting for

Our supplier does not always describe the Peach quality the same way; one of its descriptions speaks of a spun viscose. We are waiting for the exact composition in writing, and we have not yet washed and pressed a test piece ourselves. Until that is done, we publish no fibre percentages, no shrinkage rate and no care symbols.

The routine below is therefore a careful one: it suits even a viscose, which does not like heat or rubbing. As soon as our test is done, our verified instructions will replace these precautions.

## The cautious routine, step by step

1. **Wash the fabric before you cut it.** If it is going to shrink, let it do so first, not once the dress is sewn.
2. **Delicate cycle, cool water.** No more than {deg:30}, with a mild detergent, no bleach or whitening agent.
3. **A moderate spin.** A hard spin sets creases and tires the surface.
4. **Air drying.** Flat or on a hanger, out of direct sun. No tumble dryer.
5. **A cool iron, on the wrong side.** On the lowest setting, without strong steam. On the right side, always use a thin pressing cloth.
6. **On a scrap first.** Before pressing a whole piece, try the iron on a corner.

## The square test

A few minutes of work are enough to learn how your fabric behaves, before you commit a whole garment to it.

On a scrap, mark a square with {cm:10} sides in pencil or thread, staying a few centimetres from the edges so that they can fray without spoiling the measurement. Wash and dry the scrap exactly as you will wash the garment, press it, then measure the square again in both directions.

::diagram square | Example: if the {cm:10} side now measures only {less:10:5}, the fabric has lost {pct:5} in that direction.

A shrinkage of {pct:5} looks like nothing on a square; over {m:300} of fabric it comes to {part:300:5}. That is exactly why you wash before cutting, and add a little margin when you buy. The [3D Studio](calc:dress) gives the length to buy for your project.

Use the same test to look at three other things: did the wash water take on colour, did the surface stay soft, and did the iron leave a shiny mark? If the iron marked the fabric, lower the temperature and keep the pressing cloth.

## Reading care symbols

When a fabric or a garment carries a label, five drawings are enough to read it. The washtub is about washing, and the number inside it is the temperature not to exceed. The triangle concerns bleaching; crossed out, it forbids it. The square describes drying, and a circle inside it stands for the tumble dryer. The iron covers pressing: one dot for a cool iron, two for a medium iron, three for a hot one. The circle on its own is for professional cleaning. A symbol crossed out always means no. We will publish the ones for our fabric as soon as our test is done.

## Day to day

- Wash the garment inside out, with similar colours.
- Close the zips and hook-and-loop strips of the other items in the machine: they are what damages a nap.
- Do not leave wet laundry in a heap; hang it as soon as the cycle ends and the creases will be lighter.
- Store it on a hanger rather than tightly folded.

## If it gets stained

Dab with a clean cloth and cool water, without rubbing: rubbing flattens the nap and leaves a mark more visible than the stain. Try any stain remover on an inside seam before using it.

## And for sewing?

A fine, new needle, ordinary polyester thread and a straight stitch of medium length suit most light woven fabrics. Pin within the seam allowances, and always try your settings on a folded scrap before sewing the garment. To work out how much fabric to allow, washing margin included, see [How much fabric should you buy?](art:metrage)`,
    },
    es: {
      title: 'Cuidar una tela piel de melocotón: la rutina prudente y la prueba del cuadrado', slug: 'cuidar-una-tela-piel-de-melocoton',
      desc: 'Lavado fresco y delicado, secado al aire, plancha suave por el revés: la rutina segura para una tela piel de melocotón, y la prueba del cuadrado para medir el encogimiento antes de cortar.',
      body: `Una tela piel de melocotón se lava con agua fresca, en un programa delicado, se seca al aire y se plancha con la plancha suave por el revés. Y, como cualquier tela, se lava una primera vez antes de cortarla. Esta rutina es prudente a propósito: conviene a las dos fibras que nuestro proveedor indica para nuestra tela, mientras hacemos nuestras propias pruebas.

## ¿Qué es un acabado piel de melocotón?

Se llama «piel de melocotón» a una tela cuya superficie se ha cepillado muy ligeramente después de tejerla. Ese tratamiento levanta una pelusa minúscula que da a la tela su tacto suave, parecido a la piel de la fruta. Es una cuestión de acabado, no de fibra: por eso el nombre por sí solo no dice cómo lavar la tela.

Esa pelusa es también lo que hay que proteger. No le gustan ni los roces repetidos, ni el calor fuerte, ni una plancha apoyada directamente sobre el derecho.

## Lo que sabemos de nuestra tela y lo que falta confirmar

Nuestro proveedor no siempre describe la calidad Peach de la misma manera; una de sus descripciones habla de una viscosa hilada. Esperamos la composición exacta por escrito, y todavía no hemos lavado y planchado nosotros mismos una pieza de prueba. Mientras no esté hecho, no publicamos ni porcentajes de fibras, ni índice de encogimiento, ni símbolos de cuidado.

La rutina que sigue es, por tanto, prudente: conviene incluso a una viscosa, que soporta mal el calor y el roce. En cuanto hagamos la prueba, nuestras instrucciones verificadas sustituirán estas precauciones.

## La rutina prudente, paso a paso

1. **Lava la tela antes de cortarla.** Si va a encoger, que lo haga antes, no con el vestido ya cosido.
2. **Programa delicado, agua fresca.** No más de {deg:30}, con un detergente suave, sin lejía ni blanqueante.
3. **Centrifugado moderado.** Un centrifugado fuerte marca las arrugas y fatiga la superficie.
4. **Secado al aire.** En plano o en una percha, lejos del sol directo. Sin secadora.
5. **Plancha suave, por el revés.** En el ajuste más bajo, sin vapor fuerte. Por el derecho, coloca siempre un paño fino entre la plancha y la tela.
6. **Primero en un retal.** Antes de planchar una pieza entera, prueba la plancha en una esquina.

## La prueba del cuadrado

Unos minutos de trabajo bastan para saber cómo se comporta tu tela, antes de dedicarle una prenda entera.

En un retal, marca con lápiz o con hilo un cuadrado de {cm:10} de lado, dejando unos centímetros hasta los bordes para que puedan deshilacharse sin falsear la medida. Lava y seca el retal exactamente como lavarás la prenda, plánchalo y vuelve a medir el cuadrado en los dos sentidos.

::diagram square | Ejemplo: si el lado de {cm:10} ya solo mide {less:10:5}, la tela ha perdido un {pct:5} en ese sentido.

Un encogimiento del {pct:5} no parece nada en un cuadrado; en {m:300} de tela supone {part:300:5}. Justamente por eso se lava antes de cortar y se añade un poco de margen al comprar. El [Estudio 3D](calc:dress) da el largo que hay que comprar para tu proyecto.

Aprovecha la misma prueba para mirar otras tres cosas: si el agua del lavado ha cogido color, si la superficie sigue suave y si la plancha ha dejado una marca brillante. Si la plancha ha marcado, baja la temperatura y mantén el paño intermedio.

## Leer los símbolos de cuidado

Cuando una tela o una prenda lleva etiqueta, bastan cinco dibujos para leerla. La cubeta habla del lavado, y el número que contiene es la temperatura que no hay que superar. El triángulo se refiere al blanqueo; tachado, lo prohíbe. El cuadrado describe el secado, y un círculo dentro indica la secadora. La plancha trata del planchado: un punto para plancha suave, dos para plancha media, tres para plancha caliente. El círculo solo va dirigido a la limpieza profesional. Un símbolo tachado con una cruz siempre significa no. Publicaremos los de nuestra tela en cuanto hagamos la prueba.

## En el día a día

- Lava la prenda del revés, con colores parecidos.
- Cierra las cremalleras y las tiras autoadherentes de las demás prendas de la lavadora: son ellas las que estropean una pelusa.
- No dejes la ropa mojada amontonada; tiéndela en cuanto acabe el programa y las arrugas se marcarán menos.
- Guárdala en una percha mejor que doblada y apretada.

## Si se mancha

Da toques con un paño limpio y agua fresca, sin frotar: frotar aplasta la pelusa y deja una marca más visible que la mancha. Prueba cualquier quitamanchas en una costura interior antes de usarlo.

## ¿Y para coser?

Una aguja fina y nueva, un hilo de poliéster corriente y una puntada recta de largo medio convienen a la mayoría de los tejidos ligeros. Pon los alfileres dentro de los márgenes de costura y prueba siempre tu ajuste en un retal doblado antes de coser la prenda. Para saber cuánta tela prever, margen de lavado incluido, consulta [¿Cuánta tela comprar?](art:metrage)`,
    },
    de: {
      title: 'Pfirsichhaut-Stoff pflegen: die vorsichtige Routine und der Quadrat-Test', slug: 'pfirsichhaut-stoff-pflegen',
      desc: 'Kühl und schonend waschen, an der Luft trocknen, mild von links bügeln: die sichere Routine für Pfirsichhaut-Stoff und der Quadrat-Test, der das Einlaufen vor dem Zuschnitt misst.',
      body: `Ein Pfirsichhaut-Stoff wird kühl im Schonprogramm gewaschen, an der Luft getrocknet und mit niedriger Temperatur von links gebügelt. Und wie jeder Stoff wird er einmal gewaschen, bevor er zugeschnitten wird. Diese Routine ist bewusst vorsichtig: Sie passt zu beiden Fasern, die unser Lieferant für unseren Stoff nennt, bis wir unsere eigenen Tests gemacht haben.

## Was ist eine Pfirsichhaut-Ausrüstung?

„Pfirsichhaut“ nennt man einen Stoff, dessen Oberfläche nach dem Weben ganz leicht angeraut wurde. Diese Behandlung hebt einen winzigen Flaum, der dem Stoff seinen weichen Griff gibt, ähnlich der Haut der Frucht. Es geht um die Ausrüstung, nicht um die Faser: Deshalb sagt der Name allein nicht, wie der Stoff zu waschen ist.

Diesen Flaum gilt es auch zu schützen. Er mag weder wiederholte Reibung noch starke Hitze noch ein Bügeleisen direkt auf der rechten Seite.

## Was wir über unseren Stoff wissen und worauf wir noch warten

Unser Lieferant beschreibt die Qualität Peach nicht immer gleich; eine seiner Beschreibungen spricht von Zellwolle, also einer Viskose. Wir warten auf die genaue Zusammensetzung in schriftlicher Form, und wir haben selbst noch kein Probestück gewaschen und gebügelt. Solange das nicht geschehen ist, veröffentlichen wir weder Faseranteile noch einen Einlaufwert noch Pflegesymbole.

Die folgende Routine ist deshalb vorsichtig gewählt: Sie passt sogar zu einer Viskose, die Hitze und Reibung schlecht verträgt. Sobald unser Test gemacht ist, ersetzen unsere geprüften Hinweise diese Vorsichtsmaßnahmen.

## Die vorsichtige Routine, Schritt für Schritt

1. **Waschen Sie den Stoff vor dem Zuschneiden.** Wenn er einläuft, dann vorher und nicht, wenn das Kleid schon genäht ist.
2. **Schonprogramm, kühles Wasser.** Nicht mehr als {deg:30}, mit einem milden Waschmittel, ohne Bleiche oder Aufheller.
3. **Mäßig schleudern.** Starkes Schleudern prägt Falten ein und strapaziert die Oberfläche.
4. **An der Luft trocknen.** Liegend oder auf einem Bügel, nicht in der prallen Sonne. Kein Wäschetrockner.
5. **Mild bügeln, von links.** Auf der niedrigsten Stufe, ohne starken Dampf. Auf der rechten Seite immer ein dünnes Tuch dazwischenlegen.
6. **Zuerst an einem Rest.** Bevor Sie ein ganzes Teil bügeln, probieren Sie das Eisen an einer Ecke aus.

## Der Quadrat-Test

Ein paar Minuten Arbeit genügen, um zu erfahren, wie sich Ihr Stoff verhält, bevor Sie ihm ein ganzes Kleidungsstück anvertrauen.

Zeichnen Sie auf einem Rest mit Bleistift oder Faden ein Quadrat mit {cm:10} Seitenlänge, einige Zentimeter von den Kanten entfernt, damit diese ausfransen können, ohne die Messung zu verfälschen. Waschen und trocknen Sie den Rest genau so, wie Sie das Kleidungsstück waschen werden, bügeln Sie ihn und messen Sie das Quadrat dann erneut in beiden Richtungen.

::diagram square | Beispiel: Misst die Seite von {cm:10} nur noch {less:10:5}, hat der Stoff in dieser Richtung {pct:5} verloren.

Ein Einlaufen um {pct:5} sieht an einem Quadrat nach nichts aus; auf {m:300} Stoff sind es {part:300:5}. Genau deshalb wäscht man vor dem Zuschneiden und plant beim Kauf etwas Reserve ein. Das [3D-Studio](calc:dress) nennt die Länge, die Sie für Ihr Projekt kaufen sollten.

Nutzen Sie denselben Test, um auf drei weitere Dinge zu achten: Hat das Waschwasser Farbe angenommen, ist die Oberfläche weich geblieben, und hat das Bügeleisen eine glänzende Spur hinterlassen? Wenn das Eisen Spuren hinterlassen hat, senken Sie die Temperatur und behalten Sie das Tuch dazwischen bei.

## Pflegesymbole lesen

Wenn ein Stoff oder ein Kleidungsstück ein Etikett trägt, genügen fünf Zeichen, um es zu lesen. Der Waschbottich steht für das Waschen, und die Zahl darin ist die Temperatur, die nicht überschritten werden darf. Das Dreieck betrifft das Bleichen; durchgestrichen verbietet es dies. Das Quadrat beschreibt das Trocknen, und ein Kreis darin steht für den Wäschetrockner. Das Bügeleisen steht für das Bügeln: ein Punkt für mildes, zwei für mittleres, drei für heißes Bügeln. Der Kreis allein richtet sich an die professionelle Reinigung. Ein durchgestrichenes Symbol bedeutet immer Nein. Die Symbole für unseren Stoff veröffentlichen wir, sobald unser Test gemacht ist.

## Im Alltag

- Waschen Sie das Kleidungsstück auf links, mit ähnlichen Farben.
- Schließen Sie Reißverschlüsse und Klettbänder der anderen Teile in der Maschine: Sie sind es, die einen Flaum beschädigen.
- Lassen Sie nasse Wäsche nicht auf einem Haufen liegen; hängen Sie sie gleich nach Programmende auf, dann sind die Falten schwächer.
- Bewahren Sie es lieber auf einem Bügel auf als eng gefaltet.

## Bei einem Fleck

Tupfen Sie mit einem sauberen Tuch und kühlem Wasser, ohne zu reiben: Reiben drückt den Flaum platt und hinterlässt eine Spur, die sichtbarer ist als der Fleck. Probieren Sie jeden Fleckentferner erst an einer Innennaht aus.

## Und beim Nähen?

Eine feine, neue Nadel, ein gewöhnliches Polyestergarn und ein Geradstich mittlerer Länge passen zu den meisten leichten Webstoffen. Stecken Sie innerhalb der Nahtzugaben, und probieren Sie Ihre Einstellung immer an einem doppelt gelegten Rest aus, bevor Sie das Kleidungsstück nähen. Wie viel Stoff Sie einplanen sollten, Waschreserve inbegriffen, lesen Sie in [Wie viel Stoff kaufen?](art:metrage)`,
    },
    it: {
      title: 'Curare un tessuto pelle di pesca: la routine prudente e il test del quadrato', slug: 'curare-un-tessuto-pelle-di-pesca',
      desc: 'Lavaggio fresco e delicato, asciugatura all’aria, ferro tiepido sul rovescio: la routine sicura per un tessuto pelle di pesca, e il test del quadrato per misurare il restringimento prima di tagliare.',
      body: `Un tessuto pelle di pesca si lava in acqua fresca, con un programma delicato, si asciuga all’aria e si stira con il ferro tiepido sul rovescio. E, come ogni tessuto, si lava una prima volta prima di tagliarlo. Questa routine è volutamente prudente: va bene per entrambe le fibre che il nostro fornitore indica per il nostro tessuto, in attesa di fare le nostre prove.

## Che cos’è una finitura pelle di pesca?

Si chiama «pelle di pesca» un tessuto la cui superficie è stata leggermente smerigliata dopo la tessitura. Il trattamento solleva una peluria minuscola che dà al tessuto la sua mano morbida, simile alla buccia del frutto. È una questione di finitura, non di fibra: per questo il nome da solo non dice come lavare il tessuto.

Quella peluria è anche ciò che va protetto. Non ama gli sfregamenti ripetuti, il calore forte né un ferro appoggiato direttamente sul diritto.

## Che cosa sappiamo del nostro tessuto e che cosa aspettiamo ancora

Il nostro fornitore non descrive sempre la qualità Peach allo stesso modo; una delle sue descrizioni parla di un fiocco di viscosa. Aspettiamo la composizione esatta per iscritto, e non abbiamo ancora lavato e stirato noi stessi un pezzo di prova. Finché non sarà fatto, non pubblichiamo né percentuali di fibre, né tasso di restringimento, né simboli di manutenzione.

La routine che segue è quindi prudente: va bene anche per una viscosa, che sopporta male il calore e lo sfregamento. Appena avremo fatto la prova, le nostre istruzioni verificate sostituiranno queste precauzioni.

## La routine prudente, passo dopo passo

1. **Lava il tessuto prima di tagliarlo.** Se deve restringersi, che lo faccia prima, non ad abito cucito.
2. **Programma delicato, acqua fresca.** Non più di {deg:30}, con un detersivo delicato, senza candeggina né sbiancanti.
3. **Centrifuga moderata.** Una centrifuga forte segna le pieghe e affatica la superficie.
4. **Asciugatura all’aria.** In piano o su una gruccia, lontano dal sole diretto. Niente asciugatrice.
5. **Ferro tiepido, sul rovescio.** Alla temperatura più bassa, senza vapore forte. Sul diritto, metti sempre un panno sottile tra ferro e tessuto.
6. **Prima su un ritaglio.** Prima di stirare un pezzo intero, prova il ferro su un angolo.

## Il test del quadrato

Bastano pochi minuti di lavoro per sapere come si comporta il tuo tessuto, prima di affidargli un capo intero.

Su un ritaglio, traccia a matita o con il filo un quadrato di {cm:10} di lato, restando a qualche centimetro dai bordi perché possano sfilacciarsi senza falsare la misura. Lava e asciuga il ritaglio esattamente come laverai il capo, stiralo, poi misura di nuovo il quadrato nei due sensi.

::diagram square | Esempio: se il lato di {cm:10} misura ormai solo {less:10:5}, il tessuto ha perso il {pct:5} in quel senso.

Un restringimento del {pct:5} sembra niente su un quadrato; su {m:300} di tessuto sono {part:300:5}. È proprio per questo che si lava prima di tagliare e si aggiunge un po’ di margine al momento dell’acquisto. Lo [Studio 3D](calc:dress) indica la lunghezza da acquistare per il tuo progetto.

Approfitta della stessa prova per guardare altre tre cose: l’acqua del lavaggio ha preso colore, la superficie è rimasta morbida, e il ferro ha lasciato un segno lucido? Se il ferro ha segnato, abbassa la temperatura e tieni il panno in mezzo.

## Leggere i simboli di manutenzione

Quando un tessuto o un capo ha un’etichetta, bastano cinque disegni per leggerla. La vaschetta parla del lavaggio, e il numero che contiene è la temperatura da non superare. Il triangolo riguarda il candeggio; barrato, lo vieta. Il quadrato descrive l’asciugatura, e un cerchio al suo interno indica l’asciugatrice. Il ferro riguarda la stiratura: un punto per il ferro tiepido, due per il ferro medio, tre per il ferro caldo. Il cerchio da solo si rivolge alla pulitura professionale. Un simbolo barrato da una croce vuol dire sempre no. Pubblicheremo quelli del nostro tessuto appena avremo fatto la prova.

## Tutti i giorni

- Lava il capo al rovescio, con colori simili.
- Chiudi le cerniere e le strisce a strappo degli altri capi in lavatrice: sono loro a rovinare una peluria.
- Non lasciare il bucato bagnato ammucchiato; stendilo appena finito il programma, le pieghe saranno meno marcate.
- Riponilo su una gruccia piuttosto che piegato stretto.

## In caso di macchia

Tampona con un panno pulito e acqua fresca, senza strofinare: strofinare schiaccia la peluria e lascia un segno più visibile della macchia. Prova qualsiasi smacchiatore su una cucitura interna prima di usarlo.

## E per cucire?

Un ago sottile e nuovo, un normale filo di poliestere e un punto dritto di lunghezza media vanno bene per la maggior parte dei tessuti leggeri a navetta. Appunta gli spilli dentro i margini di cucitura e prova sempre la regolazione su un ritaglio piegato in due prima di cucire il capo. Per sapere quanto tessuto prevedere, margine di lavaggio compreso, vedi [Quanto tessuto comprare?](art:metrage)`,
    },
    ar: {
      title: 'العناية بقماش ملمس الخوخ: الروتين الحذر واختبار المربع', slug: 'caring-for-peach-skin-fabric',
      desc: 'غسل لطيف بماء فاتر البرودة، تجفيف في الهواء، كيّ خفيف على الوجه الخلفي: الروتين الآمن لقماش ملمس الخوخ، واختبار المربع لقياس الانكماش قبل القص.',
      body: `قماش ملمس الخوخ يُغسل بماء بارد على برنامج لطيف، ويُجفف في الهواء، ويُكوى بمكواة فاترة على الوجه الخلفي. وكأي قماش، يُغسل مرة أولى قبل أن يُقص. هذا الروتين حذر عن قصد: يناسب الليفين اللذين يذكرهما المورّد لقماشنا، إلى أن نجري اختباراتنا الخاصة.

## ما هي تشطيبة ملمس الخوخ؟

يُسمّى «ملمس الخوخ» القماش الذي حُكّ سطحه حكّاً خفيفاً جداً بعد النسج. هذه المعالجة ترفع زغباً دقيقاً يعطي القماش ملمسه الناعم، القريب من قشرة الثمرة. المسألة مسألة تشطيب لا مسألة ألياف: ولهذا لا يخبرك الاسم وحده كيف يُغسل القماش.

وهذا الزغب هو أيضاً ما يجب حمايته. لا يحب الاحتكاك المتكرر ولا الحرارة القوية ولا مكواة توضع مباشرة على وجه القماش.

## ما نعرفه عن قماشنا وما يبقى بحاجة إلى تأكيد

لا يصف المورّد نوعية Peach دائماً بالطريقة نفسها؛ إحدى أوصافه تتحدث عن فيسكوز مغزول. ننتظر التركيب الدقيق مكتوباً، ولم نغسل ونكوِ بأنفسنا قطعة اختبار بعد. وإلى أن يتم ذلك لا ننشر نسب ألياف ولا معدل انكماش ولا رموز عناية.

لذلك اختير روتين حذر: يناسب حتى الفيسكوز الذي لا يتحمل الحرارة والاحتكاك جيداً. وحالما ننجز اختبارنا ستحلّ تعليماتنا المتحقق منها محل هذه الاحتياطات.

## الروتين الحذر خطوة بخطوة

1. **اغسلي القماش قبل قصه.** إن كان سينكمش فلينكمش قبل ذلك، لا بعد خياطة الفستان.
2. **برنامج لطيف وماء بارد.** لا أكثر من {deg:30}، بمنظف لطيف، دون مبيّض.
3. **عصر معتدل.** العصر القوي يثبّت التجاعيد ويرهق السطح.
4. **تجفيف في الهواء.** مفروداً أو على علّاقة، بعيداً عن الشمس المباشرة. دون مجفف.
5. **مكواة فاترة على الوجه الخلفي.** على أدنى درجة، دون بخار قوي. وعلى وجه القماش ضعي دائماً قطعة قماش رقيقة بين المكواة والقماش.
6. **على قصاصة أولاً.** قبل كيّ قطعة كاملة، جرّبي المكواة على زاوية.

## اختبار المربع

بضع دقائق من العمل تكفي لتعرفي كيف يتصرف قماشك، قبل أن تأتمنيه على قطعة كاملة.

على قصاصة، ارسمي بالقلم أو بالخيط مربعاً ضلعه {cm:10}، وابتعدي بضعة سنتيمترات عن الحواف حتى تتنسّل دون أن تفسد القياس. اغسلي القصاصة وجففيها تماماً كما ستغسلين القطعة، اكويها، ثم قيسي المربع من جديد في الاتجاهين.

::diagram square | مثال: إذا صار الضلع الذي كان {cm:10} يقيس {less:10:5} فقط، فقد خسر القماش {pct:5} في هذا الاتجاه.

انكماش بمقدار {pct:5} لا يبدو شيئاً على مربع؛ لكنه على {m:300} من القماش يساوي {part:300:5}. ولهذا بالضبط نغسل قبل القص ونضيف هامشاً صغيراً عند الشراء. و[الاستوديو ثلاثي الأبعاد](calc:dress) يعطيك الطول الذي تشترينه لمشروعك.

استفيدي من الاختبار نفسه لمراقبة ثلاثة أمور أخرى: هل تلوّن ماء الغسيل، هل بقي السطح ناعماً، وهل تركت المكواة أثراً لامعاً؟ إذا تركت المكواة أثراً فاخفضي الحرارة وأبقي قطعة القماش الفاصلة.

## قراءة رموز العناية

حين يحمل قماش أو قطعة ملابس بطاقة، تكفي خمسة رسوم لقراءتها. الحوض يخص الغسل، والرقم الذي بداخله هو الحرارة التي لا يجوز تجاوزها. المثلث يخص التبييض؛ وإذا كان مشطوباً فهو يمنعه. المربع يصف التجفيف، والدائرة بداخله تعني المجفف. المكواة تخص الكيّ: نقطة واحدة لمكواة فاترة، نقطتان لمكواة متوسطة، ثلاث نقاط لمكواة ساخنة. الدائرة وحدها موجهة إلى التنظيف المتخصص. والرمز المشطوب بعلامة × يعني دائماً لا. سننشر رموز قماشنا حالما ننجز اختبارنا.

## في الاستعمال اليومي

- اغسلي القطعة مقلوبة، مع ألوان قريبة.
- أغلقي السحّابات والأشرطة اللاصقة في القطع الأخرى داخل الغسالة: هي التي تتلف الزغب.
- لا تتركي الغسيل المبلل مكوّماً؛ انشريه فور انتهاء البرنامج فتكون التجاعيد أخف.
- احفظيها على علّاقة بدلاً من طيّها بإحكام.

## عند ظهور بقعة

ربّتي بقطعة قماش نظيفة وماء بارد دون فرك: الفرك يسطّح الزغب ويترك أثراً أوضح من البقعة. جرّبي أي مزيل بقع على درزة داخلية قبل استعماله.

## وماذا عن الخياطة؟

إبرة رفيعة جديدة، خيط بوليستر عادي وغرزة مستقيمة بطول متوسط تناسب معظم الأقمشة المنسوجة الخفيفة. ثبّتي الدبابيس داخل هوامش الخياطة، وجرّبي دائماً ضبط الماكينة على قصاصة مطوية قبل خياطة القطعة. ولمعرفة كم من القماش تحتاجين، مع هامش الغسل، راجعي [كم تشترين من القماش؟](art:metrage)`,
    },
  },
};
export default a;
