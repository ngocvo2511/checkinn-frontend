'use client';

import { useState } from 'react';
import { CalendarPlus, FileDown } from 'lucide-react';
import { ErrorNote, secondaryButton } from '@/components/travel/TravelShell';
import { exportFileName, toCalendar, toPdfDocument, type ExportPlan } from '@/lib/trips/export';

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers start reading the file only after the click has returned.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function pdf(plan: ExportPlan): Promise<Blob> {
  const [{ default: pdfMake }, { default: roboto }] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/fonts/Roboto')]);
  pdfMake.addFontContainer(roboto);
  return pdfMake.createPdf(toPdfDocument(plan)).getBlob();
}

/** The files are made in the browser from what the page shows, so an unsaved itinerary can be exported too. */
export default function ExportButtons({ build, disabled = false }: { build: () => ExportPlan; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(extension: string, make: (plan: ExportPlan) => Blob | Promise<Blob>) {
    setBusy(true);
    setError(null);
    try {
      const plan = build();
      download(await make(plan), exportFileName(plan.title, extension));
    } catch {
      setError('Chưa tạo được file. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondaryButton} disabled={disabled || busy} onClick={() => run('pdf', pdf)}><FileDown className="h-4 w-4" />Tải PDF</button>
        <button type="button" className={secondaryButton} disabled={disabled || busy} title="Mở bằng Google Calendar, Apple Calendar hoặc Outlook"
          onClick={() => run('ics', plan => new Blob([toCalendar(plan, new Date())], { type: 'text/calendar;charset=utf-8' }))}><CalendarPlus className="h-4 w-4" />Tải file lịch (.ics)</button>
      </div>
      <ErrorNote message={error} />
    </div>
  );
}
