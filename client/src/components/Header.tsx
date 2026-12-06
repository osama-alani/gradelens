import { Download, RotateCcw, Settings, Sparkles } from 'lucide-react';
import type { ApiSettings, IntegrityReport } from '../types';

interface HeaderProps {
  title: string;
  onTitleChange: (title: string) => void;
  integrity: IntegrityReport;
  settings: ApiSettings;
  hasEnvKey: boolean;
  isDemoMode: boolean;
  hasRealBackup: boolean;
  onLoadDemo: () => void;
  onExitDemo: () => void;
  onResetProject: () => void;
  onOpenSettings: () => void;
  onOpenExport: () => void;
}

export function Header({
  title,
  onTitleChange,
  integrity,
  settings,
  hasEnvKey,
  isDemoMode,
  hasRealBackup,
  onLoadDemo,
  onExitDemo,
  onResetProject,
  onOpenSettings,
  onOpenExport,
}: HeaderProps) {
  const apiReady = settings.apiKey.trim().length > 0 || hasEnvKey;
  const pct =
    integrity.totalStudents > 0
      ? Math.round((integrity.totalGraded / integrity.totalStudents) * 100)
      : 0;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              aria-label="Project title"
              className="w-full max-w-md truncate rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-lg font-semibold text-slate-900 transition hover:border-slate-200 focus:border-indigo-400 focus:bg-white focus:outline-none"
              placeholder="Course / Exam Title"
            />
            <div className="mt-0.5 flex flex-wrap items-center gap-3 px-1.5 text-xs text-slate-500">
              <span>
                <strong className="font-semibold text-slate-700">{integrity.totalGraded}</strong> /{' '}
                {integrity.totalStudents} graded ({pct}%)
              </span>
              {integrity.totalMissing > 0 ? (
                <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700 ring-1 ring-amber-200">
                  {integrity.totalMissing} missing
                </span>
              ) : integrity.totalStudents > 0 ? (
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 ring-1 ring-emerald-200">
                  100% complete
                </span>
              ) : null}
              <div className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-slate-100 sm:block">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDemoMode ? (
            <button
              type="button"
              onClick={onExitDemo}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              {hasRealBackup ? 'Exit Demo (Restore)' : 'Exit Demo'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onLoadDemo}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Load Demo
            </button>
          )}

          {integrity.totalStudents > 0 && (
            <button
              type="button"
              onClick={onResetProject}
              title="Clear current project"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-rose-600"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <span
              className={`h-2 w-2 rounded-full ${apiReady ? 'bg-emerald-500' : 'bg-amber-400'}`}
            />
            <Settings className="h-3.5 w-3.5 text-slate-500" />
            API Settings
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            disabled={integrity.totalStudents === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
        </div>
      </div>
    </header>
  );
}
