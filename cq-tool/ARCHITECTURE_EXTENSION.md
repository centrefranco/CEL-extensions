# Architecture et plan technique — Extension de vérification des pages Web

Date : 19 novembre 2026  
Statut : socle, sept contrôles initiaux et contrôle des listes consécutives intégrés, avec filtres, compteurs, préférences, affichage des alt et corrections typographiques individuelles. Validation inter-navigateurs et budgets de performance à compléter. Voir le [README](README.md) pour l’état exécutable et les limites actuelles.

Ce document fait autorité pour les choix techniques et l’ordre de réalisation. [VISION_EXTENSION.md](VISION_EXTENSION.md) fait autorité pour les objectifs, les usages et le périmètre du produit. [PLAN_EXTENSION.md](PLAN_EXTENSION.md) fait autorité pour les cas de détection et les critères d’acceptation. Les résumés entre documents doivent rester alignés; le plan est maintenu à jour et ne constitue plus une archive initiale.

Ce document décrit la structure cible. Les dossiers des fonctionnalités futures seront créés lors de leur développement. Les choix encore soumis aux essais sont signalés explicitement.

## 1. Technologies retenues

| Partie | Choix | Utilisation |
| --- | --- | --- |
| Langage | TypeScript en mode strict | Types des contrôles, résultats, cibles et corrections. |
| Construction | WXT, utilisant Vite | Développement, compilation et variantes par navigateur. |
| Plateforme | WebExtensions et Manifest V3 | Base commune pour Firefox, Chrome et Edge. |
| Interface | HTML, CSS et TypeScript natifs | Panneau léger sans framework d’interface au démarrage. |
| Isolation de l’interface | Shadow DOM | Limitation des interférences de styles avec le site. |
| Texte | CSS Custom Highlight API, à valider au prototype | Marquage par plages sans ajouter de balises au contenu. |
| Images et étiquettes | Couche superposée | Contours des images et futur affichage des alt. |
| Préférences | browser.storage.local | Options conservées entre les sessions. |
| Tests unitaires | Vitest | Vérification des règles et des services indépendamment du navigateur. |
| Tests de parcours | Playwright dans Chromium et validation distincte dans les navigateurs cibles | Injection, interface, navigation et rendu. |

L’extension fonctionne localement. Aucun serveur, compte, service d’IA ou historique des pages n’est prévu.

### 1.1. Configuration WXT et navigateurs

- Configurer explicitement le dossier source avec `srcDir: 'src'`.
- Configurer Manifest V3 pour les trois cibles, notamment Firefox, dont le réglage par défaut de WXT doit être vérifié.
- Générer les manifestes à partir de la configuration et des points d’entrée.
- Adapter l’arrière-plan aux différences entre Chromium et Firefox.
- Fixer les versions minimales après les essais de surbrillance et d’injection.
- Utiliser une injection sur demande, avec les permissions activeTab et scripting, puis reprendre l’activation après navigation dans le même onglet.
- Déclarer le script de contenu avec `registration: 'runtime'` dans WXT. L’injection initiale vient de l’action du navigateur; les suivantes concernent uniquement les onglets activés. Les autorisations d’hôte HTTP, HTTPS et fichiers locaux permettent la reprise, y compris après un changement de site.
- Utiliser la permission storage pour les préférences locales et `browser.storage.session` pour l’état d’activation et de suivi par onglet. Aucun résultat, texte ou URL n’est mémorisé dans cet état; il est effacé à la fermeture de l’onglet. « Arrêter et effacer » désactive la reprise.
- Demander l’accès HTTP/HTTPS directement dans le gestionnaire de clic de l’action et dans « Réessayer », avant toute attente asynchrone. Cela conserve le geste utilisateur requis par Firefox et accorde les autorisations d’hôte qui peuvent manquer après une mise à jour. Un refus conserve l’activation ponctuelle offerte par `activeTab`.
- Utiliser la permission `webNavigation` pour inventorier les iframes et réagir à leurs navigations. Le script de contenu est injecté séparément dans chaque cadre autorisé au moment de l’analyse; il n’y installe pas de panneau.

Les fichiers de manifestes générés se trouvent dans les sorties de compilation; ils ne sont pas maintenus manuellement comme sources.

## 2. Contextes d’exécution

```mermaid
flowchart TD
    A["Clic dans la barre du navigateur"] --> B["Arrière-plan : activation"]
    B --> C["Script injecté : session de l’onglet"]
    C --> D["Collecte du contenu, langue et exclusions"]
    D --> E["Exécution des contrôles"]
    E --> F["Résultats et résolution des cibles"]
    F --> G["Panneau et compteurs"]
    F --> H["Surbrillances et navigation"]
    C --> I["Observation des changements après Analyser"]
    I --> J["Regroupement et invalidation des zones touchées"]
    J --> D
```

L’arrière-plan reçoit le clic, déclenche l’injection et gère les erreurs d’activation. Il conserve l’état d’activation et de suivi par onglet dans le stockage de session pour survivre à la suspension du service worker. À la fin d’un chargement, il réutilise le script existant ou l’injecte dans le nouveau document si l’onglet est activé. Il reste court et ne porte pas le moteur d’analyse. En cas d’échec, il signale l’erreur par un indicateur et un titre propres à l’onglet sur l’action du navigateur et rend une page d’explication de l’extension accessible depuis cette action. Ce retour ne dépend pas du script injecté. Le parcours exact est validé au prototype dans les trois navigateurs; l’état d’erreur est effacé après succès ou changement de document.

Le script injecté possède la session de la page : analyse, observation en direct, résultats, filtres, cibles, panneau, marques et outils actifs. Les références vers les éléments et nœuds de texte restent dans ce contexte. L’observation démarre avant la collecte initiale, au clic sur « Analyser » ou à la reprise du suivi sur une nouvelle page, pour ne pas perdre les changements pendant cette collecte. `pagehide` suspend la session sans désactiver l’onglet; une restauration depuis le cache de navigation relit l’état courant avant de reprendre.

Les messages entre contextes transportent des commandes ou des données sérialisables. Les références DOM ne sont ni envoyées à l’arrière-plan ni persistées après une navigation.

Les modules `src/frames/` ajoutent une session sans panneau dans chaque iframe. Chaque cadre conserve ses cibles et ses marques. Le coordinateur de la page principale rassemble les résumés sérialisables dans le panneau unique, avec un identifiant incluant le cadre et un jeton de document. Le relais d’arrière-plan réserve les commandes au document principal courant, vérifie son identité avant et après injection et relaie les notifications avec l’identifiant réel de l’émetteur. Les réponses périmées sont ignorées après navigation ou arrêt. Un cadre refusé ou non HTML rend la couverture partielle sans arrêter les autres analyses.

Les filtres, le mode manuel, la réanalyse et l’arrêt sont transmis aux cadres. Les cadres cachés et leurs descendants sont exclus de la vue agrégée. Un petit canal DOM associe les jetons de présence aux éléments iframe et fait remonter les demandes de défilement dans les parents, y compris d’autres origines; il ne transporte aucune donnée de résultat ni commande d’analyse. Les résultats et commandes passent uniquement par les API de messagerie de l’extension. Le Shadow DOM du site et les PDF restent exclus.

## 3. Arborescence cible et rôle des fichiers

```text
extension/
├── PLAN_EXTENSION.md            # Cas de détection et critères d’acceptation
├── VISION_EXTENSION.md          # Objectifs, usages et évolution du produit
├── ARCHITECTURE_EXTENSION.md    # Décisions et plan techniques
├── README.md                    # Installation, commandes et limites connues
├── package.json                 # Dépendances et commandes
├── tsconfig.json                # Configuration TypeScript
├── wxt.config.ts                # Cibles, permissions et compilation
│
├── public/
│   └── icons/                   # Icônes de l’extension
│
├── src/
│   ├── entrypoints/
│   │   ├── background.ts        # Activation depuis le navigateur
│   │   ├── audit.content.ts     # Démarrage de la session dans la page
│   │   └── activation-error.html # Explication accessible sans injection
│   │
│   ├── app/
│   │   ├── session.ts           # État, coordination et nettoyage
│   │   └── preferences.ts       # Lecture et écriture des options
│   │
│   ├── core/
│   │   ├── types.ts             # Contrats communs
│   │   ├── registry.ts          # Catalogue des contrôles
│   │   └── run-checks.ts        # Exécution de tous les contrôles disponibles
│   │
│   ├── page/
│   │   ├── collect-text.ts      # Séquences de texte et positions sources
│   │   ├── language.ts          # Langue applicable et repli
│   │   ├── exclusions.ts        # Contenus et passages à ignorer
│   │   ├── targets.ts           # Résolution et validation des cibles
│   │   └── observe.ts           # Changements, invalidation et suivi en direct
│   │
│   ├── checks/
│   │   ├── images/
│   │   │   └── alt-missing.ts
│   │   ├── typography/
│   │   │   ├── nbsp-colon.ts
│   │   │   ├── nbsp-quote-open.ts
│   │   │   ├── nbsp-quote-close.ts
│   │   │   ├── nbsp-percent.ts
│   │   │   ├── nbsp-a-grave.ts
│   │   │   └── nbsp-y.ts
│   │   └── structure/
│   │       └── consecutive-ul.ts # Contrôle des listes consécutives
│   │
│   ├── tools/
│   │   ├── show-image-alts.ts   # Étiquettes et repères des attributs alt
│   │   ├── show-heading-levels.ts # Badges H1 à H6 sur les titres HTML
│   │   └── show-tab-order.ts    # Numéros de tabulation par document
│   │
│   ├── fixes/
│   │   ├── insert-nbsp.ts       # Préparation et revalidation des remplacements
│   │   ├── apply.ts             # Application des changements ciblés
│   │   └── history.ts           # Annulation conditionnelle en mémoire
│   │
│   ├── rendering/
│   │   ├── text-highlights.ts  # Surbrillances par plages
│   │   ├── overlays.ts          # Contours et étiquettes
│   │   └── navigation.ts        # Défilement et accentuation
│   │
│   └── ui/
│       ├── mount.ts            # Installation dans un Shadow DOM
│       ├── panel.ts            # Commandes et état de l’interface
│       ├── result-list.ts      # Affichage des résultats
│       ├── activation-error.ts # Affichage de l’erreur propre à l’onglet
│       └── styles.css
│
├── tests/
│   ├── unit/                   # Tests des contrôles et services
│   ├── fixtures/               # Pages HTML de référence
│   └── e2e/                    # Tests des parcours
│
├── .wxt/                       # Configuration générée par WXT
└── .output/                    # Paquets générés par cible
```

Seuls les points d’entrée vont directement dans entrypoints. Les autres modules sont importés depuis leurs dossiers respectifs.

## 4. Répartition des responsabilités

### 4.1. Session et préférences

session.ts centralise l’état du suivi, les traitements en attente, les versions de contenu, les résultats, les filtres, la sélection et les outils actifs. Il coordonne les modules et leur nettoyage : marques, étiquettes, observateurs, écouteurs et temporisations. Ses états distinguent au minimum l’attente du premier lancement, l’analyse initiale, le suivi à jour, l’actualisation, l’arrêt et l’échec; une analyse partielle porte aussi ses limites de couverture.

Une analyse complète remplace la collection précédente; une actualisation remplace les résultats des zones touchées en conservant ceux encore valides des autres zones. La liste, les compteurs et les marques utilisent cette même collection et les mêmes filtres. Tous les contrôles restent exécutés : les filtres n’agissent que sur l’affichage. Le total et les compteurs par règle portent sur les résultats valides avant filtrage; le nombre affiché reflète les filtres.

Une mise à jour préserve les identifiants des résultats inchangés lorsque leur cible reste identifiable, ainsi que le focus et la sélection valide. Les remplacements globaux de la liste ne doivent pas faire perdre le focus clavier. Tant qu’il reste du contenu à vérifier, afficher « Actualisation en cours… » et ne pas présenter un zéro provisoire comme un bilan à jour.

Fermer le panneau conserve le suivi et les marques. « Arrêter et effacer » déconnecte les observateurs, annule les traitements et temporisations, libère les références et retire les résultats et marques, tout en gardant le bouton permettant un nouveau lancement. Un identifiant de session empêche un traitement terminé tardivement de republier après arrêt ou redémarrage.

app/preferences.ts conserve les options, dont les filtres d’affichage, dans le stockage local de l’extension. Au premier usage, toutes les règles sont affichées. Les textes des pages, les résultats et les références DOM ne font pas partie des préférences.

Le panneau expose deux filtres de famille et un filtre par règle, appliqués immédiatement à la liste et aux marques. Les compteurs incluent les résultats valides des iframes et restent indépendants du filtrage. Les choix sont mémorisés par onglet dans `browser.storage.session`, séparément de l’activation : un arrêt ne les efface pas et ne réactive pas l’onglet. Ils sont relus à la reprise, y compris après retour dans l’historique, et effacés à la fermeture de l’onglet. `app/preferences.ts` conserve les derniers filtres et le mode de rescan dans `browser.storage.local`, sous une clé versionnée. Ces valeurs initialisent les nouveaux onglets et les prochaines sessions sans modifier les onglets déjà configurés. Les écritures locales sont sérialisées entre onglets pour préserver les modifications de champs distincts. Aucun résultat, texte, URL ou état d’activation n’est enregistré dans les préférences durables.

Le mode de rescan automatique est également mémorisé par onglet, activé par défaut. En mode manuel, l’observateur continue d’invalider les cibles périmées, mais ne programme aucun calcul. Un état `outdated` rend la commande « Réanalyser » disponible. Les scans déjà en cours peuvent finir, sans relancer les zones encore instables. Une demande manuelle de redémarrage reste exécutée après la fin d’un ancien calcul. La reprise sur un nouveau document réinstalle seulement l’interface en mode manuel. Le panneau se replie depuis le bouton flottant ou avec Échap, sans bouton de fermeture distinct.

### 4.2. Collecte et correspondance vers la page

collect-text.ts construit des séquences cohérentes avec une correspondance entre les positions du texte analysé et les nœuds et positions d’origine.

Il doit préserver le diagnostic à travers les balises de mise en forme. Par exemple, « Aller à Montréal » et « Aller <strong>à</strong> Montréal » doivent produire le même résultat, localisable sur l’espace après « à ». Les ruptures de bloc, cellules, sauts explicites et zones exclues constituent des frontières; les langues sont annotées par segment pour permettre de tester le contexte à une frontière linguistique selon la proposition du plan.

language.ts et exclusions.ts préparent les informations communes. Cette préparation est partagée entre les contrôles plutôt que répétée par chacun.

Les propositions fonctionnelles sur les espaces, le contenu masqué et le contexte entre langues sont définies uniquement dans [PLAN_EXTENSION.md, sections 3.4 et 4.2](PLAN_EXTENSION.md#34-espaces-et-limites-de-reconnaissance). Elles doivent être confirmées avant de figer les tests correspondants. Toute normalisation des tabulations ou retours à la ligne conserve la correspondance avec tous les caractères sources, les frontières et la distinction entre espaces ordinaires et insécables. Les tests de cette correspondance font partie du prototype.

### 4.3. Moteur de contrôles

Les détecteurs typographiques sont des fonctions indépendantes du navigateur : texte, langue et options en entrée; diagnostics et positions en sortie.

Les contrôles d’images et de structure peuvent examiner les éléments et leurs relations à travers l’adaptation DOM appropriée. Ils produisent le même format de résultat que les contrôles typographiques.

Chaque contrôle déclare son identifiant, sa famille, son libellé, ses contenus cibles, son filtre de langue, sa détection et son type de cible. Ses exemples de validation sont couverts dans tests.

registry.ts rassemble les contrôles disponibles. Le panneau utilise les métadonnées de ce catalogue pour accueillir les ajouts.

### 4.4. Résultats et cibles

Le contrat commun prévoit :

- un identifiant de résultat, l’identifiant de session et la version du bloc ou de l’élément analysé;
- l’identifiant du contrôle, sa famille et son message;
- l’ordre dans le document;
- la langue applicable et l’indication d’un repli pour les passages textuels;
- une cible de texte, d’élément ou de plusieurs éléments;
- un état valide ou périmé;
- un extrait de contexte obligatoire pour les résultats textuels;
- la possibilité d’associer ultérieurement un identifiant de correction.

targets.ts relie ces cibles aux nœuds de la page et vérifie leur validité, y compris avant toute navigation. Il convertit les positions textuelles en plages DOM pour le marquage. Une cible multiple permet notamment de représenter les deux listes d’un même résultat. Un nœud toujours attaché au document ne suffit pas : le texte, le contexte utile, les attributs et la version concernés doivent encore correspondre.

L’absence de correction disponible ne change pas le fonctionnement du contrôle.

## 5. Rendu et navigation

### 5.1. Texte

text-highlights.ts utilise en priorité CSS Custom Highlight API pour marquer les plages sans restructurer le contenu du site.

Le prototype doit vérifier les trois navigateurs, les styles utiles et les plages traversant plusieurs nœuds. Une couche superposée reste une solution de remplacement à évaluer si nécessaire.

Séparer les styles du panneau, injectés dans son Shadow DOM, des styles `::highlight()` destinés au texte du document. Préfixer les noms des surbrillances de l’extension. Le nettoyage supprime uniquement ses entrées du registre; ne pas appeler `CSS.highlights.clear()` sur le registre partagé. Tester une page qui possède déjà ses propres surbrillances, y compris après arrêt et relance de l’extension.

Une espace absente ou trop étroite peut être repérée en incluant le signe ou les caractères voisins dans le marquage.

### 5.2. Éléments et étiquettes

overlays.ts dessine les contours des images et, ultérieurement, les étiquettes des alt. Les marques décoratives laissent passer les interactions avec le site.

Le rendu doit rester correct lors du défilement, du redimensionnement, du zoom et du changement de dimensions des images. Les calculs de géométrie et les mises à jour visuelles seront regroupés.

### 5.3. Navigation

navigation.ts retrouve la cible, prend en compte les conteneurs défilants et les en-têtes fixes, puis lance l’accentuation à l’arrivée.

Une sélection plus récente annule l’accentuation précédente. Le comportement lorsque le panneau masque la cible sera choisi au prototype.

## 6. Pages dynamiques et limites

### 6.1. Suivi automatique dès la première version

observe.ts utilise un `MutationObserver` pour repérer les ajouts/suppressions (`childList`), les changements de texte (`characterData`) et les attributs pertinents dans le sous-arbre du document. Couvrir notamment `alt`, `lang`, `contenteditable` et, selon la politique de couverture retenue, `hidden`, `open`, `class` et `style`. Une mutation sur un ancêtre invalide ses descendants concernés; une modification de texte peut aussi changer le contexte des nœuds voisins du même bloc.

Le suivi est installé même lorsqu’il n’existe aucun résultat. Une nouvelle image sans alt ou un nouveau passage fautif doit être découvert automatiquement. Ignorer les mutations du panneau et des marques pour éviter les boucles; les futures corrections du contenu doivent, elles, déclencher une actualisation coordonnée.

### 6.2. Coordination des mises à jour

1. À la réception des changements, invalider les résultats touchés et empêcher leur navigation et leur marquage comme s’ils étaient encore valides.
2. Regrouper brièvement les zones à vérifier, avec un délai maximal pour éviter qu’un flux de mutations repousse indéfiniment le travail.
3. Recollecter les blocs et éléments concernés, puis exécuter tous les contrôles applicables; utiliser une analyse plus large si le contexte ou la portée du changement l’exige.
4. Avant publication, vérifier l’identifiant de session et la version de chaque zone. Écarter les résultats d’une zone modifiée pendant le calcul et la remettre automatiquement en attente, sans bloquer les autres zones stables.
5. Publier de façon cohérente les résultats valides dans la collection commune; mettre à jour la liste, les compteurs et les marques en respectant les filtres et le focus courant.

La session coordonne un seul flux de traitements, sans analyses concurrentes non contrôlées. Les filtres modifient immédiatement la vue des résultats déjà valides et s’appliquent aussi aux résultats publiés ensuite. « Réanalyser » force un nouveau passage complet et rend les calculs précédents impropres à la publication.

### 6.3. Cycle de vie et géométrie

Une navigation vers un autre document réinitialise les résultats, réinstalle l’interface dans l’onglet activé et relance l’analyse si le suivi était en cours. « Arrêter et effacer » désactive cette reprise automatique. Les remplacements de contenu dans le même document, notamment dans une application monopage, conservent le suivi et déclenchent le recalcul des zones concernées. Vérifier aussi le retour arrière et la restauration d’une page : ne pas réutiliser des cibles périmées ni installer une deuxième session.

Le défilement, le redimensionnement et le chargement des images déclenchent les mises à jour géométriques utiles. Si la politique retenue dépend de la visibilité, les changements qui modifient cette visibilité déclenchent aussi une réévaluation de la couverture. Un observateur DOM ne suffit pas à garantir la détection de tous les changements CSS; tester ces cas au prototype et annoncer les limites retenues.

### 6.4. Grandes pages et mesures

Un traitement « par lots » découpe le travail en petits morceaux avec de courtes pauses pour laisser le navigateur répondre. Il ne demande aucun clic supplémentaire et ne change pas le suivi automatique. Éviter les calculs de mise en page par caractère, regrouper les mises à jour et, si utile, dessiner uniquement les marques visibles en gardant les résultats complets.

Mesurer sur les pages de référence la durée de l’analyse initiale, le délai entre un changement et son affichage, les périodes de blocage de l’interface et le volume de résultats. Fixer au terme du prototype les budgets chiffrés, le délai de regroupement et son maximum sous mutations continues. Toute limite, interruption ou erreur doit rester visible; un bilan partiel n’est jamais présenté comme une analyse complète réussie.

## 7. Ajout progressif de fonctionnalités

### 7.1. Nouveau contrôle

1. Créer son fichier dans checks, dans la famille appropriée.
2. Déclarer sa détection et ses métadonnées.
3. L’inscrire dans registry.ts.
4. Ajouter ses cas unitaires et une page de référence si le DOM intervient.
5. Vérifier son affichage, son ciblage et sa navigation.

Le contrôle consecutive-ul.ts commencera par deux listes ul ayant le même parent, séparées uniquement par des espaces ou commentaires. Un texte significatif ou un autre élément entre les listes interrompt cette succession.

### 7.2. Outil d’affichage

show-image-alts.ts lit les attributs et possède sa couche isolée d’étiquettes; il partage le calcul des rectangles visibles avec overlays.ts. Il distingue un attribut absent, vide, court ou contenant un texte plus long.

L’outil expose une activation et une désactivation. La session coordonne son nettoyage. Il réutilise le rendu et le ciblage sans produire artificiellement un problème pour chaque image.

### 7.3. Corrections individuelles

Les huit contrôles d’espaces insécables proposent `fixId: 'insert-nbsp'`. `insert-nbsp.ts` prépare les remplacements dans les nœuds sources et revalide le diagnostic; `apply.ts` contrôle toutes les préconditions avant les écritures synchrones; `history.ts` conserve au maximum 50 transactions en mémoire. La session coordonne les commandes, empêche les opérations simultanées et relance l’analyse, y compris en mode manuel.

Le fonctionnement prévu est :

1. Préparer les changements à partir de résultats encore valides.
2. Vérifier à nouveau les cibles et le contenu attendu.
3. Appliquer les changements ciblés dans les nœuds concernés.
4. Conserver les valeurs précédentes pour une annulation conditionnelle.
5. Réanalyser après application.

Coordonner l’application et le suivi en direct pour regrouper les changements d’une même correction en une seule actualisation, sans ignorer les changements concurrents du site.

insert-nbsp.ts prépare les remplacements; apply.ts gère leur application et leur ordre pour éviter que les positions soient décalées par les changements précédents.

history.ts conserve les informations nécessaires à l’annulation dans la session courante. Une annulation doit vérifier que la cible contient toujours le contenu issu de la correction.

Les corrections préservent la structure et les interactions de la page. Elles ne remplacent pas globalement le HTML du document.

Les modifications concernent uniquement le document chargé. Aucun enregistrement dans un CMS, dépôt ou fichier source n’est inclus.

## 8. Plan de réalisation technique

### Étape 1 — Préparer le socle et les cas

- [x] Initialiser TypeScript strict et WXT avec le dossier src.
- [x] Configurer les variantes Firefox, Chrome et Edge et les permissions nécessaires.
- [x] Préparer les commandes de développement, de tests et de compilation, puis écrire les premiers tests Vitest de détection et de correspondance vers les positions DOM.
- [x] Créer les pages de référence pour les sept contrôles, les langues et exclusions.
- [x] Inclure les conteneurs défilants, textes entre balises, cibles masquées par le panneau, surbrillances préexistantes et contenu modifiable.
- [x] Préparer les cas d’ajout après zéro résultat, de modification des attributs et de changement pendant un calcul, avec nombres et cibles attendus.
- [x] Définir une page courante et une grande page reproductible pour les mesures.
- [x] Identifier les choix provisoires nécessaires aux essais sur les espaces, les contenus masqués et les frontières linguistiques, selon le plan.

**Critère de sortie :** pages de référence reproductibles, attentes précises écrites, tests initiaux exécutables et décisions provisoires explicitement identifiées.

### Étape 2 — Valider le premier jalon

État intermédiaire : prototype et parcours Chromium réalisés; le [bilan de validation](VALIDATION_PROTOTYPE.md) distingue les résultats acquis des essais inter-navigateurs et budgets restant à établir. Le critère de sortie complet n’est pas encore atteint.

- [x] Réaliser l’activation à la demande avec `registration: 'runtime'`, prévenir les doubles installations et fournir le retour d’erreur accessible sans injection.
- [x] Prototyper alt absent, pourcentage et à réparti entre plusieurs balises.
- [x] Fournir une liste minimale permettant de sélectionner les cibles.
- [ ] Valider ensemble détection, marquage et navigation.
- [x] Ajouter le suivi automatique, l’invalidation et la reprise des zones modifiées pendant le calcul, avec leurs tests.
- [ ] Tester les langues imbriquées, le défilement interne, les ajouts après zéro résultat et les cibles modifiées ou supprimées.
- [ ] Tester séparément les styles du panneau et des surbrillances du document, et préserver les marques préexistantes du site.
- [ ] Mesurer la durée initiale, le délai d’actualisation et la réactivité, puis fixer les budgets chiffrés et les délais de regroupement, y compris sous mutations continues.
- [ ] Vérifier les faux signalements sur des pages réelles.
- [ ] Retenir l’approche de rendu et les versions minimales après les essais sur les trois navigateurs.

**Critère de sortie :** cas des trois contrôles représentatifs réussis dans les trois navigateurs, cibles exactes retrouvées, suivi automatique démontré sans publication de résultats périmés, erreurs d’activation accessibles, approche de rendu et budgets documentés. Le panneau complet attend ce jalon.

### Étape 3 — Compléter la première version

Les sept règles, leurs filtres et compteurs, et les préférences durables sont intégrés. Les validations inter-navigateurs de l’étape 2 restent ouvertes; leur couverture ne doit pas être déduite des tests Chromium.

- [x] Implémenter les sept contrôles et le catalogue commun avec leurs tests de référence.
- [x] Intégrer le bouton, le panneau, la liste avec extraits, la réanalyse forcée et le suivi automatique.
- [x] Ajouter les préférences, les filtres d’affichage et les états obligatoires, notamment la distinction entre zéro problème, résultats masqués, actualisation, analyse partielle et échec.
- [x] Synchroniser les résultats, le total, les compteurs par règle, le nombre affiché et les marques.
- [ ] Traiter l’invalidation, l’arrêt du suivi, l’annulation des calculs et le nettoyage sans republication tardive.
- [ ] Automatiser les parcours pertinents dans Chromium au fur et à mesure de leur intégration.
- [ ] Vérifier clavier, focus conservé pendant les actualisations et cohabitation avec les sites.

**Critère de sortie :** sept contrôles conformes aux cas validés, critères fonctionnels obligatoires couverts, cohérence des filtres pendant les changements du site et nettoyage vérifié après arrêt ou relance.

### Étape 4 — Vérifier et préparer la distribution

- [ ] Exécuter la suite complète Vitest écrite pendant les étapes précédentes.
- [ ] Exécuter les parcours automatisés Playwright dans Chromium et compléter les scénarios de distribution.
- [ ] Valider séparément l’installation et le comportement dans Firefox, Chrome et Edge.
- [ ] Vérifier pages protégées, fichiers locaux et mode privé.
- [ ] Vérifier les budgets fixés au prototype sur les pages de référence, y compris sous changements répétés, et vérifier zoom, redimensionnement et réduction des animations.
- [ ] Produire les paquets issus de la même base de code.
- [ ] Documenter installation et limites dans le README.

**Critère de sortie :** tests réussis, parcours d’extension installée validés sur les trois navigateurs, budgets respectés, paquets installables produits et limites documentées. Ces validations restent à exécuter.

Playwright ne remplace pas la validation d’une extension installée dans les trois navigateurs. La publication dans les boutiques reste une opération distincte.

### Étape 5 — Ajouter les premières évolutions

- [x] Développer l’affichage activable des alt et le retrait de ses étiquettes, avec repères absent, vide, court (1 à 3 mots) et texte plus long.
- [x] Développer le contrôle des listes consécutives avec une cible multiple, les deux repères, le filtre et la navigation vers chacune.
- [x] Ajouter les scénarios de validation propres à chaque fonction dans la page et les iframes.

L’affichage des alt a été priorisé le 21 novembre 2026. `tools/show-image-alts.ts` possède ses observateurs et sa couche isolée, indépendamment des scans. Il partage le calcul des rectangles rognés avec les marques via `rendering/geometry.ts`, regroupe le rendu par animation et ne dessine que les images visibles. La session gère l’activation et le nettoyage; le protocole des cadres transmet `showImageAlts` même sans analyse active. Les préférences locales et par onglet conservent uniquement ce booléen, jamais le contenu des attributs.

`tools/show-heading-levels.ts` applique le même cycle d’activation aux titres HTML h1 à h6. Sa couche non interactive et masquée aux technologies d’assistance ne modifie ni le contenu ni les noms accessibles. Les badges suivent mutations et géométrie, avec le même calcul de rognage. Le booléen `showHeadingLevels` traverse préférences, session et protocole des cadres, indépendamment de `showImageAlts` et de l’analyse. Les deux outils peuvent rester actifs ensemble et sont nettoyés à l’arrêt.

`page/focus.ts` partage la collecte des éléments tabulables entre les contrôles de clavier et `tools/show-tab-order.ts`. L’ordre est local à chaque document : tabindex positifs, ordre DOM, un arrêt par groupe radio. Les cadres sont des entrées du document parent et possèdent leur propre séquence « Cadre · n ». Le booléen `showTabOrder` est mémorisé et transmis aux cadres même sans analyse active. L’outil écoute aussi les changements de sélection et de focus, sans déplacer ce dernier. Les trois outils sont indépendants et nettoyés ensemble à l’arrêt.

`checks/frontend/accessibility.ts` ajoute huit règles au catalogue : deux pour le clavier, une pour aria-hidden, deux pour le contraste, puis les noms de cadres, les tableaux et le zoom. `contrast.ts` mesure uniquement les couleurs simples et indique explicitement les cas complexes sans ratio. Les règles et leurs prédicats de revalidation restent locaux; les valeurs des champs ne sont pas collectées. Les mutations, changements de formulaires et redimensionnements alimentent la réanalyse. Aucun parcours manuel, clic, envoi de formulaire ou requête externe n’est ajouté.

### Étape 6 — Corrections individuelles intégrées

- [x] Retenir le parcours individuel « Corriger », puis « Annuler la dernière correction ».
- [x] Implémenter la préparation et la revalidation des remplacements.
- [x] Appliquer les espaces insécables et réanalyser, y compris en mode manuel.
- [x] Permettre l’annulation lorsque les conditions sont encore valides.
- [x] Tester les séparateurs répartis entre balises, les corrections successives, les changements concurrents et les iframes.
- [ ] Définir et développer une correction groupée si demandée.

Le coordinateur conserve l’ordre des corrections locales et des iframes. Chaque cadre conserve les nœuds et les valeurs sources de ses propres transactions. Les messages `audit-frame-fix` et `audit-frame-undo` ne portent que des identifiants; l’époque, la révision, le jeton de document et le suivi actif sont vérifiés avant application. Une navigation du cadre rend son ancien historique inutilisable. Arrêter efface l’historique sans annuler les modifications déjà faites.

## 9. Points techniques restant à trancher

Les contrôles front-end sont déclarés dans `checks/frontend/catalogue.ts` et exécutés par `inspect.ts`. `core/config.ts` active toujours les 54 contrôles du catalogue pour les sessions de la page et des iframes. Il n’existe plus d’option ou d’état de périmètre. Les noms accessibles sont calculés par `dom-accessibility-api`, embarqué avec l’extension, avec prise en compte des contenus CSS générés. Les cibles `inspection` conservent localement leur prédicat et leur empreinte pour détecter les changements; elles ne sont jamais sérialisées vers l’arrière-plan.

Le protocole transporte uniquement les résumés des diagnostics, niveaux, explications, informations de document. La collecte, le transport et la navigation propres au plan des titres ont été supprimés; les badges H1 à H6 utilisent uniquement leur outil d’affichage. Les nœuds et prédicats restent dans leur cadre. Les préférences et messages de configuration du périmètre ont été retirés, ainsi que le générateur `app/report.ts` et sa commande d’export. Le marquage ne dessine pas de contour pour les informations globales du document. Aucun accès réseau, stockage de contenu supplémentaire, nouvelle permission ou parcours guidé n’est introduit.

- Versions minimales des navigateurs et adaptations exactes des manifestes.
- Compatibilité réelle des surbrillances dans le contexte de l’extension.
- Confirmation des propositions fonctionnelles sur les espaces, les frontières de langue, les contenus masqués et la couverture initiale; correspondance exacte vers les positions sources.
- Comportement lorsque le panneau masque une cible.
- Budgets chiffrés et stratégies de traitement des grandes pages, délai de regroupement et délai maximal sous changements continus, après mesure.
- Couverture des changements de visibilité produits par CSS sans mutation DOM et comportement lors d’une restauration de page.
- Mécanisme inter-navigateurs de présentation des erreurs d’activation depuis l’action du navigateur.
- Détails des corrections multiples et des conditions d’annulation lors de leur développement.

Les autres arbitrages fonctionnels figurent dans [VISION_EXTENSION.md](VISION_EXTENSION.md#10-décisions-encore-ouvertes).

### Conventions CQ — 23 novembre 2026

`checks/frontend/cq.ts` déclare et exécute douze contrôles d’inspection supplémentaires. `catalogue.ts` les inclut et `inspect.ts` fournit le même mécanisme d’empreinte et de revalidation que pour les autres inspections. Les métadonnées se retrouvent automatiquement dans les filtres, préférences et messages de cadres. Creator+ localise la propriété contenant les enveloppes, avec un résultat par propriété. Le plein écran vérifie la cible dans le composant le plus proche et évite les comparaisons croisées entre médias ou composants imbriqués.

`checks/typography/cq.ts` ajoute les espaces avant dollar/demi-cadratin et les apostrophes droites. Le parcours textuel partage les exclusions techniques et la langue héritée. Seules les règles `FR_NBSP_*` reçoivent `fixId: 'insert-nbsp'`; `prepareNbsp` refuse aussi les autres règles. Les apostrophes restent des diagnostics sans écriture. `consecutive-ul.ts` expose les métadonnées UL et OL et valide les paires de même type; chaque règle conserve son filtre.

`tests/unit/cq.test.ts` et `tests/fixtures/cq.html` couvrent les nouveaux cas; les parcours Playwright vérifient les résultats de la page et des cadres, le filtrage, les mutations et la correction/annulation inter-cadres des deux nouveaux séparateurs. Le parcours historique continue d’isoler ses règles initiales.

## 10. Références techniques

- [WXT — Structure du projet](https://wxt.dev/guide/essentials/project-structure.html).
- [WXT — Points d’entrée](https://wxt.dev/guide/essentials/entrypoints.html).
- [WXT — Génération du manifeste](https://wxt.dev/guide/essentials/config/manifest.html).
- [WXT — Navigateurs et versions de manifeste](https://wxt.dev/guide/essentials/target-different-browsers.html).
- [WXT — Vite](https://wxt.dev/guide/essentials/config/vite.html).
- [WXT — Interface dans les scripts de contenu](https://wxt.dev/guide/essentials/content-scripts.html).
- [WXT — Injection de scripts](https://wxt.dev/guide/essentials/scripting.html).
- [WXT — Tests unitaires](https://wxt.dev/guide/essentials/unit-testing.html).
- [MDN — Arrière-plan des WebExtensions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background).
- [MDN — CSS Custom Highlight API](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API).
- [MDN — Observer les changements du DOM avec MutationObserver](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver/observe).
- [Chrome for Developers — Permission activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).
- [Playwright — Tests des extensions dans Chromium](https://playwright.dev/docs/chrome-extensions).
