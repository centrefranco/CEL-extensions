# Vision — Extension de vérification des pages Web

Date : 19 novembre 2026  
Statut : sept contrôles initiaux et contrôle des listes consécutives intégrés, avec filtres, compteurs, préférences, affichage des alt et corrections typographiques individuelles. Validation inter-navigateurs et budgets de performance à compléter. Voir le [README](README.md).

Navigateurs visés : Firefox, Google Chrome et Microsoft Edge.

Ce document fait autorité pour les objectifs, les usages et le périmètre du produit. [ARCHITECTURE_EXTENSION.md](ARCHITECTURE_EXTENSION.md) fait autorité pour les choix techniques et l’ordre de réalisation. [PLAN_EXTENSION.md](PLAN_EXTENSION.md) fait autorité pour les cas de détection et les critères d’acceptation. Ses résumés du produit et de la technique doivent rester alignés sur ces deux documents; il ne s’agit plus d’une archive du plan initial.

**Confirmé** désigne une décision validée. **Prévu ultérieurement** désigne une fonctionnalité destinée à une étape après la première version. **Envisagé** désigne une possibilité pour laquelle l’architecture sera préparée. **Proposé** et **à définir** signalent les décisions encore ouvertes.

## 1. Objectif

Aider une personne à vérifier la page Web qu’elle consulte, à comprendre les problèmes repérés et à retrouver précisément chaque passage ou élément concerné.

La première version cible les images sans attribut alternatif et certaines espaces insécables dans le texte français. Le profil typographique vise un usage au Québec et en Ontario.

Le produit doit pouvoir accueillir progressivement de nouveaux contrôles, des aides visuelles et, éventuellement, des corrections dans la page.

## 2. Principes confirmés

- Activation à la demande depuis la barre du navigateur.
- Analyse de la page consultée et navigation visuelle vers les résultats.
- Fonctionnement local : aucun envoi du contenu à un serveur, aucun compte ni service d’IA.
- Interface et marques qui préservent les interactions avec la page.
- Après un premier lancement à la demande, actualisation automatique des contrôles, des résultats et des marques lorsque le contenu de la page change, dès la première version.
- Filtres d’affichage par règle utilisables immédiatement, avec liste, compteurs et marques synchronisés.
- Ajout progressif de fonctionnalités à partir d’une base commune.
- Distinction entre conventions typographiques et règles personnalisées du projet.
- Options conservées entre les sessions, sans historique automatique des textes ou des sites analysés.

Dans les documents du projet, un **contrôle** est une vérification offerte à l’utilisateur. Un **test** est une vérification automatisée du bon fonctionnement de l’extension.

Un **filtre** montre ou masque les résultats d’un contrôle sans arrêter sa détection. **En direct** signifie que l’extension suit les changements du contenu couvert tant que l’analyse est active, sans nouveau clic sur « Réanalyser ».

## 3. Trois familles de fonctionnalités

| Famille | Rôle | Exemple | Étape |
| --- | --- | --- | --- |
| Contrôles | Détecter une situation et produire un résultat localisable, puis enrichir les vérifications. | Attribut alt absent; espace insécable manquante; ultérieurement, deux listes ul consécutives. | Sept contrôles en première version, ajouts ultérieurs. |
| Outils d’affichage | Montrer une information directement dans la page, avec activation et désactivation. | Afficher le texte alternatif sur les images et le niveau H1 à H6 sur les titres. | Affichage des alt et des niveaux de titres intégré. |
| Corrections | Modifier un passage après une action explicite de l’utilisateur. | Insérer les espaces insécables attendues. | Envisagé après les contrôles et les services partagés. |

Les contrôles, les outils et les corrections utilisent le même panneau et les mêmes capacités de localisation des éléments. Les compléments front-end et les conventions CQ portent le catalogue à 54 règles. Les ajouts CQ couvrent styles en ligne sans les anciennes exceptions, sauts de ligne, listes `ol → ol`, apostrophes françaises, alt longs ou libellés « Décoratif », H1 multiples, petit texte, cibles plein écran, enveloppes Creator+, noopener et espaces avant `$` / `–`. Les listes mixtes ne sont pas signalées; apostrophes et alt ne sont pas corrigés automatiquement. Huit règles d’espaces insécables disposent d’une correction individuelle avec annulation. L’ordre de tabulation peut être affiché par document avec des badges numérotés, indépendamment des alt et des niveaux H1 à H6.

## 4. Parcours de la première version

1. L’utilisateur active l’extension depuis la barre d’outils du navigateur.
2. Un bouton flottant apparaît en haut à droite de la page, sans doublon lors des activations suivantes.
3. Un clic ouvre le panneau à droite, par-dessus la page, sans déplacer ni réduire son contenu. Un autre clic le referme.
4. L’utilisateur lance « Analyser ». Cette première analyse démarre aussi le suivi en direct.
5. Les résultats sont regroupés par document dans le panneau principal et respectent l’ordre interne de chaque document, avec les marques des règles affichées actives sans sélection préalable. Les résultats d’iframes précisent leur cadre. Au premier usage, toutes les règles sont affichées; les filtres conservés sont appliqués aux usages suivants.
6. Un clic sur un résultat fait défiler jusqu’à la cible, y compris dans un conteneur défilant.
7. La cible est accentuée pendant 2 à 3 secondes après son arrivée à l’écran, puis retrouve sa marque habituelle. Une nouvelle sélection interrompt l’accentuation précédente.
8. Si le site ajoute, modifie ou retire du contenu, les résultats, les compteurs et les marques se mettent à jour automatiquement. Cela fonctionne aussi après une analyse qui ne trouvait aucun problème.
9. Les filtres par règle montrent ou masquent immédiatement les résultats et les marques correspondants. Ils restent appliqués aux nouvelles détections.
10. « Réanalyser » permet de forcer une analyse complète, sans doublons. Fermer le panneau conserve le suivi et les marques. « Arrêter et effacer » arrête le suivi et retire les résultats et les marques; le bouton flottant permet de relancer l’analyse.

Une page incompatible ou protégée doit produire une explication accessible depuis l’icône de l’extension dans le navigateur, même lorsque rien ne peut être injecté dans la page. Une analyse partielle doit annoncer sa limite. Une cible modifiée ou supprimée doit être invalidée immédiatement, puis les contrôles concernés sont recalculés automatiquement.

Les filtres par règle, les compteurs, les états « Analyse en cours… » et « Actualisation en cours… », la prévention des doubles lancements, les bilans explicites et la commande d’arrêt sont obligatoires. Chaque résultat textuel comprend un court extrait permettant de distinguer des messages identiques. La durée exacte de l’accentuation, dans l’intervalle confirmé de 2 à 3 secondes, reste à choisir.

## 5. Les sept contrôles de départ

| Identifiant de référence | Ce qui est vérifié | Message |
| --- | --- | --- |
| IMG_ALT_ABSENT | Présence de l’attribut alt sur les images. | Attribut alt absent |
| FR_NBSP_COLON | Espace insécable avant un deux-points de ponctuation. | Espace insécable avant : |
| FR_NBSP_QUOTE_OPEN | Espace insécable après «. | Espace insécable après « |
| FR_NBSP_QUOTE_CLOSE | Espace insécable avant ». | Espace insécable avant » |
| FR_NBSP_PERCENT | Espace insécable entre un nombre et %. | Espace insécable avant % |
| FR_NBSP_A_GRAVE | Espace insécable après le mot isolé à lorsqu’un mot suit. | Espace insécable après à |
| FR_NBSP_Y | Espace insécable après le mot isolé y lorsqu’un mot suit. | Espace insécable après y |

Les sept contrôles sont confirmés. Les identifiants et les libellés ci-dessus reprennent les propositions du plan.

### 5.1. Images

Le contrôle vérifie la présence de l’attribut alt. Un attribut vide est accepté. Un titre ou un nom accessible fourni autrement ne remplace pas cet attribut pour ce contrôle.

La qualité du texte alternatif et le caractère décoratif de l’image ne sont pas évalués.

Le périmètre proposé reste celui des éléments img, y compris dans picture, indépendamment de la langue. Les arrière-plans, SVG en ligne, canevas et autres éléments présentés comme des images ne sont pas couverts par ce premier contrôle.

### 5.2. Typographie

- Pour la ponctuation et le pourcentage, une espace ordinaire ou une absence d’espace produit un signalement.
- Pour à et y, le mot doit être identifiable comme un mot isolé et suivi d’un mot.
- Le contrôle s’applique même sans coupure de ligne visible.
- Les espaces extérieures aux guillemets ne sont pas concernées.
- Les règles après à et y sont présentées comme des **règles personnalisées**.
- Les formes « s’y » et « s'y » ne doivent pas déclencher le contrôle sur y.
- Un à ou un y en fin de contenu, sans mot suivant, ne demande pas d’espace supplémentaire.

Les exemples complets, dont les cas corrects et incorrects, restent les critères du [plan, section 3](PLAN_EXTENSION.md#3-les-sept-contrôles). Les choix encore ouverts sur les caractères d’espacement sont expliqués avec des exemples en section 3.4 de ce même document.

## 6. Langue et contenu analysé

### 6.1. Langue

**Confirmé :** utiliser la langue déclarée ou héritée. Appliquer le profil français aux passages en français, quelle que soit la variante régionale déclarée. Exclure les passages dans une autre langue.

En l’absence de langue déclarée, appliquer le français par défaut et indiquer :

> Français appliqué par défaut aux passages sans langue déclarée

Ce repli ne crée pas de résultat « Langue absente » et ne prétend pas reconnaître automatiquement la langue du texte.

La déclaration la plus proche, la reconnaissance sans tenir compte de la casse et le repli pour une langue vide restent les propositions du plan. Le traitement des valeurs invalides reste à définir.

### 6.2. Couverture proposée pour la première version

Analyser le document principal et ses iframes HTML accessibles au lancement, y compris les cadres d’autres origines autorisées et les cadres imbriqués. Inclure le contenu déjà ajouté par le site et celui situé sous la fenêtre visible, puis suivre les ajouts, modifications, suppressions et navigations des cadres lorsque le rescan automatique est activé. Un panneau unique rassemble les résultats; la sélection retrouve la cible dans son cadre. Cette extension du périmètre aux iframes est confirmée par la demande du 20 novembre 2026.

Exclure de la typographie le code, les contenus techniques non affichés, les champs de saisie, les zones éditables et l’interface de l’extension. Éviter les faux signalements dans les URL, adresses électroniques et heures.

La mise en forme ne doit pas modifier le diagnostic : un mot en gras ou un nombre dans une balise distincte reste analysé avec son contexte.

En termes simples, « Aller à Montréal » doit être vérifié de la même façon si « à » est en gras. L’extension doit pouvoir retrouver l’espace après ce mot dans la page. En revanche, elle ne doit pas relier artificiellement la fin d’un paragraphe au début du suivant. Les choix concernant les espaces, le contenu masqué et les changements de langue sont détaillés dans [PLAN_EXTENSION.md, sections 3.4 et 4.2](PLAN_EXTENSION.md#34-espaces-et-limites-de-reconnaissance); les propositions sur ces sujets restent à confirmer.

La première version ne prévoit pas de charger automatiquement les pages infinies; le contenu chargé par le site pendant l’utilisation est toutefois pris en compte en direct. Le panneau indique toujours le périmètre de l’analyse : page et iframes accessibles, hors composants encapsulés et PDF. Les cadres inaccessibles ou non HTML sont annoncés comme des limites de couverture; les autres résultats restent disponibles. La politique générale pour le contenu masqué ou replié reste proposée dans le plan.

## 7. Interface et comportement attendus

- Le panneau et ses résultats doivent être utilisables au clavier.
- Les commandes ont des noms accessibles; le focus est visible et géré de façon cohérente.
- La fermeture avec Échap, les marques contrastées, un repère complémentaire à la couleur et le respect de la réduction des animations sont obligatoires.
- Les mises à jour en direct préservent le focus clavier et la sélection d’un résultat toujours valide.
- Le bilan distingue « Aucun problème détecté dans le périmètre analysé », « Aucun résultat affiché avec ces filtres », l’actualisation en cours, l’analyse partielle et l’échec.
- La page reste utilisable lorsque le panneau est ouvert.
- Les marques préservent les clics et la sélection du texte.
- Le marquage reste aligné lors du défilement, du redimensionnement et du zoom.
- Une image reçoit un contour qui préserve son contenu.
- Une espace absente peut être repérée par le signe ou les caractères voisins.
- Une cible cachée sous le panneau doit pouvoir être rendue visible; le comportement précis sera choisi au prototype.

## 8. Évolutions convenues

### 8.1. Afficher les textes alternatifs — intégré

Ajouter un outil activable et désactivable qui affiche des étiquettes sur les images.

L’outil distingue :

- un attribut alt absent;
- un attribut alt présent et vide;
- un attribut alt contenant du texte.

La désactivation retire les étiquettes. Cet affichage est indépendant du contrôle des attributs absents.

Selon la demande du 21 novembre 2026, le texte alternatif apparaît sur l’image. Un attribut absent reçoit un repère fort rouge, un attribut vide une information visuelle bleue et un texte de trois mots ou moins un repère moyen orange. Les textes plus longs reçoivent une étiquette sobre. Les mots sont séparés par les espaces Unicode; un attribut composé seulement d’espaces est présenté comme vide avec cette précision. Ni la longueur ni le caractère vide ne suffisent à conclure à une erreur de contenu.

L’outil est activable dans le panneau sans lancer les contrôles, suit les modifications des images et fonctionne dans les iframes accessibles. Il conserve les interactions avec la page. Le choix est mémorisé; la désactivation et « Arrêter et effacer » retirent les étiquettes.

### 8.2. Détecter les listes consécutives — intégré

Ajouter un contrôle qui vise deux listes ul consécutives et permet de retrouver les deux listes.

La définition de départ retenue est : deux listes ayant le même parent et se suivant directement, en ignorant les espaces et commentaires HTML.

La recherche de listes séparées par des conteneurs représente une extension ultérieure. Le message retenu est « Deux listes à puces consécutives ». Un résultat marque les deux listes et offre une navigation vers chacune, sans fusion automatique. Le contrôle possède son filtre et son compteur, fonctionne dans les iframes accessibles et suit les changements du site.

### 8.3. Corriger les espaces insécables — correction individuelle intégrée

Préparer l’architecture pour associer une correction à un résultat, puis ajouter cette fonction dans une étape distincte.

Le parcours prévu est : résultat, préparation du changement, validation de la cible, application et réanalyse.

« Corriger » applique une correction individuelle après revalidation de la cible, sans modifier les balises, puis réanalyse même en mode manuel. Le caractère inséré est U+00A0. « Annuler la dernière correction » restaure les valeurs précédentes uniquement si les nœuds et leur contexte correspondent encore au contenu corrigé. L’ordre d’annulation est commun à la page et aux iframes. L’historique est limité à 50 corrections en mémoire et disparaît avec la session ou son arrêt. La correction groupée et un éventuel aperçu restent des évolutions ultérieures.

Les changements concernent la page chargée dans l’onglet. L’enregistrement dans un CMS ou dans les fichiers sources demanderait une fonctionnalité supplémentaire. La persistance après rechargement n’est pas prévue.

## 9. Ordre de réalisation

Les huit domaines de contrôle front-end proposés pour la préparation d’une livraison sont également intégrés : liens/boutons, références, titres, formulaires, responsive, images, contenu provisoire et publication. Les 54 contrôles sont exécutés à chaque analyse, sans option de périmètre. Les niveaux H1 à H6 peuvent être affichés directement sur les titres; le plan navigable dans le panneau a été retiré. Les erreurs détectables sont distinguées des points contextuels à examiner. L’export HTML a été retiré. Aucun mode « CQ final » guidé ni vérification humaine automatisée n’est ajouté. Le périmètre reste le document chargé et les iframes accessibles, avec fonctionnement local.

| Étape | Résultat attendu |
| --- | --- |
| 1. Cas de référence | Pages de démonstration, résultats attendus et premiers tests de détection et de localisation. |
| 2. Prototype | Détection, marquage, navigation et actualisation automatique pour alt absent, pourcentage et à réparti entre plusieurs balises; essais dans les trois navigateurs. |
| 3. Première version | Les sept contrôles en direct, le bouton, le panneau, les filtres, les compteurs et les états obligatoires. |
| 4. Validation | Exécution complète des tests, vérification dans Firefox, Chrome et Edge, mesures de performance, paquets installables et limites documentées. |
| 5. Enrichissement progressif | Outil d’affichage des alt et contrôle des listes, selon la priorité choisie. |
| 6. Corrections éventuelles | Insertion d’espaces insécables, réanalyse et annulation conditionnelle. |

Le premier jalon doit démontrer les cas difficiles avant la construction du panneau complet. Les tests sont écrits au fur et à mesure; chaque étape possède un critère de sortie dans l’architecture. La publication dans les boutiques reste une étape distincte. Aucune date de livraison n’a été fixée.

## 10. Décisions encore ouvertes

| Sujet | Ce qui reste à décider |
| --- | --- |
| Espaces | Confirmer les choix proposés et illustrés dans le plan : U+00A0/U+202F, tabulations, retours à la ligne et suites d’espaces. |
| Mots isolés | Majuscules À et Y; formes j’y, n’y, vas-y et apostrophes inhabituelles. |
| Autres guillemets | Traitement éventuel de << et >>. |
| Langue | Langue vide ou invalide et limites exactes du mécanisme initial. |
| Couverture | Valider le document principal et les iframes accessibles; confirmer la politique proposée pour le contenu masqué ou replié et préciser les frontières entre langues. |
| Navigation | Mode compact ou fermeture temporaire lorsque le panneau masque une cible. |
| Réactivité | Fixer au prototype les délais de regroupement des changements et les budgets chiffrés d’analyse et d’actualisation sur les pages de référence. |
| Identité | Nom, icône et couleurs. |
| Compatibilité | Versions minimales des navigateurs après les essais techniques. |
| Évolutions | Priorité des ajouts et comportement détaillé des corrections. |

L’export, les exclusions persistantes, les autres profils linguistiques et la couverture étendue restent des pistes distinctes. Le suivi en direct fait désormais partie de la première version.

## 11. Critères de réussite

La première version est prête lorsque les sept contrôles respectent les cas d’acceptation, que chaque résultat retrouve la bonne cible, que les résultats et filtres restent à jour automatiquement et que les marques préservent les interactions avec le site.

Les essais doivent aussi couvrir les langues imbriquées, les textes répartis entre balises, les conteneurs défilants, les ajouts après zéro résultat, les cibles modifiées ou supprimées, les changements pendant une analyse, les filtres pendant une actualisation, l’arrêt du suivi, les activations répétées, les petites fenêtres, le clavier, le zoom et les pages longues ou dynamiques.

Le périmètre couvert, toute analyse partielle ou interrompue et tout échec doivent être annoncés. La validation détaillée reste celle du [plan, section 8](PLAN_EXTENSION.md#8-validation), complétée par les scénarios des futures fonctionnalités au moment de leur ajout.
