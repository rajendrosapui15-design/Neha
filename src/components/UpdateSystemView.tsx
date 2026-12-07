import { useState } from 'react';
import { Archive, ShieldCheck, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { BackupRecord, ComponentVersion } from '../types/NEHA';
import { ApiError, nehaApi } from '../lib/api';

interface UpdateSystemViewProps {
  token: string;
  versions: ComponentVersion[];
  backups: BackupRecord[];
  onRefresh: () => Promise<void>;
  onUnauthorized: () => void;
}

export function UpdateSystemView({
  token,
  versions,
  backups,
  onRefresh,
  onUnauthorized,
}: UpdateSystemViewProps) {
  const [verifyingComponent, setVerifyingComponent] = useState<string | null>(null);
  const [verifyMessage, setVerifyMessage] = useState<{
    component: string;
    verified: boolean;
    hmacFingerprint: string;
  } | null>(null);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleVerify(ver: ComponentVersion) {
    setVerifyingComponent(ver.component);
    setError(null);
    try {
      const res = await nehaApi.verifySignature(token, ver.component, ver.version, ver.sha256);
      setVerifyMessage({
        component: ver.component,
        verified: res.verified,
        hmacFingerprint: res.hmacFingerprint,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Signature verification failed.');
    } finally {
      setVerifyingComponent(null);
    }
  }

  async function handleCreateBackup() {
    setCreatingBackup(true);
    setError(null);
    try {
      await nehaApi.createBackup(token);
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to create system snapshot.');
    } finally {
      setCreatingBackup(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Update System & Backups
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            UPDATE-SYSTEM · Signed release manifest, SHA-256 verification, and state snapshot backups
          </p>
        </div>

        <button
          type="button"
          disabled={creatingBackup}
          onClick={() => void handleCreateBackup()}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 self-start cursor-pointer"
        >
          <Archive className="h-4 w-4" />
          {creatingBackup ? 'Creating Snapshot...' : 'Create Backup Snapshot'}
        </button>
      </div>

      {verifyMessage && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-xs flex items-center gap-2.5 ${
            verifyMessage.verified
              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : 'border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
          }`}
        >
          {verifyMessage.verified ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>
            {verifyMessage.component}:{' '}
            {verifyMessage.verified
              ? `SHA-256 & HMAC signature verified (fingerprint ${verifyMessage.hmacFingerprint}).`
              : 'Signature verification failed.'}
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Release Manifest Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Component Release Manifest (version.json)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Component</th>
                <th className="px-5 py-3 font-medium">Version</th>
                <th className="px-5 py-3 font-medium">Channel</th>
                <th className="px-5 py-3 font-medium">SHA-256 Digest</th>
                <th className="px-5 py-3 font-medium text-right">Signature Check</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {versions.map((ver) => (
                <tr key={ver.component} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {ver.component}
                  </td>
                  <td className="px-5 py-3.5 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {ver.version}
                  </td>
                  <td className="px-5 py-3.5 capitalize text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {ver.channel}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-slate-500 dark:text-slate-400">
                    {ver.sha256.slice(0, 20)}...
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      disabled={verifyingComponent === ver.component}
                      onClick={() => void handleVerify(ver)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                      {verifyingComponent === ver.component ? 'Verifying...' : 'Verify Signature'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Backups Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Snapshot Backups (backup.py)
          </h3>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {backups.length} snapshots
          </span>
        </div>

        {backups.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No snapshots created yet. Click Create Backup Snapshot above to archive memory, plugins, and drafts.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Archive File</th>
                  <th className="px-5 py-3 font-medium">Contents</th>
                  <th className="px-5 py-3 font-medium text-right">Size</th>
                  <th className="px-5 py-3 font-medium">SHA-256</th>
                  <th className="px-5 py-3 font-medium text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {backups.map((bkp) => (
                  <tr key={bkp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {bkp.filename}
                    </td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {bkp.memoryCount} memories · {bkp.draftCount} drafts · {bkp.pluginCount} plugins
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {bkp.bytes} B
                    </td>
                    <td className="px-5 py-3 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {bkp.sha256.slice(0, 14)}...
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(bkp.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
