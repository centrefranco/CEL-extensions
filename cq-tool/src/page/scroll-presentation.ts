// États de présentation du skin Vector de Wikipédia relevés au défilement.
// Les autres classes restent suivies, car elles peuvent révéler du contenu.

export function auditClasses(element: Element, value: string | null): string {
  return (value ?? '').split(/\s+/u).filter(token => {
    if (!token) return false;
    if (token === 'vector-below-page-title') return !element.matches('body.skin-vector');
    if (token === 'cdx-button--weight-quiet') return element.id !== 'vector-page-titlebar-toc-label';
    return true;
  }).join(' ');
}
