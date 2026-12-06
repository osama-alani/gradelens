import type { BatchRecord, GroupSheet, IntegrityReport, StudentRow, ViewMode } from '../types';

/**
 * Orders students for Audit Mode:
 * 1. Originally graded students (no batchId), in original roster order.
 * 2. Each committed batch sequentially (Batch 1..N), in exact uploaded photo order.
 * 3. Remaining ungraded students, in original roster order.
 */
export function computeAuditOrder(
  students: StudentRow[],
  batches: BatchRecord[],
): StudentRow[] {
  const batchRank = new Map<string, number>();
  batches.forEach((b, idx) => batchRank.set(b.id, idx));

  const originalGraded: StudentRow[] = [];
  const byBatch = new Map<string, StudentRow[]>();
  const ungraded: StudentRow[] = [];

  for (const s of students) {
    if (s.batchId && batchRank.has(s.batchId)) {
      const list = byBatch.get(s.batchId) ?? [];
      list.push(s);
      byBatch.set(s.batchId, list);
    } else if (s.grade !== null) {
      originalGraded.push(s);
    } else {
      ungraded.push(s);
    }
  }

  originalGraded.sort((a, b) => a.originalIndex - b.originalIndex);
  ungraded.sort((a, b) => a.originalIndex - b.originalIndex);

  const ordered: StudentRow[] = [...originalGraded];
  for (const batch of batches) {
    const list = byBatch.get(batch.id);
    if (list && list.length > 0) {
      list.sort((a, b) => (a.batchOrder ?? 0) - (b.batchOrder ?? 0));
      ordered.push(...list);
    }
  }
  ordered.push(...ungraded);

  return ordered;
}

/**
 * Restores the exact original printed roster order, placing any added
 * unlisted students at the bottom in the order they were added.
 */
export function computeOriginalOrder(students: StudentRow[]): StudentRow[] {
  const original = students.filter((s) => !s.isAdded).sort((a, b) => a.originalIndex - b.originalIndex);
  const added = students.filter((s) => s.isAdded).sort((a, b) => a.originalIndex - b.originalIndex);
  return [...original, ...added];
}

export function getOrderedStudents(
  students: StudentRow[],
  batches: BatchRecord[],
  viewMode: ViewMode,
): StudentRow[] {
  return viewMode === 'audit' ? computeAuditOrder(students, batches) : computeOriginalOrder(students);
}

/**
 * Validates all groups for duplicate names, out-of-range grades, and missing entries.
 */
export function runIntegrityCheck(groups: GroupSheet[]): IntegrityReport {
  let totalStudents = 0;
  let totalGraded = 0;
  let totalMissing = 0;
  const duplicates: IntegrityReport['duplicates'] = [];
  const outOfRange: IntegrityReport['outOfRange'] = [];
  const missingByGroup: IntegrityReport['missingByGroup'] = [];

  for (const group of groups) {
    const seen = new Set<string>();
    const missingNames: string[] = [];

    for (const s of group.students) {
      totalStudents++;
      const key = s.name.trim().toLowerCase();
      if (seen.has(key)) {
        duplicates.push({ groupName: group.name, name: s.name });
      }
      seen.add(key);

      if (s.grade === null) {
        totalMissing++;
        missingNames.push(s.name);
      } else {
        totalGraded++;
        if (s.grade < 0 || s.grade > 100) {
          outOfRange.push({ groupName: group.name, name: s.name, grade: s.grade });
        }
      }
    }

    if (missingNames.length > 0) {
      missingByGroup.push({ groupName: group.name, names: missingNames });
    }
  }

  return {
    totalStudents,
    totalGraded,
    totalMissing,
    duplicates,
    outOfRange,
    missingByGroup,
  };
}
