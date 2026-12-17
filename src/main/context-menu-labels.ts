// The main process has no access to the renderer's i18n catalogue (it is renderer-only
// and reads navigator.language), so the context menu follows the same two-locale rule
// through the application locale: pt* -> pt-PT, everything else -> en.
export interface ContextMenuLabels {
  cut: string;
  copy: string;
  paste: string;
  selectAll: string;
}

const PT_PT: ContextMenuLabels = {
  cut: 'Cortar',
  copy: 'Copiar',
  paste: 'Colar',
  selectAll: 'Selecionar tudo',
};

const EN: ContextMenuLabels = {
  cut: 'Cut',
  copy: 'Copy',
  paste: 'Paste',
  selectAll: 'Select All',
};

export function contextMenuLabels(locale: string): ContextMenuLabels {
  const primarySubtag = locale.trim().replace(/_/g, '-').split('-')[0].toLowerCase();
  return primarySubtag === 'pt' ? PT_PT : EN;
}
