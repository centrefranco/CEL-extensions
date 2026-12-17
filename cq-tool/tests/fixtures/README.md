# Pages de référence

Ces pages sont autonomes et utilisent uniquement des images en URI `data:`. Elles peuvent être servies par le serveur de tests du projet ou ouvertes localement. Elles ne chargent aucun service externe. Les textes de commande et les titres de présentation sont en anglais déclaré pour éviter de créer des résultats typographiques parasites.

## Détection et positions DOM

`cq.html` couvre les conventions CQ supplémentaires : styles en ligne, br aux extrémités, listes de même type, apostrophes françaises, alt longs/décoratifs, H1 multiples, petit texte, plein écran Storyline/FullImg/MediaImg, Creator+, noopener et espaces avant dollar/demi-cadratin. Une iframe d’autre origine répète les cas; les listes mixtes et le texte anglais servent de témoins sans signalement. Les images sont intégrées et aucun lien externe n’est visité par les tests. Les parcours vérifient aussi les corrections de séparateurs et l’annulation entre documents.

`cases.html` contient **69 cas**, identifiés par un attribut `data-case` stable. `expectations.json` décrit les résultats attendus de chaque cas, y compris ceux qui n'en produisent aucun.

Chaque cible textuelle fournit un sélecteur de document, son `textContent` exact et les positions `start`, `end` et `anchor`, en unités **UTF-16**. `[start, end)` couvre le séparateur fautif dans ce texte; les positions sont égales si l'espace manque. `anchor` désigne le signe ou le mot auquel la règle s'applique. Le cas `utf16-percent` place un emoji avant le nombre pour vérifier les positions à travers une paire de substitution. Une cible image fournit son sélecteur.

Les frontières entre paragraphes, cellules, `br` et zones exclues font partie des cas. La correspondance vers le DOM doit continuer à retrouver le bon séparateur à travers `strong`, `span` et `em` sans relier des passages indépendants.

| Contrôle | Cas confirmés | Cas provisoires | Total |
| --- | ---: | ---: | ---: |
| `IMG_ALT_ABSENT` | 3 | 3 | 6 |
| `FR_NBSP_COLON` | 5 | 7 | 12 |
| `FR_NBSP_QUOTE_OPEN` | 2 | 0 | 2 |
| `FR_NBSP_QUOTE_CLOSE` | 3 | 0 | 3 |
| `FR_NBSP_PERCENT` | 5 | 3 | 8 |
| `FR_NBSP_A_GRAVE` | 2 | 3 | 5 |
| `FR_NBSP_Y` | 1 | 0 | 1 |
| **Total** | **21** | **16** | **37** |

Le statut `confirmed` reprend les comportements déjà validés dans les spécifications. Le statut `provisional` indique une hypothèse de prototype; réussir ces cas ne transforme pas ces hypothèses en décisions fonctionnelles définitives.

Hypothèses utilisées pour les cas provisoires :

- U+00A0 et U+202F sont acceptés pour l'insécabilité.
- Une suite fautive produit un seul résultat sur tout le séparateur source. Une espace ordinaire mêlée à une insécable reste signalée.
- Les tabulations et retours à la ligne repliés par le rendu normal sont des séparateurs ordinaires; leurs caractères sources sont conservés pour le ciblage.
- Seuls les mots isolés minuscules `à` et `y` sont contrôlés. Les formes avec apostrophe ou tiret sont exclues; `<<` et `>>` ne sont pas traités comme des guillemets français.
- La déclaration `lang` la plus proche s'applique, sans tenir compte de la casse. Une valeur vide ou invalide utilise le repli français au lieu de reprendre celle du parent.
- Les passages visuellement masqués et les régions éditables sont exclus. `aria-hidden` seul ne rend pas un passage visuellement masqué. Une image sans dimensions conserve son résultat de présence d'attribut.
- Un mot d'une autre langue peut servir de contexte au mot ou signe français voisin; les règles françaises ne sont pas appliquées aux ancres étrangères.

`fallback.html` vérifie séparément l'absence réelle de langue déclarée dans toute la chaîne des ancêtres. Il attend un résultat de pourcentage et l'information de repli linguistique, sans résultat supplémentaire « Langue absente ». Les attentes se trouvent dans `fallback-expectations.json`.

## Changements et navigation

`dynamic.html` commence avec **zéro résultat**. Son contenu contrôlable est dans `#dynamic-area`. Les commandes sont aussi accessibles au clavier via de vrais boutons. Pour les tests navigateur, `window.fixture.run(nom)` exécute une opération sans dépendre des modules de l'extension.

`dynamic-expectations.json` contient **18 scénarios**, chacun commençant par `window.fixture.run('reset')`. Il décrit les séquences de commandes et leurs résultats finaux précis. Les scénarios couvrent les ajouts après zéro résultat, la suppression et la correction des cibles, `alt`, `lang` sur un ancêtre, les remplacements de contenu, les rafales, la visibilité, le défilement interne et la cible susceptible d'être masquée par le panneau.

La commande `burst` alterne les espaces de `#dynamic-text` pendant deux secondes, puis se termine sur une espace ordinaire. Attendre le statut commençant par `Burst finished` plutôt qu'un délai fixe pour vérifier le bilan final. Pendant les changements, le test doit aussi observer que les mises à jour ne sont pas repoussées indéfiniment. `reset` annule la rafale en cours pour ne pas polluer le scénario suivant.

La page possède un en-tête fixe, un lien de test, un conteneur défilant et une cible en haut à droite. Le Shadow DOM contient un pourcentage fautif qui reste exclu; l’iframe contient un pourcentage correct afin de garder le bilan initial à zéro avec la couverture des cadres. Si l'API est disponible, le site installe sa propre surbrillance `site-reference`. `window.fixture.hasSiteHighlight()` vérifie que l'extension la conserve après analyse, actualisation et arrêt.

## Affichage des alt

`image-alts.html` présente les quatre états : attribut absent, vide, texte de trois mots et texte plus long. La page inclut une image cliquable, une image masquée, un conteneur rogné et une iframe d’autre origine. Les parcours vérifient l’affichage avant analyse, l’indépendance des filtres et du rescan, les changements d’attribut, le lien sous l’étiquette, la reprise et le nettoyage dans les cadres.

## Affichage des niveaux de titres

`heading-levels.html` présente les six balises h1 à h6, un titre masqué, un lien dans le h1 et un titre dans un conteneur défilant. Les parcours vérifient les badges avant analyse, les changements de balise et de visibilité, les liens préservés et le rognage. `frames.html` complète la vérification dans une iframe d’autre origine, après mutation, rechargement, arrêt et réactivation, avec les alt actifs en parallèle.

## Accessibilité et ordre de tabulation

`accessibility.html` couvre les neuf nouvelles règles : tabindex positif, contrôle ARIA hors tabulation, bouton sous aria-hidden, contraste faible, fond dégradé, deux cibles de 20 × 20 px espacées, iframe sans nom, tableau sans en-têtes et viewport restrictif. Le document d’autre origine contient les mêmes cas, soit 20 signalements attendus pour ces règles. Des cas corrects (contraste de grand texte, contrôle inert, cadre nommé) limitent les faux positifs.

Le parcours d’analyse vérifie les compteurs, niveaux, ratios, filtres et corrections DOM après analyse. Celui de l’outil de tabulation utilise réellement Tab dans les deux origines, compare l’élément actif aux badges, change un tabindex, recharge, arrête et réactive l’outil sans lancer les contrôles.

## Iframes

`frames.html` contient un défaut de pourcentage dans le document principal et quatre documents intégrés fautifs : même origine, origine `localhost` différente de `127.0.0.1`, `srcdoc` et cadre imbriqué via `frames-outer.html`. Chaque document intégré produit un pourcentage et une image sans alt, soit neuf résultats au total. `frames-child.html?clean` fournit un document corrigé; `frames-non-html.txt` vérifie l’annonce d’un cadre non HTML. Les parcours modifient, naviguent, ajoutent, retirent et masquent les cadres, vérifient la localisation dans un cadre d’autre origine, les filtres communs, l’arrêt et le rescan manuel. Utiliser le serveur local sur le port 4173 pour le test de changement d’origine.

## Listes et corrections

`lists-and-fixes.html` contient une paire de listes consécutives, deux listes interrompues par du texte significatif et trois défauts typographiques, dont un séparateur réparti entre balises. Une iframe d’autre origine contient les mêmes cas : quatre résultats par document, huit au total. La variante `?frame` omet l’iframe pour éviter l’imbrication récursive.

Les parcours vérifient le filtre de structure et les compteurs, le marquage des deux listes, leur navigation séparée, l’invalidation d’une paire interrompue, la correction individuelle, la préservation des balises, la réanalyse en mode manuel, les annulations successives et le refus d’écraser un texte modifié par le site. Ils couvrent aussi correction et annulation dans l’iframe et le refus d’annuler après sa navigation.

## Mesures reproductibles

`frontend.html` couvre les huit domaines front-end, avec 18 signalements par document et une iframe d’autre origine identique (36 au total), sans activation d’option supplémentaire. Les boutons incluent un nom généré en CSS afin de vérifier l’absence de faux signalement. Les parcours vérifient chaque compteur, les filtres et niveaux, les changements d’attribut, la reprise après navigation malgré une ancienne préférence désactivée, le responsive et un échec d’image après analyse. L’absence de plan des titres, de case de périmètre et de commande d’export est aussi vérifiée. Les tests unitaires garantissent que les valeurs des champs restent exclues des extraits.

`performance.html?size=small` crée **100 blocs**, et `performance.html?size=large` crée **5 000 blocs**. Sans paramètre, la petite page est utilisée. Aucun nombre aléatoire ni chargement externe n'intervient.

Tous les dix blocs, à partir de `block-0`, un bloc produit exactement un résultat de chacun des sept contrôles. Les autres blocs sont corrects. Les paragraphes séparent les contrôles afin d'éviter les effets de voisinage.

| Variante | Blocs | Résultats par contrôle | Total |
| --- | ---: | ---: | ---: |
| `small` | 100 | 10 | 70 |
| `large` | 5 000 | 500 | 3 500 |

Les blocs portent l'identifiant `block-N`. Les cibles fautives sont identifiées par `data-part="colon"`, `quotes`, `percent`, `a` et `y`; l'image fautive est le seul `img` du bloc. Les attentes sont également disponibles dans `window.performanceFixture`. L'attribut `data-fixture-ready="true"` sur `html` indique la fin de la génération.

`window.performanceFixture.mutate(1)` change le premier paragraphe d'un bloc initialement correct et ajoute un résultat de deux-points, sans changer les autres contrôles. Recharger la page avant une mesure indépendante. Mesurer le délai initial, le délai entre cette mutation et l'affichage à jour, ainsi que la réactivité pendant le traitement. Les budgets restent à fixer après les mesures du prototype.
