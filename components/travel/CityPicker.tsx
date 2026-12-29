'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { cityApi, type City } from '@/lib/api/cities';
import { matchCities } from '@/lib/travel/city-match';
import { inputClass } from './TravelShell';

let catalog: Promise<City[]> | null = null;

function loadCatalog(): Promise<City[]> {
  catalog ??= cityApi.getAllLocations().catch(error => { catalog = null; throw error; });
  return catalog;
}

export interface PickedCity {
  id: string;
  name: string;
}

/** Searches the shared location catalog so bus routes and tours use the same city ids as hotels. */
export default function CityPicker({ label, value, onChange, disabled = false }: {
  label: string;
  value: PickedCity | null;
  onChange: (city: PickedCity | null) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(value?.name ?? '');
  const [locations, setLocations] = useState<City[]>([]);
  const [open, setOpen] = useState(false);
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [shownValue, setShownValue] = useState(value);
  const [clearedByTyping, setClearedByTyping] = useState(false);
  if (shownValue !== value) {
    setShownValue(value);
    // A parent reset or selection replaces the text; a clear caused by typing keeps what the user typed.
    if (value || !clearedByTyping) setText(value?.name ?? '');
    setClearedByTyping(false);
  }

  const term = text.trim();
  const searching = open && term.length >= 2 && term !== value?.name;
  const visible = searching ? matchCities(locations, term) : [];

  // `term` is a dependency so that the next keystroke retries a failed load.
  useEffect(() => {
    if (searching) loadCatalog().then(setLocations).catch(() => {});
  }, [term, searching]);

  useEffect(() => () => clearTimeout(closing.current), []);

  function show() {
    clearTimeout(closing.current);
    setOpen(true);
  }

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-[#383E48]">{label}</label>
      <input id={id} value={text} disabled={disabled} autoComplete="off" placeholder="Nhập tên thành phố…"
        className={inputClass} role="combobox" aria-expanded={visible.length > 0} aria-controls={`${id}-list`}
        onFocus={show} onBlur={() => { closing.current = setTimeout(() => setOpen(false), 150); }}
        onChange={event => { show(); setText(event.target.value); if (value) { setClearedByTyping(true); onChange(null); } }} />
      {visible.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-[#DDDFE3] bg-white py-1 shadow-lg">
          {visible.map(city => (
            <li key={city.id} role="option" aria-selected={value?.id === city.id}>
              <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-[#F1F2F3]"
                onMouseDown={event => event.preventDefault()}
                onClick={() => { onChange({ id: city.id, name: city.name }); setText(city.name); setOpen(false); }}>
                {city.name}
                {city.parentName && city.parentName !== city.name && <span className="ml-1 text-xs text-[#656F81]">· {city.parentName}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
