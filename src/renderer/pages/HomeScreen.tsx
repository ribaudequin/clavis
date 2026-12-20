import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { DrawerListItem, EncryptedDrawer, ElectronAPI, ErrorCode, Result } from '../../shared/types';
import { SkeletonLoaders } from '../components/SkeletonLoader';
import { t, tError } from '../../i18n';
import { toast } from 'react-hot-toast';

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

const ViewDrawer = lazy(() => import('./ViewDrawer'));
const CreateDrawerModal = lazy(() => import('../components/CreateDrawerModal'));
const PasswordModal = lazy(() => import('../components/PasswordModal'));
const DeleteConfirmModal = lazy(() => import('../components/DeleteConfirmModal'));
const CreditsModal = lazy(() => import('../components/CreditsModal'));
const VaultModal = lazy(() => import('../components/VaultModal'));
const HeartIcon = lazy(() => import('../../../icons/svg/heart.svg?react'));

// HYG-24 — How long an export may stay unresolved before the blob is released and
// the export is reported as unfinished. Measured: the download of an in-memory blob
// completes ~70 ms after the click (the file appears; the item's state reads
// 'completed'), so this is a wide margin on the normal path. It exists for the
// abnormal one: a download that never ends would otherwise hold the exported
// ciphertext — up to the size of a whole drawer — in memory for the life of the
// window.
const EXPORT_DOWNLOAD_FALLBACK_MS = 30_000;

interface ViewState {
  drawerId: string;
  title: string;
  content: string;
}

function HomeScreen(): React.JSX.Element {
  const [drawers, setDrawers] = useState<DrawerListItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'updated-desc' | 'updated-asc' | 'name-asc' | 'name-desc'>('updated-desc');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCreditsModal, setShowCreditsModal] = useState(false);
  const [showVaultModal, setShowVaultModal] = useState(false);
  const [vaultBusy, setVaultBusy] = useState<'export' | 'import' | null>(null);
  const [unlockDrawerId, setUnlockDrawerId] = useState<string | null>(null);
  const [unlockDrawerTitle, setUnlockDrawerTitle] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [viewState, setViewState] = useState<ViewState | null>(null);
  const [loadingDrawers, setLoadingDrawers] = useState(true);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteTitle, setConfirmDeleteTitle] = useState('');

  // UX-07 — The plaintext password lives only in a ref, cleared on unmount.
  // It never enters React state, so it cannot be inspected via DevTools or
  // leaked through a state snapshot. The ref is passed to ViewDrawer for the
  // save operation and zeroed when the drawer closes.
  const viewPasswordRef = useRef<string | null>(null);

  // A pending unlock outlives the modal that asked for it: the main process keeps
  // deriving the key after the prompt is gone (the rate limiter can sleep up to
  // 30 s before the derivation even starts), so the result arrives long after the
  // user dismissed the prompt. The counter lets the cancel side invalidate the
  // attempt, and the resolution is then dropped instead of opening a drawer the
  // user explicitly refused.
  const unlockAttempt = useRef(0);

  // HYG-24 — The exports waiting for their download to end, keyed by the file name
  // Chromium was given. The blob URL may only be revoked once the browser is done
  // with it, and the renderer has no download event: the main process watches the
  // download and pushes the outcome here (see src/main/downloads.ts).
  //
  // The timer is the fallback, and it is not decorative: a download that never ends —
  // measured, a blob revoked before Chromium took it leaves the item at 'progressing'
  // forever, with no file and no error — would otherwise hold the exported ciphertext
  // in memory for the life of the window. The fallback releases it and says the
  // export did not finish, because a false failure costs the user one more export
  // and a false success costs them the file they thought they had.
  const pendingExports = useRef(
    new Map<string, { url: string; fileName: string; kind: 'drawer' | 'vault'; timer: ReturnType<typeof setTimeout> }>()
  );

  // Set synchronously before the first await of a vault export, so a second click
  // that lands before React re-renders the disabled buttons cannot start a second
  // export (the pendingExports check alone runs before the IPC round trip).
  const vaultExportInFlight = useRef(false);

  const api = (): ElectronAPI => window.electronAPI;

  // P1.3 — The list is filtered in the renderer: the main process has no search IPC
  // and only validates/returns metadata. Case-insensitive title match; sorting is a
  // copy so the stored order (and the existingTitles check) is untouched.
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleDrawers = drawers
    .filter((drawer) => drawer.title.toLowerCase().includes(normalizedQuery))
    .slice()
    .sort((a, b) => {
      if (sortBy === 'updated-desc') return b.updatedAt - a.updatedAt;
      if (sortBy === 'updated-asc') return a.updatedAt - b.updatedAt;
      const byName = a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      return sortBy === 'name-asc' ? byName : -byName;
    });

  // A2-deferred — The call sites below start a promise from a place React cannot
  // await: an effect, or a handler that must stay synchronous. The handlers catch
  // their own bridge failures and toast them, so the only way one of these promises
  // can reject is a throw from inside its own catch or finally block — rare, and
  // silent until now, because nothing was attached to the returned promise. This
  // keeps that last case on screen instead of letting it reach the global handler.
  function reportFailure(promise: Promise<unknown>, message: string): void {
    void promise.catch(() => {
      toast.error(message);
    });
  }

  // `showSkeleton` is only for the first mount. Refreshes after create, delete,
  // import and back-navigation update the list in place; flipping the flag there made
  // the skeleton flash over a list the user was already looking at.
  async function loadDrawers(showSkeleton = false): Promise<void> {
    if (showSkeleton) setLoadingDrawers(true);
    try {
      const result = await api().listDrawers();
      if (!result.ok) {
        console.error('Failed to list drawers:', result.error);
        toast.error(tError(result.error));
        return;
      }
      setDrawers(result.data);
    } catch {
      toast.error(t('msg.error_load_drawers'));
    } finally {
      if (showSkeleton) setLoadingDrawers(false);
    }
  }

  useEffect(() => {
    reportFailure(loadDrawers(true), t('msg.error_load_drawers'));
  }, []);

  // HYG-24 — The one push the app has: the main process tells us how the export
  // download ended, because the renderer has no download event of its own and the
  // blob URL may only be revoked once the browser is done with it. The listener is
  // released on unmount, so a window that goes away does not leave a callback
  // pointing at a component that is no longer there.
  // UX-06 — Now keyed by token (returned by export-drawer). The outcome 'cancelled'
  // means the user closed the save dialog — not an error, so no toast.
  useEffect(() => {
    const unsubscribe = api().onExportDownloadDone(({ token, outcome }) => {
      if (!token) {
        console.warn('[Export] download done without token', { outcome });
        return;
      }
      const pending = pendingExports.current.get(token);
      if (!pending) return;
      pendingExports.current.delete(token);
      clearTimeout(pending.timer);
      URL.revokeObjectURL(pending.url);
      if (outcome === 'completed') {
        toast.success(t(pending.kind === 'vault' ? 'msg.vault_exported' : 'msg.drawer_exported'));
      } else if (outcome === 'interrupted') {
        // Disk error, blob gone, etc. — genuine failure.
        toast.error(t(pending.kind === 'vault' ? 'msg.vault_export_failed' : 'msg.drawer_export_failed'));
      } else {
        // outcome === 'cancelled' — user closed the save dialog. Neutral, no toast.
        console.info('[Export] cancelled by user', { token });
      }
    });
    return () => {
      unsubscribe();
      // Whatever was still in flight is released with the screen. The notification
      // will not arrive any more — the listener is gone — so the fallback timer
      // would be the only thing left holding the blob, and it would fire a toast
      // into a screen that is no longer there.
      for (const [token, pending] of pendingExports.current) {
        clearTimeout(pending.timer);
        URL.revokeObjectURL(pending.url);
        pendingExports.current.delete(token);
      }
    };
  }, []);

  // P1.7 — The "New Drawer" shortcut (Ctrl+N, or ⌘N on macOS), bound on `document`
  // for the same reason the save shortcut is (UX-16, ViewDrawer): the root is not a
  // tab stop, so a React onKeyDown on it would only fire while it held focus. The
  // native menu is gone (Menu.setApplicationMenu(null)), so there is no accelerator
  // to clash with.
  //
  // The guard is the whole point of listing the overlay states as dependencies: while
  // any modal is open, or a drawer is being viewed (HomeScreen early-returns the
  // ViewDrawer there, so this effect must no-op via the `viewState` guard), the
  // shortcut returns without preventDefault — it never stacks a second modal on top
  // of one, nor fires behind one. The open action is a stable setState, so no ref is
  // needed; the listener is rebound only when one of the guard states changes.
  useEffect(() => {
    function onDocumentKeyDown(e: KeyboardEvent): void {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'n' || e.key === 'N')) {
        if (viewState || showCreateModal || showCreditsModal || showVaultModal || unlockDrawerId || confirmDeleteId) {
          return;
        }
        e.preventDefault();
        setShowCreateModal(true);
      }
    }
    document.addEventListener('keydown', onDocumentKeyDown);
    return () => document.removeEventListener('keydown', onDocumentKeyDown);
  }, [viewState, showCreateModal, showCreditsModal, showVaultModal, unlockDrawerId, confirmDeleteId]);

  function renderIcon(iconData: string): React.JSX.Element {
    let colors: string[] = [];
    try {
      colors = JSON.parse(iconData);
      if (!Array.isArray(colors)) colors = [];
    } catch {
      colors = [];
    }
    return (
      <div className="grid grid-cols-3 grid-rows-3 w-8 h-8 gap-0.5">
        {colors.map((color, i) => (
          <div key={i} className="w-2 h-2 rounded-xs" style={{ backgroundColor: color }} />
        ))}
      </div>
    );
  }

  // UX-06 — Only one export at a time. The main process returns a token that we
  // use as the key for pendingExports and as the download filename. If another
  // export is attempted while one is pending, we refuse it.
  async function handleExport(id: string): Promise<void> {
    // Refuse if there's already a pending export (any token in the map).
    if (pendingExports.current.size > 0) {
      toast.error(t('msg.export_pending'));
      return;
    }
    setExportingId(id);
    try {
      const result = await api().exportDrawer(id);
      if (!result.ok) {
        toast.error(tError(result.error));
        return;
      }
      const { token, content } = result.data;
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      // Use token as filename so main process can correlate download outcome.
      const fileName = `${token}.clavis`;
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      // HYG-24 — The revoke happens when the download ends, not here. Revoking now
      // works only because Chromium resolves the blob URL during the click's default
      // action, and a revoke that lands before that resolution kills the download
      // outright: measured, the item sits at 'progressing' forever, no file is
      // written, and the app says "exported successfully" anyway.
      pendingExports.current.set(token, {
        url,
        fileName,
        kind: 'drawer',
        timer: setTimeout(() => {
          const pending = pendingExports.current.get(token);
          if (!pending) return;
          pendingExports.current.delete(token);
          URL.revokeObjectURL(pending.url);
          toast.error(t('msg.drawer_export_failed'));
        }, EXPORT_DOWNLOAD_FALLBACK_MS),
      });
    } catch {
      toast.error(t('msg.error_export'));
    } finally {
      setExportingId(null);
    }
  }

  async function handleDelete(id: string): Promise<void> {
    setConfirmDeleteId(id);
  }

  async function confirmDelete(): Promise<void> {
    if (!confirmDeleteId) {
      setConfirmDeleteId(null);
      return;
    }
    const id = confirmDeleteId;
    setConfirmDeleteId(null);
    setDeletingId(id);
    try {
      const result = await api().deleteDrawer(id);
      if (!result.ok) {
        toast.error(tError(result.error));
        window.focus();
        return;
      }
      toast.success(t('msg.drawer_deleted'));
      await loadDrawers();
    } catch {
      // A2-deferred — `deleteDrawer` answers with a Result, so what this catches
      // is the bridge itself failing (a closed channel, a crashed main process).
      // The sentence is the complete one, not the `msg.error_delete` prefix, so
      // the toast cannot end in a dangling colon. Same treatment as
      // DeleteConfirmModal's own catch and ViewDrawer's delete.
      toast.error(t('msg.error_delete_failed'));
    } finally {
      setDeletingId(null);
      window.focus();
      // Ensure next modal can receive focus on Windows after dialog closes
      setTimeout(() => window.focus(), 0);
    }
  }

  async function handleImport(): Promise<void> {
    setImporting(true);
    try {
      const result = await api().openFile();
      if (!result.ok) {
        toast.error(tError(result.error));
        return;
      }
      if (!result.data) return;
      try {
        const importResult = await api().importDrawer(result.data.token);
        if (!importResult.ok) {
          toast.error(tError(importResult.error));
          return;
        }
        toast.success(t('msg.imported'));
        await loadDrawers();
      } catch {
        toast.error(t('msg.error_import'));
      }
    } catch {
      toast.error(t('msg.error_import'));
    } finally {
      setImporting(false);
    }
  }

  // P2.2 — Whole-vault backup export. Same blob-download flow as a drawer export,
  // with the longer .clavis-vault file name; the download outcome is matched by token
  // and the pending entry's kind selects the vault toast.
  async function handleExportVault(): Promise<void> {
    if (pendingExports.current.size > 0) {
      toast.error(t('msg.export_pending'));
      return;
    }
    if (vaultExportInFlight.current) return;
    vaultExportInFlight.current = true;
    setVaultBusy('export');
    try {
      const result = await api().exportVault();
      if (!result.ok) {
        if (result.error.code === ErrorCode.VAULT_BAD_DRAWER) {
          const details = result.error.details as { title?: unknown } | undefined;
          const title = typeof details?.title === 'string' ? details.title : '';
          toast.error(title ? t('error.vault_bad_drawer', { title }) : t('error.vault_bad_drawer_unknown'));
          return;
        }
        toast.error(tError(result.error));
        return;
      }
      const { token, content } = result.data;
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const fileName = `${token}.clavis-vault`;
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      pendingExports.current.set(token, {
        url,
        fileName,
        kind: 'vault',
        timer: setTimeout(() => {
          const pending = pendingExports.current.get(token);
          if (!pending) return;
          pendingExports.current.delete(token);
          URL.revokeObjectURL(pending.url);
          toast.error(t('msg.vault_export_failed'));
        }, EXPORT_DOWNLOAD_FALLBACK_MS),
      });
      setShowVaultModal(false);
    } catch {
      toast.error(t('msg.vault_export_failed'));
    } finally {
      vaultExportInFlight.current = false;
      setVaultBusy(null);
    }
  }

  // P2.2 — Whole-vault backup import: file dialog token, then import; the main
  // process validates the whole file before writing and skips drawers that exist.
  async function handleImportVault(): Promise<void> {
    setVaultBusy('import');
    try {
      const dialog = await api().openVaultFile();
      if (!dialog.ok) {
        toast.error(tError(dialog.error));
        return;
      }
      if (!dialog.data) return;
      try {
        const result = await api().importVault(dialog.data.token);
        if (!result.ok) {
          // A partial import already wrote some drawers; tell the user how many and
          // reload the list so those drawers show up.
          if (result.error.code === ErrorCode.WRITE_FAILED) {
            const details = result.error.details as { imported?: unknown } | undefined;
            if (typeof details?.imported === 'number' && details.imported > 0) {
              toast.error(t('msg.vault_import_partial', { imported: String(details.imported) }));
              setShowVaultModal(false);
              await loadDrawers();
              return;
            }
          }
          toast.error(tError(result.error));
          return;
        }
        toast.success(
          t('msg.vault_imported', {
            imported: String(result.data.imported),
            skipped: String(result.data.skipped),
          })
        );
        setShowVaultModal(false);
        await loadDrawers();
      } catch {
        toast.error(t('msg.error_import_vault'));
      }
    } catch {
      toast.error(t('msg.error_import_vault'));
    } finally {
      setVaultBusy(null);
    }
  }

  function handleDrawerClick(id: string, title: string): void {
    setUnlockDrawerId(id);
    setUnlockDrawerTitle(title);
    setUnlockError(null);
  }

  async function handleUnlockSubmit(password: string): Promise<void> {
    if (!unlockDrawerId) return;
    const drawerId = unlockDrawerId;
    const attempt = ++unlockAttempt.current;
    try {
      const result = await api().unlockDrawer(drawerId, password);
      // Stale attempt: the prompt was dismissed (or a newer attempt started) while
      // this promise was in flight, so there is nothing left to open and no error
      // to report — the drawer may not even be the one on screen any more.
      if (attempt !== unlockAttempt.current) return;
      if (!result.ok) {
        setUnlockError(tError(result.error));
        return;
      }
      if (result.data === null) {
        setUnlockError(t('label.drawer_not_found'));
        return;
      }
      setUnlockDrawerId(null);
      viewPasswordRef.current = password;
      setViewState({
        drawerId,
        title: result.data.title,
        content: result.data.content,
      });
    } catch {
      if (attempt !== unlockAttempt.current) return;
      setUnlockError(tError({ code: ErrorCode.DECRYPT_FAILED, message: 'Failed to unlock drawer' }));
    }
  }

  function closeUnlockModal(): void {
    // The invalidation belongs to the cancel side: the pending promise cannot be
    // aborted, so the attempt is marked stale here and its result is discarded.
    unlockAttempt.current++;
    setUnlockDrawerId(null);
    setUnlockError(null);
  }

  async function handleSaveDrawer(
    id: string,
    password: string,
    title: string,
    content: string
  ): Promise<import('../../shared/types').Result<void>> {
    return api().saveDrawer(id, password, title, content);
  }

  async function handleChangeDrawerPassword(
    id: string,
    currentPassword: string,
    newPassword: string
  ): Promise<Result<void>> {
    return api().changeDrawerPassword(id, currentPassword, newPassword);
  }

  async function handleDeleteDrawer(id: string): Promise<import('../../shared/types').Result<void>> {
    return api().deleteDrawer(id);
  }

  // P1.1 — Resume a locked dirty drawer: the normal unlock path checks the password
  // (rate limiter included); a wrong password is an error, and a missing drawer is
  // not a valid resume either.
  async function handleVerifyPassword(id: string, candidate: string): Promise<Result<boolean>> {
    const result = await api().unlockDrawer(id, candidate);
    if (!result.ok) return result;
    return { ok: true, data: result.data !== null };
  }

  function handleLocked(): void {
    // UX-07 — The password ref must be cleared on this path too, not only on Back.
    viewPasswordRef.current = null;
    setViewState(null);
    reportFailure(loadDrawers(), t('msg.error_load_drawers'));
  }

  async function handleCopySecret(text: string): Promise<Result<void>> {
    return api().copySecret(text);
  }

if (viewState) {
    const password = viewPasswordRef.current;
    return (
      <Suspense fallback={<div className="min-h-screen bg-gray-50 flex items-center justify-center">{t('label.loading')}</div>}>
        <ViewDrawer
          drawerId={viewState.drawerId}
          password={password ?? ''}
          initialTitle={viewState.title}
          initialContent={viewState.content}
          onSave={handleSaveDrawer}
          onChangePassword={handleChangeDrawerPassword}
          onPasswordChanged={(newPassword) => { viewPasswordRef.current = newPassword; }}
          onDelete={handleDeleteDrawer}
          onLocked={handleLocked}
          onVerifyPassword={handleVerifyPassword}
          onCopy={handleCopySecret}
          onBack={() => {
            // UX-07 — Clear password ref on unmount; it never lived in React state.
            viewPasswordRef.current = null;
            setViewState(null);
            // A2-deferred — a callback prop cannot await, so the rejection is reported
            // here instead of escaping to the global handler.
            reportFailure(loadDrawers(), t('msg.error_load_drawers'));
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
       <header className="bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center cursor-default">
         <h1 className="text-xl font-semibold text-gray-800">Clavis</h1>
          <div className="flex gap-2 items-center">
            <button
              onClick={() => setShowCreateModal(true)}
              aria-keyshortcuts="Control+N Meta+N"
              className="px-3 py-1 text-sm text-white bg-blue-600 rounded hover:bg-blue-700"
            >
              {t('btn.new')}
            </button>
            <button
              onClick={handleImport}
              disabled={importing}
              className="px-3 py-1 text-sm text-gray-700 bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50"
            >
              {importing ? t('btn.importing') : t('btn.import')}
            </button>
            <button
              onClick={() => setShowVaultModal(true)}
              disabled={vaultBusy !== null}
              className="px-3 py-1 text-sm text-gray-700 bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50"
            >
              {t('btn.vault')}
            </button>
              <Suspense fallback={<div className="w-5 h-5 animate-pulse bg-gray-200 rounded" />}>
                <button
                  onClick={() => setShowCreditsModal(true)}
                  className="p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded"
                  aria-label={t('label.credits_title')}
                  title={t('label.credits_title')}
                >
                  <HeartIcon className="w-5 h-5" style={{ color: 'var(--heart-surface)' }} />
                </button>
              </Suspense>
          </div>
       </header>

     <main className="px-6 py-6 max-w-4xl mx-auto">
       {!loadingDrawers && drawers.length > 0 && (
         <div className="flex flex-col gap-2 mb-4 sm:flex-row sm:items-center">
           <input
             type="search"
             value={searchQuery}
             onChange={(e) => setSearchQuery(e.target.value)}
             placeholder={t('placeholder.search_drawers')}
             aria-label={t('label.search_drawers')}
             className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded bg-white text-gray-800"
           />
           <select
             value={sortBy}
             onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
             aria-label={t('label.sort_drawers')}
             className="px-3 py-2 text-sm border border-gray-300 rounded bg-white text-gray-800"
           >
             <option value="updated-desc">{t('sort.updated_desc')}</option>
             <option value="updated-asc">{t('sort.updated_asc')}</option>
             <option value="name-asc">{t('sort.name_asc')}</option>
             <option value="name-desc">{t('sort.name_desc')}</option>
           </select>
         </div>
       )}
       {loadingDrawers ? (
         <SkeletonLoaders count={3} />
       ) : drawers.length === 0 ? (
         <div className="text-center py-12">
           <p className="text-gray-500 mb-4">{t('msg.no_drawers')}</p>
           <button
             onClick={() => setShowCreateModal(true)}
             className="px-4 py-2 text-sm text-white bg-blue-600 rounded hover:bg-blue-700"
           >
             {t('btn.create_first')}
           </button>
         </div>
       ) : visibleDrawers.length === 0 ? (
         <div className="text-center py-12">
           <p className="text-gray-500 mb-4">{t('msg.no_matching_drawers')}</p>
           <button
             onClick={() => setSearchQuery('')}
             className="px-4 py-2 text-sm text-white bg-blue-600 rounded hover:bg-blue-700"
           >
             {t('btn.clear_search')}
           </button>
         </div>
       ) : (
         <ul className="space-y-2" role="list">
           {visibleDrawers.map((drawer) => (
             <li
               key={drawer.id}
               className="flex items-center gap-3 p-3 bg-white rounded-lg shadow-xs hover:bg-gray-50"
             >
               <button
                 type="button"
                 onClick={() => !exportingId && !deletingId && handleDrawerClick(drawer.id, drawer.title)}
                 disabled={!!exportingId || !!deletingId}
                 className="flex-1 flex items-center gap-3 text-left disabled:opacity-50"
               >
                 <div aria-hidden="true">{renderIcon(drawer.iconData)}</div>
                 <span className="flex-1 text-gray-800">{drawer.title}</span>
               </button>
               <button
                 type="button"
                 onClick={(e) => { e.stopPropagation(); handleExport(drawer.id); }}
                 disabled={exportingId === drawer.id}
                 aria-label={`${t('btn.export')} — ${drawer.title}`}
                 className="text-xs text-gray-600 hover:text-gray-700 disabled:opacity-50"
               >
                 {exportingId === drawer.id ? t('btn.exporting') : t('btn.export')}
               </button>
               <button
                 type="button"
                 onClick={(e) => { e.stopPropagation(); handleDelete(drawer.id); setConfirmDeleteTitle(drawer.title); }}
                 disabled={deletingId === drawer.id}
                 aria-label={`${t('btn.delete')} — ${drawer.title}`}
                 className="text-xs text-red-700 hover:text-red-800 disabled:opacity-50"
               >
                 {deletingId === drawer.id ? t('btn.deleting') : t('btn.delete')}
               </button>
             </li>
           ))}
         </ul>
       )}
     </main>

     {showCreateModal && (
       <Suspense fallback={<div className="fixed inset-0 flex items-center justify-center bg-black/50" />}>
          <CreateDrawerModal
            key={`create-${drawers.length}`}
            existingTitles={drawers.map((drawer) => drawer.title)}
            onClose={() => {
             setShowCreateModal(false);
             window.focus();
           }}
           onCreated={() => {
             setShowCreateModal(false);
             window.focus();
             reportFailure(loadDrawers(), t('msg.error_load_drawers'));
           }}
         />
       </Suspense>
     )}

     {unlockDrawerId && (
       <Suspense fallback={<div className="fixed inset-0 flex items-center justify-center bg-black/50" />}>
          <PasswordModal
            drawerId={unlockDrawerId}
            drawerTitle={unlockDrawerTitle}
            onClose={closeUnlockModal}
            onSubmit={handleUnlockSubmit}
            error={unlockError}
          />
       </Suspense>
     )}

     {confirmDeleteId && (
       <Suspense fallback={<div className="fixed inset-0 flex items-center justify-center bg-black/50" />}>
         <DeleteConfirmModal
           drawerTitle={confirmDeleteTitle}
           onConfirm={confirmDelete}
           onCancel={() => {
             setConfirmDeleteId(null);
             window.focus();
           }}
         />
       </Suspense>
     )}

     {showCreditsModal && (
       <Suspense fallback={<div className="fixed inset-0 flex items-center justify-center bg-black/50" />}>
         <CreditsModal isOpen={showCreditsModal} onClose={() => setShowCreditsModal(false)} />
       </Suspense>
     )}

     {showVaultModal && (
       <Suspense fallback={<div className="fixed inset-0 flex items-center justify-center bg-black/50" />}>
         <VaultModal
           busy={vaultBusy}
           onExport={() => {
             reportFailure(handleExportVault(), t('msg.vault_export_failed'));
           }}
           onImport={() => {
             reportFailure(handleImportVault(), t('msg.error_import_vault'));
           }}
           onClose={() => {
             setShowVaultModal(false);
             window.focus();
           }}
         />
       </Suspense>
     )}
   </div>
 );
}

export default HomeScreen;
