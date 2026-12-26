"use client";

import { useState, type FormEvent } from "react";
import { MAX_TEXT_QUERY, MIN_TEXT_QUERY, normalizeTextQuery } from "@/lib/search/text-query";

export function TextSearchBox({ value, onSearch }: { value: string; onSearch: (text: string) => void }) {
  const [text, setText] = useState(value);
  const [tooShort, setTooShort] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const query = normalizeTextQuery(text);
    const invalid = query.length > 0 && query.length < MIN_TEXT_QUERY;
    setTooShort(invalid);
    if (!invalid && query !== value) onSearch(query);
  };

  return (
    <form role="search" aria-label="Tìm theo mô tả" onSubmit={submit} className="mb-8">
      <label htmlFor="text-search" className="mb-2 block text-sm font-semibold text-[#2B3037]">Mô tả chỗ nghỉ bạn muốn</label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input id="text-search" type="search" value={text} maxLength={MAX_TEXT_QUERY} onChange={event => setText(event.target.value)}
          aria-describedby="text-search-hint" aria-invalid={tooShort}
          placeholder="Ví dụ: yên tĩnh gần biển, có ban công ngắm hoàng hôn"
          className="w-full flex-1 rounded-lg border border-[#E4E6EB] bg-white px-4 py-3 text-[#2B3037] focus:border-[#0057FF] focus:outline-none" />
        <button type="submit" className="rounded-lg bg-[#0057FF] px-6 py-3 font-semibold text-white hover:bg-[#0046CC]">Tìm theo mô tả</button>
      </div>
      <p id="text-search-hint" className={`mt-2 text-sm ${tooShort ? "text-red-600" : "text-[#8B94A4]"}`}>
        {tooShort ? `Hãy nhập ít nhất ${MIN_TEXT_QUERY} ký tự.` : "Không bắt buộc chọn điểm đến. Các bộ lọc vẫn được áp dụng."}
      </p>
    </form>
  );
}
