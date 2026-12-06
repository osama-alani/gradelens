import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Camera, FileSpreadsheet, Info, Palette, Sparkles, Users } from 'lucide-react';
import { apiHealth } from './api/client';
import { BatchReviewModal, type ReviewedDecision } from './components/BatchReviewModal';
import { BatchUploadModal } from './components/BatchUploadModal';
import { ExportModal } from './components/ExportModal';
import { GradeTable } from './components/GradeTable';
import { Header } from './components/Header';
import { RosterSetupModal } from './components/RosterSetupModal';
import { SettingsModal } from './components/SettingsModal';
import { getBatchColor } from './constants/colors';
import { createDemoProject } from './data/demoData';
import type {
  ApiSettings,
  BatchItemResult,
  BatchRecord,
  CompressedImage,
  GroupSheet,
  ProjectState,
  ViewMode,
} from './types';
import { runIntegrityCheck } from './utils/ordering';

const PROJECT_STORAGE_KEY = 'gradelens_project_v1';
const PROJECT_BACKUP_KEY = 'gradelens_project_backup_v1';
const DEMO_MODE_KEY = 'gradelens_demo_mode_v1';
const SETTINGS_STORAGE_KEY = 'gradelens_settings_v1';

const DEFAULT_SETTINGS: ApiSettings = {
  provider: 'gemini',
  model: 'gemini-3.5-flash-lite',
  apiKey: '',
  concurrency: 5,
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
};

const EMPTY_PROJECT: ProjectState = {
  title: 'BIO 201 — Exam Grades',
  groups: [],
  batches: [],
};

function loadInitialState(): { project: ProjectState; isDemoMode: boolean } {
  try {
    const raw = localStorage.getItem(PROJECT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProjectState;
      const demoFlag = localStorage.getItem(DEMO_MODE_KEY) === 'true';
      return { project: parsed, isDemoMode: demoFlag };
    }
  } catch {
    // ignore invalid storage
  }
  try {
    localStorage.setItem(PROJECT_BACKUP_KEY, JSON.stringify(EMPTY_PROJECT));
    localStorage.setItem(DEMO_MODE_KEY, 'true');
  } catch {
    // ignore
  }
  return { project: createDemoProject(), isDemoMode: true };
}

function readBackupProject(): ProjectState {
  try {
    const raw = localStorage.getItem(PROJECT_BACKUP_KEY);
    if (raw) return JSON.parse(raw) as ProjectState;
  } catch {
    // ignore
  }
  return EMPTY_PROJECT;
}

function loadInitialSettings(): ApiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const merged = { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<ApiSettings>) };
      if (merged.model === 'gemini-2.5-flash' || merged.model === 'gemini-2.5-pro') {
        merged.model = 'gemini-3.5-flash-lite';
      }
      return merged;
    }
  } catch {
    // ignore invalid storage
  }
  return DEFAULT_SETTINGS;
}

export function App() {
  const initial = useMemo(() => loadInitialState(), []);
  const [project, setProject] = useState<ProjectState>(initial.project);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(initial.isDemoMode);
  const [settings, setSettings] = useState<ApiSettings>(loadInitialSettings);
  const [hasEnvKey, setHasEnvKey] = useState({ gemini: false, openai: false });
  const [activeGroupId, setActiveGroupId] = useState<string>(() => initial.project.groups[0]?.id ?? '');
  const [viewMode, setViewMode] = useState<ViewMode>('audit');

  const [showSettings, setShowSettings] = useState(false);
  const [showRoster, setShowRoster] = useState(false);
  const [showBatchUpload, setShowBatchUpload] = useState(false);
  const [showExport, setShowExport] = useState(false);

  const [pendingReview, setPendingReview] = useState<{
    results: BatchItemResult[];
    imagesById: Record<string, CompressedImage>;
  } | null>(null);

  useEffect(() => {
    const flush = () => {
      try {
        localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(project));
        localStorage.setItem(DEMO_MODE_KEY, isDemoMode ? 'true' : 'false');
      } catch {
        // ignore storage quota errors
      }
    };

    const timer = window.setTimeout(flush, 300);
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
    };
  }, [project, isDemoMode]);

  useEffect(() => {
    if (project.groups.length === 0) {
      if (activeGroupId !== '') setActiveGroupId('');
    } else if (!project.groups.some((g) => g.id === activeGroupId)) {
      setActiveGroupId(project.groups[0].id);
    }
  }, [project.groups, activeGroupId]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    apiHealth()
      .then((res) => setHasEnvKey(res.envKeys))
      .catch(() => {
        // server might still be starting in dev
      });
  }, []);

  const integrity = useMemo(() => runIntegrityCheck(project.groups), [project.groups]);

  const handleSaveGroups = (nextGroups: GroupSheet[]) => {
    setProject((prev) => ({ ...prev, groups: nextGroups }));
    if (nextGroups.length > 0 && !nextGroups.some((g) => g.id === activeGroupId)) {
      setActiveGroupId(nextGroups[0].id);
    }
  };

  const handleUpdateGrade = (groupId: string, studentId: string, grade: number | null) => {
    setProject((prev) => ({
      ...prev,
      groups: prev.groups.map((g) =>
        g.id !== groupId
          ? g
          : {
              ...g,
              students: g.students.map((s) => (s.id === studentId ? { ...s, grade } : s)),
            },
      ),
    }));
  };

  const handleAddStudent = (groupId: string, name: string, grade: number | null) => {
    setProject((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => {
        if (g.id !== groupId) return g;
        const maxOrig = g.students.reduce((m, s) => Math.max(m, s.originalIndex), -1);
        return {
          ...g,
          students: [
            ...g.students,
            {
              id: crypto.randomUUID(),
              name,
              grade,
              originalIndex: maxOrig + 1,
              batchId: null,
              batchColor: null,
              batchOrder: null,
              isAdded: true,
            },
          ],
        };
      }),
    }));
  };

  const handleDeleteStudent = (groupId: string, studentId: string) => {
    setProject((prev) => ({
      ...prev,
      groups: prev.groups.map((g) =>
        g.id !== groupId
          ? g
          : { ...g, students: g.students.filter((s) => s.id !== studentId) },
      ),
    }));
  };

  const handleCommitBatch = (decisions: ReviewedDecision[]) => {
    const activeDecisions = decisions.filter((d) => d.action !== 'skip');
    if (activeDecisions.length === 0) {
      setPendingReview(null);
      return;
    }

    const batchIdx = project.batches.length;
    const auditColor = getBatchColor(batchIdx);
    const batchId = crypto.randomUUID();

    const newBatch: BatchRecord = {
      id: batchId,
      label: `Batch ${batchIdx + 1}`,
      color: auditColor.hex,
      colorName: auditColor.name,
      createdAt: new Date().toISOString(),
      count: activeDecisions.length,
    };

    setProject((prev) => {
      const nextGroups = prev.groups.map((g) => ({
        ...g,
        students: g.students.map((s) => ({ ...s })),
      }));

      for (const dec of activeDecisions) {
        const targetGroup = nextGroups.find((g) => g.id === dec.groupId);
        if (!targetGroup) continue;

        if (dec.action === 'update' && dec.studentId) {
          const existing = targetGroup.students.find((s) => s.id === dec.studentId);
          if (existing) {
            existing.grade = dec.grade;
            existing.batchId = batchId;
            existing.batchColor = auditColor.hex;
            existing.batchOrder = dec.photoOrder;
            continue;
          }
        }

        // add_new or fallback if target student missing
        const maxOrig = targetGroup.students.reduce((m, s) => Math.max(m, s.originalIndex), -1);
        targetGroup.students.push({
          id: crypto.randomUUID(),
          name: dec.studentName,
          grade: dec.grade,
          originalIndex: maxOrig + 1,
          batchId,
          batchColor: auditColor.hex,
          batchOrder: dec.photoOrder,
          isAdded: true,
        });
      }

      return {
        ...prev,
        groups: nextGroups,
        batches: [...prev.batches, newBatch],
      };
    });

    setViewMode('audit');
    setPendingReview(null);
  };

  const handleUndoLatestBatch = () => {
    if (project.batches.length === 0) return;
    const latest = project.batches[project.batches.length - 1];
    setProject((prev) => ({
      ...prev,
      batches: prev.batches.slice(0, -1),
      groups: prev.groups.map((g) => ({
        ...g,
        students: g.students
          .filter((s) => !(s.batchId === latest.id && s.isAdded))
          .map((s) =>
            s.batchId === latest.id
              ? { ...s, grade: null, batchId: null, batchColor: null, batchOrder: null }
              : s,
          ),
      })),
    }));
  };

  const handleFinalizeAndRestore = () => {
    setProject((prev) => ({
      ...prev,
      batches: [],
      groups: prev.groups.map((g) => ({
        ...g,
        students: g.students.map((s) => ({
          ...s,
          batchId: null,
          batchColor: null,
          batchOrder: null,
        })),
      })),
    }));
    setViewMode('original');
  };

  const handleLoadDemo = () => {
    if (!isDemoMode) {
      try {
        localStorage.setItem(PROJECT_BACKUP_KEY, JSON.stringify(project));
      } catch {
        // ignore
      }
    }
    const demo = createDemoProject();
    setProject(demo);
    setIsDemoMode(true);
    setActiveGroupId(demo.groups[0]?.id ?? '');
    setViewMode('audit');
  };

  const handleExitDemoAndRestore = () => {
    const restored = readBackupProject();
    try {
      localStorage.removeItem(PROJECT_BACKUP_KEY);
    } catch {
      // ignore
    }
    setProject(restored);
    setIsDemoMode(false);
    setActiveGroupId(restored.groups[0]?.id ?? '');
    setViewMode('audit');
  };

  const handleStartBlankFromDemo = () => {
    try {
      localStorage.removeItem(PROJECT_BACKUP_KEY);
    } catch {
      // ignore
    }
    setProject(EMPTY_PROJECT);
    setIsDemoMode(false);
    setActiveGroupId('');
  };

  const handleResetProject = () => {
    if (
      !window.confirm(
        'Clear the current project? All groups and grades in this active view will be cleared.',
      )
    ) {
      return;
    }
    try {
      localStorage.removeItem(PROJECT_BACKUP_KEY);
    } catch {
      // ignore
    }
    setProject(EMPTY_PROJECT);
    setIsDemoMode(false);
    setActiveGroupId('');
  };

  const savedBackup = useMemo(() => (isDemoMode ? readBackupProject() : null), [isDemoMode]);
  const hasRealBackup = Boolean(savedBackup && savedBackup.groups.length > 0);

  return (
    <div className="min-h-screen bg-slate-50">
      <Header
        title={project.title}
        onTitleChange={(title) => setProject((prev) => ({ ...prev, title }))}
        integrity={integrity}
        settings={settings}
        hasEnvKey={hasEnvKey.gemini || hasEnvKey.openai}
        isDemoMode={isDemoMode}
        hasRealBackup={hasRealBackup}
        onLoadDemo={handleLoadDemo}
        onExitDemo={handleExitDemoAndRestore}
        onResetProject={handleResetProject}
        onOpenSettings={() => setShowSettings(true)}
        onOpenExport={() => setShowExport(true)}
      />

      {isDemoMode && (
        <div className="border-b border-indigo-200 bg-indigo-50/90 px-4 py-2.5 sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-indigo-900">
              <Info className="h-4 w-4 shrink-0 text-indigo-600" />
              <span>
                <strong>Demo Mode active</strong> — changes here won&apos;t overwrite your saved project.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasRealBackup && (
                <button
                  type="button"
                  onClick={handleExitDemoAndRestore}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-700"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Exit Demo &amp; Restore My Project
                </button>
              )}
              <button
                type="button"
                onClick={handleStartBlankFromDemo}
                className="rounded-lg border border-indigo-200 bg-white px-3 py-1 font-medium text-indigo-800 hover:bg-indigo-100/60"
              >
                Start Fresh Blank Project
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {project.groups.length === 0 ? (
          <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xs">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <Sparkles className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Welcome to GradeLens</h1>
            <p className="mt-2 text-sm text-slate-600">
              Turn printed attendance rosters and batches of exam cover-sheet photos into an audited, multi-sheet gradebook in minutes.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                <Users className="mb-1.5 h-4 w-4 text-indigo-600" />
                <div className="text-xs font-semibold text-slate-900">1. Roster Ingestion</div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Scan printed group lists or paste/import CSV preserving exact order.
                </p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                <Camera className="mb-1.5 h-4 w-4 text-emerald-600" />
                <div className="text-xs font-semibold text-slate-900">2. Parallel Batch OCR</div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Cross-checks numeric vs written marks & fuzzy-matches names.
                </p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                <Palette className="mb-1.5 h-4 w-4 text-amber-600" />
                <div className="text-xs font-semibold text-slate-900">3. Audit & Export</div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Color-coded batches for fast review, then export to Excel, CSV, or Google Sheets.
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setShowRoster(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Set Up Roster & Groups
              </button>
              <button
                type="button"
                onClick={handleLoadDemo}
                className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Load Sample Demo
              </button>
            </div>
          </div>
        ) : (
          <GradeTable
            groups={project.groups}
            batches={project.batches}
            activeGroupId={activeGroupId}
            viewMode={viewMode}
            onSelectGroup={setActiveGroupId}
            onChangeViewMode={setViewMode}
            onUpdateGrade={handleUpdateGrade}
            onAddStudent={handleAddStudent}
            onDeleteStudent={handleDeleteStudent}
            onUndoLatestBatch={handleUndoLatestBatch}
            onFinalizeAndRestore={handleFinalizeAndRestore}
            onOpenBatchUpload={() => setShowBatchUpload(true)}
            onOpenRosterSetup={() => setShowRoster(true)}
          />
        )}
      </main>

      {showRoster && (
        <RosterSetupModal
          groups={project.groups}
          settings={settings}
          onSaveGroups={handleSaveGroups}
          onOpenSettings={() => setShowSettings(true)}
          onClose={() => setShowRoster(false)}
        />
      )}

      {showBatchUpload && (
        <BatchUploadModal
          groups={project.groups}
          settings={settings}
          nextBatchNumber={project.batches.length + 1}
          onBatchExtracted={(results, imagesById) => {
            setShowBatchUpload(false);
            setPendingReview({ results, imagesById });
          }}
          onOpenSettings={() => setShowSettings(true)}
          onClose={() => setShowBatchUpload(false)}
        />
      )}

      {pendingReview && (
        <BatchReviewModal
          results={pendingReview.results}
          imagesById={pendingReview.imagesById}
          groups={project.groups}
          settings={settings}
          batchIndex={project.batches.length}
          onResultsUpdated={(updatedResults) =>
            setPendingReview((prev) => (prev ? { ...prev, results: updatedResults } : null))
          }
          onCommit={handleCommitBatch}
          onClose={() => setPendingReview(null)}
        />
      )}

      {showExport && (
        <ExportModal
          title={project.title}
          groups={project.groups}
          activeGroupId={activeGroupId}
          integrity={integrity}
          settings={settings}
          onOpenSettings={() => setShowSettings(true)}
          onClose={() => setShowExport(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          hasEnvKey={hasEnvKey}
          onSave={setSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
export default App;
