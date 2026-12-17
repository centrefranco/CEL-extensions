import { isExtensionNode } from './exclusions';

/** Un observateur par session, même lorsque le premier bilan est vide. */
export function observePage(document: Document, onChange: (records: readonly MutationRecord[]) => void, attributeOldValue = false): () => void {
  const observer = new MutationObserver(records => {
    const changes = records.filter(record => {
      if (isExtensionNode(record.target)) return false;
      if (record.type === 'childList') {
        const nodes = [...record.addedNodes, ...record.removedNodes];
        if (nodes.length > 0 && nodes.every(isExtensionNode)) return false;
      }
      return true;
    });
    if (changes.length) onChange(changes);
  });
  // Tout attribut peut intervenir dans un sélecteur CSS (id, data-*, aria-*, etc.).
  observer.observe(document, { childList: true, characterData: true, subtree: true, attributes: true, attributeOldValue });
  return () => observer.disconnect();
}
