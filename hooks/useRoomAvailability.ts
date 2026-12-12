'use client';

import { useEffect, useMemo, useState } from 'react';
import { availabilityApi } from '@/lib/api/availability';

export type RoomAvailability = { status: 'loading' } | { status: 'error' } | { status: 'ready'; freeRooms: number };

const DEBOUNCE_MS = 300;

/**
 * Free-room count per room type for the chosen dates, loaded after a short pause and cached per room+dates.
 * It is an observation at check time and reserves nothing; the booking call re-checks.
 */
export function useRoomAvailability(roomTypeIds: string[], checkIn: string, checkOut: string, enabled: boolean) {
  const [observed, setObserved] = useState<Record<string, RoomAvailability>>({});
  const idsKey = roomTypeIds.join(',');
  const keyOf = (id: string) => `${id}|${checkIn}|${checkOut}`;

  useEffect(() => {
    if (!enabled || !idsKey) return;
    let active = true;
    const timer = setTimeout(() => {
      for (const id of idsKey.split(',')) {
        const key = `${id}|${checkIn}|${checkOut}`;
        if (observed[key]?.status === 'ready') continue;
        availabilityApi.checkAvailability(id, checkIn, checkOut, 1).then(
          (response) => { if (active) setObserved((prev) => ({ ...prev, [key]: { status: 'ready', freeRooms: response.availableRooms } })); },
          () => { if (active) setObserved((prev) => ({ ...prev, [key]: { status: 'error' } })); },
        );
      }
    }, DEBOUNCE_MS);
    return () => { active = false; clearTimeout(timer); };
    // `observed` is read only to skip cached ids; re-running on every result would refetch the failures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, checkIn, checkOut, enabled]);

  return useMemo(() => {
    const result: Record<string, RoomAvailability> = {};
    if (!enabled) return result;
    for (const id of idsKey ? idsKey.split(',') : []) result[id] = observed[keyOf(id)] ?? { status: 'loading' };
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, checkIn, checkOut, enabled, observed]);
}
