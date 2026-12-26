// A print guide (Journal articles 5 to 13). Each guide is written by hand for its print (what the motif is, which
// garments show it well, which colourway for which mood) and assembled here with two kinds of shared sections: how a
// motif of that family is placed on the cutting table, and what is true of the whole quality (how much to buy, computed
// by the calculator; the confirmed facts). One place for each shared sentence, so a fact changes once for nine guides.
import type { Lang } from '../core/types.ts';
import { LANG_LIST } from '../core/i18n.ts';
import type { Article, Garment, L6 } from './types.ts';
import { printDef, type Family } from './prints.ts';

/** What a guide writes itself, in each language. Every part is the Journal's small markdown (see blocks.ts). */
export interface GuideText { title: string; slug: string; desc: string; intro: string; motif: string; wear: string; colour: string; tip: string }
export interface GuideDef { key: string; order: number; date: string; updated?: string; next: string[]; products?: string[]; t: Record<Lang, GuideText> }

const w = (fr: string, en: string, es: string, de: string, it: string, ar: string): L6 => ({ fr, en, es, de, it, ar });
const H = {
  motif: w('Le motif, vu de près', 'The motif, up close', 'El motivo, de cerca', 'Das Motiv aus der Nähe', 'Il motivo, da vicino', 'النقشة عن قرب'),
  wear: w('Que coudre avec cet imprimé ?', 'What should you sew with this print?', '¿Qué coser con este estampado?', 'Was nähen Sie aus diesem Druck?', 'Cosa cucire con questa stampa?', 'ماذا تخيطين بهذه النقشة؟'),
  place: w('Comment placer et raccorder le motif ?', 'How do you place and match the motif?', '¿Cómo colocar y casar el motivo?', 'Wie platzieren und passen Sie das Motiv an?', 'Come posizionare e far combaciare il motivo?', 'كيف توزعين النقشة وتطابقينها؟'),
  colour: w('Quel coloris choisir ?', 'Which colourway should you choose?', '¿Qué color elegir?', 'Welche Farbe wählen?', 'Quale colore scegliere?', 'أي لون تختارين؟'),
  buy: w('Combien de tissu acheter ?', 'How much fabric should you buy?', '¿Cuánta tela comprar?', 'Wie viel Stoff sollten Sie kaufen?', 'Quanto tessuto comprare?', 'كم من القماش تشترين؟'),
  facts: w('Ce que nous savons de ce tissu', 'What we know about this fabric', 'Lo que sabemos de esta tela', 'Was wir über diesen Stoff wissen', 'Cosa sappiamo di questo tessuto', 'ما نعرفه عن هذا القماش'),
};
/** Under the fabric picture of a guide (never called a photo: it is the shop's product picture, labelled "The fabric"). */
const FABRIC = w('pour juger la taille du motif et la couleur du fond', 'to judge the size of the motif and the colour of the ground', 'para juzgar el tamaño del motivo y el color del fondo',
  'um die Größe des Musters und die Farbe des Grundes zu beurteilen', 'per giudicare la grandezza del motivo e il colore del fondo', 'للحكم على حجم النقشة ولون الخلفية');

/** How a motif of each family is placed and matched. Advice on cutting, never a claim about the cloth. */
const PLACE: Record<Family, L6> = {
  scatter: w(
`Un petit motif semé est le plus indulgent de tous : il n’y a rien à raccorder aux coutures, et les pièces du patron se placent serrées, ce qui économise du tissu.

Vérifiez d’abord le sens. Regardez l’image du tissu : si les fruits sont tournés dans plusieurs directions, vous pouvez placer les pièces tête-bêche. S’ils pointent tous du même côté, coupez toutes les pièces dans le même sens et prévoyez {pct:10} de tissu en plus.

- **Au milieu du devant.** Sur une robe chemise ou une blouse boutonnée, évitez qu’un fruit soit coupé en deux par la patte de boutonnage : il suffit de décaler le patron de quelques millimètres.
- **Sur les petites pièces.** Col, poignets, poches et parementures se coupent sans calcul ; un fruit entier au centre d’une poche fait un joli détail.
- **Aux ourlets.** Un semis ne dessine aucune ligne horizontale : l’ourlet se règle sur vous, pas sur le motif.`,
`A small scattered motif is the most forgiving of all: there is nothing to match at the seams, and the pattern pieces can sit close together, which saves fabric.

Check the direction first. Look at the picture of the fabric: if the fruit is turned several ways, you can lay the pieces head to tail. If it all points the same way, cut every piece in the same direction and allow {pct:10} more fabric.

- **At the centre front.** On a shirt dress or a buttoned blouse, keep a fruit from being cut in half by the button band: moving the pattern a few millimetres is enough.
- **On the small pieces.** Collar, cuffs, pockets and facings can be cut without planning; a whole fruit in the middle of a pocket makes a pretty detail.
- **At the hems.** A scattered motif draws no horizontal line: the hem is set on you, not on the motif.`,
`Un motivo pequeño y disperso es el más indulgente de todos: no hay nada que casar en las costuras, y las piezas del patrón se colocan muy juntas, lo que ahorra tela.

Comprueba primero el sentido. Mira la imagen de la tela: si las frutas miran en varias direcciones, puedes colocar las piezas encontradas. Si todas apuntan hacia el mismo lado, corta todas las piezas en el mismo sentido y cuenta con un {pct:10} más de tela.

- **En el centro del delantero.** En un vestido camisero o una blusa abotonada, evita que la tapeta corte una fruta por la mitad: basta con mover el patrón unos milímetros.
- **En las piezas pequeñas.** Cuello, puños, bolsillos y vistas se cortan sin cálculos; una fruta entera en el centro de un bolsillo es un bonito detalle.
- **En los bajos.** Un motivo disperso no dibuja ninguna línea horizontal: el bajo se ajusta sobre ti, no sobre el motivo.`,
`Ein kleines Streumuster ist das nachsichtigste von allen: An den Nähten muss nichts zusammenpassen, und die Schnittteile lassen sich eng auflegen, was Stoff spart.

Prüfen Sie zuerst die Richtung. Sehen Sie sich das Bild des Stoffes an: Zeigen die Früchte in mehrere Richtungen, können Sie die Teile gegenläufig auflegen. Zeigen alle in dieselbe Richtung, schneiden Sie alle Teile in einer Richtung zu und rechnen Sie mit {pct:10} mehr Stoff.

- **An der vorderen Mitte.** Achten Sie bei einem Hemdblusenkleid oder einer geknöpften Bluse darauf, dass die Knopfleiste keine Frucht halbiert: Es genügt, den Schnitt um wenige Millimeter zu verschieben.
- **An den kleinen Teilen.** Kragen, Manschetten, Taschen und Belege lassen sich ohne Planung zuschneiden; eine ganze Frucht mitten auf einer Tasche ist ein hübsches Detail.
- **An den Säumen.** Ein Streumuster zeichnet keine waagerechte Linie: Der Saum richtet sich nach Ihnen, nicht nach dem Muster.`,
`Un piccolo motivo sparso è il più indulgente di tutti: non c’è nulla da far combaciare alle cuciture, e i pezzi del cartamodello si dispongono vicini, risparmiando tessuto.

Controlla prima il verso. Guarda l’immagine del tessuto: se i frutti sono girati in più direzioni, puoi disporre i pezzi in versi opposti. Se puntano tutti dalla stessa parte, taglia tutti i pezzi nello stesso verso e calcola un {pct:10} di tessuto in più.

- **Al centro davanti.** Su un abito chemisier o una blusa abbottonata, evita che l’abbottonatura tagli un frutto a metà: basta spostare il cartamodello di qualche millimetro.
- **Sui pezzi piccoli.** Collo, polsini, tasche e paramonture si tagliano senza calcoli; un frutto intero al centro di una tasca è un bel dettaglio.
- **Agli orli.** Un motivo sparso non disegna alcuna linea orizzontale: l’orlo si regola su di te, non sul motivo.`,
`النقشة الصغيرة المتناثرة هي الأكثر تسامحاً: لا شيء يحتاج إلى مطابقة عند الخياطات، وقطع الباترون توضع متقاربة فيُوفَّر القماش.

تحققي أولاً من الاتجاه. انظري إلى صورة القماش: إذا كانت الفواكه متجهة إلى عدة جهات فيمكنك وضع القطع متعاكسة. وإذا كانت كلها تشير إلى الجهة نفسها فقصّي كل القطع في الاتجاه نفسه واحسبي {pct:10} إضافية من القماش.

- **في منتصف الأمام.** في فستان القميص أو البلوزة ذات الأزرار، تجنبي أن يقطع شريط الأزرار حبة فاكهة إلى نصفين: يكفي تحريك الباترون بضعة ملّيمترات.
- **في القطع الصغيرة.** الياقة والأساور والجيوب والبطانات الداخلية تُقص دون حساب؛ وحبة كاملة في وسط الجيب تفصيل جميل.
- **عند الذيل.** النقشة المتناثرة لا ترسم خطاً أفقياً: يُضبط الذيل عليكِ أنتِ لا على النقشة.`),
  bloom: w(
`Des fleurs de taille moyenne se voient de loin : c’est leur charme, et c’est la raison pour laquelle on décide où elles tombent avant de couper.

Commencez par le sens. Sur l’image du tissu, regardez les tiges : si elles montent toutes dans la même direction, le motif est à sens unique. Coupez alors toutes les pièces dans le même sens et ajoutez {pct:10} au métrage.

- **Sur le corsage.** Posez le patron sur le tissu déplié et déplacez-le jusqu’à ce qu’aucune fleur ne tombe exactement sur la pointe de la poitrine. Une fleur centrée sous l’encolure, ou franchement décalée vers l’épaule, fait toujours mieux qu’un hasard.
- **Au milieu du devant.** Sur un cache-cœur ou une robe boutonnée, placez les deux devants à la même hauteur de motif : l’œil lit cette ligne avant tout le reste.
- **Aux coutures de côté.** Inutile de raccorder : le fond qui sépare les fleurs absorbe la rupture.`,
`Medium-sized flowers can be seen from a distance: that is their charm, and the reason you decide where they land before you cut.

Start with the direction. On the picture of the fabric, look at the stems: if they all climb the same way, the motif is one-way. Then cut every piece in the same direction and add {pct:10} to the length.

- **On the bodice.** Lay the pattern on the unfolded fabric and move it until no flower lands exactly on the bust point. A flower centred under the neckline, or set clearly towards the shoulder, always looks better than chance.
- **At the centre front.** On a wrap top or a buttoned dress, set both fronts at the same height of the motif: the eye reads that line before anything else.
- **At the side seams.** No need to match: the ground between the flowers absorbs the break.`,
`Las flores de tamaño medio se ven de lejos: ese es su encanto, y la razón por la que se decide dónde caen antes de cortar.

Empieza por el sentido. En la imagen de la tela, fíjate en los tallos: si todos suben en la misma dirección, el motivo tiene un solo sentido. Corta entonces todas las piezas en el mismo sentido y añade un {pct:10} al metraje.

- **En el cuerpo.** Coloca el patrón sobre la tela desdoblada y muévelo hasta que ninguna flor caiga justo sobre el punto del pecho. Una flor centrada bajo el escote, o claramente desplazada hacia el hombro, queda siempre mejor que el azar.
- **En el centro del delantero.** En un cruzado o un vestido abotonado, coloca los dos delanteros a la misma altura del motivo: el ojo lee esa línea antes que todo lo demás.
- **En las costuras laterales.** No hace falta casar: el fondo que separa las flores absorbe el corte.`,
`Mittelgroße Blüten sieht man schon von weitem: Das ist ihr Reiz, und deshalb entscheidet man vor dem Zuschnitt, wo sie sitzen.

Beginnen Sie mit der Richtung. Sehen Sie sich auf dem Bild des Stoffes die Stiele an: Wachsen alle in dieselbe Richtung, hat das Muster eine Richtung. Schneiden Sie dann alle Teile in einer Richtung zu und geben Sie {pct:10} zur Länge dazu.

- **Am Oberteil.** Legen Sie den Schnitt auf den aufgeklappten Stoff und verschieben Sie ihn, bis keine Blüte genau auf dem Brustpunkt sitzt. Eine Blüte mittig unter dem Ausschnitt oder deutlich zur Schulter versetzt wirkt immer besser als der Zufall.
- **An der vorderen Mitte.** Legen Sie bei einem Wickeloberteil oder einem geknöpften Kleid beide Vorderteile auf dieselbe Musterhöhe: Das Auge liest diese Linie vor allem anderen.
- **An den Seitennähten.** Hier muss nichts zusammenpassen: Der Grund zwischen den Blüten fängt den Bruch auf.`,
`I fiori di media grandezza si vedono da lontano: è il loro fascino, ed è il motivo per cui si decide dove cadono prima di tagliare.

Comincia dal verso. Nell’immagine del tessuto, guarda gli steli: se salgono tutti nella stessa direzione, il motivo è a senso unico. Taglia allora tutti i pezzi nello stesso verso e aggiungi un {pct:10} al metraggio.

- **Sul corpino.** Appoggia il cartamodello sul tessuto aperto e spostalo finché nessun fiore cade esattamente sul punto del seno. Un fiore centrato sotto la scollatura, o spostato decisamente verso la spalla, sta sempre meglio del caso.
- **Al centro davanti.** Su un incrociato o un abito abbottonato, metti i due davanti alla stessa altezza del motivo: l’occhio legge quella linea prima di tutto il resto.
- **Alle cuciture laterali.** Non serve far combaciare: il fondo che separa i fiori assorbe lo stacco.`,
`الأزهار المتوسطة الحجم تُرى من بعيد: هذا سحرها، ولهذا يُقرَّر مكانها قبل القص.

ابدئي بالاتجاه. في صورة القماش انظري إلى السيقان: إذا كانت كلها تصعد في الاتجاه نفسه فالنقشة ذات اتجاه واحد. عندها قصّي كل القطع في الاتجاه نفسه وأضيفي {pct:10} إلى الطول.

- **على الصدر.** ضعي الباترون على القماش المفرود وحرّكيه حتى لا تقع زهرة على قمة الصدر تماماً. زهرة في المنتصف تحت فتحة العنق، أو مزاحة بوضوح نحو الكتف، أجمل دائماً مما تتركه المصادفة.
- **في منتصف الأمام.** في القطعة الملفوفة أو الفستان ذي الأزرار، اجعلي جانبي الأمام على الارتفاع نفسه من النقشة: العين تقرأ هذا الخط قبل أي شيء آخر.
- **عند خياطات الجانبين.** لا حاجة إلى المطابقة: الخلفية التي تفصل بين الأزهار تخفي الانقطاع.`),
  tonal: w(
`Un grand dessin au trait demande de la place. Plus les pièces du patron sont larges et peu découpées, mieux il se lit ; multiplier les pinces et les découpes le hache.

- **Choisissez ce que l’on verra.** Dépliez le tissu, repérez la partie du dessin que vous préférez et posez-y la pièce la plus visible : le devant du corsage ou le milieu de la jupe.
- **Coupez en simple épaisseur.** Tracez chaque pièce à plat, une par une, en retournant le patron pour la seconde moitié : vous voyez exactement ce que vous coupez.
- **Équilibrez plutôt que raccorder.** Faire coïncider un grand dessin à chaque couture coûte beaucoup de tissu. Veillez seulement à ce que les deux devants et les deux manches portent le dessin à la même hauteur.
- **Prévoyez la marge.** Ce travail de placement consomme un peu plus de tissu : comptez {pct:10} de plus au moment de l’achat, comme pour un motif à sens unique.`,
`A large line drawing needs room. The wider and plainer the pattern pieces, the better it reads; many darts and panel seams chop it up.

- **Choose what will be seen.** Unfold the fabric, find the part of the drawing you like best and lay the most visible piece there: the bodice front or the middle of the skirt.
- **Cut in a single layer.** Trace each piece flat, one at a time, turning the pattern over for the second half: you see exactly what you are cutting.
- **Balance rather than match.** Making a large drawing meet at every seam costs a lot of fabric. Simply make sure both fronts and both sleeves carry the drawing at the same height.
- **Allow the margin.** This placement work uses a little more fabric: allow {pct:10} more when you buy, as for a one-way motif.`,
`Un gran dibujo de línea necesita espacio. Cuanto más anchas y menos recortadas sean las piezas del patrón, mejor se lee; multiplicar pinzas y costadillos lo trocea.

- **Elige lo que se verá.** Desdobla la tela, localiza la parte del dibujo que más te gusta y coloca ahí la pieza más visible: el delantero del cuerpo o el centro de la falda.
- **Corta en una sola capa.** Marca cada pieza en plano, una a una, dando la vuelta al patrón para la segunda mitad: ves exactamente lo que cortas.
- **Equilibra en lugar de casar.** Hacer coincidir un dibujo grande en cada costura cuesta mucha tela. Cuida solo que los dos delanteros y las dos mangas lleven el dibujo a la misma altura.
- **Prevé el margen.** Este trabajo de colocación consume algo más de tela: cuenta con un {pct:10} más al comprar, como para un motivo con un solo sentido.`,
`Eine große Linienzeichnung braucht Platz. Je breiter und schlichter die Schnittteile, desto besser ist sie zu lesen; viele Abnäher und Teilungsnähte zerstückeln sie.

- **Wählen Sie, was man sehen wird.** Klappen Sie den Stoff auf, suchen Sie die Stelle der Zeichnung, die Ihnen am besten gefällt, und legen Sie das sichtbarste Teil dorthin: das vordere Oberteil oder die Rockmitte.
- **Schneiden Sie einlagig zu.** Zeichnen Sie jedes Teil flach und einzeln auf und wenden Sie den Schnitt für die zweite Hälfte: So sehen Sie genau, was Sie zuschneiden.
- **Ausgleichen statt anpassen.** Eine große Zeichnung an jeder Naht treffen zu lassen, kostet viel Stoff. Achten Sie nur darauf, dass beide Vorderteile und beide Ärmel die Zeichnung auf derselben Höhe tragen.
- **Planen Sie die Reserve ein.** Dieses Platzieren verbraucht etwas mehr Stoff: Rechnen Sie beim Kauf mit {pct:10} mehr, wie bei einem Muster mit Richtung.`,
`Un grande disegno al tratto ha bisogno di spazio. Più i pezzi del cartamodello sono ampi e poco tagliati, meglio si legge; moltiplicare pinces e tagli lo spezza.

- **Scegli che cosa si vedrà.** Apri il tessuto, individua la parte del disegno che preferisci e appoggiaci il pezzo più visibile: il davanti del corpino o il centro della gonna.
- **Taglia in strato singolo.** Traccia ogni pezzo in piano, uno alla volta, girando il cartamodello per la seconda metà: vedi esattamente che cosa tagli.
- **Equilibra invece di far combaciare.** Far coincidere un grande disegno a ogni cucitura costa molto tessuto. Bada soltanto che i due davanti e le due maniche portino il disegno alla stessa altezza.
- **Prevedi il margine.** Questo lavoro di posizionamento consuma un po’ più di tessuto: calcola un {pct:10} in più all’acquisto, come per un motivo a senso unico.`,
`الرسم الخطي الكبير يحتاج إلى مساحة. كلما كانت قطع الباترون أوسع وأقل تقطيعاً قُرئ الرسم أفضل؛ وكثرة البنسات والقصّات تمزّقه.

- **اختاري ما سيُرى.** افردي القماش، حدّدي الجزء الذي يعجبك أكثر من الرسم وضعي عليه القطعة الأكثر ظهوراً: أمام الصدر أو وسط التنورة.
- **قصّي على طبقة واحدة.** ارسمي كل قطعة على القماش المفرود، واحدة بعد الأخرى، واقلبي الباترون للنصف الثاني: هكذا ترين بالضبط ما تقصّينه.
- **وازني بدل أن تطابقي.** جعل رسم كبير يلتقي عند كل خياطة يكلّف قماشاً كثيراً. احرصي فقط على أن يحمل جانبا الأمام والكمّان الرسم على الارتفاع نفسه.
- **احسبي الهامش.** هذا التوزيع يستهلك قماشاً أكثر بقليل: أضيفي {pct:10} عند الشراء، كما في النقشة ذات الاتجاه الواحد.`),
  allover: w(
`Un motif couvrant, sans rangées ni grand rapport visible, est celui qui se coupe le plus facilement : rien à raccorder, et les coutures s’y fondent. C’est un bon choix pour un premier vêtement comme pour un patron à nombreuses pièces.

- **Vérifiez le sens.** Sur l’image du tissu, regardez si les taches s’étirent toutes dans la même direction. Si oui, gardez le même sens pour toutes les pièces et ajoutez {pct:10} ; sinon, placez-les tête-bêche pour économiser du tissu.
- **Gardez le droit-fil.** Un motif qui pardonne tout fait oublier le droit-fil ; c’est pourtant lui qui décide du tombé. Alignez chaque pièce sur la lisière.
- **Jouez avec le sens.** Une ceinture, une patte ou un poignet coupés en travers changent la direction des taches et dessinent le vêtement sans rien ajouter.
- **Calmez par l’uni.** Un passepoil, des boutons ou une parementure unis, pris dans une couleur du motif, suffisent à structurer l’ensemble.`,
`An all-over motif, with no rows and no large visible repeat, is the easiest of all to cut: nothing to match, and the seams melt into it. It is a good choice for a first garment as well as for a pattern with many pieces.

- **Check the direction.** On the picture of the fabric, see whether the marks all stretch the same way. If they do, keep every piece in the same direction and add {pct:10}; if not, lay them head to tail to save fabric.
- **Keep to the grain.** A motif that forgives everything makes you forget the grain; yet the grain decides how the garment hangs. Line each piece up with the selvedge.
- **Play with direction.** A waistband, a button band or a cuff cut crosswise turns the marks and outlines the garment without adding anything.
- **Calm it with a plain.** Piping, buttons or a facing in a plain colour taken from the motif are enough to give the whole thing structure.`,
`Un motivo que lo cubre todo, sin hileras ni gran repetición visible, es el más fácil de cortar: nada que casar, y las costuras se funden en él. Es una buena elección para una primera prenda y también para un patrón de muchas piezas.

- **Comprueba el sentido.** En la imagen de la tela, mira si las manchas se estiran todas en la misma dirección. Si es así, mantén el mismo sentido en todas las piezas y añade un {pct:10}; si no, colócalas encontradas para ahorrar tela.
- **Respeta el recto hilo.** Un motivo que lo perdona todo hace olvidar el recto hilo; sin embargo, es el que decide la caída. Alinea cada pieza con el orillo.
- **Juega con el sentido.** Una cinturilla, una tapeta o un puño cortados al través cambian la dirección de las manchas y dibujan la prenda sin añadir nada.
- **Cálmalo con un liso.** Un vivo, unos botones o una vista lisos, en un color del motivo, bastan para dar estructura al conjunto.`,
`Ein flächiges Muster ohne Reihen und ohne großen sichtbaren Rapport lässt sich am leichtesten zuschneiden: Nichts muss zusammenpassen, und die Nähte gehen darin auf. Es ist eine gute Wahl für ein erstes Kleidungsstück ebenso wie für einen Schnitt mit vielen Teilen.

- **Prüfen Sie die Richtung.** Sehen Sie auf dem Bild des Stoffes nach, ob sich die Flecken alle in dieselbe Richtung strecken. Wenn ja, behalten Sie für alle Teile dieselbe Richtung bei und geben {pct:10} dazu; wenn nicht, legen Sie die Teile gegenläufig auf und sparen Stoff.
- **Halten Sie den Fadenlauf ein.** Ein Muster, das alles verzeiht, lässt den Fadenlauf vergessen; dabei entscheidet er über den Fall. Richten Sie jedes Teil an der Webkante aus.
- **Spielen Sie mit der Richtung.** Ein Bund, eine Knopfleiste oder eine Manschette, quer zugeschnitten, drehen die Flecken und zeichnen das Kleidungsstück nach, ohne etwas hinzuzufügen.
- **Beruhigen Sie mit Uni.** Eine Paspel, Knöpfe oder ein Beleg in einer Unifarbe aus dem Muster genügen, um dem Ganzen Struktur zu geben.`,
`Un motivo coprente, senza file né un grande rapporto visibile, è il più facile da tagliare: niente da far combaciare, e le cuciture vi si confondono. È una buona scelta per un primo capo come per un cartamodello con molti pezzi.

- **Controlla il verso.** Nell’immagine del tessuto, guarda se le macchie si allungano tutte nella stessa direzione. Se sì, mantieni lo stesso verso per tutti i pezzi e aggiungi un {pct:10}; altrimenti disponili in versi opposti per risparmiare tessuto.
- **Rispetta il drittofilo.** Un motivo che perdona tutto fa dimenticare il drittofilo; eppure è lui a decidere la caduta. Allinea ogni pezzo alla cimosa.
- **Gioca con il verso.** Una cintura, un’abbottonatura o un polsino tagliati di traverso cambiano la direzione delle macchie e disegnano il capo senza aggiungere nulla.
- **Calmalo con la tinta unita.** Un profilo, dei bottoni o una paramontura in tinta unita, in un colore del motivo, bastano a dare struttura all’insieme.`,
`النقشة التي تغطي القماش كله، بلا صفوف ولا تكرار كبير ظاهر، هي الأسهل في القص: لا شيء يُطابَق، والخياطات تذوب فيها. وهي اختيار جيد لأول قطعة تخيطينها ولباترون كثير القطع أيضاً.

- **تحققي من الاتجاه.** في صورة القماش انظري هل تمتد البقع كلها في الاتجاه نفسه. إن كان كذلك فحافظي على الاتجاه نفسه لكل القطع وأضيفي {pct:10}؛ وإلا فضعيها متعاكسة لتوفير القماش.
- **التزمي بخيط النسيج.** النقشة التي تسامح في كل شيء تُنسيكِ خيط النسيج، مع أنه هو الذي يحدد انسدال القطعة. اجعلي كل قطعة موازية لحاشية القماش.
- **العبي بالاتجاه.** حزام أو شريط أزرار أو إسورة تُقص بالعرض تغيّر اتجاه البقع وترسم القطعة دون إضافة شيء.
- **هدّئيها بلون سادة.** شريط حافة أو أزرار أو بطانة داخلية بلون سادة مأخوذ من النقشة تكفي لتنظيم الشكل كله.`),
  dots: w(
`Les pois forment des rangées régulières, et l’œil repère aussitôt une rangée qui penche. Tout le soin se met donc avant la coupe.

- **Alignez sur le droit-fil.** Pliez le tissu lisière contre lisière et vérifiez que les rangées de pois se superposent d’une épaisseur à l’autre. Épinglez le long d’une rangée avant de poser le patron.
- **Posez les ourlets sur une rangée.** Tracez le bas de la jupe, le bas des manches et le haut des poches parallèlement à une ligne de pois : l’ourlet paraîtra droit au premier regard.
- **Raccordez le milieu du devant.** Sur une robe chemise, les deux devants doivent porter les pois à la même hauteur ; marquez le repère sur le patron et reportez-le sur le second devant.
- **Évitez la pointe de la poitrine.** Décalez le patron d’un demi-intervalle pour qu’aucun pois ne s’y pose exactement.
- **Aux coutures de côté.** Un raccord parfait n’est pas nécessaire ; une même hauteur de rangée des deux côtés suffit.`,
`Dots form regular rows, and the eye spots a leaning row at once. So all the care goes in before cutting.

- **Line up with the grain.** Fold the fabric selvedge to selvedge and check that the rows of dots sit on top of each other from one layer to the next. Pin along a row before you lay the pattern.
- **Set the hems on a row.** Draw the bottom of the skirt, the bottom of the sleeves and the top of the pockets parallel to a line of dots: the hem will look straight at first glance.
- **Match the centre front.** On a shirt dress, both fronts should carry the dots at the same height; mark the point on the pattern and transfer it to the second front.
- **Avoid the bust point.** Shift the pattern by half a gap so that no dot lands exactly there.
- **At the side seams.** A perfect match is not needed; the same row height on both sides is enough.`,
`Los lunares forman hileras regulares, y el ojo detecta enseguida una hilera torcida. Por eso todo el cuidado se pone antes de cortar.

- **Alinea con el recto hilo.** Dobla la tela orillo con orillo y comprueba que las hileras de lunares coinciden de una capa a otra. Sujeta con alfileres a lo largo de una hilera antes de colocar el patrón.
- **Apoya los bajos en una hilera.** Marca el bajo de la falda, el de las mangas y el borde superior de los bolsillos en paralelo a una línea de lunares: el bajo parecerá recto a primera vista.
- **Casa el centro del delantero.** En un vestido camisero, los dos delanteros deben llevar los lunares a la misma altura; marca la referencia en el patrón y pásala al segundo delantero.
- **Evita el punto del pecho.** Desplaza el patrón medio intervalo para que ningún lunar caiga justo ahí.
- **En las costuras laterales.** No hace falta un casado perfecto; basta con la misma altura de hilera a ambos lados.`,
`Punkte bilden regelmäßige Reihen, und das Auge bemerkt sofort eine schiefe Reihe. Alle Sorgfalt gehört deshalb vor den Zuschnitt.

- **Richten Sie am Fadenlauf aus.** Falten Sie den Stoff Webkante auf Webkante und prüfen Sie, ob die Punktreihen in beiden Lagen übereinanderliegen. Stecken Sie entlang einer Reihe, bevor Sie den Schnitt auflegen.
- **Legen Sie die Säume auf eine Reihe.** Zeichnen Sie Rocksaum, Ärmelsaum und Taschenoberkante parallel zu einer Punktlinie: Der Saum wirkt auf den ersten Blick gerade.
- **Passen Sie die vordere Mitte an.** Bei einem Hemdblusenkleid sollen beide Vorderteile die Punkte auf derselben Höhe tragen; markieren Sie die Stelle auf dem Schnitt und übertragen Sie sie auf das zweite Vorderteil.
- **Meiden Sie den Brustpunkt.** Verschieben Sie den Schnitt um einen halben Abstand, damit kein Punkt genau dort sitzt.
- **An den Seitennähten.** Ein perfektes Zusammentreffen ist nicht nötig; dieselbe Reihenhöhe auf beiden Seiten genügt.`,
`I pois formano file regolari, e l’occhio nota subito una fila che pende. Tutta la cura si mette quindi prima del taglio.

- **Allinea al drittofilo.** Piega il tessuto cimosa contro cimosa e controlla che le file di pois si sovrappongano da uno strato all’altro. Appunta lungo una fila prima di appoggiare il cartamodello.
- **Appoggia gli orli su una fila.** Traccia il fondo della gonna, il fondo delle maniche e il bordo superiore delle tasche in parallelo a una linea di pois: l’orlo sembrerà dritto al primo sguardo.
- **Fai combaciare il centro davanti.** Su un abito chemisier, i due davanti devono portare i pois alla stessa altezza; segna il riferimento sul cartamodello e riportalo sul secondo davanti.
- **Evita il punto del seno.** Sposta il cartamodello di mezzo intervallo perché nessun pois cada proprio lì.
- **Alle cuciture laterali.** Non serve una corrispondenza perfetta; basta la stessa altezza di fila sui due lati.`,
`النقاط تشكّل صفوفاً منتظمة، والعين تلتقط فوراً الصف المائل. لذلك تُبذل العناية كلها قبل القص.

- **حاذي خيط النسيج.** اطوي القماش حاشية على حاشية وتأكدي أن صفوف النقاط متطابقة بين الطبقتين. ثبّتي بالدبابيس على طول صف قبل وضع الباترون.
- **اجعلي الذيل على صف.** ارسمي أسفل التنورة وأسفل الأكمام وأعلى الجيوب بمحاذاة خط من النقاط: سيبدو الذيل مستقيماً من النظرة الأولى.
- **طابقي منتصف الأمام.** في فستان القميص يجب أن يحمل جانبا الأمام النقاط على الارتفاع نفسه؛ ضعي علامة على الباترون وانقليها إلى الجانب الثاني.
- **تجنبي قمة الصدر.** أزيحي الباترون نصف مسافة حتى لا تقع نقطة هناك تماماً.
- **عند خياطات الجانبين.** المطابقة التامة غير ضرورية؛ يكفي أن يكون ارتفاع الصف واحداً في الجانبين.`),
};

/** How much to buy: the same sentences for the nine guides, every figure computed by the shop's calculator. */
const BUY = w(
`Tous nos imprimés mesurent {width} de large : le métrage est donc le même d’un motif à l’autre. En taille M, le [Studio 3D (Mon métrage)](calc:dress) conseille {buy:dress:M} pour une robe au genou avec manches, soit {cost:dress:M} de tissu, {buy:top:M} pour une blouse et {buy:skirt} pour une jupe froncée au genou.

Arrondissez toujours au mètre entier supérieur : nous coupons en mètres entiers, à {price} le mètre, et ce petit surplus évite de se retrouver à court pour un ourlet, une poche ou un essai de point.

Le tableau reprend ces repères. Le métrage indiqué par votre patron reste la référence ; pour une autre taille ou une autre longueur, [notre guide du métrage](art:metrage) donne le détail.`,
`All our prints are {width} wide, so the length is the same from one motif to the next. In size M, the [3D Studio (My length)](calc:dress) suggests {buy:dress:M} for a knee-length dress with sleeves, which is {cost:dress:M} of fabric, {buy:top:M} for a blouse and {buy:skirt} for a knee-length gathered skirt.

Always round up to the next whole metre: we cut whole metres, at {price} a metre, and the little extra saves you from running short for a hem, a pocket or a stitch test.

The table sets out these reference points. The length given by your pattern remains the reference; for another size or another length, [our guide to lengths](art:metrage) has the detail.`,
`Todos nuestros estampados miden {width} de ancho: el metraje es, por tanto, el mismo de un motivo a otro. En talla M, el [Estudio 3D (Mi metraje)](calc:dress) aconseja {buy:dress:M} para un vestido a la rodilla con mangas, es decir, {cost:dress:M} de tela, {buy:top:M} para una blusa y {buy:skirt} para una falda fruncida a la rodilla.

Redondea siempre hacia arriba al siguiente metro entero: cortamos metros enteros, a {price} el metro, y ese pequeño sobrante evita quedarse corta para un bajo, un bolsillo o una prueba de puntada.

La tabla recoge estas referencias. El metraje que indica tu patrón sigue siendo la referencia; para otra talla u otro largo, [nuestra guía del metraje](art:metrage) da el detalle.`,
`Alle unsere Drucke sind {width} breit: Der Stoffbedarf ist also von Muster zu Muster derselbe. In Größe M empfiehlt das [3D-Studio (Meine Länge)](calc:dress) {buy:dress:M} für ein knielanges Kleid mit Ärmeln, das sind {cost:dress:M} Stoff, {buy:top:M} für eine Bluse und {buy:skirt} für einen knielangen Kräuselrock.

Runden Sie immer auf den nächsten ganzen Meter auf: Wir schneiden ganze Meter zu, zu {price} pro Meter, und der kleine Überschuss erspart es Ihnen, für einen Saum, eine Tasche oder eine Stichprobe zu wenig Stoff zu haben.

Die Tabelle fasst diese Richtwerte zusammen. Maßgeblich bleibt die Angabe in Ihrem Schnittmuster; für eine andere Größe oder Länge steht alles Weitere in [unserem Ratgeber zum Stoffbedarf](art:metrage).`,
`Tutte le nostre stampe sono alte {width}: il metraggio è quindi lo stesso da un motivo all’altro. In taglia M, lo [Studio 3D (Il mio metraggio)](calc:dress) consiglia {buy:dress:M} per un abito al ginocchio con maniche, cioè {cost:dress:M} di tessuto, {buy:top:M} per una blusa e {buy:skirt} per una gonna arricciata al ginocchio.

Arrotonda sempre per eccesso al metro intero successivo: tagliamo metri interi, a {price} al metro, e quel piccolo avanzo evita di restare a corto per un orlo, una tasca o una prova di punto.

La tabella riprende questi riferimenti. Il metraggio indicato dal cartamodello resta il riferimento; per un’altra taglia o un’altra lunghezza, [la nostra guida al metraggio](art:metrage) dà i dettagli.`,
`كل نقشاتنا بعرض {width}، فالطول المطلوب واحد من نقشة إلى أخرى. بمقاس M ينصح [استوديو المتجر ثلاثي الأبعاد](calc:dress) بشراء {buy:dress:M} لفستان إلى الركبة بأكمام، أي ما ثمنه {cost:dress:M} من القماش، و{buy:top:M} لبلوزة، و{buy:skirt} لتنورة مزمومة إلى الركبة.

قرّبي دائماً صعوداً إلى أقرب متر كامل: نقصّ أمتاراً كاملة بسعر {price} للمتر، وهذا الفائض الصغير يجنّبك أن ينقصك القماش لذيل أو جيب أو تجربة غرزة.

الجدول يجمع هذه الأرقام المرجعية. الطول المذكور في الباترون يبقى هو المرجع؛ ولمقاس آخر أو طول آخر تجدين التفاصيل في [دليل حساب الطول](art:metrage).`);

/** The confirmed facts of the quality, and what is not published yet. */
const FACTS = w(
`Cet imprimé appartient à la famille Peau de pêche, notre première qualité : un tissé doux au toucher. Voici ce que nous pouvons affirmer aujourd’hui.

- Il mesure {width} de large et coûte {price} le mètre.
- Il se vend en mètres entiers, à partir de {min}, coupé à la longueur demandée.
- Chaque coloris est montré deux fois : le tissu lui-même, puis une idée de couture.

Nous ne publions pas encore sa composition exacte ni son poids au mètre : nous les attendons par écrit de notre fournisseur, et nous préférons une ligne vide à un chiffre inventé. En attendant, lavez toujours le tissu avant de le couper, en suivant [la routine prudente](art:entretien), et relisez les critères de [notre guide pour choisir le tissu d’une robe](art:robe).`,
`This print belongs to the Peach skin family, our first quality: a woven fabric, soft to the touch. Here is what we can state today.

- It is {width} wide and costs {price} a metre.
- It is sold in whole metres, from {min}, cut to the length you ask for.
- Every colourway is shown twice: the fabric itself, then a sewing idea.

We do not yet publish its exact composition or its weight per metre: we are waiting for them in writing from our supplier, and we prefer an empty line to an invented figure. In the meantime, always wash the fabric before cutting it, following [the cautious routine](art:entretien), and go back over the criteria in [our guide to choosing fabric for a dress](art:robe).`,
`Este estampado pertenece a la familia Piel de melocotón, nuestra primera calidad: un tejido plano suave al tacto. Esto es lo que podemos afirmar hoy.

- Mide {width} de ancho y cuesta {price} el metro.
- Se vende en metros enteros, a partir de {min}, cortado al largo que pidas.
- Cada color se muestra dos veces: la tela misma y, después, una idea de costura.

Todavía no publicamos su composición exacta ni su peso por metro: los esperamos por escrito de nuestro proveedor, y preferimos una línea vacía a una cifra inventada. Mientras tanto, lava siempre la tela antes de cortarla, siguiendo [la rutina prudente](art:entretien), y repasa los criterios de [nuestra guía para elegir la tela de un vestido](art:robe).`,
`Dieser Druck gehört zur Familie Pfirsichhaut, unserer ersten Qualität: ein Webstoff mit weichem Griff. Das können wir heute sicher sagen.

- Er ist {width} breit und kostet {price} pro Meter.
- Er wird in ganzen Metern ab {min} verkauft, zugeschnitten auf die gewünschte Länge.
- Jede Farbvariante wird zweimal gezeigt: der Stoff selbst, dann eine Nähidee.

Die genaue Zusammensetzung und das Gewicht pro Meter veröffentlichen wir noch nicht: Wir warten auf die schriftliche Angabe unseres Lieferanten und lassen lieber eine Zeile leer, als eine Zahl zu erfinden. Waschen Sie den Stoff bis dahin immer vor dem Zuschnitt, nach [der vorsichtigen Routine](art:entretien), und lesen Sie die Kriterien in [unserem Ratgeber zur Stoffwahl für ein Kleid](art:robe) nach.`,
`Questa stampa appartiene alla famiglia Pelle di pesca, la nostra prima qualità: un tessuto a navetta morbido al tatto. Ecco che cosa possiamo affermare oggi.

- È alto {width} e costa {price} al metro.
- Si vende a metri interi, a partire da {min}, tagliato alla lunghezza richiesta.
- Ogni variante di colore è mostrata due volte: il tessuto stesso, poi un’idea di cucito.

Non pubblichiamo ancora la composizione esatta né il peso al metro: li aspettiamo per iscritto dal nostro fornitore, e preferiamo una riga vuota a una cifra inventata. Nel frattempo, lava sempre il tessuto prima di tagliarlo, seguendo [la routine prudente](art:entretien), e rileggi i criteri della [nostra guida per scegliere il tessuto di un abito](art:robe).`,
`هذه النقشة من عائلة جلد الخوخ، أولى خاماتنا: قماش منسوج ناعم الملمس. وهذا ما نستطيع تأكيده اليوم.

- عرضه {width} وسعره {price} للمتر.
- يُباع بالأمتار الكاملة ابتداءً من {min}، ويُقص بالطول المطلوب.
- كل لون معروض مرتين: القماش نفسه، ثم فكرة للخياطة.

لا ننشر بعد تركيبته الدقيقة ولا وزنه بالمتر: ننتظرهما مكتوبَين من المورّد، ونفضّل سطراً فارغاً على رقم مخترَع. وإلى ذلك الحين اغسلي القماش دائماً قبل قصّه باتباع [الروتين الحذر](art:entretien)، وراجعي المعايير في [دليلنا لاختيار قماش الفستان](art:robe).`);

/** The calculator a guide opens: the garment its lead picture shows. */
const calcFor = (g: Garment) => g === 'top' ? 'top' : g === 'skirt' ? 'skirt' : 'dress';

/** The article of a print guide: its own text around the shared sections, the same blocks in the same order in six languages. */
export function guide(d: GuideDef): Article {
  const def = printDef(d.key);
  if (!def) throw new Error(`journal: a guide names an unknown print "${d.key}"`);
  const body = (l: Lang, t: GuideText) => [
    t.intro, `## ${H.motif[l]}`, t.motif, `::fabric | ${FABRIC[l]}`,
    `## ${H.wear[l]}`, t.wear,
    `## ${H.place[l]}`, PLACE[def.family][l],
    `## ${H.colour[l]}`, t.colour, '::colourways',
    `## ${H.buy[l]}`, BUY[l], '::table print', `::calc ${calcFor(def.shownAs)}`,
    `## ${H.facts[l]}`, FACTS[l], t.tip,
  ].map(s => s.trim()).join('\n\n');
  return {
    id: d.key, kind: 'print', order: d.order, date: d.date, ...(d.updated ? { updated: d.updated } : {}), print: d.key, products: d.products, garment: def.shownAs, next: d.next,
    t: Object.fromEntries(LANG_LIST.map(l => [l, { title: d.t[l].title, slug: d.t[l].slug, desc: d.t[l].desc, body: body(l, d.t[l]) }])) as Article['t'],
  };
}
/** The shared texts, for the tests that read every sentence of the Journal. */
export const GUIDE_SHARED: L6[] = [...Object.values(H), FABRIC, ...Object.values(PLACE), BUY, FACTS];
