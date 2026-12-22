import React, { useRef } from 'react';
import { t } from '../../i18n';
import { toast } from 'react-hot-toast';
import HeartIcon from '../../../icons/svg/heart.svg?react';
import KoFiIcon from '../../../icons/svg/kofi-light.svg?react';
import PatreonIcon from '../../../icons/svg/patreon.svg?react';
import GithubDarkIcon from '../../../icons/svg/github-dark.svg?react';
import GithubLightIcon from '../../../icons/svg/github-light.svg?react';
import EthIcon from '../../../icons/svg/eth.svg?react';
import SolIcon from '../../../icons/svg/sol.svg?react';
import ClavisIcon from '../../../icons/svg/clavis.svg?react';
import BanduaIcon from '../../../icons/svg/bandua.svg?react';
import XIcon from '../../../icons/svg/x.svg?react';
import LinkedInIcon from '../../../icons/svg/linkedin.svg?react';

const REPO_URL = 'https://github.com/ribaudequin/clavis';
const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`;
const X_URL = 'https://x.com/banduastudio';
const LINKEDIN_URL = 'https://www.linkedin.com/in/bandua-marcelo-salvador';

export type UpdateCheckState = 'idle' | 'checking' | 'up-to-date' | 'available' | 'failed';

export interface AboutCreditsProps {
  appVersion: string | null;
  updateState: UpdateCheckState;
  newVersion: string | null;
  onCheckUpdate: () => void;
}

function CopyButton({ text }: { text: string }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t('msg.address_copied'));
    } catch {
      toast.error(t('msg.copy_failed'));
    }
  }

  return (
    <button
      ref={ref}
      type="button"
      onClick={handleCopy}
      className="p-0.5 rounded hover:bg-gray-200 text-gray-500 hover:text-gray-600 transition-colors"
      aria-label={t('btn.copy_address')}
      title={t('btn.copy_address')}
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
      </svg>
    </button>
  );
}

// About & credits content, moved out of CreditsModal. It is a section inside the
// Settings modal, not a dialog of its own. The GitHub request behind "Check for
// updates" runs only when the user presses that button — opening Settings must not
// contact the network (SECURITY.md, Network posture).
function AboutCredits({ appVersion, updateState, newVersion, onCheckUpdate }: AboutCreditsProps): React.JSX.Element {
  return (
    <div className="space-y-3">
      <section className="bg-linear-to-br from-blue-50 to-indigo-50 rounded-xl p-4">
        <div className="flex items-center gap-2 mb-2">
          <ClavisIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-blue-800 uppercase tracking-wide">{t('label.about')}</h3>
        </div>
        <p className="text-sm font-semibold text-gray-900 leading-relaxed">
          <span>{t('about.app_name')}</span>
          {appVersion ? <span className="font-normal text-gray-600"> · {t('about.version', { version: appVersion })}</span> : null}
        </p>
        <p className="text-sm text-gray-700 leading-relaxed">
          {t('msg.about_description')}
        </p>
        <p className="text-sm text-gray-700 leading-relaxed mt-2">
          {t('msg.source_welcome')}{' '}
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-700 hover:underline font-medium">
            GitHub
          </a>.
        </p>
        <p className="text-sm text-gray-700 leading-relaxed mt-2">
          {t('label.licence')}:{' '}
          <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-700 hover:underline font-medium">
            MIT
          </a>
        </p>
      </section>

      <section className="bg-gray-50 rounded-xl p-4">
        <div className="flex items-center gap-2 mb-3">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-600" aria-hidden="true">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
            <circle cx="9" cy="7" r="4"></circle>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
          </svg>
          <h3 className="text-sm font-semibold text-gray-800 uppercase tracking-wide">{t('label.credits')}</h3>
        </div>
        <ul className="space-y-2">
          <li className="flex items-center justify-center gap-2">
            <BanduaIcon className="w-8 h-8 shrink-0" aria-hidden="true" />
            <span className="text-sm text-gray-700 text-pretty">{t('about.studio')}</span>
          </li>
          <li className="flex items-center justify-center gap-4">
            <a
              href={X_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-200 rounded-lg transition-colors"
            >
              <XIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              @banduastudio
            </a>
            <a
              href={LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-200 rounded-lg transition-colors"
            >
              <LinkedInIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              LinkedIn
            </a>
          </li>
        </ul>
      </section>

      <section className="bg-amber-50/60 rounded-xl p-4 border border-amber-100">
        <div className="flex items-center gap-2 mb-3">
          <span className="w-6 h-6 rounded-md flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--heart-surface)' }}>
            <HeartIcon className="w-4 h-4" style={{ color: 'var(--heart-on-surface)' }} aria-hidden="true" />
          </span>
          <h3 className="text-sm font-semibold text-amber-800 uppercase tracking-wide">{t('label.support_project')}</h3>
        </div>
        <p className="text-sm text-gray-700 leading-relaxed mb-3">
          {t('msg.support_description')}
        </p>
        <div className="flex gap-2">
          <a
            href="https://ko-fi.com/A0383T5"
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <KoFiIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
            Ko-fi
          </a>
          <a
            href="https://www.patreon.com/banduastudio"
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <PatreonIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
            Patreon
          </a>
        </div>

        <div className="mt-4 pt-3 border-t border-amber-200">
          <p className="text-sm font-medium text-gray-800 mb-2">{t('label.cryptocurrency')} <span className="font-normal text-gray-600">{t('msg.crypto_network_hint')}</span></p>
          <ul className="space-y-2">
            <li className="flex items-center gap-1">
              <span className="text-sm font-medium text-gray-700 w-8 shrink-0">ETH:</span>
              <code className="bg-gray-100 px-2 py-1 rounded text-xs break-all flex-1" translate="no">0x466f0c3ee495a3dc851fafa5c4720ab2fdcd4af4</code>
              <CopyButton text="0x466f0c3ee495a3dc851fafa5c4720ab2fdcd4af4" />
            </li>
            <li className="flex items-center gap-1">
              <span className="text-sm font-medium text-gray-700 w-8 shrink-0">SOL:</span>
              <code className="bg-gray-100 px-2 py-1 rounded text-xs break-all flex-1" translate="no">Hnw5z47sk1hS6FsnCLfgX8pZhDryQVnZpzWJjSSRV5Nf</code>
              <CopyButton text="Hnw5z47sk1hS6FsnCLfgX8pZhDryQVnZpzWJjSSRV5Nf" />
            </li>
          </ul>
          <div className="flex flex-wrap justify-between gap-2 mt-3">
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors">
              <GithubDarkIcon className="w-4 h-4" aria-hidden="true" />
              GitHub
            </a>
            <a href="https://etherscan.io/address/0x466f0c3ee495a3dc851fafa5c4720ab2fdcd4af4" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors">
              <EthIcon className="w-4 h-4" aria-hidden="true" />
              ETH
            </a>
            <a href="https://solscan.io/account/Hnw5z47sk1hS6FsnCLfgX8pZhDryQVnZpzWJjSSRV5Nf" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors">
              <SolIcon className="w-4 h-4" aria-hidden="true" />
              SOL
            </a>
          </div>

          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={onCheckUpdate}
              disabled={updateState === 'checking'}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-50 transition-colors"
            >
              {updateState === 'checking' ? t('msg.checking_updates') : t('btn.check_updates')}
            </button>
            {updateState === 'up-to-date' ? (
              <p role="status" className="text-xs text-gray-600 text-center">{t('msg.up_to_date')}</p>
            ) : null}
            {updateState === 'failed' ? (
              <p role="status" className="text-xs text-gray-600 text-center">{t('msg.update_check_failed')}</p>
            ) : null}
            {updateState === 'available' && newVersion ? (
              <a href={`${REPO_URL}/releases/latest`} target="_blank" rel="noopener noreferrer" className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-green-600 hover:bg-green-700 text-white text-sm font-bold rounded-xl shadow-lg shadow-green-600/20 transition-all">
                <GithubLightIcon className="w-5 h-5" aria-hidden="true" />
                {t('msg.update_available', { version: newVersion })}
              </a>
            ) : null}
          </div>
        </div>
      </section>

      <p className="text-center italic text-xs text-gray-500 pt-3 border-t border-gray-100">
        <HeartIcon className="w-3 h-3 inline-block mr-1" style={{ color: 'var(--heart-surface)' }} aria-hidden="true" />
        {t('msg.from_portugal')}
      </p>
    </div>
  );
}

export default AboutCredits;
