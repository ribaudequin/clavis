import { AppError, ErrorCode } from '../shared/types';
import { resolveLocale, type ResolvedLocale } from '../shared/locale';

export { resolveLocale };

export interface TranslationDict {
  [key: string]: string;
}

export const translations: Record<string, TranslationDict> = {
  'pt-PT': {
    'app.title': 'Clavis',
    'btn.new': 'Nova Gaveta',
    'btn.import': 'Importar',
    'btn.importing': 'A importar...',
    'btn.export': 'Exportar',
    'btn.exporting': 'A exportar...',
    'btn.delete': 'Eliminar',
    'btn.deleting': 'A eliminar...',
    'btn.close': 'Fechar',
    'btn.ok': 'OK',
    'btn.open': 'Abrir',
    'btn.decrypting': 'A desencriptar...',
    'btn.creating': 'Criando...',
    'btn.cancel': 'Cancelar',
    'btn.create_first': 'Criar a primeira gaveta',
    'btn.create_anyway': 'Criar mesmo assim',
    'btn.change_title': 'Alterar título',
    'msg.no_drawers': 'Nenhuma gaveta criada.',
    // P1.3 — Search/filter/sort on the home screen.
    'label.search_drawers': 'Pesquisar gavetas',
    'placeholder.search_drawers': 'Pesquisar por título...',
    'label.sort_drawers': 'Ordenar gavetas',
    'sort.updated_desc': 'Modificadas recentemente',
    'sort.updated_asc': 'Modificadas há mais tempo',
    'sort.name_asc': 'Título A–Z',
    'sort.name_desc': 'Título Z–A',
    'msg.no_matching_drawers': 'Nenhuma gaveta corresponde à pesquisa.',
    'btn.clear_search': 'Limpar pesquisa',
    'msg.drawer_exported': 'Gaveta exportada com sucesso.',
    'msg.drawer_export_failed': 'A exportação não foi concluída. O ficheiro não foi escrito.',
    'msg.export_pending': 'Já existe uma exportação em curso. Aguarde que termine.',
    'msg.drawer_deleted': 'Gaveta eliminada com sucesso.',
    'msg.imported': 'Importada com sucesso.',
    'msg.error_export': 'Erro ao exportar a gaveta.',
    // Prefix-shaped on purpose: a caller that has a translated detail appends it
    // (`msg.error_delete` + "…"). When there is no detail — a rejected bridge call is the
    // only such case today — use `msg.error_delete_failed`, the complete sentence, so the
    // user never sees the colon with nothing after it.
    'msg.error_delete': 'Erro ao eliminar:',
    'msg.error_delete_failed': 'Não foi possível eliminar a gaveta.',
    'msg.error_import': 'Erro ao importar a gaveta.',
    'msg.error_load_drawers': 'Erro ao carregar as gavetas.',
    // UX-08 — The too-many-failed-attempts wait: the message that is seen
    // counting down and the static sentence a screen reader announces once.
    // Both exist because the number changes every second, and a live region
    // that announced it every second would be hostile.
    'msg.unlock_wait': 'Demasiadas tentativas falhadas — a próxima tentativa começa em {seconds} s.',
    'msg.unlock_wait_hint': 'Demasiadas tentativas falhadas. A próxima tentativa começa em breve.',
    'msg.title_empty': 'O título não pode estar vazio.',
    'msg.title_duplicate': 'Já existe uma gaveta com este nome. Quer criar outra mesmo assim?',
    'msg.password_mismatch': 'As palavras-passe não coincidem.',
    // SEC-08 — Both branches of the rule, because the floor is 12 and the
    // passphrase path is 20: a sentence that names only the first branch is
    // half the policy, and the user is the one who has to read it.
    'msg.password_too_short': 'A palavra-passe deve ter pelo menos 12 caracteres, incluindo maiúscula, minúscula, número e símbolo, ou pelo menos 20 caracteres.',
    'msg.password_too_common': 'Esta palavra-passe é comum ou demasiado previsível. Escolha uma diferente.',
    'msg.drawer_created': 'Gaveta criada com sucesso.',
    // P2.5 — Change a drawer's password.
    'label.change_password': 'Alterar palavra-passe',
    'label.current_password': 'Palavra-passe atual',
    'label.new_password': 'Nova palavra-passe',
    'btn.change_password': 'Alterar palavra-passe',
    'btn.changing_password': 'A alterar...',
    'msg.password_changed': 'Palavra-passe alterada com sucesso.',
    'msg.error_change_password': 'Não foi possível alterar a palavra-passe.',
    'msg.current_password_required': 'Introduza a palavra-passe atual.',
    // P2.4 — Password / numeric-code generator in the create form.
    'btn.generate_password': 'Gerar palavra-passe',
    'btn.generate_code': 'Gerar código numérico',
    'btn.copy_secret': 'Copiar',
    'label.copy_password': 'Copiar palavra-passe',
    'btn.replace': 'Substituir',
    'msg.replace_password_confirm': 'Substituir a palavra-passe escrita por uma gerada?',
    'msg.secret_copied': 'Palavra-passe copiada. Será removida da área de transferência automaticamente.',
    'msg.generate_failed': 'Não foi possível gerar uma palavra-passe. Tente novamente.',
    // P2.2 — Whole-vault backup (.clavis-vault).
    'btn.vault': 'Cópia de segurança',
    'label.vault': 'Cópia de segurança do cofre',
    'vault.description': 'Exporte todas as gavetas num único ficheiro .clavis-vault ou importe um. Cada gaveta continua encriptada com a sua própria palavra-passe. Os títulos, ícones e datas ficam visíveis no ficheiro. A importação ignora gavetas que já existam.',
    'btn.export_vault': 'Exportar cofre',
    'btn.import_vault': 'Importar cofre',
    'msg.vault_exported': 'Cofre exportado com sucesso.',
    'msg.vault_export_failed': 'A exportação do cofre não foi concluída. O ficheiro não foi escrito.',
    'msg.vault_imported': 'Cofre importado: {imported} importada(s), {skipped} ignorada(s).',
    'msg.error_import_vault': 'Não foi possível importar o cofre.',
    'msg.vault_import_partial': 'A importação do cofre parou a meio: {imported} importada(s).',
    'error.vault_invalid': 'O ficheiro não é um cofre Clavis válido.',
    'error.vault_too_large': 'O cofre é demasiado grande para a aplicação abrir ou guardar.',
    'error.vault_too_many_drawers': 'O cofre tem demasiadas gavetas para importar.',
    'error.vault_unreadable': 'Não foi possível ler o ficheiro do cofre.',
    'error.vault_bad_drawer': 'Não foi possível incluir a gaveta «{title}» no cofre.',
    'error.vault_bad_drawer_unknown': 'Não foi possível incluir uma gaveta no cofre.',
    'error.vault_token_expired': 'O pedido de importação expirou. Escolha o ficheiro novamente.',
    'msg.error_create': 'Erro ao criar a gaveta.',
    'msg.error_save': 'Erro ao guardar:',
    'label.password': 'Palavra-passe',
    'label.confirm_password': 'Confirmar palavra-passe',
    // UX-02 — The strength meter's labels. They join the pt-PT catalogue here,
    // which puts them under the quarantine scan: none of them may say "senha".
    'label.strength_too_short': 'Muito curta',
    'label.strength_too_simple': 'Muito simples',
    'label.strength_good': 'Boa',
    'label.strength_strong': 'Forte',
    'label.strength_excellent': 'Excelente',
    'label.title': 'Título',
    'label.content': 'Conteúdo',
    'label.credits_title': 'Créditos e apoio',
    'label.settings': 'Definições',
    'settings.title': 'Definições',
    'settings.description': 'Idioma, bloqueio por inatividade, cópia de segurança e informações.',
    'settings.general': 'Geral',
    'settings.language': 'Idioma',
    'settings.language_system': 'Sistema',
    'settings.idle_lock': 'Bloquear após inatividade',
    'settings.idle_never': 'Nunca',
    'settings.minute_one': '{n} minuto',
    'settings.minute_other': '{n} minutos',
    'btn.check_updates': 'Verificar atualizações',
    'msg.checking_updates': 'A verificar atualizações...',
    'msg.up_to_date': 'Tem a versão mais recente.',
    'label.hide_password': 'Ocultar palavra-passe',
    'label.show_password': 'Mostrar palavra-passe',
    'label.new_drawer': 'Nova Gaveta',
    'label.drawer_not_found': 'Gaveta não encontrada.',
    'btn.back': 'Voltar',
    'btn.unlock': 'Desbloquear',
    'label.drawer_locked': 'Gaveta bloqueada',
    'msg.drawer_locked_hint': 'Introduza a palavra-passe da gaveta para continuar.',
    'btn.delete_drawer': 'Eliminar gaveta',
    'btn.copy_content': 'Copiar conteúdo',
    'msg.content_copied': 'Conteúdo copiado. Será removido da área de transferência automaticamente.',
    'btn.save_and_back': 'Guardar e voltar',
    'msg.saving': 'A guardar...',
    'msg.deleting': 'A eliminar...',
    'msg.irreversible': 'Esta ação é irreversível. Uma vez eliminada, a gaveta e todo o seu conteúdo não podem ser recuperados.',
    'msg.address_copied': 'Endereço copiado.',
    'msg.copy_failed': 'Falha ao copiar.',
    'btn.copy_address': 'Copiar endereço',
    'label.about': 'Sobre',
    'about.app_name': 'clavis',
    'about.version': 'Versão {version}',
    'about.studio': 'Uma app Bandua Studio · por Marcelo Salvador',
    'label.licence': 'Licença',
    'msg.about_description': 'A Clavis é uma aplicação de notas encriptadas, de código aberto e multiplataforma, criada para manter as suas palavras-passe, PINs, dados bancários e códigos seguros privados e protegidos.',
    'msg.source_welcome': 'O código-fonte, os problemas e as contribuições são bem-vindos no',
    // UX-11 — The character count pluralizes. The singular/plural choice is made by
    // Intl.PluralRules for the active locale (see tPlural) rather than a hand-rolled
    // `n === 1` test, so each locale's own CLDR category is used. {cp} is formatted by
    // the caller through formatNumber.
    'label.characters_one': '{cp} caractere',
    'label.characters_other': '{cp} caracteres',
    // UX-13 — Stable accessible name for the capacity bar (a progressbar needs a name).
    'label.capacity': 'Armazenamento usado',
    'label.percent': '{pct}%',
    'label.bytes': '{b} / {max} bytes',
    'label.at_limit': 'Guardar bloqueado — limite de BYTES: {b} / {max} bytes.',
    'label.near_code_points': 'Pontos de código próximos do limite (guardar controlado por bytes).',
    'label.credits': 'Créditos',
    'label.support_project': 'Apoiar este projeto',
    'msg.support_description': 'Se lhe for útil, pode apoiar o trabalho.',
    'label.cryptocurrency': 'Criptomoeda',
    'msg.crypto_network_hint': '(qualquer cadeia compatível com EVM para ETH):',
    'msg.update_available': 'Nova versão disponível: {version}',
    'msg.update_check_failed': 'Não foi possível verificar se há uma nova versão.',
    'msg.from_portugal': 'De Portugal, com amor.',
    'label.error_title': 'Algo correu mal',
    'msg.error_restart_hint': 'Ocorreu um erro inesperado. Reinicie a aplicação para continuar.',
    'label.error_details': 'Detalhes do erro',
    'btn.restart': 'Reiniciar',
    'label.loading_drawers': 'A carregar gavetas',
    'label.loading': 'A carregar...',
    'msg.unsaved_changes_title': 'Alterações por guardar',
    'msg.unsaved_changes_desc': 'Existem alterações por guardar nesta gaveta. Se sair sem guardar, serão perdidas.',
    'btn.save_and_leave': 'Guardar e sair',
    'btn.discard_and_leave': 'Descartar e sair',
    'error.invalid_id': 'Identificador de gaveta inválido.',
    'error.password_too_short': 'A palavra-passe deve ter pelo menos 12 caracteres, incluindo maiúscula, minúscula, número e símbolo, ou pelo menos 20 caracteres.',
    'error.password_too_common': 'Esta palavra-passe é comum ou demasiado previsível. Escolha uma diferente.',
    'error.decrypt_failed': 'Palavra-passe incorreta ou gaveta não encontrada.',
    'error.write_failed': 'Não foi possível concluir a operação.',
    'error.file_not_found': 'Não foi possível encontrar a gaveta.',
    'error.invalid_json': 'O ficheiro não é uma gaveta Clavis válida.',
    'error.wrong_password': 'Palavra-passe incorreta.',
    'error.password_unchanged': 'A nova palavra-passe tem de ser diferente da atual.',
    'error.validation_error': 'Os dados introduzidos não são válidos.',
    'error.content_too_large': 'Esta gaveta é demasiado grande para a aplicação abrir ou guardar.',
    'error.content_too_long': 'O texto tem demasiados caracteres para ser guardado.',
    'error.kdf_unavailable': 'Esta gaveta usa Argon2, que não está incluído nesta versão da aplicação.',
    'error.directory_unreadable': 'A pasta das gavetas não pôde ser lida — verifique as permissões.',
    'error.drawer_unreadable': 'O ficheiro da gaveta não pôde ser lido — verifique as permissões.',
    'error.permission_denied': 'Permissão negada — não é possível eliminar a gaveta.',
    'error.update_check_failed': 'Não foi possível contactar o GitHub para verificar atualizações.',
  },
  'en': {
    'app.title': 'Clavis',
    'btn.new': 'New Drawer',
    'btn.import': 'Import',
    'btn.importing': 'Importing...',
    'btn.export': 'Export',
    'btn.exporting': 'Exporting...',
    'btn.delete': 'Delete',
    'btn.deleting': 'Deleting...',
    'btn.close': 'Close',
    'btn.ok': 'OK',
    'btn.open': 'Open',
    'btn.decrypting': 'Decrypting...',
    'btn.creating': 'Creating...',
    'btn.cancel': 'Cancel',
    'btn.create_first': 'Create your first drawer',
    'btn.create_anyway': 'Create anyway',
    'btn.change_title': 'Change title',
    'msg.no_drawers': 'No drawers created.',
    // P1.3 — Search/filter/sort on the home screen.
    'label.search_drawers': 'Search drawers',
    'placeholder.search_drawers': 'Search by title...',
    'label.sort_drawers': 'Sort drawers',
    'sort.updated_desc': 'Recently updated',
    'sort.updated_asc': 'Oldest updated',
    'sort.name_asc': 'Title A–Z',
    'sort.name_desc': 'Title Z–A',
    'msg.no_matching_drawers': 'No drawers match your search.',
    'btn.clear_search': 'Clear search',
    'msg.drawer_exported': 'Drawer exported successfully.',
    'msg.drawer_export_failed': 'The export did not finish. The file was not written.',
    'msg.export_pending': 'An export is already in progress. Wait for it to finish.',
    'msg.drawer_deleted': 'Drawer deleted successfully.',
    'msg.imported': 'Imported successfully',
    'msg.error_export': 'Error exporting the drawer.',
    'msg.error_delete': 'Error deleting:',
    'msg.error_delete_failed': 'Could not delete the drawer.',
    'msg.error_import': 'Error importing the drawer.',
    'msg.error_load_drawers': 'Error loading drawers.',
    // UX-08 — The too-many-failed-attempts wait: the message that is seen
    // counting down and the static sentence a screen reader announces once.
    // Both exist because the number changes every second, and a live region
    // that announced it every second would be hostile.
    'msg.unlock_wait': 'Too many failed attempts — the next attempt starts in {seconds} s.',
    'msg.unlock_wait_hint': 'Too many failed attempts. The next attempt starts shortly.',
    'msg.title_empty': 'Title cannot be empty.',
    'msg.title_duplicate': 'A drawer with this name already exists. Do you want to create another one anyway?',
    'msg.password_mismatch': 'Passwords do not match.',
    // SEC-08 — Both branches of the rule, because the floor is 12 and the
    // passphrase path is 20: a sentence that names only the first branch is
    // half the policy, and the user is the one who has to read it.
    'msg.password_too_short': 'The password must be at least 12 characters with uppercase, lowercase, digit, symbol, or at least 20 characters.',
    'msg.password_too_common': 'This password is too common or predictable. Choose another one.',
    'msg.drawer_created': 'Drawer created successfully.',
    // P2.5 — Change a drawer's password.
    'label.change_password': 'Change password',
    'label.current_password': 'Current password',
    'label.new_password': 'New password',
    'btn.change_password': 'Change password',
    'btn.changing_password': 'Changing...',
    'msg.password_changed': 'Password changed successfully.',
    'msg.error_change_password': 'Could not change the password.',
    'msg.current_password_required': 'Enter the current password.',
    // P2.4 — Password / numeric-code generator in the create form.
    'btn.generate_password': 'Generate password',
    'btn.generate_code': 'Generate numeric code',
    'btn.copy_secret': 'Copy',
    'label.copy_password': 'Copy password',
    'btn.replace': 'Replace',
    'msg.replace_password_confirm': 'Replace the password you typed with a generated one?',
    'msg.secret_copied': 'Password copied. It will be cleared from the clipboard automatically.',
    'msg.generate_failed': 'Could not generate a password. Try again.',
    // P2.2 — Whole-vault backup (.clavis-vault).
    'btn.vault': 'Backup',
    'label.vault': 'Vault backup',
    'vault.description': 'Export all drawers to a single .clavis-vault file, or import one. Each drawer stays encrypted with its own password. Titles, icons and dates are visible in the file. Import skips drawers that already exist.',
    'btn.export_vault': 'Export vault',
    'btn.import_vault': 'Import vault',
    'msg.vault_exported': 'Vault exported successfully.',
    'msg.vault_export_failed': 'The vault export did not finish. The file was not written.',
    'msg.vault_imported': 'Vault imported: {imported} imported, {skipped} skipped.',
    'msg.error_import_vault': 'Could not import the vault.',
    'msg.vault_import_partial': 'The vault import stopped partway: {imported} imported.',
    'error.vault_invalid': 'That file is not a valid Clavis vault.',
    'error.vault_too_large': 'The vault is too large for the app to open or save.',
    'error.vault_too_many_drawers': 'The vault has too many drawers to import.',
    'error.vault_unreadable': 'The vault file could not be read.',
    'error.vault_bad_drawer': 'The drawer "{title}" could not be included in the vault.',
    'error.vault_bad_drawer_unknown': 'A drawer could not be included in the vault.',
    'error.vault_token_expired': 'The import request expired. Choose the file again.',
    'msg.error_create': 'Error creating drawer.',
    'msg.error_save': 'Error saving drawer:',
    'label.password': 'Password',
    'label.confirm_password': 'Confirm Password',
    // UX-02 — The strength meter's labels, which the component used to hardcode
    // in Portuguese while every other string in it went through t().
    'label.strength_too_short': 'Too short',
    'label.strength_too_simple': 'Too simple',
    'label.strength_good': 'Good',
    'label.strength_strong': 'Strong',
    'label.strength_excellent': 'Excellent',
    'label.title': 'Title',
    'label.content': 'Content',
    'label.credits_title': 'Credits & support',
    'label.settings': 'Settings',
    'settings.title': 'Settings',
    'settings.description': 'Language, idle lock, backup and information.',
    'settings.general': 'General',
    'settings.language': 'Language',
    'settings.language_system': 'System',
    'settings.idle_lock': 'Lock after inactivity',
    'settings.idle_never': 'Never',
    'settings.minute_one': '{n} minute',
    'settings.minute_other': '{n} minutes',
    'btn.check_updates': 'Check for updates',
    'msg.checking_updates': 'Checking for updates...',
    'msg.up_to_date': 'You have the latest version.',
    'label.hide_password': 'Hide password',
    'label.show_password': 'Show password',
    'label.new_drawer': 'New Drawer',
    'label.drawer_not_found': 'Drawer not found.',
    'btn.back': 'Back',
    'btn.unlock': 'Unlock',
    'label.drawer_locked': 'Drawer locked',
    'msg.drawer_locked_hint': 'Enter the drawer password to continue.',
    'btn.delete_drawer': 'Delete drawer',
    'btn.copy_content': 'Copy content',
    'msg.content_copied': 'Content copied. It will be cleared from the clipboard automatically.',
    'btn.save_and_back': 'Save drawer and back to menu',
    'msg.saving': 'Saving...',
    'msg.deleting': 'Deleting...',
    'msg.irreversible': 'This action is irreversible. Once deleted, the drawer and all its contents cannot be recovered.',
    'msg.address_copied': 'Address copied',
    'msg.copy_failed': 'Failed to copy',
    'btn.copy_address': 'Copy address',
    'label.about': 'About',
    'about.app_name': 'clavis',
    'about.version': 'Version {version}',
    'about.studio': 'A Bandua Studio app · by Marcelo Salvador',
    'label.licence': 'Licence',
    'msg.about_description': 'Clavis is an open-source, cross-platform encrypted notes app built to keep your passwords, PINs, bank details, and safe codes private and secure.',
    'msg.source_welcome': 'Source code, issues, and contributions are welcome on',
    // UX-11 — See the pt-PT note: the singular/plural split is chosen by Intl.PluralRules.
    'label.characters_one': '{cp} character',
    'label.characters_other': '{cp} characters',
    // UX-13 — Stable accessible name for the capacity bar (a progressbar needs a name).
    'label.capacity': 'Storage used',
    'label.percent': '{pct}%',
    'label.bytes': '{b} / {max} bytes',
    'label.at_limit': 'Save blocked — BYTE limit: {b} / {max} bytes.',
    'label.near_code_points': 'Code points near limit (save controlled by bytes).',
    'label.credits': 'Credits',
    'label.support_project': 'Support this project',
    'msg.support_description': "If it's useful to you, support the work.",
    'label.cryptocurrency': 'Cryptocurrency',
    'msg.crypto_network_hint': '(any EVM-compatible chain for ETH):',
    'msg.update_available': 'New version available: {version}',
    'msg.update_check_failed': 'Could not check for a new version.',
    'msg.from_portugal': 'From Portugal, with love.',
    'label.error_title': 'Something went wrong',
    'msg.error_restart_hint': 'An unexpected error occurred. Please restart the app to continue.',
    'label.error_details': 'Error details',
    'btn.restart': 'Restart',
    'label.loading_drawers': 'Loading drawers',
    'label.loading': 'Loading...',
    'msg.unsaved_changes_title': 'Unsaved changes',
    'msg.unsaved_changes_desc': 'This drawer has unsaved changes. If you leave without saving, they will be lost.',
    'btn.save_and_leave': 'Save and leave',
    'btn.discard_and_leave': 'Discard and leave',
    'error.invalid_id': 'Invalid drawer identifier.',
    'error.password_too_short': 'The password must be at least 12 characters with uppercase, lowercase, digit, symbol, or at least 20 characters.',
    'error.password_too_common': 'This password is too common or predictable. Choose another one.',
    'error.decrypt_failed': 'Incorrect password or drawer not found.',
    'error.write_failed': 'The operation could not be completed.',
    'error.file_not_found': 'The drawer could not be found.',
    'error.invalid_json': 'That file is not a valid Clavis drawer.',
    'error.wrong_password': 'Incorrect password.',
    'error.password_unchanged': 'The new password must be different from the current one.',
    'error.validation_error': 'The supplied data is not valid.',
    'error.content_too_large': 'This drawer is too large for the app to open or save.',
    'error.content_too_long': 'The text has too many characters to be saved.',
    'error.kdf_unavailable': 'This drawer uses Argon2, which is not included in this build.',
    'error.directory_unreadable': 'The drawer folder could not be read — check permissions.',
    'error.drawer_unreadable': 'Drawer file could not be read — check permissions.',
    'error.permission_denied': 'Permission denied — cannot delete drawer.',
    'error.update_check_failed': 'Could not reach GitHub to check for updates.',
  },
};

export type Locale = keyof typeof translations;

// Settings — the active locale. The renderer bootstrap reads the saved settings from
// the main process and calls setActiveLocale() BEFORE the first render; every change
// arrives through the same function. `null` means "follow the system language" and is
// the default, so code that runs before the bootstrap (and tests that pin
// navigator.language) still resolve through the shared resolveLocale().
//
// The resolved value always comes from main when a setting exists: main is the single
// owner of "system" (app.getLocale()), so the UI and the context menu cannot disagree.
let activeLocale: ResolvedLocale | null = null;

export function setActiveLocale(locale: ResolvedLocale | null): void {
  activeLocale = locale;
}

export function getActiveLocale(): ResolvedLocale {
  return activeLocale ?? resolveLocale(navigator.language || 'en');
}

// HYG-23 — There is no CI override here, and no environment override of any kind: the
// locale comes from the settings bootstrap (or the shared resolveLocale() fallback),
// never from process.env.
//
// This function used to open with `if (process.env.CI) return 'en';`, added on 2026-09-12
// to settle a PasswordModal.test.tsx failure on GitHub Actions. It was dead code in
// every packaged build — Vite rewrites `process.env` to `{}`, so the branch shipped as
// `{}.CI ? 'en' : …`, a constant undefined — and it stopped being needed by the tests
// long ago: jsdom's `navigator.language` is always 'en-US', and the tests that care
// about a locale pin it themselves. Measured before the removal: the suite was 513/513
// green with the branch deleted, with `CI=true` and with `CI` unset.
//
// A branch that reads like an override and does nothing is worse than no branch: the
// e2e comments here once claimed that `CI=1` pinned the packaged UI to English, and the
// e2e locale matrix had to be built around a lever that was never there.
//
// The guard against it coming back is in tests/i18n.test.ts — behavioural (the rendered
// language does not change when CI is set) and structural (this file holds no
// `process.env.CI`).
function detectLocale(): Locale {
  return getActiveLocale();
}

export function applyDocumentLanguage(): void {
  document.documentElement.lang = detectLocale();
}

// Alongside t(), never in the component: a second place that asks for the locale is a
// second decision about it, and this file already carries a note about `getLocale()`
// in the main process drifting from detectLocale(). Formatting numbers here is what
// puts the pt-PT space separator and the en comma in front of the user, instead of
// the ungrouped digits that String(n) produces.
export function formatNumber(value: number): string {
  return new Intl.NumberFormat(detectLocale()).format(value);
}

export function t(key: string, params?: Record<string, string>): string {
  const locale = detectLocale();
  const dict = translations[locale] || translations['en'];
  const value = dict[key] !== undefined ? dict[key] : (translations['en'][key] !== undefined ? translations['en'][key] : key);
  if (!params) return value;
  return value.replace(/\{(\w+)\}/g, (token: string, name: string) => (params[name] !== undefined ? params[name] : token));
}

// UX-11 — Plural-aware lookup. The count selects the key through the active locale's CLDR
// plural rules (Intl.PluralRules): the 'one' category takes the singular key, every other
// category takes the plural key. This keeps "1 character" / "2 characters" and the pt-PT
// "1 caractere" / "2 caracteres" in the catalogue, chosen by the locale's own rules rather
// than a hand-rolled `n === 1` test. The count itself is formatted by the caller through
// formatNumber, so digit grouping stays locale-aware.
export function tPlural(count: number, oneKey: string, otherKey: string, params?: Record<string, string>): string {
  const key = new Intl.PluralRules(detectLocale()).select(count) === 'one' ? oneKey : otherKey;
  return t(key, params);
}

const ERROR_MESSAGE_KEYS: Record<ErrorCode, string> = {
  [ErrorCode.INVALID_ID]: 'error.invalid_id',
  [ErrorCode.PASSWORD_TOO_SHORT]: 'error.password_too_short',
  [ErrorCode.PASSWORD_TOO_COMMON]: 'error.password_too_common',
  [ErrorCode.DECRYPT_FAILED]: 'error.decrypt_failed',
  [ErrorCode.WRONG_PASSWORD]: 'error.wrong_password',
  [ErrorCode.PASSWORD_UNCHANGED]: 'error.password_unchanged',
  [ErrorCode.WRITE_FAILED]: 'error.write_failed',
  [ErrorCode.FILE_NOT_FOUND]: 'error.file_not_found',
  [ErrorCode.INVALID_JSON]: 'error.invalid_json',
  [ErrorCode.VALIDATION_ERROR]: 'error.validation_error',
  [ErrorCode.CONTENT_TOO_LARGE]: 'error.content_too_large',
  // SAV-01 — the code-point cap (Zod's `.max`) and the byte cap are two limits, and the
  // user is told which one refused the save. Both strings live in the catalogues with no
  // number written into them: the ceiling has one owner in `src/shared/limits.ts`.
  [ErrorCode.CONTENT_TOO_LONG]: 'error.content_too_long',
  [ErrorCode.KDF_UNAVAILABLE]: 'error.kdf_unavailable',
  // DATA-03 — Store layer errors that were previously swallowed.
  [ErrorCode.DIRECTORY_UNREADABLE]: 'error.directory_unreadable',
  [ErrorCode.DRAWER_UNREADABLE]: 'error.drawer_unreadable',
  [ErrorCode.PERMISSION_DENIED]: 'error.permission_denied',
  [ErrorCode.UPDATE_CHECK_FAILED]: 'error.update_check_failed',
  [ErrorCode.VAULT_INVALID]: 'error.vault_invalid',
  [ErrorCode.VAULT_TOO_LARGE]: 'error.vault_too_large',
  [ErrorCode.VAULT_TOO_MANY_DRAWERS]: 'error.vault_too_many_drawers',
  [ErrorCode.VAULT_UNREADABLE]: 'error.vault_unreadable',
  // The drawer-specific message needs its title; callers with `details.title` use
  // `error.vault_bad_drawer` directly. This is the fallback when no title is set.
  [ErrorCode.VAULT_BAD_DRAWER]: 'error.vault_bad_drawer_unknown',
  [ErrorCode.VAULT_TOKEN_EXPIRED]: 'error.vault_token_expired',
};

export function tError(error: AppError): string {
  const key = ERROR_MESSAGE_KEYS[error.code];
  if (key !== undefined) {
    const translated = t(key);
    if (translated !== key && translated.trim() !== '') return translated;
  }
  return typeof error.message === 'string' && error.message.trim() !== ''
    ? error.message
    : t('label.error_title');
}
