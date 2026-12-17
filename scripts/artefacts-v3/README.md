# Migration des artefacts CEL vers la V3

Dans **Mes outils**, ouvrir **Options avancées**, sélectionner [artefacts-v3.user.js](artefacts-v3.user.js) puis choisir **Examiner le fichier**. Vérifier le domaine `https://coursebuilder.centrefran.co/*`, confirmer et recharger la page du cours.

Si la version 1.0.0 est déjà installée, réimporter le fichier pour la remplacer par la version 1.1.0, puis actualiser CourseBuilder.

Le script attend le chargement de la page et du cadre `editorFrame` lorsqu’il est présent. Il attend ensuite **2,5 secondes sans changement dans les zones à crayon** (`[data-e-id]`). Une réécriture des liens ou du texte relance le délai, même si le nombre de crayons reste identique. Le script attend aussi la disparition de `aria-busy="true"` dans les zones ou sur leurs parents.

Ce délai estime la fin du chargement. Si CourseBuilder ajoute une zone ou remplace son contenu plus tard, le script attend de nouveau avant de traiter les artefacts V2. Il surveille aussi le rechargement du cadre. Si le navigateur interdit l’accès au cadre, la console le signale.

Seuls les `span.artefact-v2CelMed` des zones `[data-e-id]` sont convertis. Le script encadre en rouge la zone la plus proche de chaque artefact modifié. Il ne déclenche aucune sauvegarde.

Les infobulles d’origine déterminent les icônes à ajouter dans `../img/`. Les images déjà présentes conservent leur adresse. Si un seul lien précise le format, il sert aux deux liens. Sans indication de format, le script utilise le type Word et Google Docs par défaut du composant Astro. Le PDF conserve son texte et son infobulle.

La console indique les nombres d’artefacts convertis, d’artefacts ignorés et de zones modifiées. Un libellé inconnu ou deux formats incompatibles laissent l’artefact entier intact.

## Vérification locale

Ouvrir [test.html](test.html) dans un navigateur et garder l’onglet actif pendant environ huit secondes. Le test simule un rendu provisoire, une réécriture des liens et l’activation tardive d’une zone. Il doit afficher « Tests réussis ». Il vérifie aussi les chemins des sept icônes, la structure des liens, les titres, les encadrés et l’absence de doublons. Les fichiers PNG du cours ne sont pas fournis dans le dépôt.
