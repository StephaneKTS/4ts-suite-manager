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

  // Filtres géographiques synchronisés
  const [filtreRegionQg, setFiltreRegionQg] = useState('');
  const [filtreDepartementQg, setFiltreDepartementQg] = useState('');
  const [filtreArrondissementQg, setFiltreArrondissementQg] = useState('');
  const [filtreCommuneQg, setFiltreCommuneQg] = useState('');
  const [filtreStatutQg, setFiltreStatutQg] = useState('');

  // États pour la gestion des modales de filtres
  const [modaleFiltreActive, setModaleFiltreActive] = useState(null); // 'REGION' | 'DEPARTEMENT' | 'ARRONDISSEMENT' | 'COMMUNE' | 'STATUT'

  const [pvEnAudit, setPvEnAudit] = useState(null);
  const [motifContestationInput, setMotifContestationInput] = useState('');

  // ALIGNEMENT STRICT DE L'ID ENTREPRISE AVEC SaisieTerrainScanPv
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');
      
      let sessionEntId = null;
      try {
        const userStr = localStorage.getItem('user_session') || localStorage.getItem('4ts_user') || localStorage.getItem('utilisateur');
        if (userStr) {
          const parsed = JSON.parse(userStr);
          sessionEntId = parsed.id_entreprise || parsed.entreprise_id;
        }
      } catch (e) {}

      if (entParam) setEntrepriseId(entParam);
      else if (sessionEntId && (!propEntrepriseId || propEntrepriseId === '4TS-234321')) setEntrepriseId(sessionEntId);
      else if (propEntrepriseId) setEntrepriseId(propEntrepriseId);
    }
  }, [propEntrepriseId]);

  // CHARGEMENT SÉCURISÉ AVEC SYNCHRONISATION CLOUD PRIORITAIRE
  const chargerDonneesQg = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    
    // 1. Récupération immédiate des données locales existantes pour affichage rapide
    const bvLocaux = localSync.recupererDonneesLocales(`electorat_bv_${currentEntId}`) || [];
    const pvLocaux = localSync.recupererDonneesLocales(`electorat_pv_${currentEntId}`) || [];
    
    if (bvLocaux.length > 0) setBureaux(bvLocaux);
    if (pvLocaux.length > 0) setPvResultats(pvLocaux);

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
        // Conserver les données du serveur + uniquement les éléments locaux pas encore poussés (local_)
        const pvNonPousses = pvLocaux.filter((p) => String(p.id).startsWith('local_'));
        const mapPv = new Map();

        resPv.data.forEach((p) => {
          const cleUnique = `${p.id_bureau}_${p.type_scrutin}`;
          mapPv.set(cleUnique, p);
        });

        pvNonPousses.forEach((p) => {
          const cleUnique = `${p.id_bureau}_${p.type_scrutin}`;
          if (!mapPv.has(cleUnique)) {
            mapPv.set(cleUnique, p);
          }
        });

        const pvFusionnes = Array.from(mapPv.values()).sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
        setPvResultats(pvFusionnes);
        localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, pvFusionnes);
      }
    } catch (err) {
      console.error('Erreur chargement QG (mode hors-ligne actif) :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId) {
      localSync.synchroniserVersCloud(supabase).then(() => {
        chargerDonneesQg();
      });
    }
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
      setNotificationMsg({ type: 'succes', texte: nouveauStatut === 'VALIDE' ? '✅ PV validé avec succès.' : '🚨 PV contesté.' });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur QG : ' + err.message });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  // Listes dynamiques basées sur les bureaux
  const regionsUniques = Array.from(new Set(bureaux.map((b) => b.region).filter(Boolean))).sort();
  const departementsUniques = Array.from(new Set(bureaux.filter((b) => !filtreRegionQg || b.region === filtreRegionQg).map((b) => b.departement).filter(Boolean))).sort();
  const arrondissementsUniques = Array.from(new Set(bureaux.filter((b) => (!filtreRegionQg || b.region === filtreRegionQg) && (!filtreDepartementQg || b.departement === filtreDepartementQg)).map((b) => b.arrondissement).filter(Boolean))).sort();
  const communesUniques = Array.from(new Set(bureaux.filter((b) => (!filtreRegionQg || b.region === filtreRegionQg) && (!filtreDepartementQg || b.departement === filtreDepartementQg) && (!filtreArrondissementQg || b.arrondissement === filtreArrondissementQg)).map((b) => b.commune).filter(Boolean))).sort();

  const statutsPossibles = [
    { id: 'EN_ATTENTE', libelle: '⏳ EN ATTENTE' },
    { id: 'VALIDE', libelle: '✅ VALIDÉS' },
    { id: 'CONTESTE', libelle: '🚨 CONTESTÉS' }
  ];

  const pvScrutinFiltres = pvResultats.filter((pv) => {
    if (pv.type_scrutin !== typeScrutinActif) return false;
    const bv = bureaux.find((b) => String(b.id) === String(pv.id_bureau));
    if (!bv) return true;
    if (filtreRegionQg && bv.region !== filtreRegionQg) return false;
    if (filtreDepartementQg && bv.departement !== filtreDepartementQg) return false;
    if (filtreArrondissementQg && bv.arrondissement !== filtreArrondissementQg) return false;
    if (filtreCommuneQg && bv.commune !== filtreCommuneQg) return false;
    if (filtreStatutQg && pv.statut_validation !== filtreStatutQg) return false;
    return true;
  });

  const bureauxFiltresCount = bureaux.filter((b) => {
    if (filtreRegionQg && b.region !== filtreRegionQg) return false;
    if (filtreDepartementQg && b.departement !== filtreDepartementQg) return false;
    if (filtreArrondissementQg && b.arrondissement !== filtreArrondissementQg) return false;
    if (filtreCommuneQg && b.commune !== filtreCommuneQg) return false;
    return true;
  }).length;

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

  return (
    <div className="space-y-4 text-xs font-sans text-slate-900">
      
      {/* EN-TÊTE DE LA WAR ROOM */}
      <div className="bg-white px-4 py-3.5 rounded-xl border border-slate-300 shadow-md flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">🏛️</span>
          <div>
            <h3 className="font-black uppercase text-xs sm:text-sm text-slate-900 tracking-wider">WAR ROOM QG &amp; COMPILATION</h3>
            <p className="text-[10px] text-slate-600 mt-0.5">Suivi en temps réel, statistiques et validation des PV • Entité : <strong>{entrepriseId}</strong></p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button 
            type="button" 
            onClick={chargerDonneesQg} 
            className="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer shadow-xs"
          >
            🔄 Actualiser
          </button>
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-300">
            <button 
              type="button" 
              onClick={() => setTypeScrutinActif('LEGISLATIVES')} 
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer ${
                typeScrutinActif === 'LEGISLATIVES' ? 'bg-red-600 text-white shadow-sm' : 'text-slate-700 hover:text-black'
              }`}
            >
              Législatives
            </button>
            <button 
              type="button" 
              onClick={() => setTypeScrutinActif('MUNICIPALES')} 
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer ${
                typeScrutinActif === 'MUNICIPALES' ? 'bg-red-600 text-white shadow-sm' : 'text-slate-700 hover:text-black'
              }`}
            >
              Municipales
            </button>
            <button 
              type="button" 
              onClick={() => setTypeScrutinActif('NATIONALES')} 
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer ${
                typeScrutinActif === 'NATIONALES' ? 'bg-red-600 text-white shadow-sm' : 'text-slate-700 hover:text-black'
              }`}
            >
              Nationales
            </button>
          </div>
        </div>
      </div>

      {/* FILTRAGE GÉOGRAPHIQUE SYNCHRONISÉ & STATUT */}
      <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3">
        <span className="block font-black uppercase text-xs text-slate-800 border-b border-slate-200 pb-2">
          🗺️ Filtres géographiques &amp; Statut des PV
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          
          <div>
            <label className="block font-black mb-1 text-[9.5px] text-red-600 uppercase">Région</label>
            <button
              type="button"
              onClick={() => setModaleFiltreActive('REGION')}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">{filtreRegionQg || 'TOUTES LES RÉGIONS'}</span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          </div>

          <div>
            <label className="block font-black mb-1 text-[9.5px] text-red-600 uppercase">Département</label>
            <button
              type="button"
              onClick={() => setModaleFiltreActive('DEPARTEMENT')}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">{filtreDepartementQg || 'TOUS LES DÉPARTEMENTS'}</span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          </div>

          <div>
            <label className="block font-black mb-1 text-[9.5px] text-red-600 uppercase">Arrondissement</label>
            <button
              type="button"
              onClick={() => setModaleFiltreActive('ARRONDISSEMENT')}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">{filtreArrondissementQg || 'TOUS LES ARRONDISSEMENTS'}</span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          </div>

          <div>
            <label className="block font-black mb-1 text-[9.5px] text-red-600 uppercase">Commune</label>
            <button
              type="button"
              onClick={() => setModaleFiltreActive('COMMUNE')}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">{filtreCommuneQg || 'TOUTES LES COMMUNES'}</span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          </div>

          <div>
            <label className="block font-black mb-1 text-[9.5px] text-red-600 uppercase">Statut PV</label>
            <button
              type="button"
              onClick={() => setModaleFiltreActive('STATUT')}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">
                {filtreStatutQg === 'EN_ATTENTE' ? '⏳ EN ATTENTE' : filtreStatutQg === 'VALIDE' ? '✅ VALIDÉS' : filtreStatutQg === 'CONTESTE' ? '🚨 CONTESTÉS' : 'TOUS LES STATUTS'}
              </span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          </div>

        </div>
      </div>

      {/* MODALES DE SÉLECTION DES FILTRES */}
      {modaleFiltreActive && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-sm overflow-hidden flex flex-col max-h-[80vh]">
            
            <div className="bg-slate-900 text-white px-4 py-3.5 flex justify-between items-center">
              <h4 className="font-black uppercase text-xs tracking-wider">
                Sélectionner : {modaleFiltreActive}
              </h4>
              <button 
                type="button" 
                onClick={() => setModaleFiltreActive(null)} 
                className="text-slate-300 hover:text-white bg-slate-800 hover:bg-red-600 w-7 h-7 rounded-lg flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-2 overflow-y-auto divide-y divide-slate-100 flex-1">
              
              <button
                type="button"
                onClick={() => {
                  if (modaleFiltreActive === 'REGION') { setFiltreRegionQg(''); setFiltreDepartementQg(''); setFiltreArrondissementQg(''); setFiltreCommuneQg(''); }
                  if (modaleFiltreActive === 'DEPARTEMENT') { setFiltreDepartementQg(''); setFiltreArrondissementQg(''); setFiltreCommuneQg(''); }
                  if (modaleFiltreActive === 'ARRONDISSEMENT') { setFiltreArrondissementQg(''); setFiltreCommuneQg(''); }
                  if (modaleFiltreActive === 'COMMUNE') { setFiltreCommuneQg(''); }
                  if (modaleFiltreActive === 'STATUT') { setFiltreStatutQg(''); }
                  setModaleFiltreActive(null);
                }}
                className="w-full text-left p-3 rounded-xl hover:bg-red-50 text-red-600 font-black uppercase text-xs transition cursor-pointer"
              >
                Tous (Réinitialiser)
              </button>

              {modaleFiltreActive === 'REGION' && regionsUniques.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => { setFiltreRegionQg(r); setFiltreDepartementQg(''); setFiltreArrondissementQg(''); setFiltreCommuneQg(''); setModaleFiltreActive(null); }}
                  className={`w-full text-left p-3 rounded-xl hover:bg-slate-100 font-bold text-xs uppercase transition cursor-pointer ${filtreRegionQg === r ? 'bg-red-50 text-red-700 font-black' : 'text-slate-800'}`}
                >
                  {r}
                </button>
              ))}

              {modaleFiltreActive === 'DEPARTEMENT' && departementsUniques.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => { setFiltreDepartementQg(d); setFiltreArrondissementQg(''); setFiltreCommuneQg(''); setModaleFiltreActive(null); }}
                  className={`w-full text-left p-3 rounded-xl hover:bg-slate-100 font-bold text-xs uppercase transition cursor-pointer ${filtreDepartementQg === d ? 'bg-red-50 text-red-700 font-black' : 'text-slate-800'}`}
                >
                  {d}
                </button>
              ))}

              {modaleFiltreActive === 'ARRONDISSEMENT' && arrondissementsUniques.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => { setFiltreArrondissementQg(a); setFiltreCommuneQg(''); setModaleFiltreActive(null); }}
                  className={`w-full text-left p-3 rounded-xl hover:bg-slate-100 font-bold text-xs uppercase transition cursor-pointer ${filtreArrondissementQg === a ? 'bg-red-50 text-red-700 font-black' : 'text-slate-800'}`}
                >
                  {a}
                </button>
              ))}

              {modaleFiltreActive === 'COMMUNE' && communesUniques.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => { setFiltreCommuneQg(c); setModaleFiltreActive(null); }}
                  className={`w-full text-left p-3 rounded-xl hover:bg-slate-100 font-bold text-xs uppercase transition cursor-pointer ${filtreCommuneQg === c ? 'bg-red-50 text-red-700 font-black' : 'text-slate-800'}`}
                >
                  {c}
                </button>
              ))}

              {modaleFiltreActive === 'STATUT' && statutsPossibles.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => { setFiltreStatutQg(s.id); setModaleFiltreActive(null); }}
                  className={`w-full text-left p-3 rounded-xl hover:bg-slate-100 font-bold text-xs uppercase transition cursor-pointer ${filtreStatutQg === s.id ? 'bg-red-50 text-red-700 font-black' : 'text-slate-800'}`}
                >
                  {s.libelle}
                </button>
              ))}

            </div>
          </div>
        </div>
      )}

      {/* CHIFFRES CLÉS / STATISTIQUES GLOBALES */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
        <div className="bg-white p-3 rounded-xl border border-slate-300 shadow-sm">
          <span className="block text-[9px] font-black text-slate-600 uppercase">PV Reçus / Bureaux</span>
          <span className="font-mono font-black text-slate-900 text-sm">{pvScrutinFiltres.length} / {bureauxFiltresCount}</span>
        </div>
        <div className="bg-white p-3 rounded-xl border border-slate-300 shadow-sm">
          <span className="block text-[9px] font-black text-slate-600 uppercase">Taux de Participation</span>
          <span className="font-mono font-black text-blue-600 text-sm">{tauxParticipation}%</span>
        </div>
        <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-300 shadow-sm">
          <span className="block text-[9px] font-black text-emerald-700 uppercase">Suffrages Exprimés</span>
          <span className="font-mono font-black text-emerald-800 text-sm">{totalExprimesCompiles.toLocaleString('fr-FR')}</span>
        </div>
        <div className="bg-slate-100 p-3 rounded-xl border border-slate-300 shadow-sm">
          <span className="block text-[9px] font-black text-slate-600 uppercase">Bulletins Nuls</span>
          <span className="font-mono font-black text-rose-600 text-sm">{totalNulsCompiles.toLocaleString('fr-FR')}</span>
        </div>
      </div>

      {/* COMPILATION CENTRALE */}
      <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3">
        <div className="border-b border-slate-200 pb-2.5 flex justify-between items-center">
          <span className="font-black text-slate-900 uppercase text-xs">
            📊 COMPILATION CENTRALE ({typeScrutinActif})
          </span>
          <span className="text-[10px] text-slate-600 font-bold">
            Total voix : {totalExprimesCompiles.toLocaleString('fr-FR')}
          </span>
        </div>

        {classementPartis.length === 0 ? (
          <p className="text-center text-slate-500 italic py-6 text-xs font-bold">Aucun suffrage compilé pour ces critères.</p>
        ) : (
          <div className="space-y-2">
            {classementPartis.map((p, idx) => {
              const pct = totalExprimesCompiles > 0 ? ((p.voix / totalExprimesCompiles) * 100).toFixed(2) : '0.00';
              return (
                <div key={idx} className={`p-3 rounded-xl border ${p.est_parti_client ? 'bg-amber-50/70 border-amber-400' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="flex justify-between items-center text-xs font-black mb-1.5">
                    <span className="uppercase flex items-center gap-2 text-slate-900">
                      <span className="w-4 h-4 rounded-full inline-block border border-slate-400 shadow-xs" style={{ backgroundColor: p.couleur }} />
                      {p.sigle} — {p.nom_parti} {p.est_parti_client && <span className="bg-amber-600 text-white text-[8.5px] px-1.5 py-0.5 rounded ml-1">NOTRE PARTI</span>}
                    </span>
                    <span className="font-mono text-emerald-700">{p.voix.toLocaleString('fr-FR')} voix ({pct}%)</span>
                  </div>
                  <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-300" style={{ width: `${Math.min(100, parseFloat(pct))}%`, backgroundColor: p.est_parti_client ? '#d97706' : '#2563eb' }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* REMONTÉES PAR BUREAU DE VOTE */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl">
        <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 flex justify-between items-center">
          <span className="font-black text-slate-900 uppercase text-xs">
            📋 REMONTÉES PAR BUREAU DE VOTE ({pvScrutinFiltres.length})
          </span>
          <span className="text-[10px] text-red-600 font-extrabold uppercase bg-red-50 px-2 py-0.5 rounded border border-red-200">
            Synchronisé Saisie Terrain
          </span>
        </div>

        {pvScrutinFiltres.length === 0 ? (
          <div className="p-8 text-center text-slate-500 font-bold text-xs">Aucun PV remonté pour ce filtre.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-700 uppercase text-[9.5px] font-black border-b border-slate-200">
                  <th className="p-3">Bureau / Commune</th>
                  <th className="p-3 text-center">Votants / Inscrits</th>
                  <th className="p-3 text-center">Statut</th>
                  <th className="p-3 text-right">Audit &amp; Vérification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {pvScrutinFiltres.map((pv) => {
                  const bv = bureaux.find((b) => String(b.id) === String(pv.id_bureau));
                  let badgeStatut = 'bg-amber-50 text-amber-700 border-amber-300';
                  if (pv.statut_validation === 'VALIDE') badgeStatut = 'bg-emerald-50 text-emerald-700 border-emerald-300';
                  if (pv.statut_validation === 'CONTESTE') badgeStatut = 'bg-red-50 text-red-700 border-red-300';

                  return (
                    <tr key={pv.id} className="hover:bg-slate-50 transition">
                      <td className="p-3">
                        <span className="font-black text-slate-900 block uppercase">{bv ? bv.nom_bureau : `Bureau #${pv.id_bureau}`}</span>
                        <span className="text-[10px] text-slate-600 block">{bv ? `${bv.commune} • ${bv.centre_vote || ''}` : ''}</span>
                      </td>
                      <td className="p-3 text-center font-mono font-black text-slate-800">{pv.votants_pv} / {pv.inscrits_pv}</td>
                      <td className="p-3 text-center">
                        <span className={`px-2.5 py-1 rounded-full border text-[9px] font-black uppercase ${badgeStatut}`}>
                          {pv.statut_validation}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <button 
                          type="button" 
                          onClick={() => { setPvEnAudit(pv); setMotifContestationInput(pv.motif_contestation || ''); }} 
                          className="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-black px-3 py-1.5 rounded-lg text-[10px] uppercase transition shadow-xs cursor-pointer"
                        >
                          📄 Vérifier le PV
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODALE D'AUDIT ET VALIDATION DU PV */}
      {pvEnAudit && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="bg-slate-900 text-white px-4 py-3.5 flex justify-between items-center">
              <div>
                <h4 className="font-black uppercase text-xs tracking-wider">🔍 AUDIT &amp; VÉRIFICATION DU PV</h4>
                <p className="text-[10px] text-slate-300">Scrutateur : <strong className="text-white uppercase">{pvEnAudit.nom_scrutateur}</strong> ({pvEnAudit.telephone_scrutateur || 'Sans tél'})</p>
              </div>
              <button 
                type="button" 
                onClick={() => setPvEnAudit(null)} 
                className="text-slate-300 hover:text-white bg-slate-800 hover:bg-red-600 w-7 h-7 rounded-lg flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 overflow-y-auto flex-1">
              <div className="space-y-3">
                <span className="block font-black text-slate-800 uppercase text-[10px] border-b border-slate-200 pb-1.5">
                  1. Chiffres clés saisis
                </span>
                <div className="grid grid-cols-4 gap-2 text-center bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  <div>
                    <span className="block text-[8.5px] text-slate-500 uppercase font-bold">Inscrits</span>
                    <span className="font-mono font-black text-slate-900">{pvEnAudit.inscrits_pv}</span>
                  </div>
                  <div>
                    <span className="block text-[8.5px] text-slate-500 uppercase font-bold">Votants</span>
                    <span className="font-mono font-black text-red-600">{pvEnAudit.votants_pv}</span>
                  </div>
                  <div>
                    <span className="block text-[8.5px] text-slate-500 uppercase font-bold">Nuls</span>
                    <span className="font-mono font-black text-slate-900">{pvEnAudit.bulletins_nuls}</span>
                  </div>
                  <div>
                    <span className="block text-[8.5px] text-emerald-700 uppercase font-bold">Exprimés</span>
                    <span className="font-mono font-black text-emerald-800">{pvEnAudit.suffrages_exprimes}</span>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 font-black uppercase text-[9.5px] text-slate-700 border-b border-slate-200">
                        <th className="p-2.5">Liste / Parti</th>
                        <th className="p-2.5 text-right">Voix</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(Array.isArray(pvEnAudit.detail_voix) ? pvEnAudit.detail_voix : []).map((d, i) => (
                        <tr key={i} className={d.est_parti_client ? 'bg-amber-50 font-black' : ''}>
                          <td className="p-2.5 uppercase text-slate-900">{d.sigle} — {d.nom_parti}</td>
                          <td className="p-2.5 text-right font-mono font-black text-emerald-700">{d.voix}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <label className="block font-black text-[9.5px] text-red-700 uppercase mb-1">Motif de contestation (si rejeté) :</label>
                  <input 
                    type="text" 
                    value={motifContestationInput} 
                    onChange={(e) => setMotifContestationInput(e.target.value)} 
                    placeholder="Précisez l'anomalie constatée..." 
                    className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs font-bold text-slate-900 focus:outline-none focus:border-red-600" 
                  />
                </div>
              </div>

              <div className="flex flex-col space-y-2">
                <div className="flex justify-between items-center border-b border-slate-200 pb-1.5">
                  <span className="font-black text-slate-800 uppercase text-[10px]">2. Fichier PDF Original Scanné</span>
                  {pvEnAudit.url_pv_pdf && (
                    <a href={pvEnAudit.url_pv_pdf} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline font-black text-[10px]">
                      ↗ Plein écran
                    </a>
                  )}
                </div>
                {pvEnAudit.url_pv_pdf ? (
                  <iframe src={pvEnAudit.url_pv_pdf} title="PV PDF" className="w-full flex-1 min-h-[300px] rounded-xl border border-slate-300 bg-slate-100" />
                ) : (
                  <div className="flex-1 min-h-[250px] bg-amber-50 rounded-xl border border-amber-300 flex flex-col items-center justify-center p-4 text-center text-amber-900 font-bold text-xs space-y-1">
                    <span>⚠️ Aucun fichier PDF scanné rattaché.</span>
                    <span className="text-[10px] text-slate-600 font-medium">Motif : {pvEnAudit.raison_absence_scan || 'Non renseigné'}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-slate-100 p-3.5 border-t border-slate-200 flex gap-2.5">
              <button 
                type="button" 
                disabled={sauvegardeEnCours} 
                onClick={() => changerStatutPvQg(pvEnAudit, 'CONTESTE')} 
                className="flex-1 bg-red-600 hover:bg-red-500 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
              >
                🚨 Contester / Rejeter
              </button>
              <button 
                type="button" 
                disabled={sauvegardeEnCours} 
                onClick={() => changerStatutPvQg(pvEnAudit, 'VALIDE')} 
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
              >
                ✅ Valider le PV
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE DE NOTIFICATION */}
      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-sm p-5 text-center space-y-4">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto border ${
              notificationMsg.type === 'erreur' ? 'bg-red-100 border-red-300 text-red-600' : 'bg-emerald-100 border-emerald-300 text-emerald-600'
            }`}>
              {notificationMsg.type === 'erreur' ? '❌' : '✅'}
            </div>
            <div>
              <h4 className="font-black uppercase text-xs text-slate-900">
                {notificationMsg.type === 'erreur' ? 'ERREUR' : 'INFORMATION'}
              </h4>
              <p className="text-xs font-bold text-slate-700 mt-1.5">{notificationMsg.texte}</p>
            </div>
            <button 
              type="button" 
              onClick={() => setNotificationMsg(null)} 
              className="w-full bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}

    </div>
  );
}