// One resolver for the two supported locales, shared by the main process (context
// menu labels, effective locale for "system") and the renderer (bootstrap fallback
// when the settings bridge is absent). Two independent copies of this rule is what
// let the UI and the context menu disagree on the same machine.
export type ResolvedLocale = 'en' | 'pt-PT';

export function resolveLocale(language: string): ResolvedLocale {
  const primarySubtag = language.trim().replace(/_/g, '-').split('-')[0].toLowerCase();
  if (primarySubtag === 'pt') return 'pt-PT';
  return 'en';
}
