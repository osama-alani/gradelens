import { useState } from 'react';
import { Camera, FileSpreadsheet, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import { extractRosterPhotos } from '../api/client';
import type { ApiSettings, GroupSheet, StudentRow } from '../types';
import { formatError } from '../utils/errors';
import { compressImageFile } from '../utils/imageCompress';

interface RosterSetupModalProps {
  groups: GroupSheet[];
  settings: ApiSettings;
  onSaveGroups: (groups: GroupSheet[]) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

type InputTab = 'paste' | 'photo' | 'csv';

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === ',' || ch === '\t') && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseLinesToStudents(text: string, startingIndex: number): StudentRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rows: StudentRow[] = [];
  for (const line of lines) {
    const cells = parseCsvRow(line);
    if (cells.length === 0) continue;

    // Support optional leading row numbers like "1,Alice Smith,75" or "1. Alice Smith"
    let idx = 0;
    if (cells.length >= 2 && /^\d+$/.test(cells[0])) {
      idx = 1;
    }

    let name = (cells[idx] ?? '').replace(/^\d+[.)]\s*/, '').trim();
    const lowerName = name.toLowerCase();
    if (!name || lowerName === 'student name' || lowerName === 'name' || lowerName === '#') {
      continue;
    }

    let grade: number | null = null;
    const rawGrade = cells[idx + 1]?.trim();
    if (rawGrade !== undefined && rawGrade !== '') {
      const parsed = Number(rawGrade);
      if (Number.isFinite(parsed)) grade = parsed;
    }

    rows.push({
      id: crypto.randomUUID(),
      name,
      grade,
      originalIndex: startingIndex + rows.length,
      batchId: null,
      batchColor: null,
      batchOrder: null,
      isAdded: false,
    });
  }
  return rows;
}

export function RosterSetupModal({
  groups,
  settings,
  onSaveGroups,
  onOpenSettings,
  onClose,
}: RosterSetupModalProps) {
  const [draftGroups, setDraftGroups] = useState<GroupSheet[]>(() =>
    groups.length > 0
      ? groups
      : [
          { id: crypto.randomUUID(), name: 'Group A', students: [] },
          { id: crypto.randomUUID(), name: 'Group B', students: [] },
          { id: crypto.randomUUID(), name: 'Group C', students: [] },
        ],
  );
  const [selectedId, setSelectedId] = useState<string>(draftGroups[0]?.id ?? '');
  const [inputTab, setInputTab] = useState<InputTab>('photo');
  const [pasteText, setPasteText] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeGroup = draftGroups.find((g) => g.id === selectedId) ?? draftGroups[0];

  const handleAddGroup = () => {
    const name = newGroupName.trim() || `Group ${String.fromCharCode(65 + draftGroups.length)}`;
    const next: GroupSheet = { id: crypto.randomUUID(), name, students: [] };
    setDraftGroups((prev) => [...prev, next]);
    setSelectedId(next.id);
    setNewGroupName('');
  };

  const handleDeleteGroup = (id: string) => {
    setDraftGroups((prev) => {
      const filtered = prev.filter((g) => g.id !== id);
      if (selectedId === id) {
        setSelectedId(filtered[0]?.id ?? '');
      }
      return filtered;
    });
  };

  const handleRenameGroup = (id: string, name: string) => {
    setDraftGroups((prev) => prev.map((g) => (g.id === id ? { ...g, name } : g)));
  };

  const appendStudentsToActive = (incoming: StudentRow[], replaceExisting = false) => {
    if (!activeGroup) return;
    setDraftGroups((prev) =>
      prev.map((g) => {
        if (g.id !== activeGroup.id) return g;
        const base = replaceExisting ? [] : g.students;
        const reindexed = incoming.map((s, i) => ({
          ...s,
          originalIndex: base.length + i,
        }));
        return { ...g, students: [...base, ...reindexed] };
      }),
    );
  };

  const handleRemoveStudent = (studentId: string) => {
    if (!activeGroup) return;
    setDraftGroups((prev) =>
      prev.map((g) => {
        if (g.id !== activeGroup.id) return g;
        const filtered = g.students
          .filter((s) => s.id !== studentId)
          .map((s, i) => ({ ...s, originalIndex: i }));
        return { ...g, students: filtered };
      }),
    );
  };

  const handleApplyPaste = (replaceExisting: boolean) => {
    const parsed = parseLinesToStudents(pasteText, 0);
    if (parsed.length === 0) {
      setErrorMsg('Please paste at least one student name.');
      return;
    }
    setErrorMsg(null);
    appendStudentsToActive(parsed, replaceExisting);
    setStatusMsg(`Added ${parsed.length} students to ${activeGroup?.name}.`);
    setPasteText('');
  };

  const processCsvFile = async (file: File) => {
    const text = await file.text();
    const parsed = parseLinesToStudents(text, 0);
    if (parsed.length === 0) {
      setErrorMsg('Could not find student rows in CSV file.');
      return;
    }
    setErrorMsg(null);
    appendStudentsToActive(parsed, false);
    setStatusMsg(`Imported ${parsed.length} students from ${file.name}.`);
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await processCsvFile(file);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      e.target.value = '';
    }
  };

  const processRosterFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    if (files.length === 0 || !activeGroup) return;

    setLoadingPhotos(true);
    setErrorMsg(null);
    setStatusMsg(`Preparing ${files.length} roster page(s)...`);

    try {
      const compressed = await Promise.all(files.map((f) => compressImageFile(f)));
      setStatusMsg(`Extracting names & margin grades via ${settings.provider.toUpperCase()}...`);
      const pages = await extractRosterPhotos(compressed, settings);

      const pageErrors = pages.filter((p) => p.error).map((p) => `${p.filename}: ${p.error}`);
      const extractedStudents: StudentRow[] = [];
      for (const page of pages) {
        for (const row of page.rows) {
          extractedStudents.push({
            id: crypto.randomUUID(),
            name: row.name,
            grade: row.marginGrade,
            originalIndex: extractedStudents.length,
            batchId: null,
            batchColor: null,
            batchOrder: null,
            isAdded: row.isHandwrittenAddition,
          });
        }
      }

      if (extractedStudents.length > 0) {
        appendStudentsToActive(extractedStudents, false);
        const gradedCount = extractedStudents.filter((s) => s.grade !== null).length;
        setStatusMsg(
          `Extracted ${extractedStudents.length} students (${gradedCount} with margin grades) into ${activeGroup.name}.`,
        );
      } else if (pageErrors.length === 0) {
        setStatusMsg('No student rows were detected on the uploaded page(s).');
      }

      if (pageErrors.length > 0) {
        setErrorMsg(pageErrors.join(' | '));
        if (extractedStudents.length === 0) setStatusMsg(null);
      }
    } catch (err) {
      setErrorMsg(formatError(err));
      setStatusMsg(null);
    } finally {
      setLoadingPhotos(false);
    }
  };

  const handleRosterPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      await processRosterFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleSave = () => {
    const nonEmpty = draftGroups.filter((g) => g.name.trim().length > 0);
    onSaveGroups(nonEmpty);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Roster & Groups Setup</h2>
            <p className="text-xs text-slate-500">
              Create your groups, then scan printed attendance/grade lists or paste student names.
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

        <div className="grid flex-1 grid-cols-1 overflow-hidden md:grid-cols-3">
          {/* Left: Groups List */}
          <div className="border-b border-slate-100 bg-slate-50/70 p-4 md:border-b-0 md:border-r">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Groups ({draftGroups.length})
            </div>
            <div className="space-y-1.5">
              {draftGroups.map((g) => (
                <div
                  key={g.id}
                  onClick={() => setSelectedId(g.id)}
                  className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm transition ${
                    activeGroup?.id === g.id
                      ? 'bg-indigo-600 font-medium text-white shadow-xs'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{g.name}</span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                        activeGroup?.id === g.id
                          ? 'bg-indigo-500 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {g.students.length}
                    </span>
                    {draftGroups.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteGroup(g.id);
                        }}
                        className={`rounded p-0.5 ${
                          activeGroup?.id === g.id
                            ? 'text-indigo-200 hover:text-white'
                            : 'text-slate-400 hover:text-rose-600'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex gap-1.5">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="e.g. Group D"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddGroup}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-900"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          {/* Right: Active Group Editor */}
          {activeGroup && (
            <div className="flex flex-col overflow-y-auto p-5 md:col-span-2">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex-1">
                  <label className="mb-1 block text-xs font-medium text-slate-500">Group Name</label>
                  <input
                    type="text"
                    value={activeGroup.name}
                    onChange={(e) => handleRenameGroup(activeGroup.id, e.target.value)}
                    className="w-full max-w-xs rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                {activeGroup.students.length > 0 && (
                  <button
                    type="button"
                    onClick={() => appendStudentsToActive([], true)}
                    className="mt-4 text-xs font-medium text-rose-600 hover:underline"
                  >
                    Clear {activeGroup.students.length} rows
                  </button>
                )}
              </div>

              {/* Input Method Tabs */}
              <div className="mb-3 flex gap-1 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setInputTab('photo')}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                    inputTab === 'photo' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  Scan Printed List Photos
                </button>
                <button
                  type="button"
                  onClick={() => setInputTab('paste')}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                    inputTab === 'paste' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Paste Names
                </button>
                <button
                  type="button"
                  onClick={() => setInputTab('csv')}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                    inputTab === 'csv' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import CSV
                </button>
              </div>

              {inputTab === 'photo' && (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!loadingPhotos && e.dataTransfer.files.length > 0) {
                      void processRosterFiles(e.dataTransfer.files);
                    }
                  }}
                  className="rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50 p-5 text-center transition hover:border-indigo-300"
                >
                  <Camera className="mx-auto mb-2 h-8 w-8 text-indigo-500" />
                  <p className="text-sm font-medium text-slate-800">
                    Upload printed roster pages for {activeGroup.name}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Supports JPG, PNG, and iPhone HEIC. Preserves exact row order & extracts margin grades automatically.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
                      {loadingPhotos ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Processing...
                        </>
                      ) : (
                        <>
                          <Upload className="h-4 w-4" />
                          Choose Roster Photos
                        </>
                      )}
                      <input
                        type="file"
                        multiple
                        accept="image/*,.heic,.HEIC,.heif"
                        disabled={loadingPhotos}
                        onChange={handleRosterPhotos}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Configure API Key
                    </button>
                  </div>
                </div>
              )}

              {inputTab === 'paste' && (
                <div className="space-y-2">
                  <textarea
                    rows={5}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={'Paste one student per line (optional grade after comma):\nAlice Johnson\nBob Smith, 78\nClara Lee'}
                    className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleApplyPaste(false)}
                      className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Append to {activeGroup.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPaste(true)}
                      className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Replace List
                    </button>
                  </div>
                </div>
              )}

              {inputTab === 'csv' && (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file) void processCsvFile(file);
                  }}
                  className="rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50 p-5 text-center transition hover:border-indigo-300"
                >
                  <Upload className="mx-auto mb-2 h-7 w-7 text-slate-400" />
                  <p className="text-xs text-slate-600">
                    Upload a CSV file with <code>Student Name</code> (and optional <code>Grade</code> column).
                  </p>
                  <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-900">
                    Select CSV File
                    <input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} className="hidden" />
                  </label>
                </div>
              )}

              {statusMsg && (
                <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 ring-1 ring-emerald-200">
                  {statusMsg}
                </div>
              )}
              {errorMsg && (
                <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">
                  <p>{errorMsg}</p>
                  {errorMsg.toLowerCase().includes('api key') && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="mt-1 font-semibold underline"
                    >
                      Open API Settings
                    </button>
                  )}
                </div>
              )}

              {/* Preview of current students in active group */}
              {activeGroup.students.length > 0 && (
                <div className="mt-4">
                  <div className="mb-1.5 text-xs font-semibold text-slate-600">
                    Current Students in {activeGroup.name} ({activeGroup.students.length})
                  </div>
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-3 py-1.5 font-medium">#</th>
                          <th className="px-3 py-1.5 font-medium">Student Name</th>
                          <th className="px-3 py-1.5 text-center font-medium">Grade</th>
                          <th className="w-8 px-2 py-1.5" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeGroup.students.map((s, idx) => (
                          <tr key={s.id}>
                            <td className="px-3 py-1 text-slate-400">{idx + 1}</td>
                            <td className="px-3 py-1 text-slate-800">{s.name}</td>
                            <td className="px-3 py-1 text-center font-medium text-slate-700">
                              {s.grade ?? '—'}
                            </td>
                            <td className="px-2 py-1 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveStudent(s.id)}
                                title="Remove student"
                                className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Save Roster
          </button>
        </div>
      </div>
    </div>
  );
}
