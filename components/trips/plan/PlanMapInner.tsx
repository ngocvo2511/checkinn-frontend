'use client';

import { Fragment, useEffect, useMemo } from 'react';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Itinerary, ItineraryDay } from '@/types/itinerary';

const DAY_COLORS = ['#0057FF', '#B42318', '#1E7B3A', '#9A5B00', '#6B3FA0'];

const pin = (text: string, color: string) => L.divIcon({
  className: '',
  html: `<span style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:9999px;border:2px solid #fff;background:${color};color:#fff;font-size:12px;font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.4)">${text}</span>`,
  iconSize: [26, 26], iconAnchor: [13, 13],
});

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => { map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 15 }); }, [map, points]);
  return null;
}

export interface PlanMapProps { plan: Itinerary; date: string | null; baseName?: string }

export default function PlanMapInner({ plan, date, baseName }: PlanMapProps) {
  const base = useMemo<[number, number]>(() => [plan.base.latitude, plan.base.longitude], [plan.base]);
  const shown = useMemo(() => plan.days.map((day, index) => ({ day, color: DAY_COLORS[index % DAY_COLORS.length] }))
    .filter(entry => date === null || entry.day.date === date), [plan.days, date]);
  const path = (day: ItineraryDay): [number, number][] => [base, ...day.stops.map((s): [number, number] => [s.latitude, s.longitude]), base];
  const points = useMemo<[number, number][]>(() => [base, ...shown.flatMap(({ day }) => day.stops.map((s): [number, number] => [s.latitude, s.longitude]))], [base, shown]);
  return (
    <MapContainer center={base} zoom={13} scrollWheelZoom={false} style={{ width: '100%', height: '100%', zIndex: 0 }}>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Fit points={points} />
      <Marker position={base} icon={pin('★', '#1F2226')}><Popup>{baseName ?? plan.base.label ?? 'Điểm xuất phát'}</Popup></Marker>
      {shown.map(({ day, color }) => (
        <Fragment key={day.date}>
          {day.stops.length > 0 && <Polyline positions={path(day)} pathOptions={{ color, weight: 3, opacity: 0.6, dashArray: '6 6' }} />}
          {day.stops.map((stop, i) => (
            <Marker key={stop.placeId} position={[stop.latitude, stop.longitude]} icon={pin(String(i + 1), color)} title={stop.name}>
              <Popup>{stop.name}<br />{stop.start} – {stop.end}</Popup>
            </Marker>
          ))}
        </Fragment>
      ))}
    </MapContainer>
  );
}
