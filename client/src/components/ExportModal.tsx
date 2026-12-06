import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Sheet,
  X,
} from 'lucide-react';
import { downloadCsv, downloadXlsx } from '../api/client';
import type { ApiSettings, GroupSheet, IntegrityReport } from '../types';
import { formatError } from '../utils/errors';
import { exportToGoogleSheets, requestGoogleAccessToken } from '../utils/googleSheets';
import { computeOriginalOrder } from '../utils/ordering';

interface ExportModalProps {
  title: string;
  groups: GroupSheet[];
  activeGroupId: string;
  integrity: IntegrityReport;
  settings: ApiSettings;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function ExportModal({
  title,
  groups,
  activeGroupId,
  integrity,
  settings,
  onOpenSettings,
  onClose,
}: ExportModalProps) {
  const [restoreOriginalOrder, setRestoreOriginalOrder] = useState(true);
  const [includeAuditColors, setIncludeAuditColors] = useState(false);
  const [busyTarget, setBusyTarget] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState('');
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);

  const preparedGroups = restoreOriginalOrder
    ? groups.map((g) => ({ ...g, students: computeOriginalOrder(g.students) }))
    : groups;

  const handleExcel = async () => {
    setBusyTarget('xlsx');
    setErrorMsg(null);
    try {
      await downloadXlsx(title, preparedGroups, includeAuditColors);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusyTarget(null);
    }
  };

  const handleCsv = async (singleGroupId?: string) => {
    setBusyTarget(singleGroupId ? 'csv-one' : 'csv-all');
    setErrorMsg(null);
    try {
      await downloadCsv(title, preparedGroups, singleGroupId);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusyTarget(null);
    }
  };

  const handleGoogleSheets = async () => {
    setBusyTarget('gsheets');
    setErrorMsg(null);
    setSheetUrl(null);
    try {
      let token = manualToken.trim();
      if (!token) {
        if (!settings.googleClientId.trim()) {
          throw new Error(
            'Add a Google OAuth Client ID in API Settings for 1-click sign-in, or paste an OAuth access token below.',
          );
        }
        token = await requestGoogleAccessToken(settings.googleClientId);
      }
      const created = await exportToGoogleSheets(token, title, preparedGroups, includeAuditColors);
      setSheetUrl(created.spreadsheetUrl);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusyTarget(null);
    }
  };

  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? groups[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Integrity Check & Export</h2>
            <p className="text-xs text-slate-500">
              Choose Excel, CSV, or direct Google Sheets export.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-5">
          {/* Integrity Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-800">
              <span>
                Integrity Summary: {integrity.totalGraded} / {integrity.totalStudents} graded
              </span>
              {integrity.duplicates.length === 0 && integrity.outOfRange.length === 0 ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  0 duplicates • All grades 0–100
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {integrity.duplicates.length} duplicate(s) • {integrity.outOfRange.length} out-of-range
                </span>
              )}
            </div>

            {integrity.missingByGroup.length > 0 && (
              <div className="mt-2.5 space-y-1 text-xs text-amber-800">
                <div className="font-medium">
                  Remaining ungraded ({integrity.totalMissing}):
                </div>
                {integrity.missingByGroup.map((m) => (
                  <div key={m.groupName} className="text-[11px] text-slate-600">
                    <strong>{m.groupName}:</strong> {m.names.join(', ')}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Export Options */}
          <div className="flex flex-wrap gap-4 rounded-xl border border-slate-200 px-4 py-3 text-xs text-slate-700">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={restoreOriginalOrder}
                onChange={(e) => setRestoreOriginalOrder(e.target.checked)}
                className="rounded accent-indigo-600"
              />
              <span>Export in Original Printed Roster Order</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={includeAuditColors}
                onChange={(e) => setIncludeAuditColors(e.target.checked)}
                className="rounded accent-indigo-600"
              />
              <span>Include Audit Batch Colors</span>
            </label>
          </div>

          {/* 3 Export Targets */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Excel */}
            <div className="flex flex-col justify-between rounded-xl border border-slate-200 p-4">
              <div>
                <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  Excel Workbook (.xlsx)
                </div>
                <p className="text-xs text-slate-500">
                  Multi-sheet workbook ({groups.length} tabs) with styled headers, frozen top row, and auto-fit columns.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExcel}
                disabled={busyTarget !== null}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {busyTarget === 'xlsx' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Download .xlsx
              </button>
            </div>

            {/* CSV */}
            <div className="flex flex-col justify-between rounded-xl border border-slate-200 p-4">
              <div>
                <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FileText className="h-4 w-4 text-slate-700" />
                  CSV Export
                </div>
                <p className="text-xs text-slate-500">
                  Download the active group as a single CSV, or download all groups bundled in a ZIP file.
                </p>
              </div>
              <div className="mt-3 flex gap-2">
                {activeGroup && (
                  <button
                    type="button"
                    onClick={() => handleCsv(activeGroup.id)}
                    disabled={busyTarget !== null}
                    className="flex-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {activeGroup.name} (.csv)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCsv(undefined)}
                  disabled={busyTarget !== null}
                  className="flex-1 rounded-xl bg-slate-800 px-2.5 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                >
                  All Groups (.zip)
                </button>
              </div>
            </div>
          </div>

          {/* Google Sheets Card */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Sheet className="h-4 w-4 text-indigo-600" />
                  Direct Google Sheets Export
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  Creates a live multi-tab Google Sheet directly in your Google Drive.
                </p>
              </div>
              {!settings.googleClientId.trim() && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="text-xs font-semibold text-indigo-700 hover:underline"
                >
                  Set OAuth Client ID
                </button>
              )}
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="password"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder={
                  settings.googleClientId.trim()
                    ? 'Optional OAuth token (leave empty for Google popup)'
                    : 'Paste Google OAuth access token (ya29....) or set Client ID'
                }
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleGoogleSheets}
                disabled={busyTarget !== null}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busyTarget === 'gsheets' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Create Google Sheet
              </button>
            </div>

            {sheetUrl && (
              <div className="mt-3 flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">
                <span>Google Sheet created successfully!</span>
                <a
                  href={sheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  Open Spreadsheet
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-700 ring-1 ring-rose-200">
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
