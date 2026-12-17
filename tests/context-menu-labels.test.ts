import { describe, it, expect } from 'vitest';
import { contextMenuLabels } from '../src/main/context-menu-labels';

describe('context menu labels', () => {
  it('returns Portuguese labels for any pt locale', () => {
    for (const locale of ['pt-PT', 'pt-BR', 'pt', 'PT_pt']) {
      expect(contextMenuLabels(locale)).toEqual({
        cut: 'Cortar',
        copy: 'Copiar',
        paste: 'Colar',
        selectAll: 'Selecionar tudo',
      });
    }
  });

  it('returns English labels for every other locale', () => {
    for (const locale of ['en-US', 'en', 'fr-FR', 'de', '']) {
      expect(contextMenuLabels(locale)).toEqual({
        cut: 'Cut',
        copy: 'Copy',
        paste: 'Paste',
        selectAll: 'Select All',
      });
    }
  });
});
