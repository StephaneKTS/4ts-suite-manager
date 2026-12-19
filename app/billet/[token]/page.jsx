'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import QRCode from 'qrcode';
import { supabase } from '@/lib/supabase';
import BilletClientView from './BilletClientView';

export default function BilletPublicPage() {
  const params = useParams();
  const token = String(params?.token || '').trim().toUpperCase();

  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');
  const [donnees, setDonnees] = useState(null);
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    let actif = true;

    async function charger() {
      if (!token) {
        setErreur('CODE BILLET MANQUANT');
        setChargement(false);
        return;
      }

      setChargement(true);
      setErreur('');

      const { data, error } = await supabase.rpc('get_billet_public', { p_token: token });
      if (!actif) return;

      if (error || !data?.trouve) {
        setErreur(data?.message || error?.message || 'BILLET INTROUVABLE');
        setChargement(false);
        return;
      }

      setDonnees(data);

      try {
        const img = await QRCode.toDataURL(token, {
          width: 420,
          margin: 2,
          color: { dark: '#0d1b2a', light: '#ffffff' },
        });
        if (actif) setQrUrl(img);
      } catch {}

      setChargement(false);
    }

    charger();
    return () => {
      actif = false;
    };
  }, [token]);

  const invite = donnees?.invite || null;
  const evenement = donnees?.evenement || null;

  if (chargement) {
    return (
      <main className="min-h-screen bg-[#08162b] text-slate-100 flex items-center justify-center p-4">
        <div className="bg-[#0f2544] border border-slate-700 rounded-3xl px-6 py-5 text-xs font-black uppercase tracking-wider text-amber-300">
          Chargement du billet...
        </div>
      </main>
    );
  }

  if (erreur || !invite || !evenement) {
    return (
      <main className="min-h-screen bg-[#08162b] text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#0f2544] border border-rose-500/50 rounded-3xl p-6 text-center space-y-2">
          <div className="text-sm font-black uppercase text-rose-300">Billet indisponible</div>
          <p className="text-xs text-slate-300">{erreur || 'Ce lien est invalide ou expiré.'}</p>
        </div>
      </main>
    );
  }

  return <BilletClientView evenement={evenement} invite={invite} qrUrl={qrUrl} />;
}