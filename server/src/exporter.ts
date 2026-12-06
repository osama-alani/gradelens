import archiver from 'archiver';
import ExcelJS from 'exceljs';
import { PassThrough } from 'node:stream';
import type { GroupInput } from './types';

function hexToArgb(hex: string): string {
  const cleaned = hex.replace('#', '').trim().toUpperCase();
  if (cleaned.length === 6) return `FF${cleaned}`;
  if (cleaned.length === 8) return cleaned;
  return 'FFFFFFFF';
}

function sanitizeSheetName(name: string, index: number): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim();
  const base = cleaned || `Group ${index + 1}`;
  return base.slice(0, 31);
}

/**
 * Generates a multi-sheet Excel (.xlsx) workbook buffer with one tab per group.
 */
export async function buildXlsxBuffer(
  groups: GroupInput[],
  options: { includeColors: boolean } = { includeColors: false },
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GradeLens';
  workbook.created = new Date();

  const usedNames = new Set<string>();

  groups.forEach((group, groupIdx) => {
    let sheetName = sanitizeSheetName(group.name, groupIdx);
    if (usedNames.has(sheetName)) {
      sheetName = `${sheetName.slice(0, 27)} (${groupIdx + 1})`;
    }
    usedNames.add(sheetName);

    const sheet = workbook.addWorksheet(sheetName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = [
      { header: 'Student Name', key: 'name', width: 42 },
      { header: 'Grade', key: 'grade', width: 14 },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.height = 24;
    headerRow.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1F4E78' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFD9E1F2' },
      };
      cell.alignment = {
        horizontal: colNumber === 2 ? 'center' : 'left',
        vertical: 'middle',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
        bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
        left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
        right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
      };
    });

    let maxNameLen = 18;
    for (const student of group.students) {
      if (student.name.length > maxNameLen) maxNameLen = student.name.length;

      const row = sheet.addRow({
        name: student.name,
        grade: student.grade ?? null,
      });
      row.height = 20;

      const bgArgb =
        options.includeColors && student.batchColor ? hexToArgb(student.batchColor) : null;

      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = { name: 'Calibri', size: 11 };
        cell.alignment = {
          horizontal: colNumber === 2 ? 'center' : 'left',
          vertical: 'middle',
        };
        if (bgArgb) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: bgArgb },
          };
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
          bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
          left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
          right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
        };
      });
    }

    sheet.getColumn(1).width = Math.min(60, Math.max(24, maxNameLen + 6));
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(arrayBuffer);
}

function csvEscape(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates an RFC-4180 compliant CSV string for a single group.
 */
export function buildCsvString(group: GroupInput): string {
  const lines = ['Student Name,Grade'];
  for (const s of group.students) {
    lines.push(`${csvEscape(s.name)},${csvEscape(s.grade)}`);
  }
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Bundles every group as its own CSV file inside a ZIP archive.
 */
export async function buildCsvZipBuffer(groups: GroupInput[]): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolve, reject) => {
    const archive = archiver('zip', { zlib: { level: 9 } });
    const stream = new PassThrough();
    const chunks: Buffer[] = [];

    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
    stream.on('error', reject);
    archive.on('error', reject);

    archive.pipe(stream);

    const usedNames = new Set<string>();
    groups.forEach((group, idx) => {
      let safe = group.name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
      if (!safe) safe = `group_${idx + 1}`;
      if (usedNames.has(safe)) safe = `${safe}_${idx + 1}`;
      usedNames.add(safe);

      archive.append(buildCsvString(group), { name: `${safe}.csv` });
    });

    void archive.finalize();
  });
}
