export interface AuditColor {
  hex: string;
  name: string;
}

export const AUDIT_PALETTE: readonly AuditColor[] = [
  { hex: '#FFF2CC', name: 'Soft Yellow' },
  { hex: '#D9EAD3', name: 'Soft Green' },
  { hex: '#CFE2F3', name: 'Sky Blue' },
  { hex: '#FCE5CD', name: 'Warm Peach' },
  { hex: '#D9D2E9', name: 'Soft Lavender' },
  { hex: '#F4CCCC', name: 'Soft Rose' },
  { hex: '#D0E0E3', name: 'Cool Mint' },
  { hex: '#EAD1DC', name: 'Light Lilac' },
] as const;

export function getBatchColor(batchIndex: number): AuditColor {
  return AUDIT_PALETTE[batchIndex % AUDIT_PALETTE.length];
}
