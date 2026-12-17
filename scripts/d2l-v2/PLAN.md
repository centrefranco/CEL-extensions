# Composants CEL v2 — Plan de refonte pour l’éditeur D2L

Plan de développement révisé le 15 décembre 2026 · CEL-extensions à `ed1bc39` · EAE4C-07-27-CM à `a211588`

## Feuille de route

**Périmètre retenu.** Seuls les nouveaux cours Handlebars sont pris en charge. La v2 permet de choisir un composant par son pictogramme, de l’insérer, de le configurer, de le déplacer et de le supprimer. Les fichiers partagés s’ouvrent directement en mode édition dans D2L. Le script n’édite pas lui-même les banques.

Je propose trois versions à essayer dans le cours pilote. Les étapes sont ordonnées pour pouvoir montrer un résultat utile à la fin de chaque version. Le code de la v1 reste disponible pendant toute la transition.

| Étape | Travail à livrer | Vérification avant de continuer |
| --- | --- | --- |
| **1 · Socle** | Créer le projet v2, l’assemblage Mes outils, une démo TinyMCE et des données de test représentant deux cours. Reprendre les [scénarios utiles de la v1](../d2l/composants/tests/). | Importer le script dans Mes outils. Reproduire une page, une banque et un éditeur non compatible sans compte D2L. |
| **2 · Contexte** | Détecter les pages Handlebars, le bon éditeur et le cours actif. Installer la barre et le panneau. Vérifier sur D2L les cadres et le champ source de l’écran « Modifier Home ». | Une barre par éditeur compatible, aucune sur les anciens cours et les banques. Changer de cours ou recréer l’éditeur sans doublon. |
| **3 · Fichiers partagés** | Construire le lien fourni, lister les HTML, classer les banques et gérer les refus. Tester le lien dans une session D2L réelle dès cette étape. | **Pilote A.** Depuis une piste, ouvrir le module, le cours et les langues en édition. Conserver le brouillon et refaire l’essai dans un autre cours. |
| **4 · Catalogue visuel** | Brancher le catalogue du cours, les pictogrammes, la recherche, les favoris et les formulaires. | Retrouver visuellement les variantes de grilles et de médias. Vérifier une entrée personnalisée sans pictogramme dédié. |
| **5 · Insertion et options** | Restaurer la sélection, insérer le fragment d’auteur, modifier les options depuis le composant sélectionné et prendre en charge les parents. | **Pilote B.** Essayer les 19 entrées EAE4C, enregistrer et rouvrir une page. Tester une définition propre à un second cours sans reconstruire le script. |
| **6 · Actions sur le composant** | Ajouter le déplacement et la suppression. Livrer et tester chaque action avec annulation et rétablissement. | Une grille déplacée conserve ses enfants. Une paire bouton/modale reste cohérente. Impossible de casser une structure de page par inadvertance. |
| **7 · Barre compacte** | Regrouper les variantes de colonnes, de médias et de documents. | **Pilote C.** Les 19 entrées EAE4C tiennent dans 14 choix. Les favoris restent sur une ligne. |
| **8 · Livraison** | Exécuter la [matrice de recette](#matrice-de-recette), valider le retour arrière et mettre à jour les guides. | Autoriser la diffusion après réouverture des modifications dans D2L et contrôle du rendu apprenant. |
| **9 · Étude facultative** | Évaluer les crayons en consultation sur le seul titre du cours. Cette étude ne conditionne aucune livraison précédente. | Continuer uniquement si la source et les droits de modification sont fiables et si le coût reste faible. Sinon, conserver l’accès depuis l’éditeur. |

Les étapes 3 et 4 dépendent du socle et du contexte. Si l’accès au cours d’essai tarde, avancer sur le catalogue et les actions locales en conservant la validation D2L comme critère de livraison.

## 1. Expérience proposée

Sur l’écran **Modifier Home**, placer une barre compacte entre **Contenu de la page** et TinyMCE. L’auteur y retrouve trois actions. **Ajouter** insère un composant à la sélection, **Options** modifie le composant sous le curseur et **Contenus partagés** ouvre les fichiers HTML du cours dans l’éditeur natif D2L. La page en cours et son brouillon restent ouverts.

Construire la v2 dans `scripts/d2l-v2/` et conserver la v1 durant le pilote. Distribuer un seul script via **Mes outils**. La première version doit fonctionner avec les nouveaux cours Handlebars déjà importés, sans modification obligatoire du gabarit, du catalogue, du moteur de rendu ou de l’extension.

### Maquette de la barre et du menu ouvert sur une piste du module 2

```text
Contenu de la page                            Sélectionnez un modèle ▾
[＋ Ajouter ▾]  [★ Boîte]  [★ Tableau]  [Options · Grille]  [Contenus partagés ▾]
┌─────────────────────────────────────────────────────────────────────┐
│ Barre d’outils native de TinyMCE                                     │
│                                                                     │
│                                           [⚙] [↑] [↓] [Supprimer]   │
│  ┌──────────────────────────┬────────────────────────────────────┐   │
│  │ Première colonne         │ Deuxième colonne                   │   │
│  └──────────────────────────┴────────────────────────────────────┘   │
│  Paragraphe suivant                                                 │
└─────────────────────────────────────────────────────────────────────┘

Contenus partagés                                 [Actualiser] [Fermer]
Dans cette page
  Module 2                 module2.html             [Modifier dans D2L ↗]
Commun au cours
  Titre et cote            cours.html               [Modifier dans D2L ↗]
  Textes et langues        locales.html             [Modifier dans D2L ↗]
Autres fichiers
  Module 1                 module1.html             [Modifier dans D2L ↗]
  …
Les changements sont partagés.                               [Actualiser]
```

### Deux niveaux de commandes

- **Barre fixe au-dessus de TinyMCE.** Elle reste le point d’entrée au clavier et au toucher. Le bouton **Ajouter** ouvre un panneau temporaire ancré à la barre. Le même espace sert aux options et aux fichiers, un seul panneau à la fois. Le volet de disponibilité de D2L occupe déjà la droite de l’écran. Le panneau temporaire évite de rétrécir davantage le texte.
- **Barre contextuelle.** Présenter les actions sous forme de pictogrammes avec infobulles. Ouvrir les réglages directement sur la cible. Pour un élément imbriqué, une flèche permet de régler le parent modifiable. Les favoris supplémentaires restent accessibles par **…**.
- **Intégration.** Ancrer les commandes à l’extérieur du document édité. Tenir compte du défilement de la page et de celui de l’iframe TinyMCE, du redimensionnement et du zoom. Une commande qui prend le focus doit conserver sa cible. Aucun bouton, style de sélection ou repère temporaire ne doit apparaître dans le HTML sauvegardé.

### Trois parcours à valider avec l’équipe

1. **Ajouter une image dans une piste.** Dans un paragraphe du slot `contenu`, ouvrir **Ajouter**, taper « image », ouvrir **Média et texte**, choisir **Image et texte**, régler la position et la largeur puis insérer. Le texte sélectionné reste en place après le composant. Un seul Ctrl+Z annule l’opération.
2. **Modifier une grille sans toucher à son contenu.** Depuis une boîte dans la première colonne, cliquer sur la flèche du parent puis passer de 1/2–1/2 à 1/3–2/3. Les deux colonnes conservent leurs textes, médias et éléments Creator+. Le passage à trois colonnes exige une nouvelle insertion.
3. **Corriger un titre partagé.** Depuis `pages/module2/trame1/piste1.html`, ouvrir **Contenus partagés → Module 2**. La page déclare `data-prop-source="module2.html"`. Le lien ouvre directement le fichier en édition. L’auteur modifie la carte de la séquence 1 dans D2L. Enregistrer dans l’onglet D2L ouvert, puis vérifier deux pistes de la même séquence dans un aperçu actualisé. Ne jamais recharger automatiquement un brouillon.

## 2. Ce que les deux dépôts imposent à la conception

| Constat vérifié | Conséquence pour la v2 |
| --- | --- |
| [La v1 0.6.1](../d2l/composants/README.md) contient déjà recherche, favoris, options, annulation, UUID et tests navigateur. | Utiliser ces comportements comme critères de non-régression. Refaire le code et conserver les habitudes utiles. |
| [L’adaptateur](../d2l/composants/src/editor-adapter.js) prend le premier éditeur initialisé. [L’interface](../d2l/composants/src/outil.js) échange des événements JSON avec cet adaptateur dans la même page. | Associer chaque barre à son instance TinyMCE et appeler directement les fonctions locales. Supprimer le canal global de commandes et les vérifications coûteuses à chaque mouvement du curseur. |
| `scripts/editor-catalog.mjs` fusionne la bibliothèque et `src/editor/catalogue.json`. Dans EAE4C, la personnalisation est vide. Le résultat local `dist/editor/catalogue.json` en version 1 contient 15 définitions et 19 entrées. | Charger le catalogue publié du cours. Les 19 choix servent de jeu de tests. Ne figer ni leur liste ni leur nombre dans l’interface. |
| `src/shared-content/` contient `cours.html`, `locales.html` et `module1.html` à `module5.html`. Les modules peuvent être importés séparément. Le build technique exclut les banques éditoriales. | Demander à D2L quels fichiers existent réellement. Ne pas reconstruire la liste depuis Git, le dernier paquet d’import ou la table des matières. |
| `cours.html` et les modules ont la même signature Handlebars que les pages. `runtime/shared-content.js` rejette un composant dans un bloc partagé et exige une clé unique. `locales.html` a des cellules de traduction sans signature Handlebars. | Distinguer banques et pages avant toute insertion. Dans les banques, laisser l’édition native disponible et retirer les commandes d’insertion CEL. |
| Le moteur lit les banques au chargement. Après validation d’un lot, D2L détient le contenu éditorial à jour. | Aucun envoi depuis Git, aucune synchronisation bidirectionnelle et aucune sauvegarde parallèle. Les vérifications finales portent sur les fichiers enregistrés dans D2L. |

## 3. Accéder aux fichiers de shared-content

### Découvrir les fichiers du cours

1. Résoudre l’identifiant numérique du cours depuis les routes D2L `content`, `lessons` ou le paramètre `ou`, en tenant compte des cadres accessibles de même origine. Refuser une ambiguïté entre cours. La cote EAE4C ne suffit pas à identifier une offre de cours.
2. Mutualiser la lecture de `/d2l/api/lp/versions/`. Pour le catalogue, reprendre la résolution de `Path` par `/d2l/api/lp/{version}/courses/{orgUnitId}`, puis lire `editor/catalogue.json` sous cette racine. Garder le repli local à partir de `editor.css` ou `loader.js` pour la démo. Ne jamais déduire un lien d’administration d’une simple URL de média.
3. À la première ouverture de **Contenus partagés**, utiliser la [route officielle de liste des fichiers du cours](https://docs.valence.desire2learn.com/res/course.html#get--d2l-api-lp-(version)-(orgUnitId)-managefiles-) disponible à partir de LP 1.49. Essayer dans le cours pilote la forme relative `GET /d2l/api/lp/{version}/{orgUnitId}/managefiles/?path=shared-content`. Confirmer la syntaxe du chemin et les droits de la session sur l’instance. Comparer les versions par parties numériques.
4. Lire les objets `Name` et `FileSystemObjectType` de chaque page de résultats, garder les fichiers de type `2` avec extension `.html` et suivre `Next` tant que la destination reste sur la même origine, le même cours et le même dossier. Détecter les boucles et signaler une liste incomplète. Ignorer CSS et README. Les sous-dossiers éventuels se parcourent à la demande, en restant sous `shared-content/`.
5. Afficher en premier les sources présentes dans la page et confirmées par la liste, puis les deux banques communes, les autres modules en ordre numérique et les fichiers personnalisés par nom. Dédupliquer par chemin. Accepter les noms avec espaces ou accents. Conserver le chemin logique décodé pour la construction du lien. Rejeter toute sortie du dossier. Distinguer les fichiers éditables des noms pris en charge par le helper `shared`, plus restrictif.
6. Sur l’accueil, proposer `cours.html` pour le titre et la cote, `locales.html` pour les libellés et les modules présents pour leurs cartes. `accueil-nav.html` construit ces références dynamiquement. Une recherche de `data-prop-source` seule les manquerait. Ouvrir le fichier complet, sans aperçu de son contenu ni recherche de clé dans le menu.
7. Garder la liste en mémoire par origine et cours, avec **Actualiser** et invalidation au changement de contexte. Charger catalogue et liste indépendamment. Une panne de l’un laisse l’autre fonctionnel. Ne pas télécharger toutes les banques pour remplir le menu.

### Ouvrir l’éditeur natif

D2L documente [la modification d’un fichier dans un nouvel onglet](https://community.d2l.com/brightspace/kb/articles/3328-about-manage-files) et distingue [les droits de consulter et de modifier les fichiers](https://community.d2l.com/brightspace/kb/articles/4491-manage-files-permissions). Le lien transmis pour `module1.html` donne la route utilisée par l’instance CFORP. La traiter comme une convention d’interface à vérifier à chaque changement de D2L. Garder la construction du lien dans une seule fonction de `d2l.mjs`.

#### Construire le lien d’édition

| Paramètre | Valeur avant encodage |
| --- | --- |
| `fid` | Chemin absolu du fichier dans les fichiers du cours, racine `Path` comprise. |
| `pfldid` | Dossier parent du fichier, avec la barre oblique finale. |
| `ou` | Identifiant numérique de l’offre active. |
| `g` | Valeur `0` observée dans le lien fourni. |

Exemple pour un fichier à la racine de `shared-content`. Les entrées sont les chemins décodés et validés. Le nom de fichier vient de la liste du cours. Ne pas reconstruire la racine à partir de la cote ou de l’identifiant numérique.

```js
const folder = coursePath.replace(/\/+$/, '') + '/shared-content/';
const query = new URLSearchParams({
  fid: encodeURIComponent(folder + fileName),
  pfldid: encodeURIComponent(folder),
  ou: String(orgUnitId),
  g: '0'
});
const href = '/d2l/lp/manageFiles/admin/newedit_file.d2l?' + query;
```

Le premier passage de `encodeURIComponent` transforme `/` en `%2F`. La sérialisation par `URLSearchParams` transforme ensuite `%` en `%25`, ce qui donne `%252F` dans le lien final. Ne pas encoder une troisième fois. Confirmer sur le cours pilote comment l’API représente les caractères spéciaux dans `Path`. Pour un sous-dossier, valider chaque segment issu de la navigation puis utiliser le véritable parent dans `pfldid`. Écarter les segments vides, les séparateurs dans un nom, `.` et `..`.

**Test de référence.** Avec `Path = /content/enforced/253752-EAE4C-07-27-test/`, `ou = 253752` et `module1.html`, la chaîne attendue est celle transmise par l’équipe. Ces valeurs sont réservées au test.

```text
/d2l/lp/manageFiles/admin/newedit_file.d2l?fid=%252Fcontent%252Fenforced%252F253752-EAE4C-07-27-test%252Fshared-content%252Fmodule1.html&pfldid=%252Fcontent%252Fenforced%252F253752-EAE4C-07-27-test%252Fshared-content%252F&ou=253752&g=0
```

Le calcul local reproduit cette chaîne à l’identique. L’aller-retour d’encodage a aussi été vérifié avec `cours.html`, `locales.html`, `module2.html` et un nom contenant espaces, accent, dièse, signe plus et pourcentage. Ajouter ces cas aux tests automatisés, avec deux racines de cours différentes et un sous-dossier.

#### Vérifier le parcours sur D2L

1. Produire un lien de même origine avec `target="_blank"` et `rel="noopener noreferrer"`. Au clic, vérifier que le cours actif correspond encore à celui de la liste. Indiquer l’ouverture dans un nouvel onglet.
2. Comparer le résultat à **Gérer les fichiers → shared-content → menu du fichier → Modifier**. Vérifier le mode édition, le nom et le dossier, y compris pour `locales.html`. Enregistrer un changement réversible dans un cours d’essai, rouvrir le fichier et vérifier que D2L a modifié l’original sans créer de copie. Refaire l’essai dans une nouvelle session et un autre cours.
3. Présenter la liste classée des fichiers avec **Modifier** et **Actualiser**. Ne pas fabriquer de lien de modification pour un fichier absent ou non confirmé.
4. Au retour, préserver le brouillon initial et rappeler d’actualiser l’aperçu après sauvegarde. Ne pas déduire de la fermeture d’un onglet que le fichier a été enregistré.

**Pourquoi ce choix.** D2L conserve son éditeur, ses contrôles de droits et son flux d’enregistrement. Un deuxième éditeur dans le script devrait gérer les conflits entre auteurs, les chemins relatifs et la conservation du document complet. La v2 fait uniquement des lectures réseau. L’auteur valide chaque modification dans D2L.

### Cas d’échec à rendre explicites

| Situation | Réponse de l’outil |
| --- | --- |
| Cours incertain ou changement de cours pendant une requête | Annuler la requête, vider la liste visible et suspendre les liens jusqu’à résolution du contexte. |
| Version LP trop ancienne ou accès API indisponible | Proposer la navigation native et les noms suggérés par la page, marqués comme non vérifiés. |
| Session expirée ou réponse HTML de connexion | Indiquer de préserver le brouillon et de rétablir la session dans un autre onglet. Permettre de réessayer. |
| 403 ou droit de modification absent | Distinguer un refus de liste d’un refus de modification. La lecture d’un fichier ne garantit pas le droit de l’éditer. Respecter le refus affiché par D2L. |
| 404, dossier vide ou banque référencée absente | Distinguer dossier introuvable, dossier sans HTML et référence manquante. Montrer le chemin et proposer **Actualiser** après import. |
| 429, délai dépassé ou coupure réseau | Respecter le délai de reprise fourni, éviter les tentatives en boucle et proposer une reprise manuelle. |

## 4. Refaire l’ajout et la modification des composants

### Reconnaître le document et la sélection

- Attendre TinyMCE, traiter les instances déjà ouvertes, écouter les ajouts, retraits, changements de mode et de contenu. Prévoir une vérification légère pour une initialisation tardive ou le remplacement silencieux du document. Libérer écouteurs, requêtes, menus et repères à la destruction.
- Vérifier d’abord le chemin de fichier fiable s’il est disponible, la structure `main.content-bank` avec `data-shared-content` et les tables `data-i18n-key` ou `data-i18n-default`. Dans une banque, ne monter aucune commande de composants. Examiner le corps TinyMCE et, si nécessaire, le document complet du champ source de la même instance, analysé sans exécuter ses scripts.
- Pour une page ordinaire, exiger `data-cel-template="handlebars"` sur le `body`. Un composant copié ailleurs ne suffit pas. En cas de conflit entre sources, suspendre les mutations. Masquer la barre en lecture seule. En plein écran, conserver les boutons dans le conteneur de l’éditeur actif et rétablir la barre à son emplacement d’origine à la sortie.
- Monter la barre juste avant `editor.getContainer()`, à l’extérieur du contenu éditable. Une instance ne doit jamais recevoir la sélection d’une autre. Regrouper les mises à jour de sélection et éviter de sérialiser toute la page à chaque frappe.

### Reconnaître les composants par un pictogramme

Afficher le pictogramme et le libellé dans **Ajouter**, puis le pictogramme avec une infobulle dans les favoris. Utiliser des dessins SVG locaux simples avec `currentColor`, sans images distantes. Le texte reste le nom accessible et le pictogramme est décoratif. Conserver les étoiles pour les favoris.

| Choix | Repère visuel |
| --- | --- |
| Grilles | Colonnes proportionnelles à la variante 1/3–2/3, 2/3–1/3, 1/2–1/2 ou trois colonnes. |
| Image et texte, vidéo et texte, image plein écran | Cadre illustré avec lignes de texte, triangle de lecture avec lignes ou cadre agrandi. |
| Office et PDF | Feuille de document avec indication du format. |
| Bouton et fenêtre modale, forum, tableau | Fenêtres superposées, bulles de discussion, grille de cellules. |
| Autres choix et composants propres au cours | Icône dédiée quand elle existe, puis pictogramme générique de composant. |

Choisir le dessin par `entry.id`, puis par `type` et `name`. Prévoir une correspondance pour chacune des 19 entrées de référence. Une entrée nouvelle reste utilisable dès sa publication. Aucune extension du catalogue v1 n’est requise.

### Ajouter

1. Capturer la [sélection TinyMCE](https://www.tiny.cloud/docs/tinymce/latest/apis/tinymce.dom.selection/) avant que le focus passe au menu, y compris au clavier. Garder un repère sans marqueur dans le contenu, l’instance, le cours et l’état du document. Fermer proprement en cas d’annulation.
2. Filtrer les entrées par libellé, nom et variante, sans tenir compte de la casse ou des accents. Afficher le libellé et une description courte en texte simple. Prévoir les états de chargement, liste vide, aucun résultat, erreur et nouvelle tentative. Flèches et Entrée pour choisir, Échap pour fermer, focus visible et messages annoncés aux lecteurs d’écran.
3. Conserver les favoris de la v1 via `cel:components:favorites:v1` et la clé sérialisée `[type, name, id]`. Masquer les favoris indisponibles sans les effacer. Prévoir un mode en mémoire si le stockage échoue. Favori et menu utilisent la même fonction d’insertion.
4. Vérifier la version, les identifiants, les doublons, les définitions et les champs du catalogue. Analyser `entry.html` dans un fragment inerte. Refuser code actif, attributs événementiels, URL dangereuses et cible absente. Ne pas afficher de HTML libre issu des métadonnées. Insérer le fragment d’auteur avec ses slots et classes TinyMCE, sans charger `loader.js` ni exécuter le rendu apprenant.
5. Insérer directement les choix sans réglages. Pour les autres, présenter les champs `select` et `text`, leur valeur initiale et `editNote`. Appliquer `editGroups` dès l’insertion. Générer un UUID par attribut de `uniqueAttributes` et par insertion. Bouton et modale reçoivent le même UUID. Préserver les espaces insécables des slots texte vides, notamment H5P et Storyline.
6. Juste avant l’écriture, revérifier instance, document, cours, mode, sélection restaurée et zone éditable. Refuser les blocs dans un slot texte, les zones protégées, les sélections traversant des slots incompatibles et le contenu interne Creator+. Sur l’accueil, distinguer le champ d’identifiant `mediaid` du contenu riche `tache-evaluation` même si les deux sont des `div`. Prévoir une règle explicite par composant et slot pour ces exceptions. Indiquer où placer le curseur.
7. Réduire la sélection à son début sans effacer son contenu. Insérer avec `editor.insertContent` dans une seule [transaction d’annulation](https://www.tiny.cloud/docs/tinymce/latest/apis/tinymce.undomanager/). Après un bloc, assurer un point de saisie accessible sans accumuler de paragraphes vides. Signaler le changement à TinyMCE et vérifier que D2L reconnaît la modification. Rendre le focus à l’éditeur. Si le document a changé, demander de rouvrir le menu sans écrire.

### Modifier

- Remonter les ancêtres `data-component` depuis la sélection. Utiliser `site` par défaut. Ouvrir les réglages du composant sélectionné et proposer la flèche du parent si celui-ci est modifiable. Garder l’accès aux définitions dont l’entrée d’insertion a été masquée.
- Construire uniquement les changements de `data-prop-*` autorisés. **Valeur par défaut** retire l’attribut lorsque le groupe le permet. Conserver une valeur existante inconnue tant que l’auteur ne la change pas. Valider de nouveau les contraintes avant d’appliquer les changements.
- Modifier les attributs du nœud existant dans une transaction unique. Conserver slots, attributs inconnus, liens, UUID, composants enfants et nœuds Creator+. Interdire les conversions qui changent la structure, dont Office/PDF, image/vidéo et deux/trois colonnes. Ne créer aucune entrée d’historique si rien n’a changé.

### Déplacer ou supprimer la cible

**Définir la cible une seule fois.** Dans une grille contenant une vidéo, sélectionner d’abord la vidéo. La flèche du parent ouvre les réglages de la grille. Un clic dans un paragraphe ordinaire du slot `contenu` d’une trame ne doit jamais proposer de supprimer la trame.

Réserver les opérations de structure aux composants autonomes identifiés dans une zone de contenu riche. Protéger les enveloppes de page comme `accueil`, `module` et `trame`, les racines de slots, les colonnes internes et les éléments techniques. Si le rôle d’un composant est inconnu, garder les options reconnues et désactiver les opérations ambiguës avec une explication.

| Action | Comportement attendu |
| --- | --- |
| **Options** | Ouvrir directement les champs de la cible. Désactiver l’action avec une indication quand elle n’a aucun réglage. |
| **Monter / Descendre** | Échanger le bloc avec le bloc frère précédent ou suivant, y compris un paragraphe, dans le même slot. Ignorer les nœuds d’espacement. Déplacer les nœuds existants et conserver le focus sur le composant. Désactiver la flèche en limite de zone ou si le voisin est protégé. |
| **Supprimer** | Nommer la cible et demander confirmation si elle contient du contenu, des enfants ou plusieurs éléments liés. Retirer uniquement la cible confirmée, puis replacer le curseur dans la zone. Si elle devient vide, garder un point de saisie. |

Chaque opération commence par les contrôles du document, des limites et de la cible. Préparer la totalité des changements avant la transaction. Une annulation de la boîte de dialogue ne change rien. Une opération réussie se défait avec un seul Ctrl+Z et se rétablit avec Ctrl+Y. Tester aussi les actions natives Annuler et Rétablir.

**Cas à traiter explicitement**

- Une paire `modalbtn` et `modalbox` partage le même `data-prop-modalid`. Pour une paire contiguë, agir sur l’ensemble depuis l’un ou l’autre élément. Si la paire est séparée, incomplète ou ambiguë, bloquer l’action groupée et expliquer pourquoi.
- Pour un composant en ligne, proposer la suppression en place lorsque le contexte le permet. Réserver les flèches aux blocs déplaçables. Ne jamais déplacer un mot ou un lien voisin pour déplacer un composant en ligne.

### Catalogue simplifié

Regrouper les quatre dispositions de **Colonnes**, les deux variantes de **Média et texte** et les formats de **Document**. Conserver les entrées d’origine pour l’insertion et les favoris. Afficher des choix illustrés pour les dispositions compatibles en édition. Insérer exclusivement au curseur ou au début de la sélection.

### Crayons en consultation — étude facultative, non réalisée

**Recommandation.** Livrer d’abord l’accès direct aux fichiers depuis l’éditeur. Le rendu de `runtime/shared-content.js` renvoie le HTML intérieur des cartes et `runtime/component-renderer.js` remplace les éléments d’auteur. Une fois la page affichée, la provenance précise d’un texte n’est donc pas systématiquement disponible. Comparer le texte visible aux banques donnerait de mauvaises destinations pour les libellés répétés.

Faire un essai limité au titre de l’accueil, qui provient de `cours.html` et de la clé `titre-cours` dans `src/components/header-accueil.html`. Vérifier d’abord qu’un auteur autorisé et le mode de consultation peuvent être distingués de la vue apprenante. Un compte capable de lister les fichiers n’a pas nécessairement le droit de les modifier.

Si la provenance est certaine, afficher un crayon accessible à côté du titre, en dehors des liens et du contenu enregistré. Réutiliser exactement la fonction de lien de l’étape 3. Le crayon ouvre le fichier complet en édition. Aucun mode d’édition en ligne. Vérifier le cas d’un enseignant en aperçu apprenant et l’absence totale de commandes pour les élèves.

**Critère d’arrêt.** Si le mode, les droits ou le fichier ne sont pas identifiables de manière fiable, laisser l’option désactivée. Si des marqueurs supplémentaires dans les gabarits ou le moteur sont nécessaires, chiffrer ce travail séparément avant d’élargir l’essai. Ne pas modifier le rendu commun pour livrer les étapes 1 à 8.

## 5. Structure technique et livraison

Arborescence sous `CEL-extensions/scripts/d2l-v2/`. Le [guide de la v2](README.md) décrit le livrable et les essais restant à faire sur D2L.

```text
PLAN.md
README.md                 installation, usage, diagnostic et retour à la v1
package.json              commandes locales et dépendances de développement
build.mjs                 assemblage et métadonnées Mes outils
src/
  main.mjs                cycle de vie des éditeurs et nettoyage
  editor.mjs              détection, sélection, insertion et modification
  actions.mjs             sélection des cibles, déplacement, suppression
  styles.css              styles de la barre, du catalogue et des repères
  icons.mjs               pictogrammes par entrée et variante
  catalogue.mjs           validation, variantes, champs et fragments
  d2l.mjs                 contexte, lectures D2L, classement des banques et liens natifs
  ui.mjs                  barre, recherche, favoris, menus et formulaires
tests/
  fixtures/               pages et réponses D2L anonymisées
  *.test.mjs              tests unitaires
  browser.mjs             parcours Mes outils et TinyMCE
dist/
  composants-cel.user.js  fichier généré, ignoré par Git
```

Utiliser des modules JavaScript et un assemblage local avec esbuild, version verrouillée dans le dépôt. Remplacer la concaténation et les substitutions de texte du générateur Python de la v1. Les dépendances restent dans le dossier v2. Aucun téléchargement de code à l’exécution. Encapsuler les styles de la barre pour éviter les conflits avec D2L. Respecter la palette du projet, la navigation clavier et les largeurs mobiles.

Suivre le [contrat de Mes outils](../../mes-outils/README.md) pour générer un fichier UTF-8 de moins de 1 Mo avec `@match https://cforp.desire2learn.com/*`, `@grant none`, `@inject-into page` et `@run-at document-idle`. Conserver le gestionnaire générique. Aucun secret, contenu de cours ou jeton dans les journaux ou les préférences. Restreindre les requêtes à l’origine de l’instance et vérifier les destinations des redirections.

## 6. Recette et déploiement

### Matrice de recette

| Niveau | Cas et résultat exigé |
| --- | --- |
| Tests unitaires | Contextes `content`, `lessons`, `ou`, pagination, doublons, noms accentués, tri module 2 avant 10, chemin hors dossier, bascule de cours, catalogue invalide, groupes et UUID. |
| Navigateur avec Mes outils | Partir de TinyMCE 8.4.0 comme dans la v1. Tester arrivée tardive, deux instances, Shadow DOM, source complète, changement de signature, lecture seule, plein écran, clavier, zoom et largeur de 320 px. Vérifier ensuite la version de TinyMCE réellement exposée par D2L. |
| Intégrité HTML | Comparer le DOM avant et après insertion, annulation et rétablissement. Tester sélection inversée, composant entier, grille imbriquée, paire modale, Creator+, slots vides et formulaire périmé. Aucune trace de la barre ou de repères dans la sauvegarde. |
| Actions contextuelles | Cibler une vidéo puis sa grille, retirer une paire modale, déplacer près d’un paragraphe, annuler une suppression, protéger les enveloppes et vérifier les références internes après réouverture. |
| Barre compacte | Vérifier les raccourcis, le menu de débordement, le plein écran et la largeur de 320 px. |
| Lien d’édition | Comparaison exacte avec le lien fourni, racine avec ou sans barre finale, noms spéciaux, sous-dossier, changement de cours avant le clic et absence de création accidentelle de fichier. |
| Fichiers | Simuler sept banques, import partiel, module manquant entre deux modules, ajout manuel, sous-dossier, dossier vide, refus, expiration et panne réseau. Vérifier que le menu d’ajout reste utilisable. |
| D2L réel | Sur une copie, enregistrer puis rouvrir une page avec composant. Modifier séparément `titre-cours`, `titre-sequence1` et le libellé anglais `accueil-open`. Vérifier les pages concernées et une page témoin. Préserver les clés, les paramètres comme `{number}`, la langue, les images relatives et le brouillon initial. Restaurer les valeurs d’essai. |
| Compatibilité | Piloter sur Chrome et Edge avec la vraie extension. Vérifier Firefox séparément avant d’annoncer sa prise en charge. Confirmer qu’aucune commande CEL n’apparaît en consultation apprenante, y compris si le prototype de crayon est activé. |

Commandes disponibles dans le dossier v2 — `npm ci`, `npm run build`, `npm test` puis `npm run test:browser`. Documenter les prérequis du navigateur et de TinyMCE. Exécuter aussi les contrôles existants de `mes-outils/` avant distribution.

### Migration et retour arrière

Pendant le pilote, utiliser un nom distinct **Composants CEL v2** dans l’espace de noms `cel`. Enregistrer le travail, mettre la v1 en pause et actualiser D2L avant l’essai. Détecter la présence de la v1 et éviter de monter deux barres. Réutiliser les préférences compatibles sans les réécrire inutilement.

Pour revenir à la v1, enregistrer, désactiver la v2, réactiver la v1 et actualiser la page. Les fragments restent au format du catalogue version 1. Un retour de version du script ne restaure pas les modifications éditoriales déjà enregistrées. Pour celles-ci, conserver une copie des fichiers du cours pilote avant les essais.

À la livraison, documenter le parcours retenu dans `scripts/d2l-v2/README.md`, mettre à jour le renvoi dans `mes-outils/README.md` et signaler la transition dans le guide v1. Mettre à jour les guides EAE4C `src/editor/README.md` et `src/shared-content/README.md` si le nouveau parcours y est recommandé. Reporter toute édition intégrée des banques ou extension du format de catalogue à une décision ultérieure fondée sur les retours du pilote.
