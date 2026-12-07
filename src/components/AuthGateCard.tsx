import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mic,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type { AuthStatus } from '../types/NEHA';
import { ApiError, nehaApi } from '../lib/api';
import { primeAudioPlayback } from '../lib/voiceEngine';

interface AuthGateCardProps {
  authStatus: AuthStatus;
  onAuthenticated: (token: string) => void;
  onAuthStatusChange: () => Promise<void>;
}

type GateMode = 'signin' | 'change' | 'reset';
type ResetMethod = 'recoveryKey' | 'serverCode';

export function AuthGateCard({
  authStatus,
  onAuthenticated,
  onAuthStatusChange,
}: AuthGateCardProps) {
  const [passcode, setPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [mode, setMode] = useState<GateMode>('signin');
  const [resetMethod, setResetMethod] = useState<ResetMethod>(() =>
    authStatus.hasRecoveryKey === false ? 'serverCode' : 'recoveryKey',
  );

  const [showPasscode, setShowPasscode] = useState(false);
  const [showNewPasscode, setShowNewPasscode] = useState(false);
  const [showConfirmPasscode, setShowConfirmPasscode] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [requestingCode, setRequestingCode] = useState(false);
  const [serverCodeMessage, setServerCodeMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [issuedRecovery, setIssuedRecovery] = useState<{
    token: string;
    recoveryKey: string;
  } | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  const isSetup = authStatus.mode === 'unclaimed';
  const isClaimed = authStatus.mode === 'claimed';
  const sec = authStatus.securityConfig;
  const directLaunchAllowed =
    authStatus.mode !== 'env' &&
    sec !== undefined &&
    !sec.requirePassword &&
    !sec.requirePasscode &&
    !sec.startupLock;

  async function handleDirectDashboard() {
    setError(null);
    primeAudioPlayback();
    setSubmitting(true);
    try {
      const res = await nehaApi.startDirectSession();
      onAuthenticated(res.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open dashboard directly.');
    } finally {
      setSubmitting(false);
    }
  }

  function switchMode(next: GateMode) {
    setMode(next);
    setError(null);
    setServerCodeMessage(null);
    if (next === 'reset') {
      setResetMethod(authStatus.hasRecoveryKey ? 'recoveryKey' : 'serverCode');
    }
  }

  async function handleRequestResetCode() {
    setError(null);
    setServerCodeMessage(null);
    setRequestingCode(true);
    try {
      const res = await nehaApi.requestResetCode();
      setServerCodeMessage(res.detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate reset code.');
    } finally {
      setRequestingCode(false);
    }
  }

  async function handleCopyRecoveryKey() {
    if (!issuedRecovery) return;
    try {
      await navigator.clipboard.writeText(issuedRecovery.recoveryKey);
      setCopiedRecovery(true);
      setTimeout(() => setCopiedRecovery(false), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (isSetup) {
      if (passcode.trim().length < 6) {
        setError('Minimum 6 digits or characters required.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setError('Passcodes do not match.');
        return;
      }
    } else if (isClaimed && mode === 'change') {
      if (!passcode.trim()) {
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
    } else if (isClaimed && mode === 'reset') {
      if (!recoveryInput.trim()) {
        setError(
          resetMethod === 'recoveryKey'
            ? 'Enter your saved Recovery Key (e.g. NEHA-XXXX-XXXX-XXXX).'
            : 'Enter the one-time reset code from server logs.',
        );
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
    } else if (passcode.trim().length < 6) {
      setError('Minimum 6 digits or characters required.');
      return;
    }

    primeAudioPlayback();

    setSubmitting(true);
    try {
      if (isSetup) {
        const result = await nehaApi.setupPasscode(passcode);
        await onAuthStatusChange();
        setIssuedRecovery({ token: result.token, recoveryKey: result.recoveryKey });
      } else if (isClaimed && mode === 'change') {
        const loginRes = await nehaApi.login(passcode);
        const updatedRes = await nehaApi.changePasscode(loginRes.token, passcode, newPasscode);
        await onAuthStatusChange();
        setIssuedRecovery({ token: updatedRes.token, recoveryKey: updatedRes.recoveryKey });
      } else if (isClaimed && mode === 'reset') {
        const resetRes = await nehaApi.resetPasscode({
          recoveryKey: resetMethod === 'recoveryKey' ? recoveryInput.trim() : undefined,
          resetCode: resetMethod === 'serverCode' ? recoveryInput.trim() : undefined,
          newPasscode,
        });
        await onAuthStatusChange();
        setIssuedRecovery({ token: resetRes.token, recoveryKey: resetRes.recoveryKey });
      } else {
        const result = await nehaApi.login(passcode);
        await onAuthStatusChange();
        onAuthenticated(result.token);
      }
      setPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      setRecoveryInput('');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to verify operator credentials.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (issuedRecovery) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Passcode Saved — Store Your Recovery Key
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Save this one-time Recovery Key securely. You can use it anytime on the Reset tab if you forget your passcode.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 flex items-center justify-between gap-3">
            <code className="font-mono text-sm font-semibold tracking-wider text-slate-900 dark:text-slate-100 tabular-nums">
              {issuedRecovery.recoveryKey}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyRecoveryKey()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedRecovery ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Key
                </>
              )}
            </button>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onAuthenticated(issuedRecovery.token)}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-700 transition-colors cursor-pointer"
            >
              Continue to Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg py-10">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sky-600 dark:text-sky-400">
              {isSetup || mode === 'change' ? (
                <ShieldCheck className="h-5 w-5" />
              ) : mode === 'reset' ? (
                <RotateCcw className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {isSetup
                  ? 'Neha AI – New Passcode'
                  : mode === 'change'
                    ? 'Change Passcode / Password'
                    : mode === 'reset'
                      ? 'Reset Forgotten Passcode'
                      : 'Operator Sign-In'}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {isSetup
                  ? 'Set your operator passcode (min. 6 characters) to unlock Cloud AI chat, memory, and device apps.'
                  : mode === 'change'
                    ? 'Verify your current passcode and set a new passcode for your Neha AI workspace.'
                    : mode === 'reset'
                      ? 'Recover workspace access using your saved Recovery Key or a one-time server console reset code.'
                      : authStatus.mode === 'env'
                        ? 'Enter the configured Neha AI access token from your server environment to start an active session.'
                        : 'Enter your operator passcode / password to issue an authenticated session token in memory.'}
              </p>
            </div>
          </div>

          {isClaimed && (
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-1 shrink-0 self-start">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('change')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'change'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Change
              </button>
              <button
                type="button"
                onClick={() => switchMode('reset')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'reset'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Reset
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {isClaimed && mode === 'reset' ? (
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setResetMethod('recoveryKey');
                    setError(null);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    resetMethod === 'recoveryKey'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Recovery Key
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetMethod('serverCode');
                    setError(null);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    resetMethod === 'serverCode'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Server Console Code
                </button>
              </div>

              {resetMethod === 'serverCode' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs">
                  <span className="text-slate-600 dark:text-slate-400">
                    Need a one-time reset code?
                  </span>
                  <button
                    type="button"
                    disabled={requestingCode}
                    onClick={() => void handleRequestResetCode()}
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {requestingCode ? 'Generating...' : 'Print Code to Server Logs'}
                  </button>
                </div>
              )}

              {serverCodeMessage && (
                <p className="rounded-lg border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/40 px-3 py-2 text-xs text-sky-700 dark:text-sky-300">
                  {serverCodeMessage}
                </p>
              )}

              <div>
                <label
                  htmlFor="recovery-credential"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {resetMethod === 'recoveryKey'
                    ? 'Saved Recovery Key'
                    : 'One-Time Server Reset Code'}
                </label>
                <input
                  id="recovery-credential"
                  type="text"
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value)}
                  placeholder={
                    resetMethod === 'recoveryKey' ? 'NEHA-XXXX-XXXX-XXXX' : 'XXXX-XXXX'
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="operator-passcode"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isSetup
                  ? 'Enter new passcode (min. 6 digits / characters)'
                  : mode === 'change'
                    ? 'Current Passcode / Password'
                    : 'Operator Passcode / Password'}
              </label>
              <div className="relative mt-1.5">
                <input
                  id="operator-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder={
                    isSetup
                      ? 'Enter new passcode'
                      : mode === 'change'
                        ? 'Enter current passcode'
                        : 'Enter passcode'
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-10 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((prev) => !prev)}
                  aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          {isClaimed && (mode === 'change' || mode === 'reset') && (
            <div>
              <label
                htmlFor="new-passcode-auth"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                New Passcode / Password (min. 6 digits / characters)
              </label>
              <div className="relative mt-1.5">
                <input
                  id="new-passcode-auth"
                  type={showNewPasscode ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  placeholder="Enter new passcode"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-10 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPasscode((prev) => !prev)}
                  aria-label={showNewPasscode ? 'Hide new passcode' : 'Show new passcode'}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showNewPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          {(isSetup || (isClaimed && (mode === 'change' || mode === 'reset'))) && (
            <div>
              <label
                htmlFor="confirm-passcode"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Confirm new passcode
              </label>
              <div className="relative mt-1.5">
                <input
                  id="confirm-passcode"
                  type={showConfirmPasscode ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Confirm new passcode"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-10 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPasscode((prev) => !prev)}
                  aria-label={showConfirmPasscode ? 'Hide confirm passcode' : 'Show confirm passcode'}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showConfirmPasscode ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Mic className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              Always-On Mic &amp; Speaker arms on unlock
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {directLaunchAllowed && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleDirectDashboard()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Dashboard
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                {submitting
                  ? 'Verifying...'
                  : isSetup || mode === 'change'
                    ? 'Save Passcode'
                    : mode === 'reset'
                      ? 'Reset Passcode'
                      : 'Unlock Session'}
              </button>
            </div>
          </div>
        </form>

        {!isSetup && mode === 'signin' && (
          <p className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Want to update or recover your passcode? Switch to{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">Change</span> or{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">Reset</span> above, or set{' '}
            <code className="font-mono">NEHA_ACCESS_TOKEN</code> in{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">Settings &gt; Secrets</span>.
          </p>
        )}
      </div>
    </div>
  );
}
