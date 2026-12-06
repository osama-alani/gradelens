import { describe, expect, test } from 'bun:test';
import ExcelJS from 'exceljs';
import { formatError } from '../../../client/src/utils/errors';
import { buildCsvString, buildCsvZipBuffer, buildXlsxBuffer } from '../exporter';
import { convertHeicBufferToJpeg } from '../heic';
import { matchStudent, normalizeName } from '../matcher';
import { runWithConcurrency } from '../pool';
import type { GroupInput } from '../types';

const SAMPLE_GROUPS: GroupInput[] = [
  {
    id: 'gA',
    name: 'Group A',
    students: [
      { id: 'a1', name: 'Nadia Shakir Karim', grade: null, originalIndex: 0 },
      { id: 'a2', name: 'Nadia Hamid Salih', grade: 72, originalIndex: 1 },
      { id: 'a3', name: 'Tariq Eslam Mansoor', grade: null, originalIndex: 2 },
      { id: 'a4', name: 'Zaid Enzar Abdulwahid Omar', grade: null, originalIndex: 3 },
    ],
  },
  {
    id: 'gB',
    name: 'Group B',
    students: [
      { id: 'b1', name: 'Layla Hamarasheed Hamaamin', grade: null, originalIndex: 0 },
      { id: 'b2', name: 'Layla Sardar Othman', grade: null, originalIndex: 1 },
      { id: 'b3', name: 'Samira Yaqoob Mohammed', grade: null, originalIndex: 2 },
      { id: 'b4', name: 'Yunus Ibrahim Ali', grade: null, originalIndex: 3 },
    ],
  },
  {
    id: 'gC',
    name: 'Group C',
    students: [
      { id: 'c1', name: 'Rami Aso Abubaker', grade: 76, originalIndex: 0 },
      { id: 'c2', name: 'Dalia Omed Rasool', grade: null, originalIndex: 1 },
    ],
  },
];

describe('normalizeName', () => {
  test('unifies common transliteration spellings', () => {
    expect(normalizeName('Mohammed')).toBe(normalizeName('Muhamad'));
    expect(normalizeName('Yousif')).toBe(normalizeName('Yusif'));
    expect(normalizeName('Younis')).toBe(normalizeName('Yunus'));
    expect(normalizeName('Taeb Eslam')).toBe(normalizeName('Taib Islam'));
  });
});

describe('matchStudent', () => {
  test('matches abbreviated transliterated name inside checked group', () => {
    const res = matchStudent('Tariq Islam Mansur', 'A', SAMPLE_GROUPS);
    expect(res.status).toBe('matched');
    expect(res.studentId).toBe('a3');
    expect(res.groupName).toBe('Group A');
  });

  test('disambiguates students sharing the same first name', () => {
    const shakir = matchStudent('Nadia Shakir', 'A', SAMPLE_GROUPS);
    expect(shakir.status).toBe('matched');
    expect(shakir.studentId).toBe('a1');

    const hamid = matchStudent('Nadia Hamid', 'A', SAMPLE_GROUPS);
    expect(hamid.status).toBe('matched');
    expect(hamid.studentId).toBe('a2');
  });

  test('matches compound surname variation and picks right Layla', () => {
    const res = matchStudent('Layla Hamad Rashid', 'B', SAMPLE_GROUPS);
    expect(res.status).toBe('matched');
    expect(res.studentId).toBe('b1');

    const res2 = matchStudent('Layla Sardar', 'B', SAMPLE_GROUPS);
    expect(res2.status).toBe('matched');
    expect(res2.studentId).toBe('b2');
  });

  test('matches Younis -> Yunus and Samira Yaqob -> Samira Yaqoob', () => {
    const r1 = matchStudent('Younis Ibrahim', 'B', SAMPLE_GROUPS);
    expect(r1.status).toBe('matched');
    expect(r1.studentId).toBe('b4');

    const r2 = matchStudent('Samira Yaqob', 'B', SAMPLE_GROUPS);
    expect(r2.status).toBe('matched');
    expect(r2.studentId).toBe('b3');
  });

  test('falls back across all groups when checkbox is unmarked (null)', () => {
    const res = matchStudent('Zaid Enzar Abdulwahd', null, SAMPLE_GROUPS);
    expect(res.status).toBe('matched');
    expect(res.studentId).toBe('a4');
    expect(res.groupId).toBe('gA');
  });

  test('flags truly unlisted students as unlisted', () => {
    const res = matchStudent('Kawa Jabar Rostam', 'C', SAMPLE_GROUPS);
    expect(res.status).toBe('unlisted');
    expect(res.studentId).toBeNull();
  });
});

describe('runWithConcurrency', () => {
  test('preserves input order regardless of completion speed and caps concurrency', async () => {
    const delays = [60, 10, 40, 5, 30, 15];
    let active = 0;
    let maxActive = 0;

    const outcomes = await runWithConcurrency(delays, 3, async (ms, index) => {
      active++;
      if (active > maxActive) maxActive = active;
      await Bun.sleep(ms);
      active--;
      return `item-${index}-${ms}`;
    });

    expect(maxActive).toBeLessThanOrEqual(3);
    expect(outcomes.map((o) => o.value)).toEqual([
      'item-0-60',
      'item-1-10',
      'item-2-40',
      'item-3-5',
      'item-4-30',
      'item-5-15',
    ]);
  });
});

describe('exporters', () => {
  test('buildXlsxBuffer generates a valid multi-sheet Excel workbook', async () => {
    const bytes = await buildXlsxBuffer(SAMPLE_GROUPS, { includeColors: false });
    // ZIP/XLSX magic header PK
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes.buffer as ArrayBuffer);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(['Group A', 'Group B', 'Group C']);

    const sheetA = wb.getWorksheet('Group A')!;
    expect(sheetA.getCell('A1').value).toBe('Student Name');
    expect(sheetA.getCell('B1').value).toBe('Grade');
    expect(sheetA.getCell('A3').value).toBe('Nadia Hamid Salih');
    expect(sheetA.getCell('B3').value).toBe(72);
  });

  test('buildCsvString escapes commas properly', () => {
    const csv = buildCsvString({
      id: 'g1',
      name: 'Test',
      students: [{ id: '1', name: 'Doe, Jane', grade: 88, originalIndex: 0 }],
    });
    expect(csv).toBe('Student Name,Grade\r\n"Doe, Jane",88\r\n');
  });

  test('buildXlsxBuffer applies batch colors and sanitizes special sheet names', async () => {
    const groups: GroupInput[] = [
      {
        id: 'g1',
        name: 'Group: [A/B]*?',
        students: [
          { id: '1', name: 'Student One', grade: 95, originalIndex: 0, batchColor: '#FFF2CC' },
        ],
      },
      { id: 'g2', name: 'Empty Group', students: [] },
    ];
    const bytes = await buildXlsxBuffer(groups, { includeColors: true });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes.buffer as ArrayBuffer);
    expect(wb.worksheets.length).toBe(2);
    const cellFill = wb.worksheets[0].getCell('A2').fill as { fgColor?: { argb?: string } };
    expect(cellFill.fgColor?.argb).toBe('FFFFF2CC');

    const zipBytes = await buildCsvZipBuffer(groups);
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
  });
});

describe('heic & error formatting', () => {
  test('convertHeicBufferToJpeg returns null cleanly on invalid/empty bytes', async () => {
    expect(await convertHeicBufferToJpeg(new Uint8Array([]))).toBeNull();
    expect(await convertHeicBufferToJpeg(new Uint8Array(32).fill(0))).toBeNull();
  });

  test('formatError never produces [object Object]', () => {
    expect(formatError(new Error('Boom'))).toBe('Boom');
    expect(formatError({ code: 2, message: 'HEIC profile unsupported' })).toBe(
      'HEIC profile unsupported (code: 2)',
    );
    expect(formatError({ message: 'Plain msg' })).toBe('Plain msg');
    expect(formatError({ reason: 'bad' })).toBe('{"reason":"bad"}');
    expect(formatError({})).toBe('An unexpected error occurred.');
  });
});
