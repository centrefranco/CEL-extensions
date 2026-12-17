# Plan — Extension de vérification des pages Web

Date : 19 novembre 2026  
Navigateurs : Firefox, Google Chrome et Microsoft Edge  
Statut : sept contrôles initiaux et contrôle des listes consécutives intégrés, avec filtres, compteurs, préférences, affichage des alt et corrections typographiques individuelles. Validation inter-navigateurs et budgets de performance à compléter. Voir le [README](README.md) pour l’état exécutable et les limites actuelles.

**Confirmé** désigne une décision retenue; **proposé**, une recommandation; **à définir**, un choix encore ouvert.

Ce document fait autorité pour les cas de détection et les critères d’acceptation. [VISION_EXTENSION.md](VISION_EXTENSION.md) fait autorité pour les objectifs, les usages et le périmètre; [ARCHITECTURE_EXTENSION.md](ARCHITECTURE_EXTENSION.md) pour les choix techniques et l’ordre de réalisation. Les résumés ci-dessous suivent ces décisions. Ce document est maintenu à jour et ne constitue plus une archive du plan initial.

## 1. Objectif et périmètre

Analyser la page Web consultée, signaler les images sans attribut `alt` et certaines espaces insécables manquantes dans le texte français, puis localiser visuellement chaque problème.

La première version comprend sept contrôles : un pour les images et six pour la typographie. Le profil typographique vise un usage au Québec et en Ontario. L’architecture doit permettre l’ajout de règles sans refaire l’interface ni les surbrillances.

Le périmètre couvre la vérification de la page affichée, avec actualisation automatique du contenu couvert après la première analyse. La correction du contenu, l’analyse d’un dépôt et l’exploration de plusieurs pages d’un site restent hors du périmètre de la première version.

## 2. Activation et utilisation

### 2.1. Parcours confirmé

1. L’utilisateur active l’extension depuis la barre d’outils du navigateur. Le bouton flottant apparaît en haut à droite de la page.
2. Un clic sur ce bouton ouvre le panneau à droite, par-dessus la page, sans déplacer ni réduire son contenu. Un nouveau clic le referme.
3. Le bouton « Analyser » lance l’analyse du contenu présent dans le document et démarre son suivi en direct.
4. Les résultats apparaissent dans une liste de messages courts, avec les marques des règles affichées actives sans sélection préalable. Au premier usage, toutes les règles sont affichées; les filtres conservés sont appliqués aux usages suivants.
5. Un clic sur un résultat fait défiler jusqu’à sa cible, y compris dans un conteneur défilant, puis accentue sa marque pendant 2 à 3 secondes. La marque habituelle demeure ensuite.
6. Les ajouts, modifications et suppressions du site actualisent automatiquement la liste, les compteurs et les marques, y compris après un bilan sans problème.
7. Les filtres par règle montrent ou masquent immédiatement les résultats et leurs marques. Ils restent appliqués pendant les mises à jour du site et n’arrêtent pas la détection.
8. « Réanalyser » force une analyse complète et remplace les anciens résultats et marques sans doublons. Aucun clic supplémentaire n’est requis pour les changements ordinaires du site.
9. Fermer le panneau conserve le suivi et les marques. « Arrêter et effacer » arrête le suivi, annule les travaux en attente et retire résultats et marques. Le bouton flottant demeure disponible pour relancer l’analyse.

**Activation à la demande confirmée pour la première version.** Le bouton n’est pas injecté automatiquement sur tous les sites. L’implémentation s’appuiera sur `activeTab` et l’injection de scripts, avec les adaptations nécessaires aux trois navigateurs.

### 2.2. Exigences d’interface confirmées

- Filtres d’affichage par règle, compteur total des problèmes valides, nombre de résultats affichés et compteurs par règle calculés avant filtrage. Tous les contrôles restent exécutés pendant le suivi, même si leurs résultats sont masqués.
- États « Analyse en cours… » et « Actualisation en cours… », avec prévention des doubles lancements.
- Bilan « Aucun problème détecté dans le périmètre analysé » uniquement après une analyse à jour. Si les filtres masquent tous les problèmes, afficher « Aucun résultat affiché avec ces filtres ».
- Analyse partielle et échec explicitement distingués d’un bilan sans problème; le périmètre couvert demeure indiqué.
- Conservation du suivi et des marques à la fermeture du panneau; commande « Arrêter et effacer » distincte de cette fermeture.
- Court extrait de contexte obligatoire pour chaque résultat textuel.
- Utilisation au clavier, focus visible et cohérent, fermeture avec Échap, marques contrastées avec repère complémentaire à la couleur et respect de la réduction des animations.
- Accentuation de 2 à 3 secondes, sans clignotement rapide; la valeur précise reste à choisir.

### 2.3. Erreurs d’activation

Une page protégée ou incompatible peut empêcher toute injection, donc l’affichage du panneau. L’erreur doit alors être accessible depuis l’icône de l’extension dans le navigateur : un indicateur et un titre explicite signalent le problème, puis une petite page de l’extension donne l’explication lors d’un clic. Le mécanisme exact est validé dans les trois navigateurs au prototype. L’état est propre à l’onglet et est effacé après une activation réussie ou un changement de document.

## 3. Les sept contrôles

Les sept contrôles sont confirmés. Les identifiants, les libellés et les détails explicitement marqués « proposés » restent des recommandations.

### 3.1. Images — `IMG_ALT_ABSENT`

Signaler les éléments `<img>` sans attribut `alt`, avec le message « Attribut alt absent ».

| Balisage | Résultat attendu |
| --- | --- |
| `<img src="photo.jpg">` | Signaler. |
| `<img src="photo.jpg" alt="Une rivière">` | Accepter. |
| `<img src="decoration.png" alt="">` | Accepter. |
| `<img src="photo.jpg" title="Une rivière">` | Signaler. |
| `<img src="photo.jpg" aria-label="Une rivière">` | Signaler. |

Le contrôle vérifie uniquement la présence de l’attribut, sans évaluer le texte alternatif ni le caractère décoratif de l’image.

**Proposé :** appliquer cette règle indépendamment de la langue; dans `<picture>`, contrôler seulement le `<img>`. Les arrière-plans CSS, SVG en ligne, canevas et éléments `role="img"` sont exclus de cette règle.

### 3.2. Typographie — catalogue

| Identifiant | Emplacement à vérifier | Message court |
| --- | --- | --- |
| `FR_NBSP_COLON` | Avant un deux-points de ponctuation | Espace insécable avant : |
| `FR_NBSP_QUOTE_OPEN` | Après `«` | Espace insécable après « |
| `FR_NBSP_QUOTE_CLOSE` | Avant `»` | Espace insécable avant » |
| `FR_NBSP_PERCENT` | Entre un nombre et `%` | Espace insécable avant % |
| `FR_NBSP_A_GRAVE` | Après le mot isolé `à`, lorsqu’un mot suit | Espace insécable après à |
| `FR_NBSP_Y` | Après le mot isolé `y`, lorsqu’un mot suit | Espace insécable après y |

Pour la ponctuation et le pourcentage, signaler une espace ordinaire ou une absence d’espace. Pour `à` et `y`, vérifier l’espace après un mot isolé identifiable. Appliquer les contrôles partout dans le texte, même sans coupure de ligne visible. Les espaces extérieures aux guillemets ne sont pas concernées.

**Distinction confirmée dans l’interface :** les règles après `à` et `y` doivent être identifiées comme des « Règles personnalisées ». Les conventions avant `:`, après `«`, avant `»` et avant `%` sont appuyées par les références de l’OQLF; les exigences après `à` et `y` restent propres au projet.

### 3.3. Exemples et critères de détection

`[SP]` représente une espace ordinaire et `[NBSP]` une espace insécable. L’analyse porte sur les caractères du DOM : `&nbsp;` y devient un caractère insécable, et non une chaîne à rechercher littéralement.

| Texte | Résultat attendu |
| --- | --- |
| `Attention:` ou `Attention[SP]:` | Un signalement. |
| `Attention[NBSP]:` | Accepter. |
| `«Bonjour»` ou `«[SP]Bonjour[SP]»` | Deux signalements. |
| `«[NBSP]Bonjour[NBSP]»` | Accepter. |
| `«[NBSP]Bonjour[SP]»` | Un signalement avant `»`. |
| `25%`, `25[SP]%` ou `7,5[SP]%` | Un signalement. |
| `25[NBSP]%` | Accepter. |
| `Aller à[SP]Montréal` | Signaler l’espace après `à`. |
| `Aller à[NBSP]Montréal` | Accepter. |
| `Il y[SP]retourne` | Signaler l’espace après `y`. |
| `Il y[NBSP]retourne` | Accepter. |
| `Il s’y rend` ou `Il s'y rend` | Ne pas signaler ce `y`. |
| `Voilà`, `pays` ou `Il a travaillé` | Aucun signalement lié à `à` ou `y`. |
| `à` ou `y` en fin de contenu, sans mot suivant | Ne pas demander d’espace supplémentaire. |

Ces exemples servent de critères d’acceptation. Les comportements encore proposés ou à définir sont précisés ci-dessous et en section 9.

### 3.4. Espaces et limites de reconnaissance

Cette section répond à une question simple : quels caractères doivent être acceptés entre deux mots ou avant un signe ? Une espace ordinaire permet généralement une coupure de ligne; une espace insécable garde les éléments ensemble. Une espace insécable fine a le même rôle, avec une largeur plus petite.

Les choix ci-dessous restent proposés pour le prototype et demandent confirmation. Ils ne modifient pas les critères déjà validés de la section 3.3.

**Proposé :**

- Accepter U+00A0, notamment issu de `&nbsp;` ou `&#160;`.
- Accepter aussi U+202F, l’espace insécable fine, pour les six contrôles d’insécabilité. Une éventuelle exigence de largeur formerait une règle distincte.
- Signaler une espace ordinaire même si un style CSS empêche actuellement la coupure de ligne : le contrôle porte sur le caractère.
- Regrouper une séquence d’espaces fautives en un seul résultat au même emplacement.
- Lorsque le rendu HTML transforme une tabulation ou un retour à la ligne en espace ordinaire, traiter ce séparateur comme une espace ordinaire. Conserver le lien vers tous ses caractères sources pour le marquage.
- Respecter les sauts explicites (`br`) et les ruptures de bloc : ne pas chercher un mot suivant dans le paragraphe ou la cellule d’après.
- Ne pas signaler automatiquement `àParis` ou `yretourne`, où le mot isolé ne peut pas être identifié avec certitude.
- Étendre l’exclusion de `s’y` aux autres formes attachées par une apostrophe, comme `j’y` et `n’y`.

| Exemple expliqué | Attendu proposé |
| --- | --- |
| `25[NNBSP]%`, où `[NNBSP]` représente U+202F | Accepter, car le nombre et le signe restent liés. |
| `Aller à` puis retour à la ligne HTML puis `Montréal`, affichés sur une même ligne | Un résultat sur le séparateur après `à`. |
| `<p>Aller à</p><p>Montréal</p>` | Aucun résultat après `à` : les paragraphes sont indépendants. |
| `25[SP][SP]%` | Un seul résultat pour la suite d’espaces. |

La combinaison d’espaces ordinaires et insécables au même emplacement, les majuscules et les autres formes attachées restent à préciser en section 9. Les tableaux de cas validés restent inchangés tant que ces propositions ne sont pas confirmées.

## 4. Langues et prévention des faux signalements

### 4.1. Langue applicable

**Confirmé :** utiliser la langue déclarée ou héritée; appliquer les règles françaises en l’absence de langue déclarée.

| Situation | Comportement |
| --- | --- |
| `lang="fr"`, `fr-CA`, `fr-FR` ou autre variante française | Appliquer le profil typographique du projet. |
| Langue française héritée d’un parent | Appliquer les règles françaises. |
| Autre langue déclarée ou héritée, par exemple `en` ou `es` | Ne pas appliquer les règles françaises. |
| Passage français dans une page anglaise | Appliquer les règles à ce passage. |
| Passage anglais dans une page française | Exclure ce passage. |
| Aucune langue déclarée dans la chaîne des parents | Appliquer le français par défaut. |

**Affichage confirmé :** lorsqu’un passage analysé utilise ce repli, le panneau indique « Français appliqué par défaut aux passages sans langue déclarée ». Il s’agit d’une information sur l’analyse, sans créer de résultat « Langue absente » ni prétendre avoir reconnu la langue du texte.

**Proposé :** retenir la déclaration la plus proche, reconnaître `fr` sans tenir compte de la casse et ne pas deviner la langue à partir des mots, de l’URL ou du navigateur. Pour `lang=""`, traiter la langue comme inconnue et appliquer le repli français, sans reprendre celle du parent. Le traitement des valeurs invalides reste à définir.

Le mécanisme initial utilise les attributs HTML `lang`; les en-têtes HTTP, métadonnées et `xml:lang` sont hors de ce périmètre proposé.

### 4.2. Contenu et exclusions

**Priorité confirmée :** la maîtrise des faux signalements fait partie de la validation du prototype, avant la réalisation complète de l’interface.

**Périmètre proposé :** analyser le DOM du document HTML principal au lancement, y compris le contenu déjà ajouté par JavaScript et celui situé plus bas que la fenêtre visible. **Suivi en direct confirmé :** tout contenu couvert ajouté, modifié ou retiré ensuite est automatiquement pris en compte tant que l’analyse est active. Le chargement automatique d’une page infinie n’est pas prévu; les éléments chargés par le site sont toutefois analysés à leur arrivée.

Exclusions typographiques proposées :

- `code`, `pre`, scripts, styles et contenus techniques non affichés.
- Champs de saisie et zones éditables.
- Interface de l’extension elle-même.
- URL, adresses électroniques et heures où la ponctuation a un rôle technique, par exemple `https://exemple.ca`, `mailto:contact@exemple.ca`, `%20` dans une URL et `12:30`.

Les phrases réparties entre éléments de mise en forme doivent conserver leur diagnostic :

```html
<p>Bonjour <strong>à</strong> Montréal</p>
<p>Une remise de <span>25</span>%</p>
<p>Voici le résultat <em>attendu</em>:</p>
```

**Approche retenue dans l’architecture :** reconstituer des séquences de texte par blocs cohérents, avec une correspondance vers les nœuds et positions d’origine. Respecter les ruptures de bloc, les cellules et les sauts de ligne explicites sans concaténer des zones indépendantes; annoter la langue de chaque segment pour appliquer la politique linguistique retenue.

Autrement dit, les trois exemples ci-dessus doivent donner le même diagnostic avec ou sans les balises `strong`, `span` et `em`, puis permettre de retrouver le caractère concerné. Une zone exclue doit rester une frontière explicite pour ne pas créer de fausse proximité entre les textes situés de part et d’autre.

**Contenu masqué — proposition à confirmer :** analyser le contenu rendu, même hors de la fenêtre visible; exclure le contenu sous `hidden`, `display: none`, `visibility: hidden` et les parties fermées de `details`, à l’exception de leur `summary` visible. `aria-hidden` seul ne signifie pas que le texte est visuellement masqué. L’absence temporaire de dimensions d’une image n’annule pas le contrôle de son attribut; si elle ne peut pas encore être localisée visuellement, l’indiquer et actualiser sa marque au chargement.

**Frontière de langue — proposition à confirmer :** dans `<p lang="fr">Voyage à <span lang="en">New York</span></p>`, vérifier l’espace après le `à` français en utilisant le début du passage suivant comme contexte, sans appliquer les règles françaises à l’intérieur du passage anglais. Conserver une annotation de langue par segment plutôt que perdre le voisinage du texte. Ajouter les cas inverses, notamment un signe français après un passage anglais, avant de figer cette règle.

Le périmètre inclut désormais les iframes HTML accessibles, d’une même origine ou d’autres origines autorisées, `srcdoc` et cadres imbriqués, conformément à la demande du 20 novembre 2026. Les résultats rejoignent un panneau unique et les cibles restent marquées dans leur cadre. Les ajouts, retraits et navigations sont suivis; filtres, arrêt et mode manuel restent communs. Les cadres masqués et leurs descendants sont exclus de la vue. Les cadres inaccessibles ou non HTML sont annoncés comme limites de couverture. Afficher « Page et iframes accessibles — hors Shadow DOM et PDF ». Les Shadow DOM ouverts ou fermés et lecteurs PDF intégrés demandent encore une prise en charge distincte. Les autres choix provisoires de cette section doivent être confirmés avant leur validation finale.

## 5. Interface, surbrillances et robustesse

### 5.1. Présentation du panneau

- Bouton fixe, identifiable et sans doublon; panneau isolé des styles du site.
- Largeur adaptée à la fenêtre, défilement interne, en-tête et fermeture accessibles.
- Organisation : état de l’analyse, commandes, groupes de règles, compteurs et liste dans l’ordre du document.
- Identification des règles personnalisées et indication du repli linguistique selon les décisions des sections 3 et 4.
- Filtres et compteurs obligatoires selon la section 2.2; les mises à jour préservent le focus et la sélection d’un résultat encore valide.

**À résoudre au prototype :** une cible peut être cachée sous le panneau. Essayer un mode compact ou une fermeture temporaire qui permette de voir la cible après sélection.

### 5.2. Marquage et navigation

**Exigences confirmées :**

- Pour le texte, marquer précisément l’espace fautive; si elle manque ou est trop étroite, utiliser aussi le signe ou les caractères voisins.
- Pour une image, dessiner un contour sans masquer son contenu.
- Conserver la sélection du texte et les clics du site; éviter de modifier sa structure pour chaque résultat.
- Tenir compte du défilement, du redimensionnement, du zoom, des images redimensionnées et des en-têtes fixes.
- Commencer l’accentuation à l’arrivée de la cible; une nouvelle sélection interrompt l’accentuation précédente.
- Préserver les surbrillances propres au site et retirer uniquement celles de l’extension lors du nettoyage.

### 5.3. Pages dynamiques et performance

**Confirmé :** après « Analyser », suivre automatiquement le contenu couvert. Une modification invalide immédiatement les résultats concernés, puis déclenche une nouvelle vérification des zones touchées. Les problèmes ajoutés apparaissent et les problèmes corrigés disparaissent sans action manuelle. Une cible périmée ne peut pas être sélectionnée comme si elle était encore valide.

Le suivi couvre les ajouts et suppressions de nœuds, les modifications du texte, de `alt`, de `lang` et des attributs qui déterminent les exclusions ou la visibilité retenues. Un changement sur un ancêtre doit réévaluer les descendants concernés. Une analyse vide reste suivie : une image sans `alt` ajoutée ensuite doit apparaître. Les changements propres au panneau et aux marques sont ignorés pour éviter une boucle.

Les changements rapprochés sont regroupés brièvement. Un seul traitement coordonné met à jour la collection commune à la liste, aux compteurs et aux marques. Si la page change pendant un calcul, ses résultats devenus périmés ne sont pas publiés; les zones concernées sont automatiquement reprises. Un flux continu de changements ne doit pas repousser indéfiniment toutes les mises à jour. Les résultats non affectés restent utilisables et les compteurs provisoires sont identifiés comme en cours d’actualisation.

Le redimensionnement, le défilement et le chargement d’images actualisent la géométrie des marques; une réévaluation du contenu est nécessaire si la visibilité change selon la politique retenue. La couverture des changements CSS sans mutation DOM sera vérifiée au prototype et ses éventuelles limites documentées.

Un nouveau document réinitialise la session et demande une nouvelle activation depuis le navigateur. Un remplacement de contenu au sein du même document, notamment dans une application monopage, conserve le suivi et recalcule automatiquement le contenu concerné. Fermer le panneau ne suspend pas le suivi; « Arrêter et effacer » le termine.

Sur une grande page, découper si nécessaire le travail en petits morceaux, avec de courtes pauses pour laisser le navigateur répondre aux clics et au défilement : c’est le sens de « traitement par lots ». Ce découpage technique n’exige aucun clic supplémentaire. Éviter les calculs de mise en page par caractère et regrouper les mises à jour visuelles. Si besoin, ne dessiner que les marques visibles en conservant la liste complète. Mesurer le délai jusqu’au premier bilan et celui entre un changement et son affichage; fixer les budgets au prototype et annoncer toute analyse incomplète.

### 5.4. Accessibilité confirmée

- Bouton et résultats utilisables au clavier, noms accessibles, état ouvert/fermé annoncé et focus visible.
- Gestion cohérente du focus à l’ouverture et à la fermeture; fermeture avec Échap.
- Marques contrastées sur fond clair ou sombre, avec un repère complémentaire à la couleur.
- Respect de la réduction des animations, petites fenêtres et zoom élevé.
- Panneau non modal : la page reste utilisable.

## 6. Résumé de l’architecture et des données

### 6.1. Organisation

- Base WebExtensions commune, avec Manifest V3 comme point de départ et manifestes adaptés aux différences des navigateurs, notamment pour l’arrière-plan.
- Modules séparés pour l’activation, la collecte du contenu, la langue, les règles, les résultats, les surbrillances, la navigation et l’interface.
- Une collection de résultats commune à la liste, aux compteurs et aux marques; les filtres d’affichage ne désactivent pas le moteur de contrôles.
- Chaque résultat contient : identifiant, version du contenu analysé, règle, famille, message, cible DOM ou positions de texte, langue applicable et ordre dans le document. Un extrait de contexte est obligatoire pour les résultats textuels.
- Chaque règle déclare ses contenus cibles, filtre de langue, exclusions, détection, message, type de marque et exemples de validation.

TypeScript strict, WXT/Vite, HTML/CSS/TypeScript natifs, Vitest et Playwright sont retenus dans l’architecture. Les versions minimales des navigateurs et les adaptations exactes restent à fixer au prototype.

### 6.2. Surbrillances à prototyper en priorité

**Ordre confirmé :** valider ensemble la détection, les surbrillances et la navigation avant de construire le panneau complet.

Tester l’API CSS Custom Highlight pour les plages de texte, qui permet un marquage sans modifier la structure du document. Vérifier son fonctionnement dans l’extension sur les trois navigateurs et les versions retenues. Une couche de dessin superposée reste une alternative à évaluer selon les résultats du prototype.

Tester séparément les styles du panneau dans son Shadow DOM et les styles `::highlight()` appliqués au texte du document. Utiliser des noms propres à l’extension et supprimer uniquement ses entrées : ne pas vider globalement `CSS.highlights`. Inclure une page qui possède déjà ses propres surbrillances.

Pour les images, évaluer des contours fondés sur leurs rectangles visibles. Le choix doit préserver les interactions et la précision du marquage, y compris lorsque le texte traverse plusieurs éléments ou que la page change. L’interface est isolée dans un Shadow DOM, conformément à l’architecture retenue.

### 6.3. Permissions et données

Prévoir `activeTab`, `scripting` et `storage` pour l’activation à la demande et les préférences. Le script WXT est déclaré avec `registration: 'runtime'` et injecté depuis l’action du navigateur. Les pages internes ou protégées doivent produire un message explicite accessible hors de la page selon la section 2.3. Vérifier séparément les fichiers locaux, le mode privé et les pages des boutiques.

**Fonctionnement local confirmé :** aucun envoi du contenu des pages à un serveur, aucun compte ni service d’IA. Conserver les résultats dans l’onglet courant et les préférences, dont les filtres d’affichage, dans le stockage local de l’extension, sans historique automatique des textes ou des sites consultés. Les références DOM ne sont pas persistées après une navigation.

## 7. Réalisation

### Étape 1 — Préparer les cas et les choix du prototype

Créer des pages de démonstration couvrant les sept contrôles, cas corrects et incorrects, exclusions, langues imbriquées, texte réparti entre balises, images et contenu modifiable. Ajouter un conteneur défilant, une cible susceptible d’être cachée par le panneau, des surbrillances du site et des ajouts/modifications/suppressions commandables. Inclure une page courante et une grande page reproductible pour les mesures.

Fixer les comportements nécessaires aux essais parmi les questions de la section 9, en distinguant les choix provisoires des décisions définitives.

Écrire dès cette étape les premiers tests unitaires et de correspondance entre le texte et ses positions DOM. Pour chaque cas, noter les résultats attendus, leur nombre et leurs cibles précises. Les propositions non confirmées restent identifiées comme telles dans les cas du prototype.

**Critère de sortie :** cas de référence et attentes écrits, premiers tests exécutables, choix provisoires identifiés et pages de mesure reproductibles.

### Étape 2 — Valider détection, marquage et navigation ensemble

**Premier jalon confirmé :** un prototype minimal qui détecte un problème, le marque au bon endroit, permet de le retrouver et actualise ses résultats automatiquement quand la page change, avant le panneau complet.

Tester notamment `<strong>à</strong> Montréal`, un pourcentage séparé par une balise, les langues imbriquées, le défilement interne, les ajouts après zéro résultat et les changements pendant le calcul. Comparer les approches de surbrillance, vérifier leur coexistence avec celles du site, le retour d’erreur sans injection et les faux signalements sur des pages réelles, dans les trois navigateurs. Écrire les tests correspondants pendant ce travail.

**Critère de sortie :** détection, ciblage exact, navigation et actualisation automatique démontrés pour alt absent, pourcentage et à; approche de marquage et versions minimales retenues; limites identifiées. Noter les mesures de durée initiale, de délai d’actualisation et de réactivité sur les pages de référence, puis fixer des budgets chiffrés et un délai maximal de regroupement pour la suite. Le prototype peut commencer avec ces trois règles représentatives.

### Étape 3 — Compléter les règles et l’interface

Étendre le moteur aux sept contrôles avec leurs tests, puis intégrer bouton, panneau, analyse/réanalyse, suivi en direct, liste et états. Intégrer les filtres d’affichage, les compteurs cohérents, les extraits et la commande d’arrêt. Vérifier clavier, focus conservé pendant les mises à jour et cohabitation avec le site.

**Critère de sortie :** sept contrôles conformes aux cas validés; tous les états obligatoires présents; liste, compteurs et marques cohérents après filtrage et changement du contenu; arrêt et nettoyage vérifiés.

### Étape 4 — Vérifier et préparer la distribution

Exécuter les critères de la section 8 sur Firefox, Chrome et Edge. Produire les paquets issus de la même base de code, les instructions d’installation et les limites connues. La publication dans les boutiques reste une étape distincte.

**Critère de sortie :** tests existants réussis, parcours d’extension installée validés dans les trois navigateurs, budgets fixés au prototype respectés, paquets installables et limites documentées. Cette étape complète les tests écrits et exécutés pendant les étapes précédentes.

## 8. Validation

Les tableaux de règles et de langues constituent les critères de détection, sous réserve des choix encore proposés. Compléter la validation par les scénarios suivants sur les trois navigateurs :

| Scénario | Attendu |
| --- | --- |
| Activation depuis le navigateur, puis activations répétées | Bouton présent sur la page compatible, sans doublon. |
| Ouverture et fermeture du panneau | Même bouton; contenu de la page ni déplacé ni réduit. |
| Analyse avec plusieurs problèmes | Liste et marques des règles affichées actives sans sélection préalable; toutes les règles affichées au premier usage, puis filtres conservés respectés. |
| Sélection d’un résultat hors de la fenêtre ou dans un conteneur défilant | Cible visible, puis accentuation de 2 à 3 secondes et retour à la marque permanente. |
| Sélections rapprochées | Seule la dernière cible reste accentuée. |
| Réanalyse complète forcée | Aucun doublon; anciens résultats remplacés; un calcul précédent ne peut pas republier ses résultats après remplacement. |
| Aucun problème dans une analyse à jour | Bilan explicite limité au périmètre couvert; le suivi reste actif. |
| Ajout d’une image sans alt après zéro résultat | Nouveau résultat et marque apparaissent automatiquement; compteurs mis à jour. |
| Ajout, modification ou suppression d’un passage | Liste, compteurs et marques actualisés sans clic; cibles périmées inutilisables dès détection du changement. |
| Modification de alt ou de lang, y compris sur un ancêtre | Contrôles concernés recalculés automatiquement avec les nouveaux attributs. |
| Changements pendant un calcul ou rafales prolongées | Aucun résultat calculé sur un contenu périmé publié comme valide; reprise automatique et absence de report indéfini des mises à jour. |
| Filtre modifié, y compris pendant une actualisation | Liste et marques filtrées immédiatement; nombre affiché, total et compteurs par règle cohérents; les nouvelles détections respectent les filtres. |
| Tous les problèmes masqués par les filtres | Message « Aucun résultat affiché avec ces filtres », sans présenter le total comme nul. |
| Panneau fermé puis rouvert | Suivi et marques conservés; résultats actualisés au retour. |
| Arrêter et effacer, puis relancer | Observateurs, calculs et temporisations arrêtés; résultats et marques retirés; aucune republication tardive; une seule session au redémarrage. |
| Liens, boutons et sélection de texte sous les marques | Interactions préservées. |
| Même texte à plusieurs largeurs de fenêtre | Même diagnostic pour le même contenu couvert; si la politique retenue exclut du contenu devenu masqué, couverture et résultats sont actualisés. |
| Texte réparti entre balises ou langues différentes | Diagnostic conservé pour les mises en forme; langue respectée à chaque passage. |
| Règles après `à` et `y` | Identifiées dans l’interface comme personnalisées. |
| Résultats textuels au message identique | Extraits de contexte permettant de distinguer les occurrences. |
| Surbrillances préexistantes du site | Préservées après analyse, actualisation et arrêt de l’extension. |
| Focus et résultat sélectionné pendant une mise à jour | Focus préservé; sélection maintenue si la cible reste valide, sinon état annoncé sans déplacement arbitraire du focus. |
| Passage analysé sans langue déclarée | Repli français indiqué, sans résultat supplémentaire « Langue absente ». |
| Clavier, zoom, réduction des animations et page longue ou dynamique | Interface utilisable, marques correctes et limites d’analyse explicites. |
| Page protégée sans injection possible | Indicateur et explication accessibles depuis l’icône du navigateur. |
| Zone non couverte, analyse partielle ou échec | Périmètre et état explicites, sans bilan suggérant une analyse complète réussie. |
| Nouveau document ou changement dans une application monopage | Nouveau document : session réinitialisée et nouvelle activation requise; même document : suivi conservé et contenu recalculé. |
| Pages de référence courante et longue | Durée initiale, délai d’actualisation et réactivité mesurés; respect des budgets chiffrés fixés au prototype. |

Vérifier également l’installation et les permissions propres à chaque navigateur. Ces validations restent à exécuter.

### 8.1. Outil d’affichage des alt — demande du 21 novembre 2026

L’outil indépendant des contrôles affiche le texte alternatif sur chaque image visible du document et des iframes accessibles. Une case permet son activation avant toute analyse. Un attribut absent reçoit un repère rouge fort; un alt vide ou ne contenant que des espaces, une information bleue; un texte de 1 à 3 mots inclus, un repère orange moyen; au-delà, une étiquette sobre. Le nombre de mots repose sur les séparateurs d’espacement Unicode, sans découper apostrophes ni traits d’union. Les textes courts sont à vérifier, sans être automatiquement déclarés incorrects.

Critères : texte affiché comme texte et jamais interprété comme HTML; compteurs des contrôles inchangés; filtres et mode manuel sans effet sur l’outil; suivi des modifications de `alt`, ajouts, retraits et visibilité; position correcte au défilement et redimensionnement; liens sous les étiquettes utilisables; choix conservé par onglet et entre sessions; retrait intégral à la désactivation et à l’arrêt, sans réapparition tardive. Une petite image peut recevoir une étiquette dépassante pour rester lisible; une image sans rectangle visible ne reçoit pas d’étiquette.

### 8.1 bis. Outil d’affichage des niveaux de titres

Une case « Afficher les niveaux des titres (H1–H6) », avec son aide « i », superpose les niveaux HTML sur les titres visibles de la page et des iframes accessibles. Le niveau est celui de la balise, sans déduction par la taille visuelle ni ajout des rôles ARIA. Les repères suivent mutations, visibilité et défilement sans modifier le contenu ou intercepter les liens. Activation avant analyse, indépendance des filtres et du rescan, mémorisation par onglet et entre sessions, coexistence avec les alt et nettoyage à la désactivation et à l’arrêt sont requis.

### 8.2. Listes consécutives — `STRUCT_CONSECUTIVE_UL`

Détecter deux `<ul>` connectées et visibles, de même parent, séparées uniquement par des espaces ou commentaires. Exclure les listes masquées ou éditables. Un texte significatif, un autre élément ou un changement de parent interrompt la succession. Trois listes produisent deux paires. Le message est « Deux listes à puces consécutives »; l’extrait distingue leurs contenus. Marquer les deux listes et permettre de rejoindre la première depuis le résultat, puis la seconde par « Voir la deuxième liste ». Ne pas fusionner les listes.

Le filtre de structure, son compteur avant filtrage et ses préférences sont indépendants des images et de la typographie. Le contrôle s’applique sans condition de langue et dans les iframes accessibles. Une modification de contenu ou de succession invalide immédiatement la cible en suivi automatique; les résultats sont recalculés sans doublons.

### 8.3. Corrections typographiques individuelles

Chaque résultat valide des six règles d’insécabilité propose « Corriger ». Insérer U+00A0 à l’emplacement manquant ou remplacer le séparateur fautif par U+00A0. Revérifier le diagnostic, la langue, les exclusions, les nœuds et le texte attendu avant application. Modifier seulement les caractères sources, en conservant les balises et leurs écouteurs, même si le séparateur traverse plusieurs nœuds. Réanalyser après correction ou annulation, y compris en mode manuel. Aucun remplacement groupé ni correction de listes ou d’images dans cette étape.

« Annuler la dernière correction » restaure la valeur précédente uniquement si les nœuds, leurs parents et le texte du bloc correspondent encore au contenu corrigé. Sinon, conserver intégralement le contenu actuel et expliquer le refus. L’ordre des 50 dernières corrections est commun à la page et aux iframes; une commande de cadre périmée, arrêtée ou destinée à un autre document est refusée. L’historique reste en mémoire, disparaît à l’arrêt ou à la fin de la session et ne conserve aucun texte dans le stockage de l’extension. Les changements ne concernent que le document chargé.

### 8.4. Contrôles front-end permanents — sans parcours guidé

Les 54 règles du catalogue sont exécutées dès la première analyse, dans la page et les iframes accessibles. Il n’existe plus d’option de périmètre ni de préférence permettant de désactiver les contrôles front-end. Une ancienne préférence désactivée est ignorée. Les filtres, conservés, influencent seulement l’affichage. Les familles et niveaux sont définis dans le [README](README.md#contrôles-front-end), et les identifiants dans `checks/frontend/catalogue.ts`. Un défaut détectable reçoit « Erreur détectée »; une hypothèse contextuelle reçoit « À vérifier ». Aucun signalement de contexte n’est corrigé automatiquement.

Vérifier les ancres locales (y compris fragments encodés et anciennes ancres nommées), les noms accessibles réels des liens/boutons/champs, les références et étiquettes invalides, les titres vides et niveaux, les erreurs annoncées de formulaires, les débordements tenant compte des conteneurs rognés, les images chargées/en erreur/surdimensionnées, les marqueurs provisoires, les hôtes de développement explicites et les métadonnées HTML de publication. Ne pas visiter les liens, soumettre les formulaires ni lire leurs valeurs dans les extraits. Ne pas déclarer automatiquement une absence de h1, un saut de niveau, un noindex ou un débordement intentionnel comme non-conforme.

La section « Plan des titres », sa collecte et son transport ont été retirés. Les badges H1 à H6 restent disponibles indépendamment. Les diagnostics suivent les mutations, les filtres, la reprise et les identités de document des iframes. Revalider avant navigation. Les chargements d’images et redimensionnements sont suivis après analyse; un traitement annulé ne republie pas après arrêt.

L’export HTML, son générateur, sa commande et ses tests ont été supprimés. Les extraits excluent les valeurs des champs, y compris lorsqu’un titre contient un contrôle. Les bilans non à jour/partiels sont annoncés. Ne pas ajouter de mode CQ guidé, de checklist manuelle ni de statut laissant penser que ces vérifications ont été effectuées.

### 8.5. Accessibilité et clavier — compléments avant livraison

Les neuf règles supplémentaires couvrent les tabindex positifs, les contrôles ARIA hors tabulation, les éléments tabulables sous aria-hidden, le contraste simple et celui à vérifier, les petites cibles, les iframes sans nom, les tableaux sans en-têtes ou avec associations déclarées invalides, et les restrictions de zoom. Les cas contextuels restent « À vérifier ». Le contraste simple fournit un ratio; une image de fond, un dégradé ou un effet ne reçoit pas de ratio inventé. Une largeur ou une hauteur de cible inférieure à 24 px CSS est signalée comme un point à vérifier, sans calcul de proximité. Les liens dans le texte courant sont exclus; les exceptions WCAG restent à examiner. Les tableaux de présentation sont exclus du contrôle des en-têtes.

L’outil « Afficher l’ordre de tabulation » possède une case et une aide « i ». Il fonctionne avant analyse, conserve le choix et couvre les iframes accessibles. Les numéros sont locaux à chaque document; les cadres affichent « Cadre · n ». Les tabindex positifs précèdent l’ordre DOM, les groupes radio n’ont qu’un arrêt, les champs désactivés et zones inert sont exclus. Les repères suivent mutations, focus, défilement et redimensionnement sans intercepter les clics ni déplacer le focus. Les scripts, le Shadow DOM et les préférences du navigateur restent des limites explicites. Nettoyer à la désactivation, à l’arrêt et à la destruction.

## 9. Choix encore ouverts

| Sujet | Proposition ou question à trancher |
| --- | --- |
| Espaces Unicode | Confirmer l’acceptation proposée de U+00A0 et U+202F; préciser les mélanges d’espaces ordinaires et insécables. |
| Tabulations et retours à la ligne HTML | Confirmer les exemples et le traitement proposés en section 3.4 selon le rendu. |
| `À` et `Y` majuscules | Les inclure selon le contexte, à confirmer. |
| Formes attachées | Étendre l’exclusion à `j’y`, `n’y`; préciser `vas-y` et les apostrophes inhabituelles. |
| `<<` et `>>` littéraux | Décider s’ils doivent être contrôlés séparément des guillemets français. |
| Langue vide ou invalide | Repli français proposé pour `lang=""`; traitement des valeurs invalides à définir. |
| Exclusions et contenu masqué | Confirmer les propositions de la section 4.2 et vérifier les changements de visibilité pendant le suivi. |
| Frontières entre langues | Confirmer le traitement proposé des voisins de langue différente, sans appliquer les règles françaises aux passages étrangers. |
| Couverture du document | Valider le document principal et les iframes accessibles, y compris d’autres origines et les cadres imbriqués; annoncer les cadres refusés et les limites pour Shadow DOM et PDF. |
| Cible sous le panneau | Choisir un mode compact ou une fermeture temporaire après essai. |
| Réactivité | Fixer les délais de regroupement, le délai maximal sous changements continus et les budgets de performance au prototype. |
| Accentuation | Choisir la durée précise entre 2 et 3 secondes. |
| Présentation | Nom, icône et couleurs. |
| Compatibilité | Versions minimales et adaptations de manifestes après essais; langage et outillage déjà retenus dans l’architecture. |

Les évolutions possibles — nouvelles règles, export, exclusions persistantes, autres profils linguistiques ou couverture étendue — seront traitées séparément. Le suivi en direct est confirmé pour la première version.

## Conventions CQ confirmées — 23 novembre 2026

Le catalogue compte désormais 54 contrôles. Les règles détaillées et leurs limites figurent dans [README — Conventions CQ ajoutées](README.md#conventions-cq-ajoutées). Les critères d’acceptation supplémentaires sont :

- Signaler `style` sur span/strong/em/p, y compris nowrap seul et les paragraphes Creator+; conserver les exclusions générales de contenu.
- Reconnaître les br aux deux extrémités de p et li, même enveloppés dans des balises inline; préserver les br internes.
- Signaler les paires ul/ul et ol/ol de même parent; ignorer ul/ol, ol/ul et les listes imbriquées.
- Détecter les apostrophes droites entre lettres dans les passages français, y compris entre balises et après décodage HTML; aucune correction.
- Accepter un alt de 240 caractères et signaler 241; compter les caractères Unicode décodés. Signaler uniquement les libellés isolés « Décoratif » et « Décorative », sans vider l’attribut.
- Compter les H1 rendus par document et permettre leur localisation. Vérifier la taille de texte calculée, y compris héritée, sous 12 px CSS.
- Comparer les cibles plein écran au média du même composant, sans imposer un format UUID ni cliquer.
- Limiter les enveloppes insécables Creator+ aux propriétés reconnues de d2l-element; signaler sans nettoyer.
- Vérifier le token explicite noopener pour les nouveaux onglets selon la convention CQ.
- Détecter les espaces avant dollar et demi-cadratin en français, avec exceptions techniques et intervalles numériques; correction individuelle et annulation dans la page et les cadres.
- Intégrer tous les résultats au suivi, aux filtres, à la revalidation des cibles et aux iframes accessibles. Les règles d’inspection et les apostrophes sont des points à vérifier.

## 10. Références

- [OQLF — Espacement avant et après les signes de ponctuation et les symboles](https://vitrinelinguistique.oqlf.gouv.qc.ca/index.php?id=22039).
- [OQLF — Contextes exigeant une espace insécable](https://vitrinelinguistique.oqlf.gouv.qc.ca/24566/la-typographie/espacement/contextes-exigeant-une-espace-insecable).
- [MDN — Construire une extension compatible avec plusieurs navigateurs](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Build_a_cross_browser_extension).
- [Microsoft — Porter une extension Chrome vers Edge](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/port-chrome-extension).
- [MDN — Clé de manifeste background](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background).
- [MDN — Attribut HTML lang](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/lang).
- [Chrome for Developers — Permission activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).
- [MDN — CSS Custom Highlight API](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API).
