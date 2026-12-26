// French for the demonstration back office only (admin-sandbox.ts and the pages it opens: the browser's sample
// business, its finance pages and its demo-data tools). The production build never ships this file: the live back
// office shows real records only, and admin-fr.ts holds no demonstration wording.
import { FR } from './admin-fr.ts';

export const DEMO_FR: Record<string, string> = {
  "DEMO DATA · synthetic business · nothing is real": "DONNÉES DE DÉMO · entreprise fictive · rien n’est réel",
  "demo": "démo",
  "Simulated": "Simulé",
  "sent_demo": "envoyé (démo)",
  "seed": "démo",
  "Saved in this browser only (demonstration back office): the shop shows it in this browser, as a sample fabric.": "Enregistré dans ce navigateur seulement (back-office de démonstration) : la boutique l’affiche dans ce navigateur, comme tissu d’exemple.",
  "Saved in this browser only (demonstration back office), and not on the shop: the sample fabrics are switched off.": "Enregistré dans ce navigateur seulement (back-office de démonstration), et absent de la boutique : les tissus d’exemple sont désactivés.",
  "Upload a real photo (kept only in this browser for the demo; production stores it on the server)": "Ajoutez une vraie photo (gardée seulement dans ce navigateur pour la démo ; en production, elle est stockée sur le serveur)",
  "demo order: no payment taken": "commande de démo : aucun paiement encaissé",
  "Demo history (synthetic)": "Historique de démo (fictif)",
  "This browser (demo)": "Ce navigateur (démo)",
  "demo data": "données de démo",
  "The demonstration data was removed.": "Les données de démonstration ont été supprimées.",
  "Real records only · the demonstration data was removed": "Vrais enregistrements uniquement · les données de démonstration ont été supprimées",
  "In the demo the shop pages are pre-built, so changes here are saved and logged but appear on the public pages at the next publish. In production they apply immediately.": "Dans la démo, les pages de la boutique sont préparées à l’avance : les changements faits ici sont enregistrés et consignés, mais apparaissent sur les pages publiques à la prochaine publication. En production, ils s’appliquent tout de suite.",
  "Synthetic history from 1 June 2026, plus any order you place in the demo shop.": "Historique fictif depuis le 1er juin 2026, plus toute commande passée dans la boutique de démo.",
  "Buying or creating an account is not consent. Withdrawn people are never e-mailed. The existing-customer exception only covers similar products, with an easy opt-out in every e-mail (CNIL / PECR); confirm the wording with a lawyer.": "Acheter ou créer un compte n’est pas un consentement. Les personnes désinscrites ne reçoivent jamais d’e-mail. L’exception « client existant » ne couvre que des produits similaires, avec une désinscription facile dans chaque e-mail (CNIL / PECR) ; faites valider la formulation par un juriste.",
  "What a production Pixel and Conversions API would send, with one shared event_id for deduplication. Nothing is sent from the demo; without advertising consent nothing is even built.": "Ce qu’un Pixel et une API Conversions de production enverraient, avec un event_id commun pour la déduplication. Rien n’est envoyé depuis la démo ; sans consentement publicitaire, rien n’est même préparé.",
  "SYNTHETIC DEMO DATA (consistent with the demo orders). Real numbers start only after launch, and only for visitors who accept audience measurement.": "DONNÉES DE DÉMO FICTIVES (cohérentes avec les commandes de démo). Les vrais chiffres commencent seulement après le lancement, et uniquement pour les visiteurs qui acceptent la mesure d’audience.",
  "Sign-in and roles run in the browser for the demo. Production: server sessions (HttpOnly, SameSite), hashed passwords or passkeys, rate limiting, role checks on every API call.": "La connexion et les rôles tournent dans le navigateur pour la démo. En production : sessions serveur (HttpOnly, SameSite), mots de passe hachés ou clés d’accès, limitation des tentatives, contrôle du rôle à chaque appel d’API.",
};
Object.assign(FR, DEMO_FR);
