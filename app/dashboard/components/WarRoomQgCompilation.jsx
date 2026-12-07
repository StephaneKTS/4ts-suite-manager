'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

export default function WarRoomQgCompilation({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const [typeScrutinActif, setTypeScrutinActif] = useState('LEGISLATIVES');

  const [bureaux, setBureaux] = useState([]);
  const [pvResultats, setPvResultats] = useState([]);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState(null);

  const [filtreCommuneQg, setFiltreCommuneQg] = useState('');
  const [filtreStatutQg, setFiltreStatutQg] = useState('');
  const [pvEnAudit, setPvEnAudit] = useState(null);
  const [motifContestationInput, setMotifContestationInput] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');
      if (entParam) setEntrepriseId(entParam);
      else if (!entrepriseId && propEntrepriseId) setEntrepriseId(propEntrepriseId);
    }
  }, [propEntrepriseId]);

  const chargerDonneesQg = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const bvLocaux = localSync.recupererDonneesLocales(`electorat_bv_${currentEntId}`);
    const pvLocaux = localSync.recupererDonneesLocales(`electorat_pv_${currentEntId}`);
    if (bvLocaux) setBureaux(bvLocaux);
    if (pvLocaux) setPvResultats(pvLocaux);

    try {
      const [resBv, resPv] = await Promise.all([
        supabase.from('electorat_bureaux_vote').select('*').eq('id_entreprise', currentEntId),
        supabase.from('electorat_pv_resultats').select('*').eq('id_entreprise', currentEntId).order('created_at', { ascending: false })
      ]);
      if (resBv.data) {
        setBureaux(resBv.data);
        localSync.sauvegarderDonneesLocales(`electorat_bv_${currentEntId}`, resBv.data);
      }
      if (resPv.data) {
        setPvResultats(resPv.data);
        localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, resPv.data);
      }
    } catch (err) {
      console.error('Erreur chargement QG :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId) chargerDonneesQg();
  }, [entrepriseId]);

  const changerStatutPvQg = async (pvObj, nouveauStatut) => {
    if (sauvegardeEnCours) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      const majPayload = {
        statut_validation: nouveauStatut,
        motif_contestation: nouveauStatut === 'CONTESTE' ? motifContestationInput.trim() : null,
        date_validation_qg: new Date().toISOString()
      };
      const { error } = await supabase.from('electorat_pv_resultats').update(majPayload).eq('id', pvObj.id);
      if (error) {
        localSync.ajouterFileAttente('UPDATE', 'electorat_pv_resultats', { id: pvObj.id, ...majPayload });
      }
      const listeMaj = pvResultats.map((item) => (item.id === pvObj.id ? { ...item, ...majPayload } : item));
      setPvResultats(listeMaj);
      localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, listeMaj);

      setPvEnAudit(null);
      setMotifContestationInput('');
      setNotificationMsg(nouveauStatut === 'VALIDE' ? '✅ PV validé.' : '🚨 PV contesté.');
    } catch (err) {
      setNotificationMsg('Erreur QG : ' + err.message);
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const pvScrutinFiltres = pvResultats.filter((pv) => {
    if (pv.type_scrutin !== typeScrutinActif) return false;
    const bv = bureaux.find((b) => String(b.id) === String(pv.id_bureau));
    if (filtreCommuneQg && bv && bv.commune !== filtreCommuneQg) return false;
    if (filtreStatutQg && pv.statut_validation !== filtreStatutQg) return false;
    return true;
  });

  const compilationPartis = {};
  let totalInscritsCompiles = 0, totalVotantsCompiles = 0, totalNulsCompiles = 0, totalExprimesCompiles = 0;

  pvScrutinFiltres.forEach((pv) => {
    totalInscritsCompiles += Number(pv.inscrits_pv || 0);
    totalVotantsCompiles += Number(pv.votants_pv || 0);
    totalNulsCompiles += Number(pv.bulletins_nuls || 0);
    totalExprimesCompiles += Number(pv.suffrages_exprimes || 0);

    const details = Array.isArray(pv.detail_voix) ? pv.detail_voix : [];
    details.forEach((d) => {
      const cle = d.sigle || d.nom_parti;
      if (!compilationPartis[cle]) {
        compilationPartis[cle] = {
          sigle: d.sigle,
          nom_parti: d.nom_parti,
          couleur: d.couleur || '#334155',
          est_parti_client: Boolean(d.est_parti_client),
          voix: 0
        };
      }
      compilationPartis[cle].voix += Number(d.voix || 0);
    });
  });

  const classementPartis = Object.values(compilationPartis).sort((a, b) => b.voix - a.voix);
  const tauxParticipation = totalInscritsCompiles > 0 ? ((totalVotantsCompiles / totalInscritsCompiles) * 100).toFixed(2) : '0.00';
  const communesUniques = Array.from(new Set(bureaux.map((b) => b.commune).filter(Boolean))).sort();

  return (
    <div className="space-y-3 text-[11px] font-sans text-slate-100">
      <div className="bg-slate-900 px-3.5 py-3 rounded-xl border border-amber-500/50 shadow-md flex flex-wrap justify-between items-center gap-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">🏛️</span>
          <div>
            <h3 className="font-black uppercase text-xs text-amber-400">WAR ROOM QG &amp; COMPILATION</h3>
            <p className="text-[9.5px] text-slate-300">Suivi temps réel, statistiques et validation des PV</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={chargerDonneesQg} className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-600 px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase">
            🔄 Actualiser
          </button>
          <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-700">
            <button type="button" onClick={() => setTypeScrutinActif('LEGISLATIVES')} className={`px-3 py-1 rounded text-[10px] font-black uppercase ${typeScrutinActif === 'LEGISLATIVES' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>Législatives</button>
            <button type="button" onClick={() => setTypeScrutinActif('MUNICIPALES')} className={`px-3 py-1 rounded text-[10px] font-black uppercase ${typeScrutinActif === 'MUNICIPALES' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>Municipales</button>
          </div>
        </div>
      </div>

      <div className="bg-slate-900 p-3 rounded-xl border border-slate-700 grid grid-cols-2 gap-2.5">
        <div>
          <label className="block font-black mb-1 text-[9px] text-slate-300 uppercase">Filtrer par Commune</label>
          <select value={filtreCommuneQg} onChange={(e) => setFiltreCommuneQg(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded p-2 font-bold text-white text-[10.5px]">
            <option value="">TOUTES LES COMMUNES</option>
            {communesUniques.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="block font-black mb-1 text-[9px] text-slate-300 uppercase">Filtrer par Statut</label>
          <select value={filtreStatutQg} onChange={(e) => setFiltreStatutQg(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded p-2 font-bold text-white text-[10.5px]">
            <option value="">TOUS LES PV</option>
            <option value="EN_ATTENTE">⏳ EN ATTENTE</option>
            <option value="VALIDE">✅ VALIDÉS</option>
            <option value="CONTESTE">🚨 CONTESTÉS</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-700"><span className="block text-[8.5px] font-black text-slate-400 uppercase">PV Reçus</span><span className="font-mono font-black text-white text-xs">{pvScrutinFiltres.length} / {bureaux.length}</span></div>
        <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-700"><span className="block text-[8.5px] font-black text-slate-400 uppercase">Participation</span><span className="font-mono font-black text-blue-400 text-xs">{tauxParticipation}%</span></div>
        <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-700"><span className="block text-[8.5px] font-black text-slate-400 uppercase">Exprimés</span><span className="font-mono font-black text-emerald-400 text-xs">{totalExprimesCompiles.toLocaleString('fr-FR')}</span></div>
        <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-700"><span className="block text-[8.5px] font-black text-slate-400 uppercase">Nuls</span><span className="font-mono font-black text-rose-400 text-xs">{totalNulsCompiles.toLocaleString('fr-FR')}</span></div>
      </div>

      <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-700 space-y-2.5">
        <div className="border-b border-slate-800 pb-2"><span className="font-black text-amber-400 uppercase text-xs">📊 COMPILATION CENTRALE ({typeScrutinActif})</span></div>
        {classementPartis.length === 0 ? (
          <p className="text-center text-slate-400 italic py-3 text-[10.5px]">Aucun suffrage compilé.</p>
        ) : (
          <div className="space-y-2">
            {classementPartis.map((p, idx) => {
              const pct = totalExprimesCompiles > 0 ? ((p.voix / totalExprimesCompiles) * 100).toFixed(2) : '0.00';
              return (
                <div key={idx} className={`p-2.5 rounded-lg border ${p.est_parti_client ? 'bg-amber-950/40 border-amber-500' : 'bg-slate-950 border-slate-800'}`}>
                  <div className="flex justify-between items-center text-[11px] font-black mb-1">
                    <span className="uppercase flex items-center gap-2 text-white">
                      <span className="w-3 h-3 rounded-full inline-block border border-white/30" style={{ backgroundColor: p.couleur }} />
                      {p.sigle} {p.est_parti_client && <span className="bg-amber-500 text-slate-950 text-[8.5px] px-1.5 py-0.5 rounded">NOUS</span>}
                    </span>
                    <span className="font-mono text-emerald-400">{p.voix.toLocaleString('fr-FR')} voix ({pct}%)</span>
                  </div>
                  <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-300" style={{ width: `${Math.min(100, parseFloat(pct))}%`, backgroundColor: p.est_parti_client ? '#f59e0b' : '#38bdf8' }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-slate-900 rounded-xl border border-slate-700 overflow-hidden">
        <div className="bg-slate-950 px-3 py-2.5 border-b border-slate-800"><span className="font-black text-white uppercase text-xs">📋 REMONTÉES PAR BUREAU DE VOTE</span></div>
        {pvScrutinFiltres.length === 0 ? (
          <div className="p-6 text-center text-slate-400 font-bold italic text-[10.5px]">Aucun PV remonté.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950 text-slate-300 uppercase text-[9.5px] font-black border-b border-slate-800">
                  <th className="p-2.5">Bureau / Commune</th>
                  <th className="p-2.5 text-center">Votants</th>
                  <th className="p-2.5 text-center">Statut</th>
                  <th className="p-2.5 text-right">Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-[10.5px]">
                {pvScrutinFiltres.map((pv) => {
                  const bv = bureaux.find((b) => String(b.id) === String(pv.id_bureau));
                  let badgeStatut = 'bg-amber-950 text-amber-300 border-amber-600';
                  if (pv.statut_validation === 'VALIDE') badgeStatut = 'bg-emerald-950 text-emerald-300 border-emerald-600';
                  if (pv.statut_validation === 'CONTESTE') badgeStatut = 'bg-rose-950 text-rose-300 border-rose-600';

                  return (
                    <tr key={pv.id} className="hover:bg-slate-800/50 transition">
                      <td className="p-2.5">
                        <span className="font-black text-white block uppercase">{bv ? bv.nom_bureau : 'Inconnu'}</span>
                        <span className="text-[9.5px] text-slate-300 block">{bv ? `${bv.commune} • ${bv.centre_vote}` : ''}</span>
                      </td>
                      <td className="p-2.5 text-center font-mono font-black text-amber-300">{pv.votants_pv} / {pv.inscrits_pv}</td>
                      <td className="p-2.5 text-center"><span className={`px-2.5 py-0.5 rounded-full border text-[9px] font-black uppercase ${badgeStatut}`}>{pv.statut_validation}</span></td>
                      <td className="p-2.5 text-right">
                        <button type="button" onClick={() => { setPvEnAudit(pv); setMotifContestationInput(pv.motif_contestation || ''); }} className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-600 font-black px-2.5 py-1 rounded-lg text-[9.5px] uppercase">📄 Vérifier</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pvEnAudit && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-3">
          <div className="bg-slate-900 text-slate-100 rounded-2xl shadow-2xl border border-slate-700 w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="bg-slate-950 px-4 py-3 flex justify-between items-center border-b border-slate-800">
              <div>
                <h4 className="font-black uppercase text-xs text-amber-400">🔍 AUDIT &amp; VÉRIFICATION DU PV</h4>
                <p className="text-[10px] text-slate-300">Scrutateur : {pvEnAudit.nom_scrutateur}</p>
              </div>
              <button type="button" onClick={() => setPvEnAudit(null)} className="text-slate-300 hover:text-white font-black text-sm px-2 py-1">✕</button>
            </div>
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 overflow-y-auto flex-1">
              <div className="space-y-3">
                <span className="block font-black text-white uppercase text-[10px] border-b border-slate-800 pb-1.5">1. Chiffres Saisis</span>
                <div className="grid grid-cols-3 gap-2 text-center bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                  <div><span className="block text-[8.5px] text-slate-400 uppercase font-bold">Inscrits</span><span className="font-mono font-black text-white">{pvEnAudit.inscrits_pv}</span></div>
                  <div><span className="block text-[8.5px] text-slate-400 uppercase font-bold">Votants</span><span className="font-mono font-black text-amber-300">{pvEnAudit.votants_pv}</span></div>
                  <div><span className="block text-[8.5px] text-slate-400 uppercase font-bold">Nuls</span><span className="font-mono font-black text-rose-400">{pvEnAudit.bulletins_nuls}</span></div>
                </div>
                <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950">
                  <table className="w-full text-left border-collapse text-[10.5px]">
                    <thead>
                      <tr className="bg-slate-900 font-black uppercase text-[9.5px] text-slate-300 border-b border-slate-800"><th className="p-2.5">Parti</th><th className="p-2.5 text-right">Voix</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {(Array.isArray(pvEnAudit.detail_voix) ? pvEnAudit.detail_voix : []).map((d, i) => (
                        <tr key={i} className={d.est_parti_client ? 'bg-amber-950/50 font-black' : ''}>
                          <td className="p-2.5 uppercase text-white">{d.sigle}</td>
                          <td className="p-2.5 text-right font-mono font-black text-emerald-400">{d.voix}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div>
                  <label className="block font-black text-[9.5px] text-rose-400 uppercase mb-1">Motif de contestation :</label>
                  <input type="text" value={motifContestationInput} onChange={(e) => setMotifContestationInput(e.target.value)} placeholder="Observation..." className="w-full bg-slate-950 border border-rose-900 rounded-xl p-2.5 text-[10.5px] font-bold text-white" />
                </div>
              </div>
              <div className="flex flex-col space-y-2">
                <div className="flex justify-between items-center border-b border-slate-800 pb-1.5">
                  <span className="font-black text-white uppercase text-[10px]">2. Fichier PDF Original Scanné</span>
                  {pvEnAudit.url_pv_pdf && <a href={pvEnAudit.url_pv_pdf} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline font-black text-[10px]">↗ Plein écran</a>}
                </div>
                {pvEnAudit.url_pv_pdf ? (
                  <iframe src={pvEnAudit.url_pv_pdf} title="PV PDF" className="w-full flex-1 min-h-[280px] rounded-xl border border-slate-700 bg-slate-950" />
                ) : (
                  <div className="flex-1 min-h-[240px] bg-slate-950 rounded-xl border border-dashed border-slate-700 flex items-center justify-center p-4 text-center text-slate-400 font-bold text-[10.5px]">Aucun fichier PDF rattaché.</div>
                )}
              </div>
            </div>
            <div className="bg-slate-950 p-3.5 border-t border-slate-800 flex gap-2.5">
              <button type="button" disabled={sauvegardeEnCours} onClick={() => changerStatutPvQg(pvEnAudit, 'CONTESTE')} className="flex-1 bg-rose-600 hover:bg-rose-500 text-white font-black py-2.5 rounded-xl text-[10.5px] uppercase">🚨 Contester</button>
              <button type="button" disabled={sauvegardeEnCours} onClick={() => changerStatutPvQg(pvEnAudit, 'VALIDE')} className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2.5 rounded-xl text-[10.5px] uppercase">✅ Valider</button>
            </div>
          </div>
        </div>
      )}

      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-slate-900 text-slate-100 rounded-2xl shadow-2xl border border-slate-700 w-full max-w-sm p-4 text-center space-y-3">
            <h4 className="font-black text-amber-400 uppercase text-xs">INFORMATION</h4>
            <p className="text-[11px] text-slate-200 font-bold">{notificationMsg}</p>
            <button type="button" onClick={() => setNotificationMsg(null)} className="w-full bg-slate-800 hover:bg-slate-700 text-white font-black py-2.5 rounded-xl text-[10.5px] uppercase border border-slate-600">OK</button>
          </div>
        </div>
      )}
    </div>
  );
}