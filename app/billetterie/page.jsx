'use client';

import { useEffect, useState } from 'react';
import BilletterieModule from '@/dashboard/components/BilletterieModule';

export default function BilletteriePage() {
  const [entrepriseId, setEntrepriseId] = useState(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const idSauve =
      localStorage.getItem('entrepriseId') ||
      localStorage.getItem('id_entreprise') ||
      '4TS-290136';
    setEntrepriseId(idSauve);
  }, []);

  return (
    <main className="min-h-screen bg-[#0d1b2a] py-6 px-3">
      <div className="max-w-3xl mx-auto mb-4 flex items-center justify-between gap-2">
        <a
          href="/dashboard"
          className="inline-flex items-center gap-1.5 bg-[#1b263b] hover:bg-slate-800 text-blue-200 border border-blue-900/60 px-3 py-2 rounded-xl text-xs font-bold"
        >
          ← Retour au Dashboard
        </a>
        <span className="text-[11px] font-bold text-slate-400 uppercase">
          4TS Suite Manager — Billetterie
        </span>
      </div>

      <BilletterieModule entrepriseId={entrepriseId} />
    </main>
  );
}