export function isMachineDamagedOrRepaired(machine?: { status: string; notes?: string | null } | null): boolean {
  if (!machine) return false;
  if (machine.status === 'MAINTENANCE') return true; // RUSAK
  if (machine.status === 'AVAILABLE' && machine.notes && machine.notes.startsWith('[REPAIRED]')) {
    return true; // REPAIRED
  }
  return false;
}

export type BedCategory = 'QUOTA' | 'MANDIRI' | 'BACKUP';

export function getBedCategory(bedCode: string, floor: number): BedCategory {
  const code = bedCode.trim().toUpperCase();
  if (floor === 2 && /^TU\d+/.test(code)) {
    return 'MANDIRI';
  }
  if (floor === 3 && /^(AB|BB|TB|A\s+B|B\s+B|T\s+B)\d+/.test(code)) {
    return 'BACKUP';
  }
  return 'QUOTA';
}
