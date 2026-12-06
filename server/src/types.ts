export type VisionProvider = 'gemini' | 'openai';

export interface StudentInput {
  id: string;
  name: string;
  grade: number | null;
  originalIndex: number;
  batchId?: string | null;
  batchColor?: string | null;
  batchOrder?: number | null;
  isAdded?: boolean;
}

export interface GroupInput {
  id: string;
  name: string;
  students: StudentInput[];
}

export interface ImagePayload {
  id: string;
  filename: string;
  mimeType: string;
  /** Base64 string without data URL prefix (or with prefix, stripped cleanly). */
  base64: string;
}

export interface RosterExtractedRow {
  name: string;
  marginGrade: number | null;
  isHandwrittenAddition: boolean;
}

export interface RosterPageResult {
  imageId: string;
  filename: string;
  rows: RosterExtractedRow[];
  error?: string;
}

export interface ExamExtraction {
  studentName: string;
  group: string | null;
  numericMark: number | null;
  writtenMarkText: string | null;
  writtenMarkNumber: number | null;
  markMismatch: boolean;
  confidence: 'high' | 'medium' | 'low';
  notes: string | null;
}

export interface MatchCandidate {
  groupId: string;
  groupName: string;
  studentId: string;
  studentName: string;
  existingGrade: number | null;
  score: number;
}

export interface MatchResult {
  status: 'matched' | 'ambiguous' | 'unlisted';
  groupId: string | null;
  groupName: string | null;
  studentId: string | null;
  matchedName: string | null;
  existingGrade: number | null;
  score: number;
  candidates: MatchCandidate[];
}

export interface BatchItemResult {
  imageId: string;
  filename: string;
  durationMs: number;
  extraction?: ExamExtraction;
  match?: MatchResult;
  error?: string;
}
