import { useState, type FormEvent } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, ShieldCheck, X } from 'lucide-react';
import type { AuthMode, SecurityConfig } from '../types/NEHA';
import { ApiError, nehaApi } from '../lib/api';

interface ChangePasscodeModalProps {
  token: string;
  authMode?: AuthMode;
  securityConfig?: SecurityConfig;
  onSecurityConfigUpdated?: (config: SecurityConfig) => void;
  onClose: () => void;
  onPasscodeUpdated: (newToken: string) => void;
  onUnauthorized: () => void;
}

export function ChangePasscodeModal({
  token,
  authMode = 'claimed',
  securityConfig,
  onSecurityConfigUpdated,
  onClose,
  onPasscodeUpdated,
  onUnauthorized,
}: ChangePasscodeModalProps) {
  const [secConfig, setSecConfig] = useState<SecurityConfig>(
    securityConfig ?? {
      requirePassword: false,
      requirePasscode: false,
      startupLock: false,
    },
  );
  const [savingSec, setSavingSec] = useState(false);

  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const isEnvManaged = authMode === 'env';
  const isUnclaimed = authMode === 'unclaimed';
  const isDirectLaunch =
    !secConfig.requirePassword && !secConfig.requirePasscode && !secConfig.startupLock;

  async function handleToggleSecurityFlag(key: keyof SecurityConfig) {
    if (isEnvManaged || savingSec) return;
    setError(null);
    const nextConfig: SecurityConfig = {
      ...secConfig,
      [key]: !secConfig[key],
    };
    setSavingSec(true);
    try {
      const updated = await nehaApi.updateSecurityConfig(token, nextConfig);
      setSecConfig(updated);
      onSecurityConfigUpdated?.(updated);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError('Unable to update security lock setting.');
    } finally {
      setSavingSec(false);
    }
  }

  async function handleCopyKey() {
    if (!newRecoveryKey) return;
    try {
      await navigator.clipboard.writeText(newRecoveryKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (isEnvManaged) {
      setError('Passcode is managed by NEHA_ACCESS_TOKEN in Settings > Secrets.');
      return;
    }
    if (!isUnclaimed && !currentPasscode.trim()) {
      setError('Enter your current passcode.');
      return;
    }
    if (newPasscode.trim().length < 6) {
      setError('Minimum 6 digits or characters required.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setError('Passcodes do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = isUnclaimed
        ? await nehaApi.setupPasscode(newPasscode)
        : await nehaApi.changePasscode(token, currentPasscode, newPasscode);
      onPasscodeUpdated(res.token);
      setNewRecoveryKey(res.recoveryKey);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401 && !err.message.toLowerCase().includes('current passcode')) {
          onUnauthorized();
          return;
        }
        setError(err.message);
      } else {
        setError('Unable to update passcode.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-passcode-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {newRecoveryKey ? (
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <KeyRound className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            )}
            <h2
              id="change-passcode-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {newRecoveryKey ? 'Passcode Updated' : 'SecurityConfig & Passcode'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isEnvManaged && !newRecoveryKey && (
          <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Startup &amp; Lock Policy
              </span>
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                {isDirectLaunch ? 'Direct Dashboard Launch' : 'Lock Enabled'}
              </span>
            </div>

            {(
              [
                { key: 'requirePassword', label: 'REQUIRE_PASSWORD' },
                { key: 'requirePasscode', label: 'REQUIRE_PASSCODE' },
                { key: 'startupLock', label: 'STARTUP_LOCK' },
              ] as const
            ).map((item) => {
              const active = secConfig[item.key];
              return (
                <div key={item.key} className="flex items-center justify-between gap-3">
                  <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                    {item.label}
                  </span>
                  <button
                    type="button"
                    disabled={savingSec}
                    onClick={() => void handleToggleSecurityFlag(item.key)}
                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-600 text-white hover:bg-sky-700'
                        : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {active ? 'true' : 'false'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {isEnvManaged ? (
          <div className="mt-5 space-y-4">
            <p className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-3 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
              This workspace uses <code className="font-mono">NEHA_ACCESS_TOKEN</code> from environment Secrets. Update it in{' '}
              <span className="font-semibold">Settings &gt; Secrets</span> to change the access token.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-slate-900 dark:bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-sky-500 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        ) : newRecoveryKey ? (
          <div className="mt-5 space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Your operator passcode has been saved. Store this Recovery Key in case you enable lock mode later:
            </p>
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <code className="font-mono text-xs font-semibold tracking-wider text-slate-900 dark:text-slate-100 tabular-nums">
                {newRecoveryKey}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyKey()}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedKey ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {!isUnclaimed && (
              <div>
                <label
                  htmlFor="current-passcode"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Current Passcode / Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="current-passcode"
                    type={showCurrent ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={currentPasscode}
                    onChange={(e) => setCurrentPasscode(e.target.value)}
                    placeholder="Enter current passcode"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((prev) => !prev)}
                    aria-label={showCurrent ? 'Hide current passcode' : 'Show current passcode'}
                    className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="new-passcode"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isUnclaimed
                  ? 'Optional Operator Passcode (min. 6 characters)'
                  : 'New Passcode / Password (min. 6 digits / characters)'}
              </label>
              <div className="relative mt-1.5">
                <input
                  id="new-passcode"
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  placeholder="Enter new passcode"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((prev) => !prev)}
                  aria-label={showNew ? 'Hide new passcode' : 'Show new passcode'}
                  className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirm-new-passcode"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Confirm New Passcode
              </label>
              <div className="relative mt-1.5">
                <input
                  id="confirm-new-passcode"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Confirm new passcode"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={showConfirm ? 'Hide confirm passcode' : 'Show confirm passcode'}
                  className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Save Passcode'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
