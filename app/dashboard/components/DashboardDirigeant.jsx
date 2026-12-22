'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';

const PERIODES = [
  { id: 'TODAY', label: "Aujourd'hui" },
  { id: 'YESTERDAY', label: 'Hier' },
  { id: '7D', label: '7 jours' },
  { id: '30D', label: '30 jours' },
  { id: 'MONTH', label: 'Ce mois' },
];

const formaterFCFA = (val) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} FCFA`;
};

const calculerBornesPeriode = (periodeId) => {
  const fin = new Date();
  const debut = new Date();

  if (periodeId === 'TODAY') {
    debut.setHours(0, 0, 0, 0);
  } else if (periodeId === 'YESTERDAY') {
    debut.setDate(debut.getDate() - 1);
    debut.setHours(0, 0, 0, 0);
    fin.setDate(fin.getDate() - 1);
    fin.setHours(23, 59, 59, 999);
  } else if (periodeId === '7D') {
    debut.setDate(debut.getDate() - 7);
  } else if (periodeId === 'MONTH') {
    debut.setDate(1);
    debut.setHours(0, 0, 0, 0);
  } else {
    debut.setDate(debut.getDate() - 30);
  }

  return { debut: debut.toISOString(), fin: fin.toISOString() };
};

export default function DashboardDirigeant({
  entrepriseId = '4TS-530797',
  modulesSouscrits = ['BOUTIQUE', 'LIVRAISON'],
  licenceExpiree = false,
  onOuvrirModules,
}) {
  const [periode, setPeriode] = useState('30D');
  const [moduleFiltre, setModuleFiltre] = useState('GLOBAL');
  const [data, setData] = useState(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');
  const [detailModale, setDetailModale] = useState(null);

  const cacheKey = `4ts_exec_dash_${entrepriseId}_${periode}_${moduleFiltre}`;

  const chargerDashboard = async () => {
    setChargement(true);
    setErreur('');

    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) setData(JSON.parse(cached));
      } catch {}
    }

    const { debut, fin } = calculerBornesPeriode(periode);

    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('get_dashboard_dirigeant', {
        p_entreprise_id: entrepriseId,
        p_date_debut: debut,
        p_date_fin: fin,
        p_module: moduleFiltre,
      });

      if (rpcError) throw rpcError;

      const payload = Array.isArray(rpcData)
        ? rpcData[0]?.get_dashboard_dirigeant || rpcData[0]
        : rpcData?.get_dashboard_dirigeant || rpcData;

      setData(payload || null);
      if (typeof window !== 'undefined' && payload) {
        try {
          localStorage.setItem(cacheKey, JSON.stringify(payload));
        } catch {}
      }
    } catch (err) {
      setErreur(err.message || 'Impossible de charger le tableau de bord.');
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => {
    if (entrepriseId) chargerDashboard();
  }, [entrepriseId, periode, moduleFiltre]);

  const kpis = data?.kpis || {};
  const boutique = data?.boutique || {};
  const livraison = data?.livraison || {};
  const alertes = data?.alertes || {};
  const compPct = Number(data?.periode?.comparaison_pct || 0);

  const cartesKpi = useMemo(
    () => [
      {
        id: 'ca',
        titre: "Chiffre d'affaires",
        valeur: formaterFCFA(kpis.ca_global),
        badge: `${compPct >= 0 ? '+' : ''}${compPct}%`,
        positif: compPct >= 0,
        detail: `Boutique : ${formaterFCFA(boutique.ventes)} · Livraison : ${formaterFCFA(livraison.ca_livraison)}`,
      },
      {
        id: 'marge',
        titre: 'Marge brute',
        valeur: formaterFCFA(kpis.marge_brute),
        badge: `${kpis.marge_pct ?? 0}%`,
        positif: true,
        detail: 'Calculée sur CA global moins achats et coûts livreurs.',
      },
      {
        id: 'benefice',
        titre: 'Bénéfice estimé',
        valeur: formaterFCFA(kpis.benefice_estime),
        badge: kpis.resultat_comptable == null ? 'Estimation' : 'Compta',
        positif: Number(kpis.benefice_estime || 0) >= 0,
        detail:
          kpis.resultat_comptable == null
            ? 'Résultat comptable non saisi sur la période.'
            : `Résultat comptable : ${formaterFCFA(kpis.resultat_comptable)}`,
      },
      {
        id: 'treso',
        titre: 'Trésorerie encaissée',
        valeur: formaterFCFA(kpis.tresorerie_encaissee),
        badge: 'Caisse',
        positif: true,
        detail: `Créances clients : ${formaterFCFA(kpis.creances_clients)}`,
      },
      {
        id: 'depenses',
        titre: 'Dépenses & Achats',
        valeur: formaterFCFA(kpis.depenses_achats),
        badge: 'Sorties',
        positif: false,
        detail: `Achats boutique : ${formaterFCFA(boutique.achats)} · Livreurs : ${formaterFCFA(livraison.cout_livreurs)}`,
      },
      {
        id: 'compta',
        titre: 'Résultat comptable',
        valeur: kpis.resultat_comptable == null ? 'Non saisi' : formaterFCFA(kpis.resultat_comptable),
        badge: `${kpis.nb_comptes_compta ?? 0} comptes`,
        positif: (kpis.resultat_comptable ?? 0) >= 0,
        detail: kpis.date_maj_compta
          ? `MAJ : ${new Date(kpis.date_maj_compta).toLocaleDateString('fr-FR')}`
          : 'En attente de saisie comptable.',
      },
    ],
    [kpis, boutique, livraison, compPct]
  );

  const exporterResumeWhatsApp = () => {
    const texte = [
      `*BILAN DIRIGEANT — ${entrepriseId}*`,
      `Période : ${periode} | Vue : ${moduleFiltre}`,
      `CA : ${formaterFCFA(kpis.ca_global)}`,
      `Marge brute : ${formaterFCFA(kpis.marge_brute)} (${kpis.marge_pct ?? 0}%)`,
      `Bénéfice estimé : ${formaterFCFA(kpis.benefice_estime)}`,
      `Trésorerie : ${formaterFCFA(kpis.tresorerie_encaissee)}`,
      `Dépenses : ${formaterFCFA(kpis.depenses_achats)}`,
      `Alertes : ${alertes.ruptures_stock ?? 0} ruptures stock, ${alertes.tickets_annules ?? 0} annulations`,
    ].join('\n');

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(texte);
      setDetailModale({
        titre: 'Résumé copié',
        texte: 'Le bilan prêt pour WhatsApp a été copié dans le presse-papiers.',
      });
    }
  };

  return (
    <div className="space-y-4 text-slate-900">
      {licenceExpiree && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
          Licence expirée : consultation active en lecture seule, exports désactivés.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div>
          <h2 className="text-base font-black uppercase tracking-tight">
            Tableau de bord Directeur
          </h2>
          <p className="text-xs text-slate-500">
            Vue consolidée — {entrepriseId}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-slate-100 p-1">
            {PERIODES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriode(p.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  periode === p.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <select
            value={moduleFiltre}
            onChange={(e) => setModuleFiltre(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold"
          >
            <option value="GLOBAL">Vue Globale</option>
            {modulesSouscrits.includes('BOUTIQUE') && <option value="BOUTIQUE">Boutique</option>}
            {modulesSouscrits.includes('LIVRAISON') && <option value="LIVRAISON">Livraison</option>}
          </select>

          <button
            type="button"
            onClick={chargerDashboard}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            {chargement ? 'Synchro...' : 'Actualiser'}
          </button>

          <button
            type="button"
            disabled={licenceExpiree}
            onClick={exporterResumeWhatsApp}
            className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
          >
            Copier bilan
          </button>

          {onOuvrirModules && (
            <button
              type="button"
              onClick={onOuvrirModules}
              className="rounded-xl bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700 cursor-pointer"
            >
              15+ Modules
            </button>
          )}
        </div>
      </div>

      {erreur && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800">
          {erreur}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cartesKpi.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setDetailModale({ titre: c.titre, texte: `${c.valeur} — ${c.detail}` })}
            className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-orange-300 transition cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-slate-500">{c.titre}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                  c.positif ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {c.badge}
              </span>
            </div>
            <div className="mt-2 text-xl font-black text-slate-900">{c.valeur}</div>
            <div className="mt-1 text-[11px] text-slate-500">{c.detail}</div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
          <h3 className="text-sm font-black uppercase">Boutique</h3>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-slate-500">Commandes</div>
              <div className="text-base font-black">{boutique.commandes_total ?? 0}</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-slate-500">Ventes</div>
              <div className="text-base font-black">{formaterFCFA(boutique.ventes)}</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-slate-500">Achats</div>
              <div className="text-base font-black">{formaterFCFA(boutique.achats)}</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-slate-500">Marge</div>
              <div className="text-base font-black">{formaterFCFA(boutique.marge)}</div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
          <h3 className="text-sm font-black uppercase">Livraison</h3>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-slate-500">Courses</div>
              <div className="text-base font-black">{livraison.courses_total ?? 0}</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-slate-500">Taux réussite</div>
              <div className="text-base font-black">{livraison.taux_reussite_pct ?? 0}%</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-slate-500">Frais livraison</div>
              <div className="text-base font-black">{formaterFCFA(livraison.frais_livraison)}</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-slate-500">Bénéfice net</div>
              <div className="text-base font-black">{formaterFCFA(livraison.benefice_net)}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap gap-4 font-bold">
          <span>Ruptures stock : {alertes.ruptures_stock ?? 0}</span>
          <span>Tickets annulés : {alertes.tickets_annules ?? 0}</span>
          <span>Livraisons bloquées : {alertes.livraisons_bloquees ?? 0}</span>
        </div>
        <span className="text-slate-500">
          Paiements :{' '}
          {(data?.series?.repartition_paiements || [])
            .map((r) => `${r.mode} (${formaterFCFA(r.montant)})`)
            .join(', ') || 'Aucun'}
        </span>
      </div>

      {detailModale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3">
            <h4 className="text-sm font-black uppercase">{detailModale.titre}</h4>
            <p className="text-xs text-slate-600">{detailModale.texte}</p>
            <button
              type="button"
              onClick={() => setDetailModale(null)}
              className="w-full rounded-xl bg-slate-900 py-2 text-xs font-bold text-white cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}