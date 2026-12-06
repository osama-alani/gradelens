export type VisionProvider = 'gemini' | 'openai';

export type ViewMode = 'audit' | 'original';

export interface StudentRow {
  id: string;
  name: string;
  grade: number | null;
  originalIndex: number;
  batchId: string | null;
  batchColor: string | null;
  batchOrder: number | null;
  isAdded: boolean;
}

export interface GroupSheet {
  id: string;
  name: string;
  students: StudentRow[];
}

export interface BatchRecord {
  id: string;
  label: string;
  color: string;
  colorName: string;
  createdAt: string;
  count: number;
}

export interface ProjectState {
  title: string;
  groups: GroupSheet[];
  batches: BatchRecord[];
}

export interface ApiSettings {
  provider: VisionProvider;
  model: string;
  apiKey: string;
  concurrency: number;
  googleClientId: string;
}

export interface CompressedImage {
  id: string;
  filename: string;
  mimeType: string;
  base64: string;
  previewUrl: string;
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

export interface IntegrityReport {
  totalStudents: number;
  totalGraded: number;
  totalMissing: number;
  duplicates: Array<{ groupName: string; name: string }>;
  outOfRange: Array<{ groupName: string; name: string; grade: number }>;
  missingByGroup: Array<{ groupName: string; names: string[] }>;
}
