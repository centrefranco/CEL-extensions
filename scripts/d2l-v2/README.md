# Composants CEL v2 pour D2L

Le script ajoute les commandes de création et d’édition aux pages Handlebars dans TinyMCE. Il fonctionne en affichage normal et en plein écran. Il charge les composants publiés dans le cours et ouvre les fichiers de `shared-content/` dans l’éditeur de fichiers de D2L.

## Installer avec Mes outils

1. Enregistrer les pages ouvertes. Dans [Mes outils](../../mes-outils/README.md) 0.2.0 ou version compatible, mettre en pause **Composants CEL — prototype** si la v1 est installée. Si les deux scripts se lancent, la v2 se retire.
2. Dans la configuration, ouvrir **Options avancées**, sélectionner [dist/composants-cel.user.js](dist/composants-cel.user.js) puis **Examiner le fichier**. Sur une nouvelle copie Git, construire le fichier comme indiqué plus bas.
3. Vérifier le nom **Composants CEL v2**, le contexte **Page** et le domaine `https://cforp.desire2learn.com/*`. Confirmer, puis actualiser D2L. Le script doit accéder à `window.tinymce` dans la page. Les scripts utilisateur doivent être activés dans le navigateur.
4. Modifier une page du nouveau gabarit. La barre apparaît au-dessus de TinyMCE. La v2 conserve la configuration de l’éditeur et les fichiers techniques du cours.

Une mise à jour locale nécessite une nouvelle importation du fichier. Pour revenir à la v1, enregistrer, désactiver la v2, réactiver la v1 et recharger les onglets. Cette opération conserve les pages enregistrées dans D2L.

## Choisir un thème d’édition

Les captures montrent le même contenu dans TinyMCE avec [les deux thèmes de confort visuel](apercu-confort.png), [Parcours et Dossiers](apercu-nouveaux.png) et [Manuscrit, Atelier, Plan technique et Nuit](apercu-themes.png).

Dans la barre CEL, ouvrir **Thème** (icône de palette sur petit écran) et choisir un style. La coche indique le choix actif. Le changement est immédiat, y compris en plein écran.

Au clavier, ouvrir le menu avec **Entrée**, passer d’un thème à l’autre avec **Tab** ou **Maj + Tab**, puis valider avec **Entrée** ou **Espace**. **Échap** ferme le menu sans modifier le choix.

| Thème | Présentation |
| --- | --- |
| **Par défaut** | Présentation d’origine du cours, sans feuille supplémentaire. C’est le choix initial. |
| **Grands caractères** | Le texte agrandi utilise toute la largeur disponible. Les colonnes sont empilées. Les [composants intégrés dans une phrase](document-grand.png) restent dans le texte. Leur contour suit les retours à la ligne et les libellés jaunes distinguent les champs. |
| **Contraste élevé** | Texte blanc, titres de bloc jaunes et liens soulignés sur fond noir. Les cadres pleins et pointillés distinguent blocs et zones de rédaction. |
| **Parcours** | Fil vertical entre les étapes et soulignement vert sous le nom des champs. |
| **Dossiers** | Onglets de classement et feuillets blancs. Les [composants en ligne](document-dossiers.png) gardent leur place dans la phrase, avec un fond coloré et un onglet noir. |
| **Manuscrit** | Blocs encadrés, titres en italique sur fond gris pâle et texte à empattements. |
| **Atelier** | Fiches colorées et étiquettes vertes. Les [champs en ligne](document-atelier.png) partagent un seul contour et se détachent sur fond blanc. |
| **Plan technique** | Blocs sur fond pointillé et libellés entre crochets en marge lorsque la largeur le permet. |
| **Nuit** | Fond noir, texte clair et repères turquoise. |

Les deux thèmes de **Confort visuel** agrandissent aussi les commandes CEL et renforcent le contour de la zone active. Ils peuvent remplacer les couleurs et la taille du texte pendant la rédaction. Pour vérifier la mise en forme d’origine, sélectionner **Par défaut**. Les commandes natives de TinyMCE et le reste du site D2L gardent leur présentation.

Ce réglage s’applique aux éditeurs TinyMCE en iframe des cours Handlebars compatibles sur le même site D2L.

Le script enregistre les favoris (`cel:components:favorites:v1`) et le thème (`cel:components:theme:v1`) dans le `localStorage` du site D2L. Ces préférences sont communes aux onglets et aux cours du même site dans ce profil de navigateur. Seuls les favoris disponibles dans le catalogue du cours apparaissent. Une mise à jour du script conserve ces réglages. Effacer les données du site les supprime. Si le stockage local est bloqué, les changements restent en mémoire jusqu’au rechargement de la page.

La feuille du thème reste en mémoire dans l’éditeur. Elle conserve les libellés de `editor.css` et disparaît en lecture seule. Le choix ne change ni le HTML enregistré, ni l’historique d’annulation, ni l’affichage des élèves. Aucun fichier de cours à téléverser.

## Travailler dans une page

- **Ajouter** ouvre le catalogue du cours. Rechercher par nom ou variante, avec ou sans accents. Utiliser les flèches pour parcourir les résultats, Entrée pour choisir et Échap pour fermer. L’étoile ajoute ou retire un raccourci. Les favoris de la v1 sont repris quand ils existent dans le cours.
- **Colonnes** propose quatre dispositions illustrées. **Média et texte** propose une image ou une vidéo. **Document** regroupe Word, Excel, PowerPoint et PDF. L’étoile à côté de chaque variante garde ce choix précis. Les favoris s’affichent sous forme de pictogrammes sur une seule ligne. Le bouton **…** donne accès aux favoris qui dépassent.
- **Insertion** place le composant au début de la sélection sans supprimer le texte. Placer le curseur à l’emplacement souhaité avant de cliquer sur **Ajouter**.
- **Sélection**. Un clic sur le titre ou le cadre d’un composant dans une zone éditable sélectionne le bloc sur place. Cliquer dans le texte pour y placer le curseur. La v2 évite que TinyMCE redonne le focus au début de la zone parente lors de la sélection. Cette correction est active avec le script et ne modifie pas le HTML du cours.
- Pour **déplacer un composant à la souris**, saisir son cadre et le déposer entre deux paragraphes. Le script conserve la position visible au relâchement, y compris après un défilement pendant le glissement. Sur le cadre d’un autre bloc, viser la moitié supérieure pour l’insérer avant ou la moitié inférieure pour l’insérer après.
- **Options** ouvre directement les réglages du composant sélectionné. La barre contextuelle propose les réglages, le déplacement vers le haut ou le bas et la suppression avec confirmation. Dans un composant imbriqué, la flèche coudée permet de régler le parent lorsqu’il est modifiable.
- **Plein écran** conserve les commandes en déplaçant la barre dans le conteneur TinyMCE. Les autres barres de la page sont masquées jusqu’au retour au mode normal.
- **Annuler** et **Rétablir** de TinyMCE s’appliquent aux modifications. Enregistrer ensuite la page avec D2L. Le script ne déclenche aucune sauvegarde automatique.

Le déplacement reste dans la même zone éditable. Les enveloppes de page, les identifiants de médias et l’intérieur des éléments Creator+ sont protégés. Une paire bouton/modale doit être unique et contiguë pour les opérations groupées. Changer le nombre de colonnes, passer d’un PDF à Office ou d’une image à une vidéo nécessite une autre insertion pour conserver les zones existantes.

## Modifier un fichier partagé

1. Ouvrir **Contenus partagés**. Le menu classe les fichiers HTML du dossier par référence de la page, puis affiche les banques communes et les autres fichiers. **Actualiser** recharge la liste après un import.
2. Choisir **Modifier** à côté du fichier. Le lien ouvre l’éditeur D2L dans un nouvel onglet.
3. Vérifier le nom du fichier, modifier la carte ou la cellule, puis enregistrer dans D2L. Préserver les clés et les paramètres des traductions. Vérifier les pages concernées dans un aperçu actualisé en conservant le brouillon d’origine.

La liste utilise [Manage Files de l’API LP](https://docs.valence.desire2learn.com/res/course.html#get--d2l-api-lp-(version)-(orgUnitId)-managefiles-) à partir de la version 1.49, y compris les pages de résultats et les sous-dossiers (limite de 100 requêtes par parcours). La route de modification `newedit_file.d2l` et le double encodage de `fid` et `pfldid` suivent le lien fourni pour CFORP. Les [droits de consultation et de modification](https://community.d2l.com/brightspace/kb/articles/4491-manage-files-permissions) sont distincts. En cas de problème, passer par **Administration du cours → Gérer les fichiers → shared-content → menu du fichier → Modifier**.

Les banques ne reçoivent aucune barre de composants. Aucun crayon n’est ajouté à la consultation apprenante. Le rendu actuel ne conserve pas systématiquement la provenance des textes.

## Diagnostic

| Symptôme | Vérification |
| --- | --- |
| Barre absente | Vérifier la v1, les permissions, le mode de lecture seule et la signature `data-cel-template="handlebars"` du body de la page ou du document source complet. Le gestionnaire TinyMCE doit être accessible dans la fenêtre de l’éditeur. |
| Catalogue en erreur | Vérifier le fichier `editor/catalogue.json` à la racine du cours, sa version 1 et les droits de lecture du cours. Cliquer sur **Réessayer**. Les fichiers partagés restent indépendants du JSON. |
| Action indisponible | Utiliser la flèche de la barre contextuelle pour accéder au parent ou déplacer le curseur vers un paragraphe éditable. Rouvrir le formulaire si le document a changé. |
| Fichier absent ou erreur 403 | Vérifier le dossier du cours et les droits dans D2L. Après un nouvel import, actualiser la liste. Une erreur de liste ne bloque pas les composants. |

La v2 utilise la session du navigateur pour ses lectures de même origine. Les favoris sont locaux au navigateur. Le catalogue et la liste sont gardés en mémoire pour l’éditeur en cours. Les boutons et panneaux sont placés hors du contenu sauvegardé.

## Construire et tester

Depuis `scripts/d2l-v2/`, avec Node.js 22.22.2 ou une version compatible avec les dépendances et npm, exécuter les commandes suivantes.

```powershell
npm ci
npm run build
npm test
```

Le build crée un unique script `dist/composants-cel.user.js` à importer. Le dossier `dist/` est ignoré par Git. Modifier la version dans `package.json` pour une nouvelle distribution.

Pour les tests navigateur, construire d’abord Mes outils avec `npm run package` dans `mes-outils/` si `mes-outils/dist/chrome/` est absent. Revenir dans `scripts/d2l-v2/`.

```powershell
npx playwright install chromium
npm run test:browser
```

La variable facultative `CHROMIUM_PATH` permet de préciser un exécutable Chromium compatible avec les extensions. Le parcours installe le livrable dans Mes outils, dans un profil Chromium temporaire avec TinyMCE 8.4.0. Les pages et les réponses D2L sont simulées. Les captures sont générées dans `.artifacts/`. Le catalogue EAE4C de test reste sous `tests/fixtures/` et ne fait pas partie du script installé.

### Avant diffusion sur l’instance

Sur une copie de cours, confirmer la position de la barre dans les deux modes, l’enregistrement D2L, la réouverture des slots et le rendu des éléments Creator+. Tester le lien d’édition sur `module1.html`, `cours.html` et `locales.html`, vérifier chaque chemin après sauvegarde et refaire l’essai avec une autre offre de cours. Vérifier les rôles à accès restreint, puis restaurer les valeurs de test. Edge et Firefox demandent une vérification distincte. Voir le [plan de développement](PLAN.md) pour la matrice complète.
