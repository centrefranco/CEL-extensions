# Inspecteur front-end

Extension locale de vérification front-end, des attributs `alt`, des listes et de la typographie française, destinée à Firefox, Chrome et Edge.

## État du développement

Les 54 contrôles du catalogue sont exécutés à chaque analyse : attribut `alt` absent, deux règles de listes consécutives, neuf règles typographiques et 42 autres contrôles front-end. Cliquer sur « Analyser » suffit; aucun choix de périmètre n’est requis. L’extension retrouve les cibles et suit leurs modifications. Les huit règles d’espaces insécables proposent une correction individuelle avec annulation conditionnelle; les apostrophes droites sont uniquement signalées.

Le panneau s’ouvre sur **Résultats** et place le focus sur **Analyser**. **Filtres** permet de choisir les familles et les règles visibles. **Repères** affiche sur la page les textes alternatifs, les niveaux de titres et l’ordre de tabulation. Les touches fléchées permettent de parcourir ces trois onglets. Les règles après `à` et `y` sont identifiées comme personnalisées. La validation complète d’une extension installée dans les trois navigateurs et les budgets de performance restent à terminer.

Les textes et les résultats restent dans le navigateur. Les résumés des résultats des iframes circulent temporairement entre les contextes de l’extension pour rejoindre le panneau de l’onglet, sans être enregistrés. L’activation et le suivi restent propres à la session du navigateur. Les filtres et le mode de suivi sont aussi enregistrés dans le stockage local de l’extension pour les prochains onglets et les prochaines sessions. Aucun contenu n’est envoyé à un serveur et aucun historique de pages n’est conservé.

## Installation et commandes

Prérequis : Node.js 22.12 ou ultérieur, npm et Python 3 pour le serveur de pages de référence.

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

| Commande | Usage |
| --- | --- |
| `npm run dev` | Développement Chrome en Manifest V3. |
| `npm run dev:firefox` | Développement Firefox en Manifest V3. |
| `npm run dev:edge` | Développement de la variante Edge. |
| `npm run test:watch` | Tests unitaires en continu. |
| `npm run build` | Compilation des trois variantes dans `.output/`. |
| `npm run build:chrome` | Compilation de la variante Chrome uniquement. |
| `npm run build:firefox` | Compilation de la variante Firefox uniquement. |
| `npm run build:edge` | Compilation de la variante Edge uniquement. |
| `npm run build:all` | Alias de `npm run build`. |
| `npm run zip:all` | Archives de test; aucune publication dans une boutique. |

Les manifestes sont générés par WXT. Les autorisations d’accès HTTP, HTTPS et aux fichiers locaux permettent de reprendre l’extension après une navigation, même vers un autre site. Le script est injecté uniquement dans les onglets où l’extension a été activée; les autres onglets restent inactifs. Pour les fichiers locaux, le navigateur peut demander une autorisation supplémentaire.

La permission `webNavigation` permet de repérer les iframes et leurs chargements afin d’y injecter l’analyse au besoin. Aucun historique de navigation n’est conservé.

Dans Firefox, recharger une extension existante peut ajouter les autorisations au manifeste sans les accorder. Le clic sur l’icône de l’extension demande donc l’accès aux sites HTTP et HTTPS s’il manque. Accepter cette demande permet la reprise après navigation; sans cet accès, `activeTab` permet seulement l’activation ponctuelle sur la page courante. Le bouton « Réessayer » de la page d’explication peut également demander cet accès.

## Essayer l’extension

Pour Chrome, ouvrir `chrome://extensions`, activer le mode développeur et charger le dossier `.output/chrome-mv3` avec « Charger l’extension non empaquetée ». Pour Edge, suivre le même parcours dans `edge://extensions` avec `.output/edge-mv3`. Pour Firefox, ouvrir `about:debugging#/runtime/this-firefox`, charger temporairement le fichier `.output/firefox-mv3/manifest.json`.

Servir les pages de référence :

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory tests/fixtures
```

Ouvrir `http://127.0.0.1:4173/dynamic.html`, puis activer l’extension depuis la barre du navigateur. Le bouton flottant ouvre et replie le panneau; Échap permet aussi de le fermer. « Analyser » démarre aussi le suivi si le suivi automatique est coché. Les commandes de la page permettent d’ajouter et de modifier des problèmes. Cliquer sur un résultat retrouve sa cible; une cible sous le panneau entraîne son repli, puis le bouton permet de rouvrir la liste. Replier le panneau conserve le suivi; « Arrêter et effacer » le termine et désactive la reprise automatique.

Après l’analyse, survolez un passage souligné ou un élément encadré pour lire le motif du signalement. L’infobulle indique « Erreur détectée » ou « À vérifier ». Échap la referme. La même explication figure dans la liste des résultats.

L’activation reste propre à l’onglet : après navigation ou rechargement, le bouton réapparaît et l’analyse reprend automatiquement si elle était en cours et que le suivi automatique est activé. Les résultats sont recalculés pour le nouveau document. Avant le premier clic sur « Analyser », seule l’interface est réinstallée. Le panneau reste replié sur les nouvelles pages. La fermeture de l’onglet efface son état; les nouveaux onglets ne sont pas activés automatiquement.

La case « Suivi automatique », cochée par défaut, peut être décochée pour analyser manuellement. Les modifications de la page ne déclenchent alors aucun nouveau calcul; les cibles devenues périmées sont retirées et le panneau propose « Réanalyser ». Une analyse déjà en cours peut se terminer, sans programmer de passage automatique supplémentaire. Sur une nouvelle page, le bouton reste disponible mais il faut cliquer sur « Analyser ». Recocher l’option reprend les actualisations si une analyse est déjà active. Ce choix est conservé dans le même onglet, y compris après arrêt et réactivation.

Dans le panneau de droite, « Filtres » permet de montrer ou masquer les résultats par famille (« Typographie française », « Images », « Liens et boutons », etc.) et par règle. La case de famille indique une sélection partielle; la recocher sélectionne toutes ses règles. Cocher une seule règle d’une famille masquée affiche uniquement cette règle. L’effet sur la liste et les marques est immédiat, y compris dans les iframes, sans relancer l’analyse.

Chaque case dispose d’un petit bouton « i » qui ouvre une explication de l’option et de ses limites, sans modifier sa sélection. Ces boutons fonctionnent aussi au clavier avec Entrée ou Espace; Échap referme l’explication en conservant le panneau ouvert.

Les compteurs indiquent les signalements valides avant filtrage, même pour une règle masquée; le bilan indique combien sont affichés sur le total. Les contrôles du périmètre choisi continuent de tourner pour garder les résultats masqués à jour. Si aucun type n’est sélectionné ou si des problèmes sont masqués, le panneau le précise.

Les derniers filtres et le mode de suivi deviennent les préférences par défaut des nouveaux onglets et des prochaines sessions du navigateur. Un onglet déjà activé garde ses propres choix après navigation, rechargement et arrêt du suivi. Fermer un onglet efface son état de session mais conserve les préférences locales. Celles-ci ne réactivent jamais un onglet et ne contiennent aucun texte, résultat ou URL. Les anciens filtres par famille restent compatibles.

Une page protégée produit un indicateur sur l’action du navigateur. Le clic suivant ouvre une explication indépendante de la page. Les autorisations des fichiers locaux et du mode privé restent à vérifier dans chaque navigateur.

Les iframes HTML accessibles sont analysées avec la page : même site, autre origine autorisée, `srcdoc` et cadres imbriqués. Le panneau reste unique; les résultats des cadres portent la mention « Iframe » et leur titre. Le clic sur un résultat fait défiler les cadres parents puis retrouve la cible à l’intérieur. Les filtres, le mode manuel et l’arrêt s’appliquent à tous les cadres. Les ajouts, retraits, navigations et modifications sont suivis; les cadres masqués et leurs descendants ne sont pas affichés dans les résultats. Un cadre inaccessible ou non HTML est annoncé comme une limite de couverture, sans bloquer les autres résultats. Essayer `http://127.0.0.1:4173/frames.html` pour ce parcours.

Sur `coursebuilder.centrefran.co`, seuls le document de l’iframe `id="editorFrame"` et ses repères sont analysés. L’interface du site, les autres iframes et les cadres imbriqués sont exclus. Le panneau reste dans la page principale. Si ce cadre est absent, l’extension ne lance aucune analyse de la page principale.

Dans **Filtres → Iframes à vérifier**, l’option **Exclure les iframes H5P et médias** ignore le contenu des cadres de `lecentrefranco1.h5p.com` et `media.centrefran.co`, ainsi que leurs descendants. Cocher cette option retire leurs résultats et repères; la décocher les inclut à nouveau (en suivi manuel, relancer l’analyse). Elle est désactivée par défaut et mémorisée par onglet ainsi que pour les nouveaux onglets et sessions. La restriction à `editorFrame` sur CourseBuilder continue de s’appliquer.

L’exclusion vérifie l’URL chargée et l’attribut `src` de chaque iframe, y compris lorsqu’elle est imbriquée dans `editorFrame`, utilise `srcdoc` ou charge ensuite une autre URL. Les changements de `src` sont suivis pendant l’analyse.

## Afficher les textes alternatifs

Dans « Repères », cocher « Textes alternatifs des images ». Les étiquettes se superposent aux images sans modifier leur contenu ni bloquer leurs liens.

| Attribut `alt` | Présentation |
| --- | --- |
| Absent | Contour rouge épais en tirets, hachures légères et étiquette « alt manquant ». |
| Vide ou composé uniquement d’espaces | Contour bleu pointillé et étiquette « alt="" »; les espaces seuls sont précisés. |
| De 1 à 3 mots inclus | Contour orange et étiquette « alt court », avec le nombre de mots et le texte. |
| Plus de 3 mots | Contour discret et texte alternatif affiché. |

Les espaces Unicode séparent les mots; les apostrophes et traits d’union ne les séparent pas. Un alt vide peut être intentionnel pour une image décorative; un texte court n’est pas automatiquement incorrect. L’outil n’ajoute aucun résultat aux contrôles et ne change pas leurs compteurs.

Il fonctionne avant « Analyser », indépendamment des filtres et du mode de suivi, dans la page et les iframes HTML accessibles. Les changements d’attribut, les ajouts et retraits d’images sont suivis tant qu’il est activé. Les images masquées sont exclues et seules les images visibles dans la fenêtre portent des étiquettes. Les repères suivent le défilement, le redimensionnement et le chargement des images. Une étiquette peut dépasser une petite image pour rester lisible. Une image sans rectangle visible ne reçoit pas d’étiquette.

Le choix est mémorisé par onglet et comme préférence locale. Fermer le panneau conserve les étiquettes; décocher l’outil ou « Arrêter et effacer » les retire. Une nouvelle activation après un arrêt garde l’outil désactivé. La page `http://127.0.0.1:4173/image-alts.html` permet de vérifier les quatre présentations.

## Affichage des niveaux de titres

Dans « Repères », cocher « Niveaux de titres (H1–H6) ». Un badge violet indique la balise HTML de chaque titre visible, avec un contour pour le localiser, même avant « Analyser ». Le niveau reflète la structure HTML et non la taille visuelle du texte. Les titres ARIA sans balise h1 à h6 ne sont pas inclus.

L’outil suit les ajouts, changements de niveau, masquages, défilements et redimensionnements, dans la page et les iframes accessibles. Il reste indépendant des filtres et du suivi automatique. Les liens des titres restent utilisables et le contenu du site est préservé. Le choix est mémorisé; fermer le panneau conserve les badges, décocher l’option ou « Arrêter et effacer » les retire. La page `http://127.0.0.1:4173/heading-levels.html` présente les six niveaux et un titre dans un conteneur défilant.

## Affichage de l’ordre de tabulation

Dans « Repères », cocher « Ordre de tabulation ». Les badges turquoise numérotent les éléments dans l’ordre de Tab estimé pour le document, avec les tabindex positifs en premier puis l’ordre du DOM. L’élément qui a le focus reçoit un contour orange. Les zones masquées, `inert`, les contrôles désactivés et les tabindex négatifs sont exclus. Les groupes radio gardent l’élément coché, ou le premier élément éligible si aucun n’est coché; les fieldsets désactivés et leur première légende sont pris en compte.

Chaque iframe accessible a sa propre séquence marquée « Cadre · n »; les nombres ne constituent pas un parcours global entre documents. Le Shadow DOM, les redirections de focus par script et les préférences de navigation du navigateur peuvent modifier le parcours réel. L’outil ne déplace pas le focus, ne clique pas et ne soumet aucun formulaire. Il fonctionne avant analyse, suit les changements et le défilement, conserve le choix et se nettoie à la désactivation ou à l’arrêt, comme les deux autres outils.

## Listes consécutives et corrections

Les contrôles de listes consécutives visent deux `<ul>` ou deux `<ol>` de même parent, séparées seulement par des espaces ou commentaires. Les paires mixtes `ul → ol` et `ol → ul` sont acceptées. Un texte significatif ou un autre élément interrompt la succession. Trois listes de même type successives produisent deux paires. Chaque règle a son filtre et son compteur avant filtrage dans « Structure du contenu ».

Chaque résultat retrouve la première liste et marque les deux listes avec des repères « Liste 1 » et « Liste 2 ». « Voir la deuxième liste » rejoint directement la seconde. Les mutations invalident les paires périmées; en mode automatique, les résultats sont recalculés. Les listes masquées ou éditables sont exclues. Le même fonctionnement couvre les iframes accessibles. Les listes ne sont pas fusionnées automatiquement.

Les résultats d’espaces insécables proposent « Insérer l’espace insécable ». Ce clic insère une espace insécable U+00A0 ou remplace le séparateur fautif par ce caractère, puis réanalyse le document concerné, même si le suivi automatique est désactivé. La cible et le contenu attendu sont revérifiés avant toute écriture. Les nœuds de texte sont modifiés sans remplacer le HTML ni retirer les balises entre lesquelles le séparateur peut être réparti. Les contrôles d’images et de listes ne proposent pas cette correction.

« Annuler la dernière correction » restaure les caractères précédents si les nœuds et le contexte corrigé n’ont pas changé. Sinon, l’annulation est refusée et le contenu actuel est conservé. Les corrections de la page et des iframes s’annulent dans l’ordre inverse de leur application. L’historique conserve au maximum 50 corrections en mémoire dans la session, sans stockage de texte ou envoi à un serveur. Un arrêt, une navigation ou la destruction de la session efface cet historique; arrêter ne défait pas les changements déjà appliqués. Les modifications concernent uniquement la page chargée, sans enregistrement dans le CMS ou les fichiers sources; elles disparaissent au rechargement du document. La correction groupée reste une évolution ultérieure.

Essayer `http://127.0.0.1:4173/lists-and-fixes.html` pour les listes, les textes entre balises et les corrections dans une iframe d’autre origine.

## Conventions CQ ajoutées

Ces contrôles locaux s’appliquent aussi aux iframes accessibles. Les filtres « Typographie française » et « Structure du contenu » regroupent désormais les règles élargies.

| Contrôle | Portée |
| --- | --- |
| Styles en ligne | Attribut `style` sur `span`, `strong`, `em`, `p`, y compris `white-space: nowrap` seul et les paragraphes de `.d2l-cplus-layout`. |
| Sauts de ligne | Quatre règles : début/fin de `p` et de `li`, en ignorant espaces, commentaires et enveloppes inline. Un saut au milieu du texte est accepté. |
| Listes | `ul → ul` et `ol → ol` seulement; même parent, séparées uniquement par espaces ou commentaires. Navigation vers les deux listes, sans fusion. |
| Apostrophes | Apostrophe droite entre lettres en français déclaré/hérité, ou français de repli. Code, URL et zones éditables exclus. Signalement seul. |
| Alt | Plus de 240 caractères Unicode décodés; valeurs isolées `Décoratif` / `Décorative` après retrait des espaces extérieures. Pas de correction automatique. |
| H1 multiples | Chaque H1 rendu est repéré si le document en contient plusieurs. Chaque iframe est comptée séparément. |
| Petit texte | Taille calculée inférieure à 12 px CSS sur les éléments contenant directement du texte; styles hérités inclus. Code, exposants, indices, zones éditables et éléments `aria-hidden` exclus. |
| Plein écran | Correspondance de `data-target` avec un média du même composant `.storyline-v2CelMed`, `.fullimg-v2CelMed` ou `.mediaImg-v2CelMed`. Cibles absentes, incohérentes ou ambiguës signalées; aucun clic ni contrôle UUID. |
| Creator+ | Enveloppe `span.mce-nbsp-wrap` contenant une espace insécable dans une propriété reconnue de `.d2l-element`. Un résultat localise chaque propriété concernée, sans nettoyage automatique. |
| Nouvel onglet | `target="_blank"` sans token explicite `noopener` dans `rel`, selon la convention CQ. Aucun contrôle HTTP. |
| Espaces supplémentaires | Avant `$` après un montant et avant `–`, hors intervalles numériques et début de bloc. Correction individuelle et annulation, comme pour les six règles initiales. |

Ces signalements sont des points à vérifier selon les conventions CQ; ils ne constituent pas une conclusion automatique de non-conformité. La page `http://127.0.0.1:4173/cq.html` présente les nouveaux cas, une iframe d’autre origine et les trois composants plein écran.

## Contrôles front-end

Les contrôles front-end sont permanents, dans la page et les iframes accessibles. Ils sont inclus dès la première analyse et à la reprise après navigation. Une ancienne préférence désactivée est ignorée. Les filtres montrent ou masquent les résultats sans désactiver les contrôles; ils restent mémorisés. La commande d’analyse est en tête du panneau. L’arrêt et l’annulation se trouvent en pied de panneau.

| Domaine | Détection et niveau |
| --- | --- |
| Liens et boutons | Ancres locales sans cible et noms accessibles absents : erreurs. Liens à destination vide : à vérifier; `#` seul et JavaScript sont ignorés par ce contrôle. Les noms natifs, ARIA et contenus CSS générés sont pris en compte. |
| Références | Cibles absentes de `for`, `aria-labelledby`, `aria-describedby`, `aria-controls`, `aria-owns`, `aria-details`, `aria-errormessage` ou `aria-activedescendant` : erreurs. |
| Titres | Titre rendu sans nom accessible : erreur. Absence de h1, plusieurs h1 rendus dans un même document et sauts ascendants de niveaux : à vérifier. |
| Formulaires | Étiquettes sans champ étiquetable, champs sans nom et placeholder seul : erreurs. `aria-invalid="true"` sans message associé trouvé : à vérifier. Aucune soumission automatique. |
| Responsive | Éléments dépassant horizontalement la fenêtre courante : à vérifier. Le contenu rogné par un conteneur défilant ou masqué est pris en compte pour réduire les faux signalements. Les descendants d’une même cause ne sont pas tous répétés. |
| Images | Image terminée sans dimensions naturelles ou sans source : erreur; les images encore en chargement sont ignorées. Image au moins trois fois trop large pour son affichage et le ratio de pixels, avec au moins 600 px d’écart : à vérifier. |
| Contenu | Lorem ipsum, TODO, FIXME, TBD, texte à remplacer et contenu provisoire : à vérifier. URL explicite vers localhost, loopback, domaine local/de test ou hôte dev/staging/préproduction : à vérifier. Les liens relatifs et le seul suffixe `.dev` ne sont pas traités comme des liens de développement. |
| Publication | Titre de page absent/vide, langue HTML absente ou syntaxiquement invalide : erreurs. Directive HTML `noindex`/`none` et restrictions de zoom dans viewport : à vérifier. Les en-têtes HTTP ne sont pas inspectés. |
| Accessibilité et clavier | Tabindex positifs, contrôles ARIA hors tabulation et éléments tabulables sous aria-hidden : à vérifier. Iframes sans nom accessible : erreurs. Tableaux sans en-têtes ou associations headers/scope invalides : à vérifier. Contraste trop faible sur couleurs simples : ratio mesuré; fonds complexes : à vérifier sans ratio. Largeur ou hauteur de cible inférieure à 24 px CSS : à vérifier, sans calcul de proximité. |

Le contraste utilise 4,5:1 pour le texte courant et 3:1 à partir de 24 px, ou de 18⅔ px en gras. Les valeurs ne sont pas arrondies avant comparaison. Les images de fond, dégradés, opacités, filtres et couleurs non prises en charge sont annoncés comme à vérifier. La mesure ne couvre pas les superpositions, tous les pseudo-éléments ou les exceptions de contenu décoratif; elle n’est pas une conclusion de conformité globale. Les tableaux déclarés de présentation sont exclus du contrôle des en-têtes. Une largeur ou une hauteur de cible inférieure à 24 px CSS est signalée comme un point à vérifier, sans calcul de proximité. Les liens dans le texte courant sont exclus; les exceptions WCAG restent à examiner.

Les règles s’appuient sur les références W3C pour le [contraste](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), les [éléments tabulables sous aria-hidden](https://www.w3.org/WAI/standards-guidelines/act/rules/6cfa84/) et les [restrictions de zoom](https://www.w3.org/WAI/standards-guidelines/act/rules/b4f0c3/).

La détection reste locale, sur la page et les iframes HTML accessibles. Aucun lien externe n’est visité; aucun formulaire n’est envoyé et aucune valeur saisie dans les champs n’est incluse dans les résultats. Les chargements/erreurs d’images et le redimensionnement déclenchent une actualisation en mode automatique. Les autres changements de visibilité purement CSS restent soumis aux limites générales du suivi.

Les informations de publication et autres résultats sans cible rendue affichent leur explication dans le panneau, sans dessiner un contour sur tout le document.

Les résultats restent dans le panneau. La section « Plan des titres » a été retirée; les badges H1 à H6 restent disponibles dans les outils d’affichage. L’export HTML et son générateur ont été retirés. Aucun mode « CQ final » guidé ni liste de validation manuelle n’est ajouté.

La page `http://127.0.0.1:4173/frontend.html` fournit 18 signalements front-end par document et une iframe d’autre origine identique, soit 36 au total. Les liens, les noms accessibles, les chargements tardifs, les filtres, les compteurs et le responsive y sont reproductibles dès « Analyser ». `accessibility.html` présente les neuf nouvelles règles, avec une iframe d’autre origine et 20 signalements attendus pour ces règles, ainsi que l’outil de tabulation.

## Tests et portée de la validation

Vitest couvre les règles, les langues, les exclusions, les positions DOM, les cibles périmées, le panneau, la reprise par onglet et les courses entre analyses, mutations et arrêt. Les [pages de référence](tests/fixtures/README.md) comprennent 69 cas de détection et leurs attentes exactes, 18 scénarios dynamiques et deux tailles de page reproductibles.

Playwright charge une copie du paquet compilé dans Chromium avec un profil temporaire, sans modifier son manifeste. Le test appelle le parcours d’activation de l’arrière-plan. Ce dispositif ne valide pas le clic réel sur l’icône, l’acceptation des autorisations d’accès, ni une installation dans Firefox, Chrome ou Edge.

Le [bilan de validation](VALIDATION_PROTOTYPE.md) consigne les tests, les mesures et les vérifications encore ouvertes, en distinguant le prototype, les contrôles initiaux et leurs évolutions.

Utiliser le navigateur installé par la même version de Playwright. Un autre binaire peut être choisi explicitement avec `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. Un cache distinct peut être défini avec `PLAYWRIGHT_BROWSERS_PATH`; aucun ancien navigateur n’est sélectionné automatiquement. Le chemin et la version utilisés sont joints au rapport de chaque test. Les captures et traces des échecs restent dans `test-results/`.

## Hypothèses du prototype

Ces choix sont provisoires et ne changent pas le statut des propositions du plan :

| Sujet | Comportement essayé |
| --- | --- |
| Espaces | U+00A0 et U+202F acceptées; une suite contenant une espace sécable est signalée une fois. |
| Tabulations et retours HTML | Caractères sources conservés; les séparateurs repliés en rendu normal sont contrôlés, les retours préservés forment des frontières. |
| Mots isolés | Minuscules `à` et `y` uniquement; formes attachées par apostrophe ou tiret exclues. |
| Langue | Déclaration HTML la plus proche; valeur vide ou invalide : repli français. Le mot ou signe porteur détermine la langue de la règle. |
| Visibilité | Contenu rendu, même hors écran; exclusions `hidden`, `display:none`, `visibility:hidden`, parties fermées de `details` hors `summary`. |
| Couverture | Document principal et iframes HTML accessibles, y compris d’autres origines autorisées et les cadres imbriqués; Shadow DOM du site et PDF exclus. |
| Accentuation | 2,5 secondes après l’arrivée; une nouvelle sélection annule la précédente. |
| Mutations | Regroupement initial de 80 ms, attente maximale de 400 ms hors calcul en cours; valeurs à mesurer avant validation définitive. |

## Limites actuelles et suite

L’extension recollecte le document après les changements. En mode automatique, elle invalide immédiatement les résultats touchés et ne publie que les zones encore valides. En mode manuel, le dernier scan reste affiché avec un avis de réanalyse. La collecte et l’exécution des contrôles sont découpées pour laisser passer les interactions. Les mesures historiques sur trois ou huit contrôles ne décrivent pas l’analyse actuelle des 54 contrôles; les nouvelles mesures restent ponctuelles, sans budget garanti. Une mise à jour plus fine des zones affectées reste une piste d’optimisation. Les délais de 80/400 ms sont des réglages initiaux, pas des garanties de performance.

Les changements de classes, styles, attributs, texte et structure sont suivis. Une modification de visibilité due uniquement à CSS, sans mutation ni redimensionnement, n’est pas garantie. Une restauration de page reprend le suivi si l’onglet est toujours actif. Les pages protégées restent inaccessibles; l’état de l’onglet est conservé pour reprendre sur la prochaine page compatible. Les versions minimales, les en-têtes fixes complexes et les faux signalements sur des pages réelles restent à valider.

Le prochain jalon consolide la validation inter-navigateurs, les performances et la distribution. L’affichage des `alt`, les listes, les corrections individuelles et les contrôles front-end sont intégrés. La correction groupée reste à développer.

## Documents de référence

- [Vision](VISION_EXTENSION.md) : objectifs et périmètre.
- [Architecture](ARCHITECTURE_EXTENSION.md) : technique et ordre des jalons.
- [Plan](PLAN_EXTENSION.md) : cas de détection et critères d’acceptation.
- [WXT — Injection à la demande](https://wxt.dev/guide/essentials/scripting.html).
- [WXT — Variantes de navigateur et manifestes](https://wxt.dev/guide/essentials/target-different-browsers.html).
- [dom-accessibility-api — Calcul des noms accessibles, bibliothèque embarquée localement](https://github.com/eps1lon/dom-accessibility-api).
