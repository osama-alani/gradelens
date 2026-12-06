import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, PlusCircle, RefreshCw, UserPlus, X } from 'lucide-react';
import { extractExamBatch } from '../api/client';
import { getBatchColor } from '../constants/colors';
import type { ApiSettings, BatchItemResult, CompressedImage, GroupSheet } from '../types';
import { formatError } from '../utils/errors';

export interface ReviewedDecision {
  imageId: string;
  filename: string;
  photoOrder: number;
  action: 'update' | 'add_new' | 'skip';
  groupId: string;
  studentId: string | null;
  studentName: string;
  grade: number | null;
  warnings: string[];
}

interface BatchReviewModalProps {
  results: BatchItemResult[];
  imagesById: Record<string, CompressedImage>;
  groups: GroupSheet[];
  settings: ApiSettings;
  batchIndex: number;
  onResultsUpdated: (results: BatchItemResult[]) => void;
  onCommit: (decisions: ReviewedDecision[]) => void;
  onClose: () => void;
}

function buildDecisionForResult(
  res: BatchItemResult,
  idx: number,
  groups: GroupSheet[],
): ReviewedDecision {
  const defaultGroupId = groups[0]?.id ?? '';

  if (res.error || !res.extraction) {
    return {
      imageId: res.imageId,
      filename: res.filename,
      photoOrder: idx,
      action: 'skip',
      groupId: defaultGroupId,
      studentId: null,
      studentName: '',
      grade: null,
      warnings: [`Extraction failed: ${res.error ?? 'Unknown error'}`],
    };
  }

  const ext = res.extraction;
  const match = res.match;
  const warnings: string[] = [];

  if (ext.markMismatch) {
    warnings.push(
      `Mark mismatch: number ${ext.numericMark} vs "${ext.writtenMarkText ?? ext.writtenMarkNumber}"`,
    );
  } else if (ext.confidence !== 'high') {
    warnings.push(`Confidence: ${ext.confidence}${ext.notes ? ` (${ext.notes})` : ''}`);
  }

  if (!ext.group) {
    warnings.push('No group checkbox marked');
  }

  if (match?.existingGrade !== null && match?.existingGrade !== undefined) {
    warnings.push(`Already graded (${match.existingGrade})`);
  }

  if (match?.status === 'unlisted') {
    warnings.push('Unlisted student (not in roster)');
  } else if (match?.status === 'ambiguous') {
    warnings.push(`Ambiguous match (${Math.round(match.score * 100)}%) — verify student`);
  }

  const resolvedGroupId = match?.groupId || defaultGroupId;
  const grade = ext.numericMark ?? ext.writtenMarkNumber ?? null;
  if (grade === null) {
    warnings.push('Grade could not be read');
  }

  return {
    imageId: res.imageId,
    filename: res.filename,
    photoOrder: idx,
    action: match?.status === 'matched' ? 'update' : match?.status === 'ambiguous' ? 'update' : 'add_new',
    groupId: resolvedGroupId,
    studentId: match?.studentId ?? null,
    studentName: match?.matchedName || ext.studentName || 'Unknown Student',
    grade,
    warnings,
  };
}

function buildInitialDecisions(results: BatchItemResult[], groups: GroupSheet[]): ReviewedDecision[] {
  return results.map((res, idx) => buildDecisionForResult(res, idx, groups));
}

export function BatchReviewModal({
  results,
  imagesById,
  groups,
  settings,
  batchIndex,
  onResultsUpdated,
  onCommit,
  onClose,
}: BatchReviewModalProps) {
  const [decisions, setDecisions] = useState<ReviewedDecision[]>(() =>
    buildInitialDecisions(results, groups),
  );
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [zoomedImg, setZoomedImg] = useState<string | null>(null);

  const batchColor = getBatchColor(batchIndex);

  const sortedIndices = useMemo(() => {
    return decisions
      .map((d, idx) => ({ idx, hasWarning: d.warnings.length > 0 }))
      .sort((a, b) => Number(b.hasWarning) - Number(a.hasWarning) || a.idx - b.idx)
      .map((item) => item.idx);
  }, [decisions]);

  const failedCount = results.filter((r) => Boolean(r.error)).length;
  const warningCount = decisions.filter((d) => d.warnings.length > 0 && d.action !== 'skip').length;
  const readyCount = decisions.filter((d) => d.action !== 'skip' && d.grade !== null).length;

  const updateDecision = (idx: number, patch: Partial<ReviewedDecision>) => {
    setDecisions((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const handleRetryFailed = async () => {
    const failedImages = results
      .filter((r) => Boolean(r.error))
      .map((r) => imagesById[r.imageId])
      .filter((img): img is CompressedImage => Boolean(img));
    if (failedImages.length === 0) return;

    setRetrying(true);
    setRetryError(null);
    try {
      const retried = await extractExamBatch(failedImages, groups, settings);
      const retriedById = new Map(retried.map((r) => [r.imageId, r]));

      const mergedResults = results.map((r) => retriedById.get(r.imageId) ?? r);
      onResultsUpdated(mergedResults);
      setDecisions((prev) =>
        prev.map((dec, idx) => {
          const updated = retriedById.get(dec.imageId);
          return updated ? buildDecisionForResult(updated, idx, groups) : dec;
        }),
      );
    } catch (err) {
      setRetryError(formatError(err));
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <span
              className="inline-block h-5 w-5 rounded-md ring-1 ring-slate-300"
              style={{ backgroundColor: batchColor.hex }}
            />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Review Batch #{batchIndex + 1} ({decisions.length} papers)
              </h2>
              <p className="text-xs text-slate-500">
                {failedCount > 0 && readyCount === 0
                  ? `${failedCount} paper(s) failed to extract. Check your API key and network connection.`
                  : failedCount > 0 || warningCount > 0
                    ? `${failedCount > 0 ? `${failedCount} failed, ` : ''}${warningCount} flagged for review (sorted to top). Highlighted with ${batchColor.name} after commit.`
                    : `All ${readyCount} papers matched cleanly. Ready to commit in ${batchColor.name}.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Review Table */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-semibold"># / Photo</th>
                  <th className="px-3 py-2.5 font-semibold">Extracted Cover</th>
                  <th className="px-3 py-2.5 font-semibold">Action & Target Group</th>
                  <th className="px-3 py-2.5 font-semibold">Matched Roster Student / New Name</th>
                  <th className="px-3 py-2.5 text-center font-semibold">Grade</th>
                  <th className="px-3 py-2.5 font-semibold">Checks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedIndices.map((origIdx) => {
                  const dec = decisions[origIdx];
                  const raw = results[origIdx];
                  const ext = raw.extraction;
                  const img = imagesById[dec.imageId];
                  const groupObj = groups.find((g) => g.id === dec.groupId) ?? groups[0];
                  const hasWarn = dec.warnings.length > 0;

                  return (
                    <tr
                      key={dec.imageId}
                      className={
                        dec.action === 'skip'
                          ? 'bg-slate-50/70 opacity-60'
                          : hasWarn
                            ? 'bg-amber-50/40'
                            : 'bg-white'
                      }
                    >
                      <td className="px-3 py-2.5 align-top">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-slate-500">
                            #{origIdx + 1}
                          </span>
                          {img && img.previewUrl && (
                            <button
                              type="button"
                              onClick={() => setZoomedImg(img.previewUrl)}
                              title="Click to inspect photo"
                              className="overflow-hidden rounded border border-slate-200 hover:ring-2 hover:ring-indigo-400"
                            >
                              <img
                                src={img.previewUrl}
                                alt={dec.filename}
                                className="h-10 w-14 object-cover"
                              />
                            </button>
                          )}
                        </div>
                        <div className="mt-1 max-w-[110px] truncate text-[10px] text-slate-400">
                          {dec.filename}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        {ext ? (
                          <div className="space-y-0.5">
                            <div className="font-medium text-slate-900">{ext.studentName || '—'}</div>
                            <div className="text-[11px] text-slate-500">
                              Group box: <strong>{ext.group ?? 'None'}</strong>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Written: &ldquo;{ext.writtenMarkText ?? '—'}&rdquo;
                            </div>
                          </div>
                        ) : (
                          <span className="text-rose-600">Error</span>
                        )}
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <div className="flex flex-col gap-1.5">
                          <select
                            value={dec.action}
                            onChange={(e) => {
                              const nextAction = e.target.value as ReviewedDecision['action'];
                              updateDecision(origIdx, {
                                action: nextAction,
                                studentId:
                                  nextAction === 'update'
                                    ? groupObj?.students[0]?.id ?? null
                                    : null,
                                studentName:
                                  nextAction === 'add_new'
                                    ? ext?.studentName || dec.studentName
                                    : groupObj?.students[0]?.name ?? dec.studentName,
                              });
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                          >
                            <option value="update">Match Roster Student</option>
                            <option value="add_new">Add as New Student</option>
                            <option value="skip">Skip Paper</option>
                          </select>

                          {dec.action !== 'skip' && (
                            <select
                              value={dec.groupId}
                              onChange={(e) => {
                                const nextGid = e.target.value;
                                const nextGroup = groups.find((g) => g.id === nextGid);
                                updateDecision(origIdx, {
                                  groupId: nextGid,
                                  studentId:
                                    dec.action === 'update'
                                      ? nextGroup?.students[0]?.id ?? null
                                      : null,
                                  studentName:
                                    dec.action === 'update'
                                      ? nextGroup?.students[0]?.name ?? dec.studentName
                                      : dec.studentName,
                                });
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
                            >
                              {groups.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        {dec.action === 'update' && groupObj ? (
                          <select
                            value={dec.studentId ?? ''}
                            onChange={(e) => {
                              const st = groupObj.students.find((s) => s.id === e.target.value);
                              updateDecision(origIdx, {
                                studentId: st?.id ?? null,
                                studentName: st?.name ?? '',
                              });
                            }}
                            className="w-full min-w-[200px] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                          >
                            {groupObj.students.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} {s.grade !== null ? `(curr: ${s.grade})` : ''}
                              </option>
                            ))}
                          </select>
                        ) : dec.action === 'add_new' ? (
                          <div className="flex items-center gap-1.5">
                            <UserPlus className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                            <input
                              type="text"
                              value={dec.studentName}
                              onChange={(e) => updateDecision(origIdx, { studentName: e.target.value })}
                              className="w-full min-w-[180px] rounded-lg border border-indigo-200 bg-indigo-50/40 px-2 py-1 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                        ) : (
                          <span className="text-slate-400">Skipped</span>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-center align-top">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={dec.action === 'skip'}
                          value={dec.grade ?? ''}
                          onChange={(e) => {
                            const val = e.target.value === '' ? null : Number(e.target.value);
                            updateDecision(origIdx, {
                              grade: val !== null && Number.isFinite(val) ? val : null,
                            });
                          }}
                          className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        {dec.warnings.length === 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Verified
                          </span>
                        ) : (
                          <div className="space-y-1">
                            {dec.warnings.map((w, wi) => (
                              <div
                                key={wi}
                                className="inline-flex items-start gap-1 rounded-md bg-amber-100/80 px-2 py-0.5 text-[11px] font-medium text-amber-900"
                              >
                                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-700" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-3.5">
          <div className="text-xs text-slate-500">
            {retryError ? (
              <span className="font-medium text-rose-600">{retryError}</span>
            ) : (
              <>
                Committing places these <strong>{readyCount}</strong> paper(s) consecutively in exact photo order in Audit Mode.
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {failedCount > 0 && (
              <button
                type="button"
                disabled={retrying}
                onClick={handleRetryFailed}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
              >
                {retrying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {retrying ? 'Retrying...' : `Retry Failed (${failedCount})`}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={retrying}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Discard
            </button>
            <button
              type="button"
              disabled={readyCount === 0 || retrying}
              onClick={() => onCommit(decisions)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PlusCircle className="h-4 w-4" />
              Commit Batch #{batchIndex + 1}
            </button>
          </div>
        </div>
      </div>

      {zoomedImg && (
        <div
          onClick={() => setZoomedImg(null)}
          className="fixed inset-0 z-[60] flex cursor-zoom-out items-center justify-center bg-black/80 p-6"
        >
          <img
            src={zoomedImg}
            alt="Exam cover preview"
            className="max-h-full max-w-full rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
