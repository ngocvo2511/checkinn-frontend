import type { Metadata } from 'next';
import Footer from '@/components/Footer';
import Header from '@/components/Header';
import HelpArticles from '@/components/HelpArticles';

export const metadata: Metadata = { title: 'Trung tâm trợ giúp | CheckInn' };

export default function HelpCenter() {
  return (
    <div className="min-h-screen bg-[#F9F9F9]">
      <Header />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="rounded-2xl bg-white p-5 sm:p-8">
          <h1 className="text-[28px] font-semibold leading-[34px] text-[#454C58]">Trung tâm trợ giúp</h1>
          <p className="mb-8 mt-2 text-lg leading-6 text-[#6A7282]">Hướng dẫn và quy định khi dùng CheckInn</p>
          <HelpArticles />
        </div>
      </main>
      <Footer />
    </div>
  );
}
