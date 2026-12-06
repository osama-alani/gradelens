import type { GroupInput, MatchCandidate, MatchResult } from './types';

const TRANSLITERATION_RULES: ReadonlyArray<[RegExp, string]> = [
  [/\b(mohammed|mohamed|muhammed|muhammad|mohammad|muhamad)\b/g, 'muhamad'],
  [/\b(ahmed|ahmad)\b/g, 'ahmad'],
  [/\b(hussein|hussain|husein|husen|hussin)\b/g, 'husin'],
  [/\b(abdullah|abdulla|abdulah|abdula)\b/g, 'abdula'],
  [/\b(abdul|abdel|abdal)\b/g, 'abdul'],
  [/\b(yousif|yousef|yusuf|yusif)\b/g, 'yusif'],
  [/\b(yunus|younis|younus|yonis)\b/g, 'yunis'],
  [/\b(rasool|rasul)\b/g, 'rasul'],
  [/\b(taeb|taib|tayeb|tayb)\b/g, 'taib'],
  [/\b(eslam|islam)\b/g, 'islam'],
  [/\b(sdiq|sadiq|sediq|sidiq)\b/g, 'sadiq'],
  [/\b(fars|faris)\b/g, 'faris'],
  [/\b(ameen|amin)\b/g, 'amin'],
  [/\b(kareem|karim)\b/g, 'karim'],
  [/\b(saleem|salim)\b/g, 'salim'],
  [/\b(rafeq|rafiq)\b/g, 'rafiq'],
  [/\b(saeed|said|sayed)\b/g, 'said'],
  [/\b(omer|omar)\b/g, 'omar'],
  [/\b(sleman|sulaiman|suliman|suleiman)\b/g, 'suliman'],
  [/\b(muhsin|muhsen|mohsen)\b/g, 'muhsin'],
  [/\b(hasan|hassan)\b/g, 'hasan'],
  [/\b(khalid|khaled)\b/g, 'xalid'],
  [/\b(qader|qadir|kadir)\b/g, 'qadir'],
  [/\b(jalal|jelal)\b/g, 'jalal'],
  [/\b(jamal|jemal)\b/g, 'jamal'],
  [/\b(salam|selam)\b/g, 'salam'],
  [/\b(aziz|azeez)\b/g, 'aziz'],
];

/**
 * Normalizes a student name across common Arabic/Kurdish-to-English transliteration
 * spelling variations so handwritten cover-sheet names match printed rosters accurately.
 */
export function normalizeName(raw: string): string {
  let s = raw
    .toLowerCase()
    .replace(/[.'’`_-]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of TRANSLITERATION_RULES) {
    s = s.replace(pattern, replacement);
  }

  return s
    .replace(/kh/g, 'x')
    .replace(/dh/g, 'd')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ou/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/(.)\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function tokenSimilarity(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  const dist = levenshtein(a, b);
  return Math.max(0, 1 - dist / maxLen);
}

function scoreNamePair(queryRaw: string, candidateRaw: string): number {
  const qNorm = normalizeName(queryRaw);
  const cNorm = normalizeName(candidateRaw);
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 1;

  const qTokens = qNorm.split(' ');
  const cTokens = cNorm.split(' ');

  // Match each query token against its best unused candidate token to handle
  // 2- or 3-word handwritten names matched against 4-word official roster names.
  const used = new Set<number>();
  let weightedSum = 0;
  let totalWeight = 0;

  for (let qi = 0; qi < qTokens.length; qi++) {
    const qt = qTokens[qi];
    const weight = qi === 0 ? 1.45 : qi === 1 ? 1.15 : 1.0;
    let bestSim = 0;
    let bestIdx = -1;

    for (let ci = 0; ci < cTokens.length; ci++) {
      if (used.has(ci)) continue;
      let sim = tokenSimilarity(qt, cTokens[ci]);
      // Slight bonus when token positions align (especially first name at index 0)
      if (qi === 0 && ci === 0 && sim >= 0.65) {
        sim = Math.min(1, sim + 0.08);
      }
      if (sim > bestSim) {
        bestSim = sim;
        bestIdx = ci;
      }
    }

    if (bestIdx !== -1 && bestSim >= 0.45) {
      used.add(bestIdx);
    }
    weightedSum += bestSim * weight;
    totalWeight += weight;
  }

  const tokenScore = totalWeight > 0 ? weightedSum / totalWeight : 0;

  // Also check merged adjacent query tokens against single candidate tokens
  // (e.g. "Hama Rashid" -> "Hamarasheed", "Abdul Kareem" -> "Abdulkareem")
  let mergedPairBest = tokenScore;
  if (qTokens.length >= 2) {
    for (let qi = 0; qi < qTokens.length - 1; qi++) {
      const mergedQ = qTokens[qi] + qTokens[qi + 1];
      for (let ci = 0; ci < cTokens.length; ci++) {
        const mergedSim = tokenSimilarity(mergedQ, cTokens[ci]);
        if (mergedSim >= 0.78) {
          const remainingWeight = qi === 0 ? 0.4 : 1.0;
          const restSim = qi === 0 ? 1 : tokenSimilarity(qTokens[0], cTokens[0]);
          const combined = (restSim * remainingWeight + mergedSim) / (remainingWeight + 1);
          if (combined > mergedPairBest) mergedPairBest = combined;
        }
      }
    }
  }

  // Also check concatenated token match
  const qCompact = qTokens.join('');
  const cCompact = cTokens.join('');
  const compactSim = tokenSimilarity(qCompact, cCompact);
  const prefixCompactSim = cCompact.startsWith(qCompact) ? 0.94 : 0;

  // Mild penalty if candidate has extra tokens and only 1 query token matched well
  if (qTokens.length === 1 && cTokens.length > 1) {
    return Math.min(tokenScore, 0.72);
  }

  return Math.max(tokenScore, mergedPairBest, compactSim, prefixCompactSim);
}

function normalizeGroupLabel(label: string | null): string | null {
  if (!label) return null;
  const cleaned = label.trim().toLowerCase().replace(/^group\s*/i, '');
  return cleaned || null;
}

function findTargetGroup(checkedGroup: string | null, groups: GroupInput[]): GroupInput | undefined {
  const norm = normalizeGroupLabel(checkedGroup);
  if (!norm) return undefined;
  return groups.find((g) => {
    const gNorm = normalizeGroupLabel(g.name);
    return gNorm === norm || g.name.trim().toLowerCase() === norm;
  });
}

function scoreGroupCandidates(queryName: string, searchGroups: GroupInput[]): MatchCandidate[] {
  const candidates: MatchCandidate[] = [];
  for (const group of searchGroups) {
    for (const student of group.students) {
      const score = Number(scoreNamePair(queryName, student.name).toFixed(4));
      candidates.push({
        groupId: group.id,
        groupName: group.name,
        studentId: student.id,
        studentName: student.name,
        existingGrade: student.grade,
        score,
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

const HIGH_CONFIDENCE_THRESHOLD = 0.78;
const AMBIGUITY_MARGIN = 0.05;

/**
 * Matches a handwritten exam cover-sheet name against the enrolled groups.
 * Searches the checked group first, then falls back across all groups if
 * the group checkbox was unmarked or no confident match was found there.
 */
export function matchStudent(
  queryName: string,
  checkedGroup: string | null,
  groups: GroupInput[],
): MatchResult {
  const trimmed = queryName.trim();
  if (!trimmed || groups.length === 0) {
    return {
      status: 'unlisted',
      groupId: null,
      groupName: null,
      studentId: null,
      matchedName: null,
      existingGrade: null,
      score: 0,
      candidates: [],
    };
  }

  const targetGroup = findTargetGroup(checkedGroup, groups);
  const primaryPool = targetGroup ? [targetGroup] : groups;
  let ranked = scoreGroupCandidates(trimmed, primaryPool);

  // Fallback to remaining groups if checked group yielded no confident match
  if (targetGroup && (!ranked[0] || ranked[0].score < HIGH_CONFIDENCE_THRESHOLD)) {
    const otherGroups = groups.filter((g) => g.id !== targetGroup.id);
    if (otherGroups.length > 0) {
      const otherRanked = scoreGroupCandidates(trimmed, otherGroups);
      if (otherRanked[0] && otherRanked[0].score > (ranked[0]?.score ?? 0)) {
        ranked = [...ranked, ...otherRanked].sort((a, b) => b.score - a.score);
      }
    }
  }

  const top = ranked[0];
  const second = ranked[1];
  const topCandidates = ranked.slice(0, 5);

  if (!top || top.score < 0.6) {
    return {
      status: 'unlisted',
      groupId: targetGroup?.id ?? null,
      groupName: targetGroup?.name ?? null,
      studentId: null,
      matchedName: null,
      existingGrade: null,
      score: top?.score ?? 0,
      candidates: topCandidates,
    };
  }

  const isCloseTie =
    second !== undefined && top.score < 0.96 && top.score - second.score < AMBIGUITY_MARGIN;

  if (top.score >= HIGH_CONFIDENCE_THRESHOLD && !isCloseTie) {
    return {
      status: 'matched',
      groupId: top.groupId,
      groupName: top.groupName,
      studentId: top.studentId,
      matchedName: top.studentName,
      existingGrade: top.existingGrade,
      score: top.score,
      candidates: topCandidates,
    };
  }

  return {
    status: 'ambiguous',
    groupId: top.groupId,
    groupName: top.groupName,
    studentId: top.studentId,
    matchedName: top.studentName,
    existingGrade: top.existingGrade,
    score: top.score,
    candidates: topCandidates,
  };
}
