import type { City } from '../api/cities.ts';
import { plain } from '../trips/stays.ts';

const LIMIT = 8;

/** Bus routes and tours accept city ids only, so a province name stands for its cities. */
export function matchCities(locations: readonly City[], term: string): City[] {
  const wanted = plain(term.trim());
  if (!wanted) return [];
  const byName: City[] = [];
  const byProvince: City[] = [];
  for (const location of locations) {
    if (location.type !== 'CITY') continue;
    if (plain(location.name).includes(wanted)) byName.push(location);
    else if (location.parentName && plain(location.parentName).includes(wanted)) byProvince.push(location);
  }
  return [...byName, ...byProvince].slice(0, LIMIT);
}
