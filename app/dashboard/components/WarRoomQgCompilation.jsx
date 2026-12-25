'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const CLE_PERMISSION_WAR_ROOM = 'electorat_war_room';

const lireDroitsWarRoom = () => {
  const defaut = { lecture: true, creation: true, modification: true, suppression: true };
  if (typeof window === 'undefined') return defaut;

  try {
    const rawUser =
      localStorage.getItem('utilisateur_connecte') ||
      localStorage.getItem('user_session') ||
      localStorage.getItem('4ts_user') ||
      localStorage.getItem('utilisateur');
    if (!rawUser) return defaut;

    const user = JSON.parse(rawUser);
    if (!user || typeof user !== 'object') return defaut;

    const role = String(user.nom_role || user.role || '').trim().toUpperCase();
    const perms = user.permissions;
    if (role === 'ADMINISTRATEUR' || perms?._plein_acces === true) return defaut;
    if (!perms || typeof perms !== 'object') return defaut;

    const p = perms[CLE_PERMISSION_WAR_ROOM];
    if (!p || typeof p !== 'object') {
      return { lecture: false, creation: false, modification: false, suppression: false };
    }

    return {
      lecture: Boolean(p.lecture),
      creation: Boolean(p.creation),
      modification: Boolean(p.modification),
      suppression: Boolean(p.suppression),
    };
  } catch {
    return defaut;
  }
};

const verifierLicenceExpiree = () => {
  if (typeof window === 'undefined') return false;
  const flag =
    localStorage.getItem('licence_expiree') || localStorage.getItem('4ts_licence_expiree');
  return flag === 'true' || flag === '1';
};

export default function WarRoomQgCompilation({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);

  const [droits, setDroits] = useState(() => lireDroitsWarRoom());
  const [licenceExpiree, setLicenceExpiree] = useState(() => verifierLicenceExpiree());

  const [scrutins, setScrutins] = useState([]);
  const [typeScrutinActif, setTypeScrutinActif] = useState('');

  const [bureaux, setBureaux] = useState([]);
  const [pvResultats, setPvResultats] = useState([]);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState(null);

  const [filtreRegionQg, setFiltreRegionQg] = useState('');
  const [filtreDepartementQg, setFiltreDepartementQg] = useState('');
  const [filtreArrondissementQg, setFiltreArrondissementQg] = useState('');
  const [filtreCommuneQg, setFiltreCommuneQg] = useState('');
  const [filtreStatutQg, setFiltreStatutQg] = useState('');

  const [modaleFiltreActive, setModaleFiltreActive] = useState(null);

  const [pvEnAudit, setPvEnAudit] = useState(null);
  const [motifContestationInput, setMotifContestationInput] = useState('');
  const [motifDecisionReouvertureInput, setMotifDecisionReouvertureInput] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const synchroniserContexte = () => {
      setDroits(lireDroitsWarRoom());
      setLicenceExpiree(verifierLicenceExpiree());
    };
    const params = new URLSearchParams(window.location.search);
    const entParam = params.get('entreprise');
    let sessionEntId = null;
    try {
      const userStr =
        localStorage.getItem('utilisateur_connecte') ||
        localStorage.getItem('user_session') ||
        localStorage.getItem('4ts_user') ||
        localStorage.getItem('utilisateur');
      if (userStr) {
        const parsed = JSON.parse(userStr);
        sessionEntId = parsed.id_entreprise || parsed.entreprise_id;
      }
    } catch {}

    if (entParam) setEntrepriseId(entParam);
    else if (sessionEntId && (!propEntrepriseId || propEntrepriseId === '4TS-234321'))
      setEntrepriseId(sessionEntId);
    else if (propEntrepriseId) setEntrepriseId(propEntrepriseId);

    synchroniserContexte();
    window.addEventListener('storage', synchroniserContexte);
    window.addEventListener('4ts_personnel_updated', synchroniserContexte);
    return () => {
      window.removeEventListener('storage', synchroniserContexte);
      window.removeEventListener('4ts_personnel_updated', synchroniserContexte);
    };
  }, [propEntrepriseId]);

  const peutAuditerPv = useMemo(
    () => !licenceExpiree && droits.modification,
    [licenceExpiree, droits.modification]
  );

  const chargerDonneesQg = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const scrutinsLocaux =
      localSync.recupererDonneesLocales(`electorat_scrutins_${currentEntId}`) || [];
    const actifsLocaux = scrutinsLocaux.filter((s) => s.est_actif !== false);
    if (actifsLocaux.length > 0) {
      setScrutins(actifsLocaux);
      setTypeScrutinActif((prev) =>
        actifsLocaux.some((s) => s.code_scrutin === prev) ? prev : actifsLocaux[0].code_scrutin
      );
    }

    const bvLocaux = localSync.recupererDonneesLocales(`electorat_bv_${currentEntId}`) || [];
    const pvLocaux = localSync.recupererDonneesLocales(`electorat_pv_${currentEntId}`) || [];
    if (bvLocaux.length > 0) setBureaux(bvLocaux);
    if (pvLocaux.length > 0) setPvResultats(pvLocaux);

    try {
      const [resScrutins, resBv, resPv] = await Promise.all([
        supabase
          .from('electorat_scrutins')
          .select('*')
          .eq('id_entreprise', currentEntId)
          .eq('est_actif', true)
          .order('created_at', { ascending: false }),
        supabase.from('electorat_bureaux_vote').select('*').eq('id_entreprise', currentEntId),
        supabase
          .from('electorat_pv_resultats')
          .select('*')
          .eq('id_entreprise', currentEntId)
          .order('created_at', { ascending: false }),
      ]);

      if (resScrutins.data) {
        setScrutins(resScrutins.data);
        localSync.sauvegarderDonneesLocales(`electorat_scrutins_${currentEntId}`, resScrutins.data);
        setTypeScrutinActif((prev) => {
          if (resScrutins.data.some((s) => s.code_scrutin === prev)) return prev;
          return resScrutins.data[0]?.code_scrutin || '';
        });
      }

      if (resBv.data) {
        setBureaux(resBv.data);
        localSync.sauvegarderDonneesLocales(`electorat_bv_${currentEntId}`, resBv.data);
      }

      if (resPv.data) {
        const pvNonPousses = pvLocaux.filter((p) => String(p.id).startsWith('local_'));
        const mapPv = new Map();
        resPv.data.forEach((p) => mapPv.set(`${p.id_bureau}_${p.type_scrutin}`, p));
        pvNonPousses.forEach((p) => {
          const cle = `${p.id_bureau}_${p.type_scrutin}`;
          if (!mapPv.has(cle)) mapPv.set(cle, p);
        });
        const pvFusionnes = Array.from(mapPv.values()).sort(
          (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
        );
        setPvResultats(pvFusionnes);
        localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, pvFusionnes);
      }
    } catch (err) {
      console.error('Erreur chargement QG :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId && droits.lecture) {
      localSync.synchroniserVersCloud(supabase, { idEntreprise: entrepriseId }).then(() => {
        chargerDonneesQg();
      });
    }
  }, [entrepriseId, droits.lecture]);

  const scrutinCourant = scrutins.find((s) => s.code_scrutin === typeScrutinActif) || null;
  const labelScrutinActif = scrutinCourant ? scrutinCourant.nom_scrutin : 'AUCUN SCRUTIN';

  const ouvrirAuditPv = (pv) => {
    setPvEnAudit(pv);
    setMotifContestationInput(pv.motif_contestation || '');
    setMotifDecisionReouvertureInput(pv.decision_reouverture_qg_motif || '');
  };

  const fermerAuditPv = () => {
    setPvEnAudit(null);
    setMotifContestationInput('');
    setMotifDecisionReouvertureInput('');
  };

  const changerStatutPvQg = async (pvObj, nouveauStatut) => {
    if (sauvegardeEnCours || !peutAuditerPv) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      const majPayload = {
        statut_validation: nouveauStatut,
        motif_contestation: nouveauStatut === 'CONTESTE' ? motifContestationInput.trim() : null,
        date_validation_qg: new Date().toISOString(),
      };
      const { error } = await supabase
        .from('electorat_pv_resultats')
        .update(majPayload)
        .eq('id', pvObj.id);
      if (error) {
        localSync.ajouterFileAttente(
          'UPSERT',
          'electorat_pv_resultats',
          { id: pvObj.id, id_entreprise: currentEntId, ...majPayload },
          { idEntreprise: currentEntId }
        );
      }
      const listeMaj = pvResultats.map((item) =>
        item.id === pvObj.id ? { ...item, ...majPayload } : item
      );
      setPvResultats(listeMaj);
      localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, listeMaj);

      fermerAuditPv();
      setNotificationMsg({
        type: 'succes',
        texte: nouveauStatut === 'VALIDE' ? '✅ PV validé avec succès.' : '🚨 PV contesté.',
      });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur QG : ' + err.message });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const traiterDemandeReouvertureQg = async (pvObj, decision) => {
    if (sauvegardeEnCours || !peutAuditerPv) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      const majPayload =
        decision === 'ACCEPTEE'
          ? {
              demande_reouverture_statut: 'ACCEPTEE',
              statut_validation: 'EN_ATTENTE',
              decision_reouverture_qg_date: new Date().toISOString(),
              decision_reouverture_qg_motif: motifDecisionReouvertureInput.trim() || null,
            }
          : {
              demande_reouverture_statut: 'REFUSEE',
              decision_reouverture_qg_date: new Date().toISOString(),
              decision_reouverture_qg_motif: motifDecisionReouvertureInput.trim() || null,
            };

      const { error } = await supabase
        .from('electorat_pv_resultats')
        .update(majPayload)
        .eq('id', pvObj.id);
      if (error) throw error;

      const listeMaj = pvResultats.map((item) =>
        item.id === pvObj.id ? { ...item, ...majPayload } : item
      );
      setPvResultats(listeMaj);
      localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, listeMaj);

      fermerAuditPv();
      setNotificationMsg({
        type: 'succes',
        texte:
          decision === 'ACCEPTEE'
            ? '🔓 Réouverture acceptée : le scrutateur peut modifier et renvoyer ce PV.'
            : '🛑 Demande de réouverture refusée.',
      });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur QG : ' + err.message });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const regionsUniques = Array.from(new Set(bureaux.map((b) => b.region).filter(Boolean))).sort();
  const departementsUniques = Array.from(
    new Set(
      bureaux
        .filter((b) => !filtreRegionQg || b.region === filtreRegionQg)
        .map((b) => b.departement)
        .filter(Boolean)
    )
  ).sort();
  const arrondissementsUniques = Array.from(
    new Set(
      bureaux
        .filter(
          (b) =>
            (!filtreRegionQg || b.region === filtreRegionQg) &&
            (!filtreDepartementQg || b.departement === filtreDepartementQg)
        )
        .map((b) => b.arrondissement)
        .filter(Boolean)
    )
  ).sort();
  const communesUniques = Array.from(
    new Set(
      bureaux
        .filter(
          (b) =>
            (!filtreRegionQg || b.region === filtreRegionQg) &&
            (!filtreDepartementQg || b.departement === filtreDepartementQg) &&
            (!filtreArrondissementQg || b.arrondissement === filtreArrondissementQg)
        )
        .map((b) => b.commune)
        .filter(Boolean)
    )
  ).sort();

  const statutsPossibles = [
    { id: 'EN_ATTENTE', libelle: '⏳ EN ATTENTE' },
    { id: 'VALIDE', libelle: '✅ VALIDÉS' },
    { id: 'CONTESTE', libelle: '🚨 CONTESTÉS' },
    { id: 'REOUVERTURE_DEMANDEE', libelle: '📩 RÉOUVERTURE DEMANDÉE' },
  ];

  const pvScrutinFiltres = !typeScrutinActif
    ? []
    : pvResultats.filter((pv) => {
        if (pv.type_scrutin !== typeScrutinActif) return false;
        const bv = bureaux.find((b) => String(b.id) === String(pv.id_bureau));
        if (bv) {
          if (filtreRegionQg && bv.region !== filtreRegionQg) return false;
          if (filtreDepartementQg && bv.departement !== filtreDepartementQg) return false;
          if (filtreArrondissementQg && bv.arrondissement !== filtreArrondissementQg) return false;
          if (filtreCommuneQg && bv.commune !== filtreCommuneQg) return false;
        }
        if (filtreStatutQg === 'REOUVERTURE_DEMANDEE') {
          return pv.demande_reouverture_statut === 'EN_ATTENTE';
        }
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
  let totalInscritsCompiles = 0,
    totalVotantsCompiles = 0,
    totalNulsCompiles = 0,
    totalExprimesCompiles = 0;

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
          voix: 0,
        };
      }
      compilationPartis[cle].voix += Number(d.voix || 0);
    });
  });

  const classementPartis = Object.values(compilationPartis).sort((a, b) => b.voix - a.voix);
  const tauxParticipation =
    totalInscritsCompiles > 0
      ? ((totalVotantsCompiles / totalInscritsCompiles) * 100).toFixed(2)
      : '0.00';

  const demandesReouvertureCount = pvResultats.filter(
    (p) => p.type_scrutin === typeScrutinActif && p.demande_reouverture_statut === 'EN_ATTENTE'
  ).length;

  if (!droits.lecture) {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-6 text-center space-y-2 text-slate-900 shadow-sm">
        <div className="text-2xl">🔒</div>
        <h4 className="font-black uppercase text-xs text-rose-700">Accès refusé — War Room QG</h4>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs font-sans text-slate-900">
      {licenceExpiree && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2">
          <span>🔒</span>
          <span>Licence expirée : mode lecture seule.</span>
        </div>
      )}

      <div className="bg-white px-4 py-3.5 rounded-xl border border-slate-300 shadow-md flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">🏛️</span>
          <div>
            <h3 className="font-black uppercase text-xs sm:text-sm text-slate-900 tracking-wider">
              WAR ROOM QG &amp; COMPILATION
            </h3>
            <p className="text-[10px] text-slate-600 mt-0.5">
              Suivi en temps réel, statistiques et validation des PV • Entité :{' '}
              <strong>{entrepriseId}</strong>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {demandesReouvertureCount > 0 && (
            <button
              type="button"
              onClick={() => setFiltreStatutQg('REOUVERTURE_DEMANDEE')}
              className="bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-400 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase cursor-pointer"
            >
              📩 {demandesReouvertureCount} réouverture(s)
            </button>
          )}
          <button
            type="button"
            onClick={chargerDonneesQg}
            className="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase cursor-pointer"
          >
            🔄 Actualiser
          </button>

          {scrutins.length > 0 && (
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-300 gap-1 overflow-x-auto max-w-full">
              {scrutins.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setTypeScrutinActif(s.code_scrutin)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer whitespace-nowrap ${
                    typeScrutinActif === s.code_scrutin
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-slate-700 hover:text-black'
                  }`}
                >
                  {s.nom_scrutin}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filtres */}
      <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3">
        <span className="block font-black uppercase text-xs text-slate-800 border-b border-slate-200 pb-2">
          🗺️ Filtres géographiques &amp; Statut des PV
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {[
            ['REGION', filtreRegionQg || 'TOUTES LES RÉGIONS'],
            ['DEPARTEMENT', filtreDepartementQg || 'TOUS LES DÉPARTEMENTS'],
            ['ARRONDISSEMENT', filtreArrondissementQg || 'TOUS LES ARRONDISSEMENTS'],
            ['COMMUNE', filtreCommuneQg || 'TOUTES LES COMMUNES'],
            [
              'STATUT',
              filtreStatutQg === 'REOUVERTURE_DEMANDEE'
                ? '📩 RÉOUVERTURE DEMANDÉE'
                : filtreStatutQg || 'TOUS LES STATUTS',
            ],
          ].map(([cle, label]) => (
            <button
              key={cle}
              type="button"
              onClick={() => setModaleFiltreActive(cle)}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 cursor-pointer"
            >
              <span className="truncate">{label}</span>
              <span className="text-red-600 shrink-0">▼</span>
            </button>
          ))}
        </div>
      </div>

      {modaleFiltreActive && (
        <div className="fixed inset-0 bg-slate-950/80 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-300 w-full max-w-sm overflow-hidden flex flex-col max-h-[80vh]">
            <div className="bg-slate-900 text-white px-4 py-3 flex justify-between items-center">
              <h4 className="font-black uppercase text-xs">Filtre : {modaleFiltreActive}</h4>
              <button
                type="button"
                onClick={() => setModaleFiltreActive(null)}
                className="font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-2 overflow-y-auto divide-y divide-slate-100">
              <button
                type="button"
                onClick={() => {
                  if (modaleFiltreActive === 'REGION') {
                    setFiltreRegionQg('');
                    setFiltreDepartementQg('');
                    setFiltreArrondissementQg('');
                    setFiltreCommuneQg('');
                  } else if (modaleFiltreActive === 'DEPARTEMENT') {
                    setFiltreDepartementQg('');
                    setFiltreArrondissementQg('');
                    setFiltreCommuneQg('');
                  } else if (modaleFiltreActive === 'ARRONDISSEMENT') {
                    setFiltreArrondissementQg('');
                    setFiltreCommuneQg('');
                  } else if (modaleFiltreActive === 'COMMUNE') setFiltreCommuneQg('');
                  else if (modaleFiltreActive === 'STATUT') setFiltreStatutQg('');
                  setModaleFiltreActive(null);
                }}
                className="w-full text-left p-3 text-red-600 font-black uppercase text-xs cursor-pointer"
              >
                Tous (Réinitialiser)
              </button>
              {modaleFiltreActive === 'REGION' &&
                regionsUniques.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setFiltreRegionQg(r);
                      setModaleFiltreActive(null);
                    }}
                    className="w-full text-left p-3 text-xs font-bold uppercase cursor-pointer"
                  >
                    {r}
                  </button>
                ))}
              {modaleFiltreActive === 'DEPARTEMENT' &&
                departementsUniques.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setFiltreDepartementQg(d);
                      setModaleFiltreActive(null);
                    }}
                    className="w-full text-left p-3 text-xs font-bold uppercase cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
              {modaleFiltreActive === 'ARRONDISSEMENT' &&
                arrondissementsUniques.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => {
                      setFiltreArrondissementQg(a);
                      setModaleFiltreActive(null);
                    }}
                    className="w-full text-left p-3 text-xs font-bold uppercase cursor-pointer"
                  >
                    {a}
                  </button>
                ))}
              {modaleFiltreActive === 'COMMUNE' &&
                communesUniques.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setFiltreCommuneQg(c);
                      setModaleFiltreActive(null);
                    }}
                    className="w-full text-left p-3 text-xs font-bold uppercase cursor-pointer"
                  >
                    {c}
                  </button>
                ))}
              {modaleFiltreActive === 'STATUT' &&
                statutsPossibles.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setFiltreStatutQg(s.id);
                      setModaleFiltreActive(null);
                    }}
                    className="w-full text-left p-3 text-xs font-bold uppercase cursor-pointer"
                  >
                    {s.libelle}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
        <div className="bg-white p-3 rounded-xl border border-slate-300">
          <span className="block text-[9px] font-black text-slate-600 uppercase">
            PV Reçus / Bureaux
          </span>
          <span className="font-mono font-black text-slate-900 text-sm">
            {pvScrutinFiltres.length} / {bureauxFiltresCount}
          </span>
        </div>
        <div className="bg-white p-3 rounded-xl border border-slate-300">
          <span className="block text-[9px] font-black text-slate-600 uppercase">
            Taux de Participation
          </span>
          <span className="font-mono font-black text-blue-600 text-sm">{tauxParticipation}%</span>
        </div>
        <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-300">
          <span className="block text-[9px] font-black text-emerald-700 uppercase">
            Suffrages Exprimés
          </span>
          <span className="font-mono font-black text-emerald-800 text-sm">
            {totalExprimesCompiles.toLocaleString('fr-FR')}
          </span>
        </div>
        <div className="bg-slate-100 p-3 rounded-xl border border-slate-300">
          <span className="block text-[9px] font-black text-slate-600 uppercase">
            Bulletins Nuls
          </span>
          <span className="font-mono font-black text-rose-600 text-sm">
            {totalNulsCompiles.toLocaleString('fr-FR')}
          </span>
        </div>
      </div>

      {/* Compilation */}
      <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3">
        <div className="border-b border-slate-200 pb-2.5 flex justify-between items-center">
          <span className="font-black text-slate-900 uppercase text-xs">
            📊 COMPILATION CENTRALE ({labelScrutinActif})
          </span>
          <span className="text-[10px] text-slate-600 font-bold">
            Total voix : {totalExprimesCompiles.toLocaleString('fr-FR')}
          </span>
        </div>
        {classementPartis.length === 0 ? (
          <p className="text-center text-slate-500 italic py-6 text-xs font-bold">
            Aucun suffrage compilé pour ces critères.
          </p>
        ) : (
          <div className="space-y-2">
            {classementPartis.map((p, idx) => {
              const pct =
                totalExprimesCompiles > 0
                  ? ((p.voix / totalExprimesCompiles) * 100).toFixed(2)
                  : '0.00';
              return (
                <div key={idx} className="p-3 rounded-xl border bg-slate-50 border-slate-200">
                  <div className="flex justify-between items-center text-xs font-black mb-1.5">
                    <span>{p.sigle} — {p.nom_parti}</span>
                    <span className="font-mono text-emerald-700">
                      {p.voix.toLocaleString('fr-FR')} voix ({pct}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, parseFloat(pct))}%`,
                        backgroundColor: p.est_parti_client ? '#d97706' : '#2563eb',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Tableau remontées */}
      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl">
        <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 flex justify-between items-center">
          <span className="font-black text-slate-900 uppercase text-xs">
            📋 REMONTÉES PAR BUREAU DE VOTE ({pvScrutinFiltres.length})
          </span>
        </div>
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
                const demandeEnCours = pv.demande_reouverture_statut === 'EN_ATTENTE';
                let badgeStatut = 'bg-amber-50 text-amber-700 border-amber-300';
                if (pv.statut_validation === 'VALIDE')
                  badgeStatut = 'bg-emerald-50 text-emerald-700 border-emerald-300';
                if (pv.statut_validation === 'CONTESTE')
                  badgeStatut = 'bg-red-50 text-red-700 border-red-300';

                return (
                  <tr key={pv.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <span className="font-black text-slate-900 block uppercase">
                        {bv ? bv.nom_bureau : `Bureau #${pv.id_bureau}`}
                      </span>
                      <span className="text-[10px] text-slate-600 block">
                        {bv ? `${bv.commune} • ${bv.centre_vote || ''}` : ''}
                      </span>
                    </td>
                    <td className="p-3 text-center font-mono font-black">
                      {pv.votants_pv} / {pv.inscrits_pv}
                    </td>
                    <td className="p-3 text-center space-y-1">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-full border text-[9px] font-black uppercase ${badgeStatut}`}
                      >
                        {pv.statut_validation}
                      </span>
                      {demandeEnCours && (
                        <span className="block bg-amber-100 text-amber-950 border border-amber-400 px-2 py-0.5 rounded-full text-[8.5px] font-black uppercase">
                          📩 Réouverture demandée
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => ouvrirAuditPv(pv)}
                        className="bg-slate-100 hover:bg-slate-200 border border-slate-300 font-black px-3 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer"
                      >
                        📄 {peutAuditerPv ? 'Vérifier le PV' : 'Consulter le PV'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modale Audit */}
      {pvEnAudit && (
        <div className="fixed inset-0 bg-slate-950/80 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-300 w-full max-w-5xl max-h-[92vh] overflow-hidden flex flex-col">
            <div className="bg-slate-900 text-white px-4 py-3.5 flex justify-between items-center">
              <div>
                <h4 className="font-black uppercase text-xs">🔍 AUDIT &amp; VÉRIFICATION DU PV</h4>
                <p className="text-[10px] text-slate-300">
                  Scrutateur : <strong>{pvEnAudit.nom_scrutateur}</strong> • PV #{pvEnAudit.id}
                </p>
              </div>
              <button
                type="button"
                onClick={fermerAuditPv}
                className="text-slate-300 hover:text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              {pvEnAudit.demande_reouverture_statut === 'EN_ATTENTE' && (
                <div className="bg-amber-50 border-2 border-amber-400 rounded-xl p-3.5 space-y-2">
                  <div className="font-black uppercase text-xs text-amber-950">
                    📩 Requête de réouverture motivée (par {pvEnAudit.demande_reouverture_par || 'Scrutateur'})
                  </div>
                  <p className="text-xs text-slate-800 bg-white border border-amber-200 rounded-lg p-2.5">
                    {pvEnAudit.demande_reouverture_motif || 'Aucun motif précisé.'}
                  </p>
                  <input
                    type="text"
                    disabled={!peutAuditerPv}
                    value={motifDecisionReouvertureInput}
                    onChange={(e) => setMotifDecisionReouvertureInput(e.target.value)}
                    placeholder="Commentaire de décision du QG (optionnel)..."
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs"
                  />
                  {peutAuditerPv && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={sauvegardeEnCours}
                        onClick={() => traiterDemandeReouvertureQg(pvEnAudit, 'REFUSEE')}
                        className="flex-1 bg-rose-600 hover:bg-rose-500 text-white font-black py-2 rounded-lg text-[10px] uppercase cursor-pointer"
                      >
                        🛑 Refuser la réouverture
                      </button>
                      <button
                        type="button"
                        disabled={sauvegardeEnCours}
                        onClick={() => traiterDemandeReouvertureQg(pvEnAudit, 'ACCEPTEE')}
                        className="flex-1 bg-blue-600 hover:bg-blue-500 text-white font-black py-2 rounded-lg text-[10px] uppercase cursor-pointer"
                      >
                        🔓 Accepter et réouvrir le PV
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div className="grid grid-cols-4 gap-2 text-center bg-slate-50 p-2.5 rounded-xl border">
                    <div>Inscrits : <strong>{pvEnAudit.inscrits_pv}</strong></div>
                    <div>Votants : <strong>{pvEnAudit.votants_pv}</strong></div>
                    <div>Nuls : <strong>{pvEnAudit.bulletins_nuls}</strong></div>
                    <div>Exprimés : <strong>{pvEnAudit.suffrages_exprimes}</strong></div>
                  </div>
                  <div className="border rounded-xl overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-100 font-black uppercase text-[9.5px]">
                          <th className="p-2.5 text-left">Liste / Parti</th>
                          <th className="p-2.5 text-right">Voix</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {(Array.isArray(pvEnAudit.detail_voix) ? pvEnAudit.detail_voix : []).map(
                          (d, i) => (
                            <tr key={i}>
                              <td className="p-2.5">{d.sigle} — {d.nom_parti}</td>
                              <td className="p-2.5 text-right font-mono font-black">{d.voix}</td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div>
                    <label className="block font-black text-[9.5px] text-red-700 uppercase mb-1">
                      Motif de contestation (si rejeté) :
                    </label>
                    <input
                      type="text"
                      disabled={!peutAuditerPv}
                      value={motifContestationInput}
                      onChange={(e) => setMotifContestationInput(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs"
                    />
                  </div>
                </div>

                <div>
                  {pvEnAudit.url_pv_pdf ? (
                    <iframe
                      src={pvEnAudit.url_pv_pdf}
                      title="PV PDF"
                      className="w-full min-h-[280px] rounded-xl border"
                    />
                  ) : (
                    <div className="min-h-[240px] bg-amber-50 border border-amber-300 rounded-xl flex items-center justify-center p-4 text-xs font-bold text-amber-900">
                      ⚠️ Aucun PDF scanné rattaché.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="bg-slate-100 p-3.5 border-t flex gap-2.5">
              {peutAuditerPv ? (
                <>
                  <button
                    type="button"
                    disabled={sauvegardeEnCours}
                    onClick={() => changerStatutPvQg(pvEnAudit, 'CONTESTE')}
                    className="flex-1 bg-red-600 hover:bg-red-500 text-white font-black py-2.5 rounded-xl text-xs uppercase cursor-pointer"
                  >
                    🚨 Contester / Rejeter
                  </button>
                  <button
                    type="button"
                    disabled={sauvegardeEnCours}
                    onClick={() => changerStatutPvQg(pvEnAudit, 'VALIDE')}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2.5 rounded-xl text-xs uppercase cursor-pointer"
                  >
                    ✅ Valider le PV
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={fermerAuditPv}
                  className="flex-1 bg-slate-800 text-white font-black py-2.5 rounded-xl text-xs uppercase cursor-pointer"
                >
                  Fermer
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full text-center space-y-4">
            <p className="text-xs font-bold text-slate-800">{notificationMsg.texte}</p>
            <button
              type="button"
              onClick={() => setNotificationMsg(null)}
              className="w-full bg-red-600 text-white font-black py-2 rounded-xl text-xs uppercase cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}