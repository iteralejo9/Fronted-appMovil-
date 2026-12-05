import { loadAreas, type Area } from './areas.ts';

type Request = (path: string) => Promise<unknown>;
export type PreviewArea = Area & { assigned: boolean };
export type PreviewResult = { kind: 'ready'; areas: PreviewArea[] } | { kind: 'denied' } | { kind: 'stale' };

/** Read-only projection: selected states come from the member detail, never from local edits. */
export async function loadAssignmentPreview(request: Request, companyId: string, assignedAreaIds: readonly string[], isCurrent: () => boolean): Promise<PreviewResult> {
  const result = await loadAreas(request, companyId, isCurrent);
  if (result.kind !== 'ready') return result;
  const assigned = new Set(assignedAreaIds);
  return { kind: 'ready', areas: result.areas.map(area => ({ ...area, assigned: assigned.has(area.id) })) };
}
