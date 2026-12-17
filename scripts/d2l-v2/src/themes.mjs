import palette from "./palette.css";
import base from "./themes/base.css";
import manuscrit from "./themes/manuscrit.css";
import atelier from "./themes/atelier.css";
import plan from "./themes/plan.css";
import nuit from "./themes/nuit.css";
import parcours from "./themes/parcours.css";
import dossiers from "./themes/dossiers.css";
import vision from "./themes/vision.css";
import grand from "./themes/grand.css";
import contraste from "./themes/contraste.css";

export const themes = [
  { id: "default", label: "Par défaut", description: "Style d’origine du cours" },
  { id: "grand", label: "Grands caractères", description: "Texte agrandi et colonnes empilées", css: grand, vision: true },
  { id: "contraste", label: "Contraste élevé", description: "Blanc et jaune sur fond noir", css: contraste, vision: true },
  { id: "parcours", label: "Parcours", description: "Étapes reliées par un fil vertical", css: parcours },
  { id: "dossiers", label: "Dossiers", description: "Onglets et feuillets superposés", css: dossiers },
  { id: "manuscrit", label: "Manuscrit", description: "Blocs encadrés et titres en italique", css: manuscrit },
  { id: "atelier", label: "Atelier", description: "Fiches colorées à contours épais", css: atelier },
  { id: "plan", label: "Plan technique", description: "Fond pointillé et libellés entre crochets", css: plan },
  { id: "nuit", label: "Nuit", description: "Fond sombre et étiquettes pastel", css: nuit },
];

// La feuille appartient à l’iframe. Même en mode document complet, elle
// n’ajoute rien au HTML que TinyMCE peut enregistrer ou placer dans l’historique.
export function setEditorTheme(doc, theme) {
  if (!theme.css) return;
  const sheet = new doc.defaultView.CSSStyleSheet();
  sheet.replaceSync(palette + base + (theme.vision ? vision : "") + theme.css);
  doc.adoptedStyleSheets.push(sheet);
  return () => {
    doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(item => item !== sheet);
  };
}
