import { useSyncExternalStore } from 'react';

// Which campus the home/study feeds are browsing. `id: null` = all universities.
export type Campus = { id: number | null; name: string };

let campus: Campus = { id: null, name: 'All universities' };
const listeners = new Set<() => void>();

export function getCampus(): Campus {
  return campus;
}

export function setCampus(id: number | null, name: string) {
  if (campus.id === id && campus.name === name) return;
  campus = { id, name };
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function useCampus(): Campus {
  return useSyncExternalStore(subscribe, getCampus, getCampus);
}
