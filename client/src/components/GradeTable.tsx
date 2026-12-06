import { useMemo, useState } from 'react';
import {
  Camera,
  CheckCheck,
  Filter,
  ListOrdered,
  Palette,
  Plus,
  Search,
  Trash2,
  Undo2,
  Users,
} from 'lucide-react';
import type { BatchRecord, GroupSheet, ViewMode } from '../types';
import { getOrderedStudents } from '../utils/ordering';

interface GradeTableProps {
  groups: GroupSheet[];
  batches: BatchRecord[];
  activeGroupId: string;
  viewMode: ViewMode;
  onSelectGroup: (groupId: string) => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onUpdateGrade: (groupId: string, studentId: string, grade: number | null) => void;
  onAddStudent: (groupId: string, name: string, grade: number | null) => void;
  onDeleteStudent: (groupId: string, studentId: string) => void;
  onUndoLatestBatch: () => void;
  onFinalizeAndRestore: () => void;
  onOpenBatchUpload: () => void;
  onOpenRosterSetup: () => void;
}

export function GradeTable({
  groups,
  batches,
  activeGroupId,
  viewMode,
  onSelectGroup,
  onChangeViewMode,
  onUpdateGrade,
  onAddStudent,
  onDeleteStudent,
  onUndoLatestBatch,
  onFinalizeAndRestore,
  onOpenBatchUpload,
  onOpenRosterSetup,
}: GradeTableProps) {
  const [search, setSearch] = useState('');
  const [missingOnly, setMissingOnly] = useState(false);
  const [addingName, setAddingName] = useState('');
  const [addingGrade, setAddingGrade] = useState('');

  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? groups[0];

  const orderedRows = useMemo(() => {
    if (!activeGroup) return [];
    const ordered = getOrderedStudents(activeGroup.students, batches, viewMode);
    return ordered.filter((s) => {
      if (missingOnly && s.grade !== null) return false;
      if (search.trim() && !s.name.toLowerCase().includes(search.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [activeGroup, batches, viewMode, missingOnly, search]);

  const batchLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of batches) map.set(b.id, b.label);
    return map;
  }, [batches]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !addingName.trim()) return;
    const gVal = addingGrade.trim() === '' ? null : Number(addingGrade.trim());
    onAddStudent(
      activeGroup.id,
      addingName.trim(),
      gVal !== null && Number.isFinite(gVal) ? gVal : null,
    );
    setAddingName('');
    setAddingGrade('');
  };

  const hasAuditColors = groups.some((g) => g.students.some((s) => s.batchColor !== null));

  if (!activeGroup) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        {/* Group Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {groups.map((g) => {
            const graded = g.students.filter((s) => s.grade !== null).length;
            const total = g.students.length;
            const isActive = g.id === activeGroup.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onSelectGroup(g.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>{g.name}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    isActive ? 'bg-indigo-500 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {graded}/{total}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={onOpenRosterSetup}
            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs font-medium text-slate-600 hover:border-indigo-400 hover:text-indigo-600"
          >
            <Users className="h-3.5 w-3.5" />
            Roster / Groups
          </button>
        </div>

        {/* Workflow Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenBatchUpload}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
          >
            <Camera className="h-3.5 w-3.5" />
            Scan Exam Batch
          </button>

          {hasAuditColors && (
            <button
              type="button"
              onClick={onFinalizeAndRestore}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Finalize (Clear Colors & Restore Order)
            </button>
          )}
        </div>
      </div>

      {/* View Controls + Batch Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* View Toggle */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => onChangeViewMode('audit')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition ${
                viewMode === 'audit'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              Audit Mode
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('original')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition ${
                viewMode === 'original'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              Original Roster Order
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMissingOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
              missingOnly
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            Missing Only
          </button>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student..."
              className="w-48 rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Batch Color Legend */}
        {batches.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {batches.map((b) => (
              <span
                key={b.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full ring-1 ring-slate-300"
                  style={{ backgroundColor: b.color }}
                />
                {b.label} ({b.count})
              </span>
            ))}
            <button
              type="button"
              onClick={onUndoLatestBatch}
              title="Undo latest committed batch"
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-rose-300 hover:text-rose-600"
            >
              <Undo2 className="h-3 w-3" />
              Undo Last
            </button>
          </div>
        )}
      </div>

      {/* Spreadsheet Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-[#D9E1F2]/75 text-xs font-semibold uppercase tracking-wide text-[#1F4E78]">
              <tr>
                <th className="w-16 px-4 py-3 text-center">Row</th>
                <th className="w-16 px-3 py-3 text-center">List #</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="w-32 px-4 py-3 text-center">Grade</th>
                <th className="w-36 px-4 py-3 text-right">Audit Tag</th>
                <th className="w-10 px-2 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orderedRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">
                    No matching students in {activeGroup.name}.
                  </td>
                </tr>
              ) : (
                orderedRows.map((student, displayIdx) => {
                  const rowBg =
                    viewMode === 'audit' && student.batchColor ? student.batchColor : '#FFFFFF';
                  const batchLabel = student.batchId ? batchLabelById.get(student.batchId) : null;
                  const outOfRange =
                    student.grade !== null && (student.grade < 0 || student.grade > 100);

                  return (
                    <tr
                      key={student.id}
                      style={{ backgroundColor: rowBg }}
                      className="transition-colors hover:brightness-[0.98]"
                    >
                      <td className="px-4 py-2 text-center font-mono text-xs text-slate-400">
                        {displayIdx + 1}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-xs text-slate-500">
                        {student.isAdded ? 'NEW' : student.originalIndex + 1}
                      </td>
                      <td className="px-4 py-2 font-medium text-slate-900">
                        <span>{student.name}</span>
                        {student.isAdded && (
                          <span className="ml-2 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                            Added
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-1.5 text-center">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={student.grade ?? ''}
                          placeholder="—"
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            if (raw === '') {
                              onUpdateGrade(activeGroup.id, student.id, null);
                              return;
                            }
                            const num = Number(raw);
                            if (Number.isFinite(num)) {
                              onUpdateGrade(activeGroup.id, student.id, num);
                            }
                          }}
                          title={outOfRange ? 'Grade is outside 0–100' : undefined}
                          className={`w-20 rounded-lg border px-2 py-1 text-center text-sm font-semibold focus:border-indigo-500 focus:bg-white focus:outline-none ${
                            outOfRange
                              ? 'border-rose-400 bg-rose-50 text-rose-700'
                              : student.grade === null
                                ? 'border-amber-200 bg-amber-50/50 text-amber-800 placeholder:text-amber-400'
                                : 'border-slate-200/80 bg-white/80 text-slate-900'
                          }`}
                        />
                      </td>
                      <td className="px-4 py-2 text-right text-[11px] text-slate-500">
                        {batchLabel ? (
                          <span className="rounded-full bg-white/80 px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
                            {batchLabel}
                          </span>
                        ) : student.grade !== null ? (
                          <span className="text-slate-400">Roster / Manual</span>
                        ) : (
                          <span className="font-medium text-amber-600">Pending</span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => onDeleteStudent(activeGroup.id, student.id)}
                          title={`Delete ${student.name}`}
                          className="rounded p-1 text-slate-300 transition hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Quick Add Student Footer */}
        <form
          onSubmit={handleQuickAdd}
          className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50/80 px-4 py-2.5"
        >
          <input
            type="text"
            value={addingName}
            onChange={(e) => setAddingName(e.target.value)}
            placeholder={`Add student to ${activeGroup.name}...`}
            className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
          />
          <input
            type="number"
            min={0}
            max={100}
            value={addingGrade}
            onChange={(e) => setAddingGrade(e.target.value)}
            placeholder="Grade (opt)"
            className="w-28 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!addingName.trim()}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Row
          </button>
        </form>
      </div>
    </div>
  );
}
