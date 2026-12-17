# Validation du socle et du prototype

Date : 20 novembre 2026.

## Complément du 23 novembre 2026 — conventions CQ

Le catalogue passe de 38 à 54 contrôles. Les ajouts couvrent les styles en ligne sans exceptions nowrap/Creator+, quatre cas de br, les listes ol/ol sans listes mixtes, les apostrophes françaises, les alt longs ou libellés décoratifs, les H1 multiples, le petit texte calculé, les cibles plein écran, les enveloppes Creator+, noopener et les espaces avant dollar/demi-cadratin. Les apostrophes et alt restent sans correction; les deux nouveaux séparateurs utilisent la correction individuelle et l’annulation existantes.

TypeScript strict, 499 tests unitaires dans 19 fichiers et les compilations MV3 Chrome, Firefox et Edge réussissent. Dans cet environnement Windows, les processus enfants du pool par défaut de Vitest sont refusés (`spawn EPERM`); `npm test -- --pool=threads --maxWorkers=1` exécute la suite avec succès, sans modifier sa configuration.

Les 56 parcours Chromium ont été exécutés sur l’extension compilée avec le binaire déjà installé `chromium-1255`, indiqué par `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. Le passage complet donne 54 réussites et deux échecs de préparation des anciens tests de filtres : l’isolation ajoutée aux nouvelles règles rendait les familles partiellement sélectionnées avant un `uncheck`. Cette préparation a été retirée. Les cinq reprises ciblées réussissent : les deux parcours concernés, les préférences par onglet et les deux nouveaux parcours CQ. Aucun échec ne reste non résolu. Les mesures sur 100 et 5 000 blocs passent; elles ne constituent pas un budget garanti.

Les nouveaux parcours vérifient les seize règles supplémentaires dans la page et une iframe d’autre origine, les trois variantes plein écran, les mutations, les compteurs avant filtrage et les corrections/annulations inter-cadres en mode manuel. Les séparateurs sont comparés par `textContent` exact pour distinguer U+00A0 d’une espace ordinaire. La capture du panneau CQ et de la localisation Creator+ a été inspectée. L’exécution réelle des extensions installées dans Firefox et Edge reste à compléter.

Rapports : `test-results/cq-full-initial.json` et `test-results/cq-targeted.json`. Les pages de référence supplémentaires sont dans `tests/fixtures/cq.html`.

## Complément du 21 novembre 2026 — portail Wikipédia riche en liens

Le profil de `https://fr.wikipedia.org/wiki/Portail:Langues` (2 301 éléments, 617 liens dans la page chargée) révèle un autre coût : `TARGET_SIZE` recalculait la visibilité de chaque voisin, même éloigné, pour chaque petite cible, puis lors de chaque revalidation. Le contrôle élimine maintenant les voisins éloignés par leur géométrie avant de vérifier leur visibilité. Les rectangles sont partagés dans une tranche de calcul, renouvelés après chaque pause et relus lors des revalidations après le scan. Les règles et les seuils restent identiques.

Mesures ponctuelles Chromium à 1 280 × 800 px sur ce portail : moteur profilé 4 781 → 924 ms; extension compilée, depuis le déclenchement de l’analyse jusqu’à la publication de l’état « Suivi en direct actif », 9 510 → 595 ms. Les deux paquets produisent 96 signalements : 27 de taille des cibles et les mêmes comptes pour les sept autres règles présentes. Ces mesures locales ne garantissent pas la même durée sur chaque machine. L’activation utilise le point d’entrée de l’extension; les commandes du panneau sont déclenchées par leur événement click pour contourner le blocage du contrôle de stabilité Playwright décrit ci-dessous.

Les 439 tests unitaires dans 18 fichiers, TypeScript strict et les compilations MV3 Chrome, Firefox et Edge réussissent. Les régressions ajoutées couvrent une page de 80 petites cibles éloignées (lectures de styles proportionnelles au nombre de cibles), les voisins masqués ou déplacés et le renouvellement des rectangles après pause et libération.

## Complément du 21 novembre 2026 — accélération de l’analyse

Les lectures de styles et les exclusions héritées sont partagées pendant chaque tranche de calcul, puis renouvelées après une pause. Les prédicats conservés dans les diagnostics relisent la page après la fin du scan. La collecte et les contrôles sans règle activée ne sont plus parcourus inutilement. `scheduler.yield()` remplace les timers imbriqués lorsque le navigateur le propose, avec repli sur timer dans les autres navigateurs; le découpage de 8 ms et l’annulation sont conservés.

Mesure ponctuelle du moteur seul dans le même Chromium, sur `performance.html?size=large` (5 000 blocs), avant/après : analyse initiale 8 277 → 3 939 ms; réanalyse après modification d’un paragraphe 15 107 → 3 943 ms. Les 3 500 diagnostics initiaux et les 3 501 diagnostics après modification ont les mêmes règles, extraits et ordre dans les deux versions. Ces durées excluent le panneau et ne sont pas directement comparables aux mesures complètes historiques ci-dessous.

TypeScript strict, 436 tests unitaires dans 18 fichiers et les compilations MV3 Chrome, Firefox et Edge réussissent. Les nouveaux cas vérifient les exclusions héritées, les détails fermés, les zones éditables, le renouvellement et la libération du cache, le nombre de lectures des ancêtres communs, le repli sans scheduler et la revalidation de la visibilité. Les deux parcours de performance de l’extension complète échouent dans le Chromium disponible, avant l’analyse, en attendant la stabilité du bouton d’ouverture du panneau; cet échec a aussi été reproduit avant les modifications. Le temps complet avec interface reste donc à remesurer.

## Complément du 21 novembre 2026 — clavier, contraste et contrôles de livraison

Le catalogue comprend désormais 40 règles. Les neuf ajouts couvrent les sept compléments demandés : tabindex positifs et contrôles ARIA hors tabulation, éléments tabulables sous aria-hidden, contraste simple ou complexe, petites cibles rapprochées, iframes sans nom, tableaux sans en-têtes/associations déclarées invalides et restrictions de zoom. Les cas contextuels sont annoncés comme à vérifier. Le contraste simple affiche son ratio; les fonds complexes n’en reçoivent pas. Les calculs de taille des cibles tiennent compte de l’espacement et signalent les autres exceptions à vérifier.

L’outil « Afficher l’ordre de tabulation » numérote les éléments par document sans déplacer le focus ni soumettre les formulaires. Il tient compte des tabindex positifs, groupes radio, détails fermés, zones inert, contrôles désactivés et fieldsets avec leur première légende. Les cadres ont leur propre séquence « Cadre · n ». Les scripts, le Shadow DOM et les préférences du navigateur restent des limites explicites. L’outil conserve son choix, fonctionne avant analyse et se nettoie à l’arrêt, indépendamment des alt et H1 à H6.

TypeScript strict, 420 tests unitaires dans 17 fichiers et les compilations MV3 Chrome, Firefox et Edge réussissent. Les nouveaux cas couvrent les situations correctes et incorrectes, les limites des seuils de contraste/espacement, la revalidation, la confidentialité des champs, la collecte des éléments tabulables, les préférences par onglet et entre sessions, le rendu sans déplacement de focus et le nettoyage.

Les 41 parcours Chromium ont été vérifiés : 40 réussissent au passage complet initial. La page de 5 000 blocs produit bien les 3 500 résultats attendus mais dépasse le délai générique de 10 secondes. Le contraste utilise désormais un cache de styles limité au scan, avec relecture fraîche lors de la revalidation. Le test de la grande page attend jusqu’à 25 secondes par phase sans changer les comptes attendus; ce délai fonctionnel n’est pas un budget de performance. Les quatre reprises sur les paquets finaux (nouveaux diagnostics, tabulation et deux tailles de page) réussissent. Les rapports sont `test-results/accessibility-initial.json` et `test-results/accessibility-regressions.json`.

Mesures ponctuelles sur les paquets finaux : 100 blocs, analyse initiale 287 ms et actualisation 369 ms, sans tâche de 50 ms; 5 000 blocs, analyse initiale 11 661 ms et actualisation 18 729 ms, tâche la plus longue 964 ms. Ces mesures incluent l’interface et le banc de test; les très grandes pages restent lentes et les budgets de réactivité ne sont pas validés. Les deux nouveaux parcours vérifient les 20 signalements de référence dans les deux origines, les filtres, les changements de styles/attributs et l’ordre de Tab réel, puis rechargement, arrêt et réactivation sans analyse. Les captures du panneau et des badges ont été inspectées.

## Complément du 21 novembre 2026 — retrait du plan des titres

La section « Plan des titres », sa collecte, son transport entre cadres et sa navigation ont été supprimés. Les contrôles de structure des titres et l’option d’affichage des badges H1 à H6 restent disponibles. Les aides, la description de l’extension et la documentation ont été adaptées.

TypeScript strict, les 381 tests unitaires dans 15 fichiers et les compilations MV3 Chrome, Firefox et Edge réussissent. Les tests existants du panneau vérifient l’absence de la section. Les sections antérieures décrivent les jalons historiques, où le plan était encore présent.

Les cinq parcours Chromium ciblant les contrôles front-end, les badges H1 à H6, leur reprise dans les cadres et la navigation des résultats réussissent. Le rapport est conservé dans `test-results/no-heading-map-regressions.json`.

## Complément du 21 novembre 2026 — niveaux de titres sur la page

L’option « Afficher les niveaux des titres (H1–H6) » complète les outils d’affichage, avec son aide « i ». Les badges violets et contours montrent les niveaux HTML sans modifier le texte, les noms accessibles ou les liens. Ils suivent les changements de balise, la visibilité, les ajouts/retraits, le défilement et le redimensionnement. L’outil fonctionne avant analyse dans la page et les iframes accessibles, conserve son choix et coexiste avec l’affichage des alt. Fermer le panneau conserve les repères; décocher ou arrêter les retire. Les titres ARIA sans balise h1 à h6 ne sont pas inclus.

TypeScript strict et 381 tests unitaires dans 15 fichiers réussissent. Les nouveaux cas couvrent les six niveaux, l’absence de modification du site, les mutations, le rognage, l’indépendance des filtres et du mode manuel, le nettoyage et la réactivation. Les tests de préférences vérifient la conservation par onglet et entre sessions sans activation des autres onglets.

Les compilations MV3 Chrome, Firefox et Edge et les 39 parcours Chromium réussissent. Les deux nouveaux parcours vérifient les badges H1 à H6, les mutations de niveau, les titres masqués, le lien sous un titre, le défilement interne, les iframes d’autre origine, la reprise après rechargement, la coexistence des deux outils, l’arrêt et la réactivation sans analyse. La capture des six niveaux et du panneau a été inspectée.

Après l’ajustement du placement des badges dans les marges disponibles, les quatre tests unitaires de l’outil et ses deux parcours Chromium ont été rejoués avec succès. Le rapport complet est conservé dans `test-results/results.json` et la reprise ciblée sur les paquets finaux dans `test-results/heading-levels-regressions.json`.

## Complément du 21 novembre 2026 — aide des options

Les 41 cases du panneau disposent chacune d’un bouton « i » et d’une explication propre à la famille, à la règle ou à l’option. Le bouton est indépendant du libellé de la case, annonce son état ouvert/fermé et conserve l’explication pendant les mises à jour. Entrée et Espace ouvrent ou ferment l’aide; Échap la ferme et rend le focus au bouton sans fermer le panneau.

TypeScript strict, les 376 tests unitaires et les compilations Chrome, Firefox et Edge réussissent. Les cinq parcours Chromium ciblant les familles front-end, les règles, les filtres, le rescan manuel et la hauteur du panneau passent. Une vérification navigateur complémentaire confirme les 41 associations entre cases et explications, l’absence de modification de sélection lors de l’ouverture, le clavier et la conservation de l’aide après analyse. Les captures à 1280 px et 390 px ont été inspectées; le panneau ne déborde pas horizontalement.

## Complément du 21 novembre 2026 — contrôles permanents et retrait de l’export

Les 31 contrôles sont exécutés dès chaque analyse dans la page et les iframes accessibles. La case « Contrôles front-end », sa préférence, ses messages de configuration et l’état de périmètre ont été retirés. Une ancienne préférence désactivée ne limite plus l’analyse. Les filtres agissent uniquement sur l’affichage. La commande « Exporter le rapport HTML » et son générateur ont été supprimés.

TypeScript strict, 376 tests unitaires dans 14 fichiers et les compilations MV3 Chrome, Firefox et Edge réussissent. Les tests vérifient les 31 règles disponibles immédiatement, l’absence des deux commandes supprimées et l’abandon de l’ancienne préférence. Les protections des valeurs de formulaire dans les extraits et le plan des titres restent testées.

Les 37 parcours Chromium ont été vérifiés : 35 réussissent lors du passage complet; les deux autres réussissent après adaptation de leurs attentes (libellé « signalements » et présence d’un h1 dans la page de test de visibilité). Le passage complet initial est conservé dans `test-results/permanent-controls-initial.json`, et les deux reprises réussies dans `test-results/permanent-controls-regressions.json`. Les parcours couvrent notamment les 42 diagnostics de la page front-end et de son iframe, la reprise malgré une ancienne préférence désactivée, les filtres, les corrections et les chargements d’images. La capture du panneau a été inspectée. Aucune référence à la case, à sa préférence ou au générateur d’export ne subsiste dans les sources de production ou les trois paquets compilés.

## Complément précédent du 21 novembre 2026 — contrôles front-end et rapport (historique)

Cette section conserve la validation du jalon précédent. Son option de périmètre et son export HTML ont depuis été retirés, comme décrit ci-dessus.

Le catalogue comprend 31 contrôles : huit de base et 23 supplémentaires via « Contrôles front-end ». Les nouveaux diagnostics couvrent liens/boutons, identifiants/références, titres, formulaires, responsive, images, contenu provisoire et publication. Ils distinguent erreurs détectables et points à examiner. Les noms accessibles utilisent la bibliothèque locale `dom-accessibility-api` 0.7.1, y compris les noms ARIA, images et contenus CSS générés. Aucun mode CQ guidé, parcours manuel, requête de vérification de lien externe ni soumission de formulaire n’est ajouté.

TypeScript strict, 377 tests unitaires dans 14 fichiers et les compilations MV3 Chrome, Firefox et Edge réussissent. Les 38 parcours Chromium réussissent avec Chrome for Testing 158.0.8127.18 / Playwright 1.65.0. Les quatre nouveaux parcours couvrent les 42 signalements de la page front-end et de son iframe d’autre origine, les filtres et compteurs, les niveaux, le plan de dix titres et sa navigation, les informations globales gardées dans le panneau, la reprise du périmètre, le redimensionnement, un échec d’image après une première analyse et le rapport HTML avant filtrage. Les tests vérifient qu’une valeur de formulaire témoin ne figure pas dans le rapport, y compris lorsqu’un champ est imbriqué dans un titre ou référencé par son nom, et que le HTML présent dans un extrait reste du texte échappé. Le fichier téléchargé a été ouvert et son rendu inspecté, ainsi que le panneau.

Les critères unitaires couvrent aussi les cas corrects et limites : ancres encodées/nommées, noms accessibles valides, champs cachés, références, multiples h1, contextes de préproduction, domaine de production `.dev`, images encore en chargement, conteneur rogné, revalidation et annulation. Les seuils d’images et les heuristiques restent des points à vérifier, sans affirmation de conformité complète. Les essais réels dans les trois navigateurs et les budgets de performance restent distincts.

Le panneau et l’export ont été rejoués avec succès sur les paquets finaux après le renforcement de l’exclusion des champs dans les titres. Le rapport complet de 38 parcours est conservé dans `test-results/results.json`; le dernier passage ciblé se trouve dans `test-results/frontend-regressions.json`.

## Complément du 21 novembre 2026 — listes et corrections

Le contrôle `STRUCT_CONSECUTIVE_UL` porte le catalogue à huit contrôles. Les paires ont un filtre, un compteur, deux repères et une navigation vers chaque liste. Les six règles typographiques proposent une correction individuelle U+00A0 et une annulation conditionnelle; les balises et les nœuds sont conservés, et les corrections ne sont pas persistées hors du document chargé.

TypeScript strict et 342 tests unitaires dans 13 fichiers réussissent. Les 34 parcours Chromium réussissent, avec le navigateur Playwright 1.65.0 correspondant (158.0.8127.18, révision 1254). Les compilations MV3 Chrome, Firefox et Edge réussissent. Les nouveaux cas couvrent les listes interrompues, les cibles multiples et leurs filtres, les six règles corrigibles, les séparateurs entre balises, UTF-16, la revalidation, les corrections successives, la réanalyse en mode manuel, l’annulation refusée après changement du site et la protection contre les commandes de cadre périmées ou arrêtées. Les parcours vérifient correction et annulation dans une iframe d’autre origine et le refus d’annuler après sa navigation. Les captures des listes et du panneau ont été inspectées visuellement.

Les trois nouveaux parcours et le manifeste ont été rejoués avec succès sur les paquets finaux; ce passage ciblé figure dans `test-results/lists-corrections-regressions.json`. Les installations et parcours réels dans les trois navigateurs restent à compléter. Les sections ci-dessous conservent les résultats des jalons précédents; leurs nombres et mesures sont historiques. Le rapport généré du dernier passage complet se trouve dans `test-results/results.json`.

## Complément précédent du 21 novembre 2026 — affichage des alt

L’outil d’affichage des textes alternatifs est intégré au panneau, à la session, aux préférences et au protocole des iframes. Il distingue les attributs absents (rouge fort), vides (information bleue), contenant de 1 à 3 mots (orange moyen) et les textes plus longs (étiquette sobre). Les espaces seuls sont présentés comme vides. Ces états d’affichage n’ajoutent pas de contrôles ni de résultats.

TypeScript strict, 313 tests unitaires dans 10 fichiers et les compilations MV3 Chrome, Firefox et Edge réussissent. La suite complète de 31 parcours passe avec le Chromium correspondant à Playwright 1.65.0 (Chrome for Testing 158.0.8127.18, révision 1254). Les nouveaux parcours vérifient les quatre repères, le texte sur l’image, les changements de `alt` et de visibilité, les liens préservés, le rognage dans un conteneur défilant, l’indépendance des filtres et du mode manuel, les iframes d’autre origine, la reprise et l’arrêt. La capture de `image-alts.html` a été inspectée visuellement.

Les deux parcours alt ont aussi été rejoués avec succès après l’ajout de la réactivation de l’outil après arrêt et rechargement, sans démarrer les contrôles. Ils font désormais partie de la suite complète décrite plus haut.

Les essais d’installation et d’utilisation réels dans les trois navigateurs restent distincts. Les sections suivantes conservent le bilan historique du prototype; leurs nombres de tests et leurs mesures sur trois règles ne décrivent pas la version actuelle.

Le socle satisfait le critère de sortie de l’étape 1 de l’architecture. Le prototype de l’étape 2 est validé par les parcours automatisés dans Chromium. Son critère de sortie complet reste ouvert : essais d’extension installée dans Firefox, Chrome et Edge, pages réelles, versions minimales et budgets définitifs.

## Vérifications exécutées

| Vérification | Résultat |
| --- | --- |
| TypeScript strict, `npm run typecheck` | Réussi. |
| Vitest, `npm test` | 282 tests réussis dans 8 fichiers. |
| Playwright, `npm run test:e2e` | 24 parcours réussis. |
| Navigateur des parcours | Chrome for Testing / Chromium 158.0.8127.18, Playwright 1.65.0, révision 1254, sous Linux. |
| Compilations | Manifest V3 généré pour Chrome, Firefox et Edge; Firefox utilise un script d’arrière-plan, Chromium un service worker. |

Les cas de référence vérifient 37 résultats exacts sur 69 cas pour les sept détecteurs, y compris les positions UTF-16 et les plages DOM. Le prototype installé par les tests active seulement `IMG_ALT_ABSENT`, `FR_NBSP_PERCENT` et `FR_NBSP_A_GRAVE`.

Les parcours couvrent l’activation répétée, l’erreur accessible sans injection sur une page protégée, l’analyse vide suivie d’un ajout, les changements de texte, d’attribut `alt` et de langue héritée, le texte réparti entre balises, les marques du site préservées, la fermeture du panneau, l’arrêt et le redémarrage, le défilement interne, les contours après redimensionnement, une cible sous le panneau, l’accentuation et une image sans dimensions. Ils vérifient aussi la reprise après rechargement, la navigation avant la première analyse, le changement d’origine (127.0.0.1 vers localhost), l’isolation des autres onglets, le retour et l’avance dans l’historique et la désactivation de la reprise après un arrêt.

Les tests unitaires de session couvrent aussi les calculs différés après arrêt ou destruction, le redémarrage avant la fin d’un calcul précédent, le focus conservé et la publication de résultats stables pendant des ajouts continus de paragraphes frères. Les tests d’arrière-plan vérifient la conservation de l’état après réinitialisation du worker, les commandes rapprochées, le nettoyage à la fermeture de l’onglet, les navigations pendant l’injection et le clic pendant un contrôle automatique.

Un diagnostic dans Firefox 159.0 (binaire Playwright 1.65.0, révision 1572) a confirmé que le bouton revient après rechargement avec une installation temporaire neuve disposant des autorisations d’hôte. Le passage d’un manifeste sans `host_permissions` au manifeste actuel par rechargement conserve en revanche une liste d’origines autorisées vide : `activeTab` ne suffit alors plus après navigation. Le clic d’activation et « Réessayer » demandent désormais l’accès HTTP/HTTPS. Les tests unitaires vérifient que la demande part directement du clic, avant toute attente, et que le refus ou l’échec préserve l’activation ponctuelle.

Les filtres de famille couvrent les quatre combinaisons dans la liste et les marques, les modifications pendant un calcul différé, les mutations pendant le masquage, le focus des cases, la distinction entre résultat vide et résultats masqués et la conservation par onglet après navigation, retour dans l’historique, rechargement, arrêt et réactivation. Le diagnostic Firefox a aussi vérifié le passage de trois signalements aux alt seuls puis à aucun, et la conservation des deux cases décochées après rechargement; le panneau a été contrôlé visuellement dans ce navigateur.

Le mode manuel est testé après mutations, pendant un rescan programmé, pendant un calcul différé et lors d’un redémarrage manuel avant la fin du précédent calcul. Les parcours Chromium vérifient le bouton unique d’ouverture/fermeture, la suppression du texte explicatif sur les espaces, l’absence de rescan en mode manuel, la réanalyse sur demande, le retour au suivi automatique et la conservation du choix après navigation et rechargement.

Quatre parcours Chromium couvrent les iframes de même origine, d’autre origine, `srcdoc` et imbriquées, avec neuf résultats dans un panneau unique. Ils vérifient le ciblage dans le cadre d’autre origine, les filtres et marques, les mutations, ajouts, retraits, navigations, l’exclusion des cadres masqués et de leurs descendants, la couverture partielle d’un cadre non HTML et le mode manuel. Un diagnostic avec Firefox 159.0 a également retrouvé les neuf résultats, fait défiler jusqu’au pourcentage du cadre d’autre origine et vérifié le passage aux quatre alt seuls puis à aucun signalement, avant l’arrêt. Les tests unitaires couvrent l’identité réelle des émetteurs, l’injection dédupliquée, le rejet des anciens documents et réponses, la visibilité héritée, la sérialisation sans cible DOM et l’agrégation sans doublons.

## Mesures ponctuelles

Mesures de référence du 19 novembre 2026 : du clic « Analyser » au bilan à jour, puis d’une modification au bilan actualisé. Les durées incluent l’interface et l’attente du banc Playwright; elles ne représentent pas seulement le coût des détecteurs.

| Page | Résultats du prototype | Analyse initiale | Actualisation | Plus longue tâche observée |
| --- | ---: | ---: | ---: | ---: |
| 100 blocs | 30 | 131 ms | 264 ms | Aucune tâche de 50 ms ou plus. |
| 5 000 blocs | 1 500 | 3 044 ms | 2 991 ms | 616 ms. |

Ces mesures proviennent d’une exécution sur cet environnement, sans constituer des budgets validés ni une garantie sur les autres machines. La grande page montre un besoin de découper la collecte et de réduire le travail des actualisations. Les réglages de regroupement de 80 ms et d’attente maximale de 400 ms sont des paramètres de départ; ils ne garantissent pas une publication dans ce délai si un calcul est déjà en cours.

Les pièces détaillées du dernier passage sont dans `test-results/results.json` (rapport généré, non versionné), avec le navigateur et les mesures en pièces jointes. Les cas et les commandes restent reproductibles depuis [tests/fixtures/README.md](tests/fixtures/README.md).

## Limites de cette validation

L’automatisation utilise une copie du paquet livré sans modifier son manifeste. Elle appelle le parcours de l’arrière-plan depuis une page de l’extension. Elle ne vérifie donc pas le clic réel sur l’icône ni l’acceptation des nouvelles autorisations d’hôte. Le manifeste livré autorise HTTP, HTTPS et les fichiers locaux pour reprendre après navigation; l’injection reste limitée aux onglets activés.

Les installations et parcours réels dans Firefox, Chrome et Edge, les fichiers locaux, le mode privé, le zoom élevé et les restaurations depuis le cache de navigation propres à chaque navigateur restent à valider. Les changements de visibilité dus à CSS sans mutation ni redimensionnement ne sont pas garantis. Les versions minimales et les faux signalements sur des pages réelles restent ouverts.

Les hypothèses typographiques et linguistiques sont détaillées dans le [README](README.md#hypothèses-du-prototype); réussir leurs tests ne les transforme pas en décisions fonctionnelles confirmées. Le panneau complet, les filtres par règle, les compteurs et les préférences durables constituent l’étape 3.
