"use client";
import { useCallback, useEffect, useState } from 'react';
import { hotelApi, type LegalChange, type LegalValues, type LegalDocumentLinks } from '@/lib/api/hotels';

const VALUE_ROWS: [keyof LegalValues, string][] = [
  ['businessLicenseNumber', 'Số đăng ký kinh doanh'], ['taxId', 'Mã số thuế'],
  ['operationLicenseNumber', 'Số giấy phép hoạt động'], ['ownerIdentityNumber', 'Số giấy tờ chủ sở hữu'],
];
const DOC_ROWS: [keyof LegalDocumentLinks, string][] = [
  ['businessLicenseUrl', 'Giấy phép kinh doanh'], ['operationLicenseUrl', 'Giấy phép hoạt động'],
  ['ownerIdentityFrontUrl', 'Giấy tờ chủ sở hữu (mặt trước)'], ['ownerIdentityBackUrl', 'Giấy tờ chủ sở hữu (mặt sau)'],
];

function DocLinks({ links, label }: { links: LegalDocumentLinks | null; label: string }) {
  const present = DOC_ROWS.filter(([key]) => links?.[key]);
  if (present.length === 0) return <p className="text-sm text-gray-500">{label}: không có tài liệu</p>;
  return <ul className="text-sm space-y-1" aria-label={label}>
    {present.map(([key, name]) => <li key={key}>
      <a className="underline text-blue-700" href={links![key]!} target="_blank" rel="noopener noreferrer">{name}</a>
    </li>)}
  </ul>;
}

export function LegalChangeReviews({ onReviewed }: { onReviewed?: () => Promise<void> | void }) {
  const [rows, setRows] = useState<LegalChange[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setRows(await hotelApi.getPendingLegalChanges()); }
    catch { setRows([]); setError('Không tải được yêu cầu thay đổi giấy tờ.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function review(change: LegalChange, approve: boolean) {
    setBusy(change.id); setError('');
    try {
      if (approve) await hotelApi.approveLegalChange(change.id);
      else await hotelApi.rejectLegalChange(change.id, (reasons[change.id] || '').trim());
      await load();
      await onReviewed?.();
    } catch {
      setError('Không thể xử lý yêu cầu: yêu cầu có thể đã thay đổi hoặc bạn không có quyền. Hãy tải lại trước khi xét duyệt.');
    } finally { setBusy(''); }
  }

  return <section className="rounded-xl border bg-white p-5 space-y-4" aria-label="Duyệt thay đổi giấy tờ">
    <h2 className="text-xl font-semibold">Thay đổi giấy tờ</h2>
    <button className="underline" type="button" onClick={() => void load()} disabled={!!busy}>Tải lại yêu cầu giấy tờ</button>
    {loading ? <p>Đang tải yêu cầu…</p> : !error && rows.length === 0 ? <p>Không có yêu cầu thay đổi giấy tờ chờ duyệt.</p> : null}
    {error && <p role="alert">{error}</p>}
    {!loading && rows.map(c => <article key={c.id} className="border rounded p-4 space-y-3">
      <p className="font-semibold">{c.hotelName || c.hotelId}</p>
      <p className="text-sm text-gray-600">Gửi lúc: {new Date(c.createdAt).toLocaleString('vi-VN')}</p>
      <table className="w-full text-sm">
        <thead><tr className="text-left"><th>Thông tin</th><th>Hiện tại</th><th>Đề xuất</th></tr></thead>
        <tbody>{VALUE_ROWS.map(([key, name]) => <tr key={key}>
          <td>{name}</td><td>{c.current[key] || '—'}</td>
          <td className={c.proposed[key] !== c.current[key] ? 'font-semibold' : ''}>{c.proposed[key] || '—'}</td>
        </tr>)}</tbody>
      </table>
      <div className="grid gap-3 md:grid-cols-2">
        <div><p className="text-sm font-medium">Tài liệu hiện tại</p><DocLinks links={c.currentDocuments} label="Tài liệu hiện tại" /></div>
        <div><p className="text-sm font-medium">Tài liệu đề xuất</p><DocLinks links={c.proposedDocuments} label="Tài liệu đề xuất" /></div>
      </div>
      <label className="block">Lý do từ chối
        <input aria-label={`Lý do từ chối giấy tờ ${c.id}`} maxLength={1000} className="border rounded p-2 ml-2" value={reasons[c.id] || ''}
          onChange={e => setReasons({ ...reasons, [c.id]: e.target.value })} />
      </label>
      <button className="rounded bg-blue-700 text-white px-4 py-2 mr-2" type="button" disabled={!!busy} onClick={() => void review(c, true)}>Chấp thuận giấy tờ</button>
      <button className="rounded border px-4 py-2" type="button" disabled={!!busy || !reasons[c.id]?.trim()} onClick={() => void review(c, false)}>Từ chối giấy tờ</button>
    </article>)}
  </section>;
}
