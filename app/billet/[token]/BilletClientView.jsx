'use client';

import { useMemo, useState } from 'react';
import { genererPdfBillet } from '@/lib/billetPdf';

function formaterDateScan(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Africa/Douala',
    }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

function extraireCommentairePropre(description) {
  if (!description) return '';
  return String(description)
    .split('\n')
    .map((l) => l.trim())
    .filter(
      (l) =>
        l &&
        !l.toLowerCase().startsWith('dress code :') &&
        !l.toLowerCase().startsWith('politesse :') &&
        !l.toLowerCase().startsWith('accès :') &&
        !l.toLowerCase().startsWith('ambiance :') &&
        !l.toLowerCase().startsWith('cadeaux :') &&
        !l.toLowerCase().startsWith('ponctualité :') &&
        !l.toLowerCase().startsWith('couleurs :')
    )
    .join(' • ');
}

function telechargerFichierIcs(evenement, invite) {
  const titre = String(evenement?.titre || 'Événement').replace(/\r?\n/g, ' ');
  const lieu = String(evenement?.lieu || '').replace(/\r?\n/g, ' ');
  const token = String(invite?.token_qr || '').replace(/\r?\n/g, ' ');
  const maintenant = new Date();
  const stamp = maintenant.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  let dtStart = stamp;
  const m = String(evenement?.date_evenement || '').match(
    /(\d{2})\/(\d{2})\/(\d{4})\s*(?:à|T)?\s*(\d{2}):(\d{2})/
  );
  if (m) {
    const [, j, mo, a, h, mi] = m;
    dtStart = `${a}${mo}${j}T${h}${mi}00`;
  }

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//4TS Suite Manager//Billetterie//FR',
    'BEGIN:VEVENT',
    `UID:${token || stamp}@4ts-suite`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${dtStart}`,
    `SUMMARY:${titre}`,
    `LOCATION:${lieu}`,
    `DESCRIPTION:Billet nominatif ${invite?.prenom || ''} ${invite?.nom || ''} - Code QR: ${token}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Invitation-${token || 'evenement'}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function BilletClientView({ evenement, invite, qrUrl = '' }) {
  const [telechargementPdf, setTelechargementPdf] = useState(false);
  const [copieOk, setCopieOk] = useState(false);

  const lienMaps = useMemo(() => {
    if (evenement?.lien_maps) return evenement.lien_maps;
    if (!evenement?.lieu) return '';
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(evenement.lieu)}`;
  }, [evenement]);

  if (!evenement || !invite) return null;

  const estConsomme = invite.statut === 'CONSOMME';
  const nomComplet = [invite.prenom, invite.nom].filter(Boolean).join(' ').trim().toUpperCase();
  const commentaire = extraireCommentairePropre(evenement.description);

  const handleTelechargerPdf = async () => {
    setTelechargementPdf(true);
    try {
      const payloadEvt = {
        ...evenement,
        titre_et_code: `${invite.token_qr} — ${evenement.titre || 'ÉVÉNEMENT'}`,
      };
      const { doc, nomFichier } = await genererPdfBillet(payloadEvt, invite);
      doc.save(nomFichier);
    } finally {
      setTelechargementPdf(false);
    }
  };

  const handleCopierLien = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard?.writeText(window.location.href);
      setCopieOk(true);
      setTimeout(() => setCopieOk(false), 2000);
    } catch {}
  };

  return (
    <main className="min-h-screen bg-[#08162b] text-slate-100 py-6 px-3 flex justify-center items-start">
      <div className="w-full max-w-md bg-white text-[#0d1b2a] rounded-3xl overflow-hidden shadow-2xl border border-slate-200">
        {evenement.visuel_url && (
          <div className="w-full bg-slate-950">
            <img
              src={evenement.visuel_url}
              alt={evenement.titre}
              className="w-full max-h-72 object-cover"
            />
          </div>
        )}

        <div className="px-5 pt-4 pb-3 text-center border-b border-slate-200">
          <div className="text-[10px] font-black uppercase tracking-widest text-orange-600">
            Invitation officielle • 4TS Suite Manager
          </div>
          <h1 className="text-lg font-black uppercase tracking-tight mt-0.5">
            {evenement.titre}
          </h1>
          <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase bg-slate-100 border border-slate-300">
            <span
              className={`w-2 h-2 rounded-full ${
                estConsomme ? 'bg-rose-600' : 'bg-emerald-600'
              }`}
            />
            {estConsomme
              ? `Consommé${invite.scanne_le ? ` • ${formaterDateScan(invite.scanne_le)}` : ''}`
              : 'Valide • Usage unique'}
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-[#0d1b2a] text-white rounded-2xl p-4 space-y-1.5 relative overflow-hidden">
            <div className="h-1.5 bg-orange-600 -mx-4 -mt-4 mb-3" />
            <div className="text-[10px] font-bold uppercase text-orange-400">Invité(e)</div>
            <div className="text-base font-black uppercase">{nomComplet || 'INVITÉ'}</div>
            <div className="text-xs text-slate-300 space-y-0.5">
              {invite.categorie_billet && <div>Catégorie : {invite.categorie_billet}</div>}
              {invite.accompagnants_max > 0 && (
                <div>Accompagnants autorisés : +{invite.accompagnants_max}</div>
              )}
              {invite.info_complementaire && <div>Info : {invite.info_complementaire}</div>}
              <div>Date : {evenement.date_evenement || '-'}</div>
              <div>Lieu : {evenement.lieu || '-'}</div>
              {commentaire && <div className="text-slate-400 pt-1">{commentaire}</div>}
            </div>
          </div>

          {qrUrl && (
            <div className="flex flex-col items-center justify-center bg-slate-50 border border-slate-200 rounded-2xl p-4">
              <img
                src={qrUrl}
                alt={`QR ${invite.token_qr}`}
                className="w-48 h-48 object-contain"
              />
              <div className="mt-2 font-mono text-xs font-black tracking-wider text-slate-800">
                {invite.token_qr}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={handleTelechargerPdf}
              disabled={telechargementPdf}
              className="w-full py-2.5 rounded-xl bg-[#0d1b2a] hover:bg-slate-800 text-white font-black uppercase text-xs transition disabled:opacity-50"
            >
              {telechargementPdf ? 'Génération PDF...' : 'Télécharger le billet PDF (A5)'}
            </button>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => telechargerFichierIcs(evenement, invite)}
                className="py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase text-[10px] transition"
              >
                Agenda (.ics)
              </button>
              <button
                type="button"
                onClick={handleCopierLien}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 font-black uppercase text-[10px] transition"
              >
                {copieOk ? 'Copié ✓' : 'Copier lien'}
              </button>
              {lienMaps && (
                <a
                  href={lienMaps}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 font-black uppercase text-[10px] text-center transition"
                >
                  Itinéraire
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}