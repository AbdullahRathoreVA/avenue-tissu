// Educational guides (fr, en, es). Plain, checkable advice; numbers are general practice, not lab measurements.
export interface Guide { id: string; slug: Record<string, string>; title: Record<string, string>; desc: Record<string, string>; minutes: number; products: string[]; calc?: string; body: Record<string, string> }
export const GUIDES: Guide[] = [
  {
    id: 'summer-dress', minutes: 4, products: ['vis-jardin', 'lin-brise', 'cot-plume', 'cot-confettis'], calc: 'dress',
    slug: { fr: 'quel-tissu-pour-une-robe-d-ete', en: 'which-fabric-for-a-summer-dress', es: 'que-tela-para-un-vestido-de-verano' },
    title: { fr: 'Quel tissu choisir pour une robe d’été ?', en: 'Which fabric should you choose for a summer dress?', es: '¿Qué tela elegir para un vestido de verano?' },
    desc: { fr: 'Viscose, lin, coton léger ou double gaze : comment choisir selon le tombé, la transparence et l’entretien.', en: 'Viscose, linen, light cotton or double gauze: how to choose by drape, transparency and care.', es: 'Viscosa, lino, algodón ligero o doble gasa: cómo elegir según la caída, la transparencia y el cuidado.' },
    body: {
      fr: `<h2>Quels sont les meilleurs tissus pour une robe d’été ?</h2><p>Pour une robe d’été, cherchez un tissu léger, entre 80 et 160 g/m², fait de fibres qui respirent. La viscose tombe en mouvement et reste douce sur la peau. Le lin est frais et se froisse joliment. La batiste et la double gaze de coton sont faciles à coudre et à laver.</p>
<h2>Fluide ou structuré : comment décider ?</h2><p>Une robe portefeuille, une robe à volants ou une robe longue demandent un tissu fluide (viscose, crêpe, lin et viscose). Une robe trapèze, une robe chemise ou une robe à bretelles structurée tiennent mieux en popeline ou en lin.</p>
<h2>Faut-il craindre la transparence ?</h2><p>Les tissus très légers peuvent être légèrement transparents en couleur claire. Regardez l’opacité sur la fiche, et prévoyez une doublure ou un jupon si besoin.</p>
<h2>Combien de mètres acheter ?</h2><p>Pour une robe aux genoux avec manches en 140 cm de large, comptez généralement 2,30 à 2,60 m en taille M. Ajoutez 10 % pour un motif à sens, et 5 % si vous lavez la viscose ou le lin avant de couper. Le patron reste la référence.</p>
<h2>Faut-il laver le tissu avant de couper ?</h2><p>Lavez la viscose et le lin avant la coupe, à la température que vous utiliserez ensuite : ils peuvent rétrécir de 3 à 5 %.</p>`,
      en: `<h2>What are the best fabrics for a summer dress?</h2><p>For a summer dress, look for a light fabric between 80 and 160 g/m², made of fibres that breathe. Viscose moves beautifully and stays soft on the skin. Linen is cool and creases attractively. Cotton lawn and double gauze are easy to sew and wash.</p>
<h2>Fluid or structured: how to decide?</h2><p>Wrap dresses, tiered dresses and maxi dresses need a fluid fabric (viscose, crepe, linen viscose). A-line dresses, shirt dresses and structured strappy dresses hold their shape better in poplin or linen.</p>
<h2>Should you worry about transparency?</h2><p>Very light fabrics can be slightly see-through in pale colours. Check the opacity on the fabric page and plan a lining or slip if needed.</p>
<h2>How many metres should you buy?</h2><p>For a knee-length dress with sleeves in 140 cm wide fabric, allow about 2.30 to 2.60 m in a size M. Add 10 % for a one-way print, and 5 % if you pre-wash viscose or linen. Your sewing pattern remains the reference.</p>
<h2>Should you wash fabric before cutting?</h2><p>Wash viscose and linen before cutting, at the temperature you will use later: they can shrink by 3 to 5 %.</p>`,
      es: `<h2>¿Cuáles son las mejores telas para un vestido de verano?</h2><p>Para un vestido de verano, busca una tela ligera, entre 80 y 160 g/m², de fibras que transpiren. La viscosa se mueve con gracia y es suave en la piel. El lino es fresco y se arruga con encanto. La batista y la doble gasa de algodón son fáciles de coser y lavar.</p>
<h2>¿Fluida o con cuerpo?</h2><p>Los vestidos cruzados, de volantes o largos piden una tela fluida (viscosa, crepé, lino y viscosa). Los vestidos evasé, camiseros o de tirantes estructurados se sostienen mejor en popelín o lino.</p>
<h2>¿Hay que preocuparse por la transparencia?</h2><p>Las telas muy ligeras pueden transparentar en colores claros. Mira la opacidad en la ficha y prevé un forro o una enagua si hace falta.</p>
<h2>¿Cuántos metros comprar?</h2><p>Para un vestido a la rodilla con mangas en tela de 140 cm, calcula entre 2,30 y 2,60 m en talla M. Añade un 10 % si el estampado tiene sentido y un 5 % si lavas la viscosa o el lino antes de cortar. Tu patrón es la referencia.</p>
<h2>¿Hay que lavar la tela antes de cortar?</h2><p>Lava la viscosa y el lino antes de cortar, a la temperatura que usarás después: pueden encoger entre un 3 y un 5 %.</p>`,
    },
  },
  {
    id: 'cotton-or-linen', minutes: 3, products: ['lin-dune', 'cot-prairie', 'lin-cote', 'cot-guinguette'],
    slug: { fr: 'coton-ou-lin', en: 'cotton-or-linen', es: 'algodon-o-lino' },
    title: { fr: 'Coton ou lin : lequel choisir ?', en: 'Cotton or linen: which should you choose?', es: '¿Algodón o lino?' },
    desc: { fr: 'Fraîcheur, froissage, tombé, entretien et prix : les vraies différences entre coton et lin.', en: 'Coolness, creasing, drape, care and price: the real differences between cotton and linen.', es: 'Frescura, arrugas, caída, cuidados y precio: las diferencias reales entre algodón y lino.' },
    body: {
      fr: `<h2>Quelle est la différence entre le coton et le lin ?</h2><p>Les deux sont des fibres naturelles. Le lin, issu de la tige de la plante, est plus frais, plus résistant et se froisse davantage. Le coton, issu de la fleur du cotonnier, est plus doux au départ, se froisse moins et coûte généralement moins cher.</p>
<table><thead><tr><th></th><th>Coton</th><th>Lin</th></tr></thead><tbody><tr><td>Fraîcheur</td><td>Bonne</td><td>Très bonne</td></tr><tr><td>Froissage</td><td>Modéré</td><td>Marqué (et assumé)</td></tr><tr><td>Tombé</td><td>Net</td><td>Plus souple après lavage</td></tr><tr><td>Entretien</td><td>Facile</td><td>Facile, repassage optionnel</td></tr></tbody></table>
<h2>Lequel est le plus facile à coudre ?</h2><p>La popeline et le vichy de coton sont stables et ne glissent pas : idéaux pour débuter. Le lin lavé se coud bien aussi, mais s’effiloche un peu plus : finissez les coutures.</p>
<h2>Que coudre avec chacun ?</h2><p>Coton : robes d’enfant, chemises, premiers projets. Lin : robes, chemises et pantalons d’été.</p>`,
      en: `<h2>What is the difference between cotton and linen?</h2><p>Both are natural fibres. Linen comes from the stem of the flax plant: it is cooler, stronger and creases more. Cotton comes from the cotton boll: it is softer at first, creases less and usually costs less.</p>
<table><thead><tr><th></th><th>Cotton</th><th>Linen</th></tr></thead><tbody><tr><td>Coolness</td><td>Good</td><td>Very good</td></tr><tr><td>Creasing</td><td>Moderate</td><td>Visible (part of the charm)</td></tr><tr><td>Drape</td><td>Crisp</td><td>Softer after washing</td></tr><tr><td>Care</td><td>Easy</td><td>Easy, ironing optional</td></tr></tbody></table>
<h2>Which is easier to sew?</h2><p>Cotton poplin and gingham are stable and do not slip: ideal for beginners. Washed linen sews well too but frays a little more: finish your seams.</p>
<h2>What to sew with each?</h2><p>Cotton: children’s clothes, shirts, first projects. Linen: summer dresses, shirts and trousers.</p>`,
      es: `<h2>¿Qué diferencia hay entre el algodón y el lino?</h2><p>Ambas son fibras naturales. El lino procede del tallo de la planta: es más fresco, más resistente y se arruga más. El algodón procede de la cápsula del algodonero: es más suave al principio, se arruga menos y suele costar menos.</p>
<table><thead><tr><th></th><th>Algodón</th><th>Lino</th></tr></thead><tbody><tr><td>Frescura</td><td>Buena</td><td>Muy buena</td></tr><tr><td>Arrugas</td><td>Moderadas</td><td>Visibles (forman parte de su encanto)</td></tr><tr><td>Caída</td><td>Nítida</td><td>Más suave tras el lavado</td></tr><tr><td>Cuidados</td><td>Fáciles</td><td>Fáciles, planchado opcional</td></tr></tbody></table>
<h2>¿Cuál es más fácil de coser?</h2><p>El popelín y el vichy de algodón son estables y no resbalan: ideales para empezar. El lino lavado también se cose bien, pero se deshilacha algo más: remata las costuras.</p>
<h2>¿Qué coser con cada uno?</h2><p>Algodón: ropa infantil, camisas, primeros proyectos. Lino: vestidos, camisas y pantalones de verano.</p>`,
    },
  },
  {
    id: 'weight-width', minutes: 3, products: ['cot-plume', 'lin-dune', 'den-indigo', 'lai-refuge'],
    slug: { fr: 'comprendre-grammage-et-largeur', en: 'understanding-fabric-weight-and-width', es: 'entender-gramaje-y-ancho' },
    title: { fr: 'Comprendre le grammage (g/m²) et la largeur d’un tissu', en: 'Understanding fabric weight (g/m²) and width', es: 'Entender el gramaje (g/m²) y el ancho de una tela' },
    desc: { fr: 'Ce que disent les grammes par mètre carré et pourquoi la largeur change le métrage.', en: 'What grams per square metre tell you, and why width changes how much you need.', es: 'Qué indican los gramos por metro cuadrado y por qué el ancho cambia los metros.' },
    body: {
      fr: `<h2>Que signifie le grammage ?</h2><p>Le grammage indique le poids d’un mètre carré de tissu. Repères courants : moins de 100 g/m² pour les voiles et batistes, 100 à 180 g/m² pour les robes et chemises, 180 à 280 g/m² pour les pantalons et vestes légères, plus de 280 g/m² pour les manteaux.</p>
<h2>Pourquoi la largeur compte-t-elle ?</h2><p>Un tissu de 140 cm de large permet souvent de placer deux pièces côte à côte ; en 110 cm, il faut parfois 25 à 35 % de métrage en plus.</p>
<h2>Le grammage dit-il tout ?</h2><p>Non : à grammage égal, une viscose tombe beaucoup plus qu’un coton. Regardez aussi le tombé et l’opacité indiqués sur chaque fiche.</p>`,
      en: `<h2>What does fabric weight mean?</h2><p>Weight tells you how much one square metre of fabric weighs. Common guides: under 100 g/m² for voiles and lawns, 100 to 180 g/m² for dresses and shirts, 180 to 280 g/m² for trousers and light jackets, over 280 g/m² for coats.</p>
<h2>Why does width matter?</h2><p>A 140 cm wide fabric often lets you place two pattern pieces side by side; in 110 cm you may need 25 to 35 % more length.</p>
<h2>Does weight tell you everything?</h2><p>No: at the same weight, a viscose drapes far more than a cotton. Also check the drape and opacity shown on each fabric page.</p>`,
      es: `<h2>¿Qué significa el gramaje?</h2><p>El gramaje indica cuánto pesa un metro cuadrado de tela. Referencias habituales: menos de 100 g/m² para gasas y batistas, de 100 a 180 g/m² para vestidos y camisas, de 180 a 280 g/m² para pantalones y chaquetas ligeras, más de 280 g/m² para abrigos.</p>
<h2>¿Por qué importa el ancho?</h2><p>Una tela de 140 cm permite a menudo colocar dos piezas una al lado de otra; en 110 cm puede hacer falta entre un 25 y un 35 % más de largo.</p>
<h2>¿El gramaje lo dice todo?</h2><p>No: con el mismo gramaje, una viscosa cae mucho más que un algodón. Mira también la caída y la opacidad de cada ficha.</p>`,
    },
  },
];
