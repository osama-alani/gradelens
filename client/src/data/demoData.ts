import { AUDIT_PALETTE } from '../constants/colors';
import type { ProjectState } from '../types';

/**
 * Fictional sample dataset showcasing all stages of the GradeLens workflow:
 * - Multi-group printed roster order
 * - Pre-existing margin grades
 * - 2 committed audit batches with distinct pastel colors
 * - 1 newly added unlisted student
 * - 3 remaining ungraded students
 */
export function createDemoProject(): ProjectState {
  const b1Id = 'demo-batch-1';
  const b2Id = 'demo-batch-2';
  const b1Color = AUDIT_PALETTE[0].hex;
  const b2Color = AUDIT_PALETTE[1].hex;

  return {
    title: 'MED 302 — Midterm Grades (Demo)',
    batches: [
      {
        id: b1Id,
        label: 'Batch 1',
        color: b1Color,
        colorName: AUDIT_PALETTE[0].name,
        createdAt: new Date(Date.now() - 3600_000).toISOString(),
        count: 6,
      },
      {
        id: b2Id,
        label: 'Batch 2',
        color: b2Color,
        colorName: AUDIT_PALETTE[1].name,
        createdAt: new Date(Date.now() - 1800_000).toISOString(),
        count: 6,
      },
    ],
    groups: [
      {
        id: 'group-a',
        name: 'Group A',
        students: [
          { id: 'a-1', name: 'Adam Karim Mansoor', grade: 73, originalIndex: 0, batchId: null, batchColor: null, batchOrder: null, isAdded: false },
          { id: 'a-2', name: 'Amina Tariq Salih', grade: null, originalIndex: 1, batchId: null, batchColor: null, batchOrder: null, isAdded: false },
          { id: 'a-3', name: 'Dalia Omed Rasool', grade: 81, originalIndex: 2, batchId: b1Id, batchColor: b1Color, batchOrder: 0, isAdded: false },
          { id: 'a-4', name: 'Faris Nabil Aziz', grade: 68, originalIndex: 3, batchId: null, batchColor: null, batchOrder: null, isAdded: false },
          { id: 'a-5', name: 'Hana Jalal Qadir', grade: 74, originalIndex: 4, batchId: b1Id, batchColor: b1Color, batchOrder: 1, isAdded: false },
          { id: 'a-6', name: 'Kareem Zaid Hassan', grade: 59, originalIndex: 5, batchId: b2Id, batchColor: b2Color, batchOrder: 0, isAdded: false },
          { id: 'a-7', name: 'Lina Bakir Hamad', grade: 91, originalIndex: 6, batchId: b2Id, batchColor: b2Color, batchOrder: 1, isAdded: false },
          { id: 'a-8', name: 'Nadia Shakir Omar', grade: null, originalIndex: 7, batchId: null, batchColor: null, batchOrder: null, isAdded: false },
          { id: 'a-9', name: 'Yunus Ibrahim Ali', grade: 65, originalIndex: 8, batchId: b1Id, batchColor: b1Color, batchOrder: 2, isAdded: false },
          { id: 'a-10', name: 'Zoya Rashed Kamal', grade: 77, originalIndex: 9, batchId: b2Id, batchColor: b2Color, batchOrder: 2, isAdded: true },
        ],
      },
      {
        id: 'group-b',
        name: 'Group B',
        students: [
          { id: 'b-1', name: 'Aryan Dler Mustafa', grade: 88, originalIndex: 0, batchId: null, batchColor: null, batchOrder: null, isAdded: false },
          { id: 'b-2', name: 'Dana Azad Mahmood', grade: 54, originalIndex: 1, batchId: b1Id, batchColor: b1Color, batchOrder: 0, isAdded: false },
          { id: 'b-3', name: 'Huda Jamal Othman', grade: 62, originalIndex: 2, batchId: null, batchColor: null, batchOrder: null, isAdded: false },
          { id: 'b-4', name: 'Mariam Sherzad Amin', grade: 79, originalIndex: 3, batchId: b2Id, batchColor: b2Color, batchOrder: 0, isAdded: false },
          { id: 'b-5', name: 'Rami Aso Abubaker', grade: 46, originalIndex: 4, batchId: b2Id, batchColor: b2Color, batchOrder: 1, isAdded: false },
          { id: 'b-6', name: 'Sana Soran Khidir', grade: null, originalIndex: 5, batchId: null, batchColor: null, batchOrder: null, isAdded: false },
          { id: 'b-7', name: 'Zaid Luay Hussain', grade: 70, originalIndex: 6, batchId: b1Id, batchColor: b1Color, batchOrder: 1, isAdded: false },
        ],
      },
      {
        id: 'group-c',
        name: 'Group C',
        students: [
          { id: 'c-1', name: 'Barez Hussen Tahir', grade: 66, originalIndex: 0, batchId: null, batchColor: null, batchOrder: null, isAdded: false },
          { id: 'c-2', name: 'Layla Sardar Qasim', grade: 85, originalIndex: 1, batchId: b1Id, batchColor: b1Color, batchOrder: 0, isAdded: false },
          { id: 'c-3', name: 'Omer Farhad Ismail', grade: 52, originalIndex: 2, batchId: b2Id, batchColor: b2Color, batchOrder: 0, isAdded: false },
          { id: 'c-4', name: 'Reem Sabah Khalil', grade: 93, originalIndex: 3, batchId: null, batchColor: null, batchOrder: null, isAdded: false },
        ],
      },
    ],
  };
}
