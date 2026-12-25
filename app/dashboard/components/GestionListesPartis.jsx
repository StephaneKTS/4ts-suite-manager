'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const CODES_SCRUTIN_CONNUS = [
  'PRESIDENTIEL',
  'PRESIDENTIELLE',
  'LEGISLATIF',
  'LEGISLATIVES',
  'MUNICIPAL',
  'MUNICIPALES',
  'REGIONAL',
  'REGIONALES',
  'SENATORIAL',
  'REFERENDUM',
  'GENERAL',
  'AUTRE',
];

const normaliserCodeScrutin = (val) =>
  String(val || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

const estErreurContrainteTypeScrutin = (err) => {
  const texte = `${err?.message || ''} ${err?.details || ''} ${err?.hint || ''}`.toLowerCase();
  return (
    texte.includes('electorat_listes_candidates_type_scrutin_check') ||
    (texte.includes('check constraint') && texte.includes('type_scrutin'))
  );
};

const genererCandidatsTypeScrutin = (scrutinObj, codeActif) => {
  const candidats = [];
  const ajouter = (val) => {
    const norm = normaliserCodeScrutin(val);
    if (norm && !candidats.includes(norm)) candidats.push(norm);
  };

  ajouter(scrutinObj?.type_scrutin);
  ajouter(scrutinObj?.code_scrutin);
  ajouter(codeActif);
  ajouter(scrutinObj?.categorie);

  const texteRef = `${codeActif || ''} ${scrutinObj?.code_scrutin || ''} ${scrutinObj?.nom_scrutin || ''}`
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (texteRef.includes('PRES')) {
    ajouter('PRESIDENTIEL');
    ajouter('PRESIDENTIELLE');
  }
  if (texteRef.includes('LEG') || texteRef.includes('DEPUT')) {
    ajouter('LEGISLATIF');
    ajouter('LEGISLATIVES');
  }
  if (texteRef.includes('MUN') || texteRef.includes('COMMUN')) {
    ajouter('MUNICIPAL');
    ajouter('MUNICIPALES');
  }
  if (texteRef.includes('REG')) {
    ajouter('REGIONAL');
    ajouter('REGIONALES');
  }
  if (texteRef.includes('SEN')) {
    ajouter('SENATORIAL');
  }
  if (texteRef.includes('REF')) {
    ajouter('REFERENDUM');
  }

  CODES_SCRUTIN_CONNUS.forEach(ajouter);
  return candidats;
};

const formaterBureauComplet = (bv) => {
  if (!bv) return { titre: '', geo: '', centre: '', resume: '' };
  const geo = [bv.region, bv.departement, bv.arrondissement, bv.commune]
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .join(' › ');
  const centre = bv.centre_vote ? `Centre : ${bv.centre_vote}` : '';
  const nom = bv.nom_bureau || 'Bureau';
  const code = bv.code_bureau ? `(${bv.code_bureau})` : '';
  return {
    titre: `${nom} ${code}`.trim(),
    geo,
    centre,
    resume: [geo, centre, `${nom} ${code}`.trim()].filter(Boolean).join(' • '),
  };
};

// Par défaut : aucun bureau pré-coché, la liste reste ouverte pour sélection distincte ou globale
const creerScopeParDefaut = () => ({ tous: false, bureauxIds: [] });

const normaliserEtatPartiPourComparaison = (etat) => {
  const codes = [...new Set((etat?.scrutins_codes || []).filter(Boolean))].sort();
  const scopesNorm = {};
  codes.forEach((code) => {
    const sc = etat?.scopes_par_scrutin?.[code] || creerScopeParDefaut();
    const ids = [...new Set((sc.bureauxIds || []).map(String))].sort();
    scopesNorm[code] = {
      tous: Boolean(sc.tous) && ids.length === 0,
      bureauxIds: sc.tous ? [] : ids,
    };
  });

  return JSON.stringify({
    scrutins_codes: codes,
    sigle_parti: String(etat?.sigle_parti || '').trim().toUpperCase(),
    nom_parti: String(etat?.nom_parti || '').trim().toUpperCase(),
    couleur_hex: String(etat?.couleur_hex || '#ea580c').trim().toLowerCase(),
    est_parti_client: Boolean(etat?.est_parti_client),
    scopes_par_scrutin: scopesNorm,
  });
};

export default function GestionListesPartis({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const moduleActuel = 'ELECTORAT';

  const [scrutins, setScrutins] = useState([]);
  const [typeScrutinActif, setTypeScrutinActif] = useState('');
  const [bureauxVote, setBureauxVote] = useState([]);

  // Structure distincte : { [partiId]: { [codeScrutin]: { tous: boolean, bureauxIds: string[] } } }
  const [rattachementsParScrutinMap, setRattachementsParScrutinMap] = useState({});
  const [scrutinsPartiMap, setScrutinsPartiMap] = useState({}); // { [partiId]: string[] }
  const [pivotDisponible, setPivotDisponible] = useState(true);
  const [pivotScrutinsDisponible, setPivotScrutinsDisponible] = useState(true);

  const [listesCandidates, setListesCandidates] = useState([]);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);

  const [modaleAjoutOuverte, setModaleAjoutOuverte] = useState(false);
  const [partiEnCoursEdition, setPartiEnCoursEdition] = useState(null);
  const [snapshotInitialParti, setSnapshotInitialParti] = useState('');
  const [notificationMsg, setNotificationMsg] = useState(null);
  const [filtreBureauModal, setFiltreBureauModal] = useState('');
  const [ongletScrutinModal, setOngletScrutinModal] = useState('');

  const [nouveauParti, setNouveauParti] = useState({
    scrutins_codes: [],
    nom_parti: '',
    sigle_parti: '',
    couleur_hex: '#ea580c',
    est_parti_client: false,
    scopes_par_scrutin: {},
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');
      let sessionEntId = null;
      try {
        const userStr =
          localStorage.getItem('user_session') ||
          localStorage.getItem('4ts_user') ||
          localStorage.getItem('utilisateur');
        if (userStr) {
          const parsed = JSON.parse(userStr);
          sessionEntId = parsed.id_entreprise || parsed.entreprise_id;
        }
      } catch (e) {}

      if (entParam) setEntrepriseId(entParam);
      else if (sessionEntId && (!propEntrepriseId || propEntrepriseId === '4TS-234321'))
        setEntrepriseId(sessionEntId);
      else if (propEntrepriseId) setEntrepriseId(propEntrepriseId);
    }
  }, [propEntrepriseId]);

  const bureauxById = useMemo(() => {
    const map = {};
    bureauxVote.forEach((bv) => {
      if (bv?.id) map[bv.id] = bv;
    });
    return map;
  }, [bureauxVote]);

  const chargerDonnees = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    const scrutinsLocaux = localSync.recupererDonneesLocales(`electorat_scrutins_${currentEntId}`) || [];
    const actifsLocaux = scrutinsLocaux.filter((s) => s.est_actif !== false);
    if (actifsLocaux.length > 0) {
      setScrutins(actifsLocaux);
      setTypeScrutinActif((prev) =>
        actifsLocaux.some((s) => s.code_scrutin === prev) ? prev : actifsLocaux[0].code_scrutin
      );
    }

    const listesLocales = localSync.recupererDonneesLocales(`electorat_listes_${currentEntId}`);
    if (listesLocales) setListesCandidates(listesLocales);

    const bvLocaux = localSync.recupererDonneesLocales(`electorat_bv_${currentEntId}`);
    if (Array.isArray(bvLocaux)) setBureauxVote(bvLocaux);

    const rattScrutinLocaux = localSync.recupererObjetLocal?.(
      `electorat_rattachements_bv_scrutin_${currentEntId}`,
      { ignorerExpiration: true }
    );
    if (rattScrutinLocaux && typeof rattScrutinLocaux === 'object') {
      setRattachementsParScrutinMap(rattScrutinLocaux);
    }

    const scrutinsPartiLocaux = localSync.recupererObjetLocal?.(
      `electorat_rattachements_scrutins_${currentEntId}`,
      { ignorerExpiration: true }
    );
    if (scrutinsPartiLocaux && typeof scrutinsPartiLocaux === 'object') {
      setScrutinsPartiMap(scrutinsPartiLocaux);
    }

    try {
      const [resScrutins, resListes, resBv] = await Promise.all([
        supabase
          .from('electorat_scrutins')
          .select('*')
          .eq('id_entreprise', currentEntId)
          .eq('est_actif', true)
          .order('created_at', { ascending: false }),
        supabase
          .from('electorat_listes_candidates')
          .select('*')
          .eq('id_entreprise', currentEntId)
          .order('ordre_affichage', { ascending: true }),
        supabase
          .from('electorat_bureaux_vote')
          .select('id, region, departement, arrondissement, commune, centre_vote, nom_bureau, code_bureau')
          .eq('id_entreprise', currentEntId)
          .order('region', { ascending: true })
          .order('departement', { ascending: true })
          .order('arrondissement', { ascending: true })
          .order('nom_bureau', { ascending: true }),
      ]);

      if (resScrutins.data) {
        setScrutins(resScrutins.data);
        localSync.sauvegarderDonneesLocales(`electorat_scrutins_${currentEntId}`, resScrutins.data);
        setTypeScrutinActif((prev) => {
          if (resScrutins.data.some((s) => s.code_scrutin === prev)) return prev;
          return resScrutins.data[0]?.code_scrutin || '';
        });
      }

      if (resListes.data) {
        setListesCandidates(resListes.data);
        localSync.sauvegarderDonneesLocales(`electorat_listes_${currentEntId}`, resListes.data);
      }

      if (resBv.data) {
        setBureauxVote(resBv.data);
        localSync.sauvegarderDonneesLocales(`electorat_bv_${currentEntId}`, resBv.data);
      }

      const [resPivotBv, resPivotScrutins] = await Promise.all([
        supabase
          .from('electorat_bureau_partis')
          .select('parti_id, bureau_id, scrutin_code')
          .eq('id_entreprise', currentEntId),
        supabase
          .from('electorat_listes_scrutins')
          .select('parti_id, scrutin_code')
          .eq('id_entreprise', currentEntId),
      ]);

      if (!resPivotBv.error && Array.isArray(resPivotBv.data)) {
        setPivotDisponible(true);
        const mapCloud = {};
        resPivotBv.data.forEach((row) => {
          if (!row?.parti_id || !row?.bureau_id) return;
          const codeKey = String(row.scrutin_code || '').trim() || '__LEGACY__';
          if (!mapCloud[row.parti_id]) mapCloud[row.parti_id] = {};
          if (!mapCloud[row.parti_id][codeKey]) {
            mapCloud[row.parti_id][codeKey] = { tous: false, bureauxIds: [] };
          }
          if (!mapCloud[row.parti_id][codeKey].bureauxIds.includes(row.bureau_id)) {
            mapCloud[row.parti_id][codeKey].bureauxIds.push(row.bureau_id);
          }
        });

        setRattachementsParScrutinMap((prev) => {
          const fusion = { ...prev };
          Object.entries(mapCloud).forEach(([partiId, scopes]) => {
            const existant = fusion[partiId] || {};
            const nextPartiScopes = { ...existant };
            Object.entries(scopes).forEach(([codeKey, scCloud]) => {
              const codeNorm = normaliserCodeScrutin(codeKey);
              const cleExistante =
                Object.keys(nextPartiScopes).find(
                  (k) => k === codeKey || normaliserCodeScrutin(k) === codeNorm
                ) || codeKey;
              nextPartiScopes[cleExistante] = scCloud;
            });
            fusion[partiId] = nextPartiScopes;
          });
          localSync.sauvegarderObjetLocal?.(
            `electorat_rattachements_bv_scrutin_${currentEntId}`,
            fusion
          );
          return fusion;
        });
      } else {
        setPivotDisponible(false);
      }

      if (!resPivotScrutins.error && Array.isArray(resPivotScrutins.data)) {
        setPivotScrutinsDisponible(true);
        const mapScrutinsCloud = {};
        resPivotScrutins.data.forEach((row) => {
          if (!row?.parti_id || !row?.scrutin_code) return;
          if (!mapScrutinsCloud[row.parti_id]) mapScrutinsCloud[row.parti_id] = [];
          if (!mapScrutinsCloud[row.parti_id].includes(row.scrutin_code)) {
            mapScrutinsCloud[row.parti_id].push(row.scrutin_code);
          }
        });
        setScrutinsPartiMap((prev) => {
          const fusion = { ...prev };
          Object.entries(mapScrutinsCloud).forEach(([partiId, codesCloud]) => {
            const codesLocaux = fusion[partiId] || [];
            fusion[partiId] = codesCloud.length > 0 ? codesCloud : codesLocaux;
          });
          localSync.sauvegarderObjetLocal?.(
            `electorat_rattachements_scrutins_${currentEntId}`,
            fusion
          );
          return fusion;
        });
      } else {
        setPivotScrutinsDisponible(false);
      }
    } catch (err) {
      console.error('Mode hors-ligne actif :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId) chargerDonnees();
  }, [entrepriseId]);

  const scrutinCourant = scrutins.find((s) => s.code_scrutin === typeScrutinActif) || null;

  const obtenirScrutinsParti = (parti) => {
    const depuisMap = scrutinsPartiMap[parti.id] || [];
    const depuisChamp = Array.isArray(parti.scrutins_codes) ? parti.scrutins_codes : [];
    const fusion = [...new Set([...depuisMap, ...depuisChamp, parti.type_scrutin].filter(Boolean))];
    return fusion;
  };

  const obtenirScopePartiPourScrutin = (partiId, codeScrutin) => {
    const parParti = rattachementsParScrutinMap[partiId] || {};
    const codeNorm = normaliserCodeScrutin(codeScrutin);
    const exact =
      parParti[codeScrutin] ||
      parParti[codeNorm] ||
      Object.entries(parParti).find(([k]) => normaliserCodeScrutin(k) === codeNorm)?.[1];
    if (exact) {
      return {
        tous: Boolean(exact.tous) && (!exact.bureauxIds || exact.bureauxIds.length === 0),
        bureauxIds: Array.isArray(exact.bureauxIds) ? exact.bureauxIds : [],
      };
    }
    if (parParti.__LEGACY__) {
      return {
        tous: Boolean(parParti.__LEGACY__.tous),
        bureauxIds: Array.isArray(parParti.__LEGACY__.bureauxIds)
          ? parParti.__LEGACY__.bureauxIds
          : [],
      };
    }
    return { tous: true, bureauxIds: [] };
  };

  const ouvrirModalAjout = () => {
    if (!typeScrutinActif) {
      return setNotificationMsg({
        type: 'erreur',
        texte: 'Créez d’abord un scrutin actif dans l’écran Scrutins Électoraux.',
      });
    }
    const etatInitial = {
      scrutins_codes: [typeScrutinActif],
      nom_parti: '',
      sigle_parti: '',
      couleur_hex: '#ea580c',
      est_parti_client: false,
      scopes_par_scrutin: {
        [typeScrutinActif]: creerScopeParDefaut(),
      },
    };
    setPartiEnCoursEdition(null);
    setFiltreBureauModal('');
    setOngletScrutinModal(typeScrutinActif);
    setNouveauParti(etatInitial);
    setSnapshotInitialParti(normaliserEtatPartiPourComparaison(etatInitial));
    setModaleAjoutOuverte(true);
  };

  const ouvrirModalEdition = (parti) => {
    const codesParti = obtenirScrutinsParti(parti);
    const codesInit = codesParti.length > 0 ? codesParti : [typeScrutinActif].filter(Boolean);
    const scopesInit = {};
    codesInit.forEach((code) => {
      scopesInit[code] = obtenirScopePartiPourScrutin(parti.id, code);
    });
    const scrutinInitial = codesInit.includes(typeScrutinActif)
      ? typeScrutinActif
      : codesInit[0] || '';

    const etatInitial = {
      scrutins_codes: codesInit,
      nom_parti: parti.nom_parti || '',
      sigle_parti: parti.sigle_parti || '',
      couleur_hex: parti.couleur_hex || '#ea580c',
      est_parti_client: parti.est_parti_client || false,
      scopes_par_scrutin: scopesInit,
    };

    setPartiEnCoursEdition(parti);
    setFiltreBureauModal('');
    setOngletScrutinModal(scrutinInitial);
    setNouveauParti(etatInitial);
    setSnapshotInitialParti(normaliserEtatPartiPourComparaison(etatInitial));
    setModaleAjoutOuverte(true);
  };

  const basculerScrutinSelectionne = (codeScrutin) => {
    setNouveauParti((prev) => {
      const existe = prev.scrutins_codes.includes(codeScrutin);
      if (existe) {
        const nextCodes = prev.scrutins_codes.filter((c) => c !== codeScrutin);
        const nextScopes = { ...prev.scopes_par_scrutin };
        delete nextScopes[codeScrutin];
        if (ongletScrutinModal === codeScrutin) {
          setOngletScrutinModal(nextCodes[0] || '');
        }
        return { ...prev, scrutins_codes: nextCodes, scopes_par_scrutin: nextScopes };
      }
      const nextCodes = [...prev.scrutins_codes, codeScrutin];
      const existantScope =
        prev.scopes_par_scrutin[codeScrutin] ||
        (partiEnCoursEdition
          ? obtenirScopePartiPourScrutin(partiEnCoursEdition.id, codeScrutin)
          : creerScopeParDefaut());
      const nextScopes = {
        ...prev.scopes_par_scrutin,
        [codeScrutin]: existantScope,
      };
      setOngletScrutinModal(codeScrutin);
      return { ...prev, scrutins_codes: nextCodes, scopes_par_scrutin: nextScopes };
    });
  };

  const activerOngletScrutinModal = (code) => {
    setOngletScrutinModal(code);
    setNouveauParti((prev) => {
      const courant = prev.scopes_par_scrutin[code];
      if (!courant) {
        return {
          ...prev,
          scopes_par_scrutin: {
            ...prev.scopes_par_scrutin,
            [code]: partiEnCoursEdition
              ? obtenirScopePartiPourScrutin(partiEnCoursEdition.id, code)
              : creerScopeParDefaut(),
          },
        };
      }
      return prev;
    });
  };

  const scrutinActifModal =
    nouveauParti.scrutins_codes.includes(ongletScrutinModal)
      ? ongletScrutinModal
      : nouveauParti.scrutins_codes[0] || '';

  const scopeActifModal =
    nouveauParti.scopes_par_scrutin[scrutinActifModal] || creerScopeParDefaut();

  const setTousBureauxPourScrutinActif = (tous) => {
    if (!scrutinActifModal) return;
    setNouveauParti((prev) => ({
      ...prev,
      scopes_par_scrutin: {
        ...prev.scopes_par_scrutin,
        [scrutinActifModal]: {
          tous,
          bureauxIds: tous ? [] : prev.scopes_par_scrutin[scrutinActifModal]?.bureauxIds || [],
        },
      },
    }));
  };

  const basculerBureauPourScrutinActif = (bureauId) => {
    if (!scrutinActifModal) return;
    setNouveauParti((prev) => {
      const courant = prev.scopes_par_scrutin[scrutinActifModal] || creerScopeParDefaut();
      const existe = courant.bureauxIds.includes(bureauId);
      const nextIds = existe
        ? courant.bureauxIds.filter((id) => id !== bureauId)
        : [...courant.bureauxIds, bureauId];
      return {
        ...prev,
        scopes_par_scrutin: {
          ...prev.scopes_par_scrutin,
          [scrutinActifModal]: {
            tous: false,
            bureauxIds: nextIds,
          },
        },
      };
    });
  };

  const bureauxFiltresModal = useMemo(() => {
    const q = filtreBureauModal.trim().toLowerCase();
    if (!q) return bureauxVote;
    return bureauxVote.filter((b) =>
      `${b.region || ''} ${b.departement || ''} ${b.arrondissement || ''} ${b.commune || ''} ${
        b.centre_vote || ''
      } ${b.nom_bureau || ''} ${b.code_bureau || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [bureauxVote, filtreBureauModal]);

  const toutCocherFiltres = () => {
    if (!scrutinActifModal) return;
    const idsFiltres = bureauxFiltresModal.map((b) => b.id).filter(Boolean);
    setNouveauParti((prev) => {
      const courant = prev.scopes_par_scrutin[scrutinActifModal] || creerScopeParDefaut();
      return {
        ...prev,
        scopes_par_scrutin: {
          ...prev.scopes_par_scrutin,
          [scrutinActifModal]: {
            tous: false,
            bureauxIds: [...new Set([...courant.bureauxIds, ...idsFiltres])],
          },
        },
      };
    });
  };

  const toutDecocherFiltres = () => {
    if (!scrutinActifModal) return;
    const idsFiltres = new Set(bureauxFiltresModal.map((b) => b.id));
    setNouveauParti((prev) => {
      const courant = prev.scopes_par_scrutin[scrutinActifModal] || creerScopeParDefaut();
      return {
        ...prev,
        scopes_par_scrutin: {
          ...prev.scopes_par_scrutin,
          [scrutinActifModal]: {
            tous: false,
            bureauxIds: courant.bureauxIds.filter((id) => !idsFiltres.has(id)),
          },
        },
      };
    });
  };

  const formulaireValide = useMemo(() => {
    const codes =
      nouveauParti.scrutins_codes.length > 0
        ? nouveauParti.scrutins_codes
        : [typeScrutinActif].filter(Boolean);
    if (
      !String(nouveauParti.sigle_parti || '').trim() ||
      !String(nouveauParti.nom_parti || '').trim() ||
      codes.length === 0
    ) {
      return false;
    }
    return codes.every((code) => {
      const sc = nouveauParti.scopes_par_scrutin[code] || creerScopeParDefaut();
      return sc.tous || (Array.isArray(sc.bureauxIds) && sc.bureauxIds.length > 0);
    });
  }, [nouveauParti, typeScrutinActif]);

  const aDesModifications = useMemo(() => {
    const etatActuel = normaliserEtatPartiPourComparaison(nouveauParti);
    if (!partiEnCoursEdition) {
      const aSaisiInfo =
        Boolean(String(nouveauParti.sigle_parti || '').trim()) ||
        Boolean(String(nouveauParti.nom_parti || '').trim()) ||
        Boolean(nouveauParti.est_parti_client) ||
        Object.values(nouveauParti.scopes_par_scrutin || {}).some(
          (sc) => sc?.tous || (sc?.bureauxIds && sc.bureauxIds.length > 0)
        );
      return aSaisiInfo && etatActuel !== snapshotInitialParti;
    }
    return etatActuel !== snapshotInitialParti;
  }, [nouveauParti, partiEnCoursEdition, snapshotInitialParti]);

  const peutEnregistrerOuModifier = !sauvegardeEnCours && formulaireValide && aDesModifications;

  const executerEcritureAvecRepliContrainte = async (
    payloadBase,
    scrutinObj,
    codeCible,
    idEdition = null
  ) => {
    const candidats = genererCandidatsTypeScrutin(scrutinObj, codeCible);
    const essais = candidats.length > 0 ? candidats : [normaliserCodeScrutin(codeCible) || 'AUTRE'];

    let derniereErreur = null;

    for (let i = 0; i < essais.length; i++) {
      const candidateType = essais[i];
      const payloadEssai = {
        ...payloadBase,
        type_scrutin: candidateType,
      };

      const req = idEdition
        ? await supabase
            .from('electorat_listes_candidates')
            .update(payloadEssai)
            .eq('id', idEdition)
            .select()
            .single()
        : await supabase
            .from('electorat_listes_candidates')
            .insert([payloadEssai])
            .select()
            .single();

      if (!req.error) {
        return { data: req.data, typeUtilise: candidateType };
      }

      derniereErreur = req.error;
      if (!estErreurContrainteTypeScrutin(req.error)) {
        break;
      }
    }

    throw derniereErreur;
  };

  const synchroniserRattachementsParScrutin = async (
    currentEntId,
    partiId,
    codesScrutins,
    scopesMap
  ) => {
    const scopesPropres = {};
    codesScrutins.forEach((code) => {
      const sc = scopesMap[code] || creerScopeParDefaut();
      scopesPropres[code] = {
        tous: Boolean(sc.tous) && (!sc.bureauxIds || sc.bureauxIds.length === 0),
        bureauxIds: sc.tous ? [] : [...new Set(sc.bureauxIds || [])],
      };
    });

    const nextMap = { ...rattachementsParScrutinMap, [partiId]: scopesPropres };
    setRattachementsParScrutinMap(nextMap);
    localSync.sauvegarderObjetLocal?.(
      `electorat_rattachements_bv_scrutin_${currentEntId}`,
      nextMap
    );

    if (!pivotDisponible) {
      return { okCloud: false, erreur: 'Table electorat_bureau_partis indisponible' };
    }

    try {
      const { error: delErr } = await supabase
        .from('electorat_bureau_partis')
        .delete()
        .eq('id_entreprise', currentEntId)
        .eq('parti_id', partiId);
      if (delErr) throw delErr;

      const rows = [];
      codesScrutins.forEach((code) => {
        const sc = scopesPropres[code];
        if (!sc?.tous && Array.isArray(sc?.bureauxIds) && sc.bureauxIds.length > 0) {
          sc.bureauxIds.forEach((bureauId) => {
            rows.push({
              id_entreprise: currentEntId,
              bureau_id: bureauId,
              parti_id: partiId,
              scrutin_code: code,
            });
          });
        }
      });

      if (rows.length > 0) {
        const { error: insErr } = await supabase.from('electorat_bureau_partis').insert(rows);
        if (insErr) throw insErr;
      }

      return { okCloud: true };
    } catch (e) {
      setPivotDisponible(false);
      return { okCloud: false, erreur: e.message };
    }
  };

  const synchroniserScrutinsParti = async (currentEntId, partiId, codesScrutins) => {
    const codesFinal = [...new Set(codesScrutins.filter(Boolean))];
    const nextMap = { ...scrutinsPartiMap, [partiId]: codesFinal };
    setScrutinsPartiMap(nextMap);
    localSync.sauvegarderObjetLocal?.(`electorat_rattachements_scrutins_${currentEntId}`, nextMap);

    if (!pivotScrutinsDisponible) {
      return { okCloud: false, erreur: 'Table electorat_listes_scrutins indisponible' };
    }

    try {
      const { error: delErr } = await supabase
        .from('electorat_listes_scrutins')
        .delete()
        .eq('id_entreprise', currentEntId)
        .eq('parti_id', partiId);
      if (delErr) throw delErr;

      if (codesFinal.length > 0) {
        const rows = codesFinal.map((code) => ({
          id_entreprise: currentEntId,
          parti_id: partiId,
          scrutin_code: code,
        }));
        const { error: insErr } = await supabase.from('electorat_listes_scrutins').insert(rows);
        if (insErr) throw insErr;
      }

      return { okCloud: true };
    } catch (e) {
      setPivotScrutinsDisponible(false);
      return { okCloud: false, erreur: e.message };
    }
  };

  const sauvegarderParti = async (e) => {
    e.preventDefault();
    if (!peutEnregistrerOuModifier) return;

    const codesSelectionnes =
      nouveauParti.scrutins_codes.length > 0
        ? nouveauParti.scrutins_codes
        : [typeScrutinActif].filter(Boolean);

    if (!nouveauParti.sigle_parti || !nouveauParti.nom_parti || codesSelectionnes.length === 0) {
      return setNotificationMsg({
        type: 'erreur',
        texte: 'Sélectionnez au moins une élection / scrutin de participation.',
      });
    }

    for (const code of codesSelectionnes) {
      const sc = nouveauParti.scopes_par_scrutin[code] || creerScopeParDefaut();
      if (!sc.tous && (!sc.bureauxIds || sc.bureauxIds.length === 0)) {
        const nomSc = scrutins.find((s) => s.code_scrutin === code)?.nom_scrutin || code;
        return setNotificationMsg({
          type: 'erreur',
          texte: `Pour le scrutin "${nomSc}", sélectionnez au moins un bureau ou cochez "Tous les bureaux du scrutin".`,
        });
      }
    }

    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const codePrincipal = codesSelectionnes.includes(typeScrutinActif)
      ? typeScrutinActif
      : codesSelectionnes[0];

    try {
      const scrutinPrincipalObj =
        scrutins.find((s) => s.code_scrutin === codePrincipal) || scrutinCourant;

      const payloadBase = {
        id_entreprise: currentEntId,
        module: moduleActuel,
        type_scrutin: normaliserCodeScrutin(scrutinPrincipalObj?.type_scrutin || codePrincipal),
        circonscription: 'NATIONALE',
        nom_parti: nouveauParti.nom_parti.trim().toUpperCase(),
        sigle_parti: nouveauParti.sigle_parti.trim().toUpperCase(),
        couleur_hex: nouveauParti.couleur_hex,
        est_parti_client: nouveauParti.est_parti_client,
        ordre_affichage: partiEnCoursEdition
          ? partiEnCoursEdition.ordre_affichage
          : listesCandidates.length + 1,
      };

      let partiSauvegarde;
      let resData;
      if (partiEnCoursEdition) {
        const { data } = await executerEcritureAvecRepliContrainte(
          payloadBase,
          scrutinPrincipalObj,
          codePrincipal,
          partiEnCoursEdition.id
        );
        partiSauvegarde = data;
        resData = listesCandidates.map((l) => (l.id === partiEnCoursEdition.id ? data : l));
      } else {
        const { data } = await executerEcritureAvecRepliContrainte(
          payloadBase,
          scrutinPrincipalObj,
          codePrincipal,
          null
        );
        partiSauvegarde = data;
        resData = [...listesCandidates, data];
      }

      let syncScrutins = { okCloud: true };
      let syncBv = { okCloud: true };

      if (partiSauvegarde?.id) {
        [syncScrutins, syncBv] = await Promise.all([
          synchroniserScrutinsParti(currentEntId, partiSauvegarde.id, codesSelectionnes),
          synchroniserRattachementsParScrutin(
            currentEntId,
            partiSauvegarde.id,
            codesSelectionnes,
            nouveauParti.scopes_par_scrutin
          ),
        ]);
      }

      setTypeScrutinActif(codePrincipal);
      setListesCandidates(resData);
      localSync.sauvegarderDonneesLocales(`electorat_listes_${currentEntId}`, resData);
      setModaleAjoutOuverte(false);
      setPartiEnCoursEdition(null);
      setSnapshotInitialParti('');

      await chargerDonnees();

      if (!syncScrutins.okCloud || !syncBv.okCloud) {
        setNotificationMsg({
          type: 'erreur',
          texte: `Parti enregistré, mais la synchronisation cloud des rattachements a échoué (${
            syncBv.erreur || syncScrutins.erreur
          }). Vérifiez les politiques RLS / contraintes de electorat_bureau_partis et electorat_listes_scrutins.`,
        });
      } else {
        setNotificationMsg({
          type: 'succes',
          texte: partiEnCoursEdition
            ? 'Parti et rattachements par scrutin mis à jour en base.'
            : 'Parti enregistré avec ses rattachements distincts en base.',
        });
      }
    } catch (err) {
      const messageDetaille = estErreurContrainteTypeScrutin(err)
        ? `Contrainte SQL type_scrutin rejetée (${codePrincipal}). Vérifiez la contrainte CHECK sur "electorat_listes_candidates" dans Supabase.`
        : err.message;
      setNotificationMsg({ type: 'erreur', texte: 'Erreur : ' + messageDetaille });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const supprimerParti = async (idParti) => {
    if (sauvegardeEnCours) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    try {
      const { error } = await supabase.from('electorat_listes_candidates').delete().eq('id', idParti);
      if (error) throw error;
      const maj = listesCandidates.filter((l) => l.id !== idParti);
      setListesCandidates(maj);
      localSync.sauvegarderDonneesLocales(`electorat_listes_${currentEntId}`, maj);

      const nextBvMap = { ...rattachementsParScrutinMap };
      delete nextBvMap[idParti];
      setRattachementsParScrutinMap(nextBvMap);
      localSync.sauvegarderObjetLocal?.(
        `electorat_rattachements_bv_scrutin_${currentEntId}`,
        nextBvMap
      );

      const nextScMap = { ...scrutinsPartiMap };
      delete nextScMap[idParti];
      setScrutinsPartiMap(nextScMap);
      localSync.sauvegarderObjetLocal?.(`electorat_rattachements_scrutins_${currentEntId}`, nextScMap);

      setModaleAjoutOuverte(false);
      setPartiEnCoursEdition(null);
      setSnapshotInitialParti('');
      setNotificationMsg({ type: 'succes', texte: 'Parti supprimé avec succès.' });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur suppression : ' + err.message });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const listesFiltrees = typeScrutinActif
    ? listesCandidates.filter((l) => {
        const codesAssocies = obtenirScrutinsParti(l);
        if (codesAssocies.includes(typeScrutinActif)) return true;
        if (l.type_scrutin === typeScrutinActif) return true;
        const candidats = genererCandidatsTypeScrutin(scrutinCourant, typeScrutinActif);
        return candidats.includes(normaliserCodeScrutin(l.type_scrutin));
      })
    : [];

  return (
    <div className="space-y-3 text-[11px] font-sans text-slate-100">
      <div className="bg-[#0b1329] px-4 py-3.5 rounded-xl border border-slate-700 shadow-md space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">🏳️</span>
            <div>
              <h3 className="font-black uppercase text-xs sm:text-sm text-white tracking-wider">
                LISTES &amp; PARTIS
              </h3>
              <p className="text-[10px] text-slate-300 mt-0.5">
                Configuration des partis politiques, élections de participation et bureaux distincts par scrutin
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={ouvrirModalAjout}
            disabled={!typeScrutinActif}
            className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black px-4 py-2 rounded-xl text-xs uppercase shadow-md transition cursor-pointer flex items-center gap-1.5"
          >
            <span>➕</span> AJOUTER UN PARTI
          </button>
        </div>

        {scrutins.length === 0 ? (
          <div className="bg-amber-950/50 border border-amber-500/40 text-amber-200 px-3 py-2 rounded-lg text-[10px] font-bold">
            Aucun scrutin actif créé. Créez d&apos;abord un scrutin dans l&apos;écran Scrutins Électoraux.
          </div>
        ) : (
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-700 w-fit overflow-x-auto max-w-full gap-1">
            {scrutins.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setTypeScrutinActif(s.code_scrutin)}
                className={`px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer whitespace-nowrap ${
                  typeScrutinActif === s.code_scrutin
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {s.nom_scrutin}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl text-slate-900">
        <div className="p-3.5 bg-slate-100 border-b border-slate-200 flex justify-between items-center">
          <span className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
            <span>📋</span> PARTIS EN LICE ({scrutinCourant ? scrutinCourant.nom_scrutin : 'AUCUN SCRUTIN'}) —{' '}
            {listesFiltrees.length}
          </span>
          {typeScrutinActif && (
            <span className="text-[10px] text-amber-700 font-extrabold uppercase bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
              Code : {typeScrutinActif}
            </span>
          )}
        </div>

        <div className="divide-y divide-slate-200 max-h-[68vh] overflow-y-auto">
          {!typeScrutinActif ? (
            <div className="p-8 text-center text-slate-500 font-bold">
              Créez d&apos;abord un scrutin dans l&apos;écran Scrutins Électoraux.
            </div>
          ) : listesFiltrees.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-bold">
              Aucune liste enregistrée pour ce scrutin.
            </div>
          ) : (
            listesFiltrees.map((l) => {
              const scopeActif = obtenirScopePartiPourScrutin(l.id, typeScrutinActif);
              const idsBv = scopeActif.tous ? [] : scopeActif.bureauxIds;
              const codesParti = obtenirScrutinsParti(l);
              const nomsScrutins = codesParti.map(
                (code) => scrutins.find((s) => s.code_scrutin === code)?.nom_scrutin || code
              );
              const bureauxDetails = idsBv
                .map((id) => ({ id, bv: bureauxById[id] }))
                .filter((item) => Boolean(item.bv));

              return (
                <div
                  key={l.id}
                  onClick={() => ouvrirModalEdition(l)}
                  className="p-3.5 flex justify-between items-start gap-3 hover:bg-amber-50/70 transition cursor-pointer"
                  title="Cliquer pour modifier ce parti"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span
                      className="w-5 h-5 rounded-full shrink-0 border border-slate-300 shadow-xs mt-0.5"
                      style={{ backgroundColor: l.couleur_hex || '#ea580c' }}
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <span className="font-black text-slate-900 uppercase text-xs block">
                        {l.sigle_parti} — {l.nom_parti}
                      </span>
                      <span className="text-[10px] text-slate-600 block font-semibold">
                        Scrutins : {nomsScrutins.length > 0 ? nomsScrutins.join(', ') : l.type_scrutin} •{' '}
                        {scrutinCourant?.nom_scrutin || typeScrutinActif} :{' '}
                        {scopeActif.tous
                          ? 'Tous les bureaux du scrutin'
                          : `${idsBv.length} bureau(x) rattaché(s)`}
                      </span>

                      {scopeActif.tous ? (
                        <div className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded text-[9px] font-bold">
                          <span>🌐</span> Tous les bureaux rattachés à ce scrutin
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {bureauxDetails.map(({ id, bv }) => {
                            const info = formaterBureauComplet(bv);
                            return (
                              <span
                                key={id}
                                className="inline-flex flex-col bg-amber-50/90 text-slate-800 border border-amber-200 rounded-md px-2 py-1 text-[9px] leading-tight"
                              >
                                <span className="font-black text-amber-900">{info.titre}</span>
                                {info.geo && <span className="text-slate-600">{info.geo}</span>}
                                {info.centre && <span className="text-slate-500">{info.centre}</span>}
                              </span>
                            );
                          })}
                          {idsBv.length > bureauxDetails.length && (
                            <span className="inline-flex items-center bg-slate-100 text-slate-600 border border-slate-200 rounded-md px-2 py-1 text-[9px] font-bold">
                              +{idsBv.length - bureauxDetails.length} bureau(x) non chargé(s)
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {l.est_parti_client && (
                      <span className="bg-amber-100 text-amber-800 border border-amber-300 font-black px-2.5 py-1 rounded-lg text-[9px] uppercase shadow-xs">
                        NOTRE PARTI
                      </span>
                    )}
                    <span className="text-slate-400 text-xs">✏️</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {modaleAjoutOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="bg-slate-100 px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h4 className="font-black text-slate-900 uppercase text-xs tracking-wider flex items-center gap-2">
                <span>{partiEnCoursEdition ? '✏️' : '➕'}</span>{' '}
                {partiEnCoursEdition ? 'MODIFIER LE PARTI / LISTE' : 'NOUVEAU PARTI / LISTE'}
              </h4>
              <button
                type="button"
                onClick={() => {
                  setModaleAjoutOuverte(false);
                  setPartiEnCoursEdition(null);
                  setSnapshotInitialParti('');
                }}
                className="text-slate-500 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 w-7 h-7 rounded-lg flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={sauvegarderParti} className="p-5 space-y-3.5 overflow-y-auto">
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black text-slate-800 uppercase">
                    Élections / Scrutins de participation * (plusieurs choix possibles)
                  </label>
                  <span className="text-[10px] font-bold text-amber-700">
                    {nouveauParti.scrutins_codes.length} sélectionné(s)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {scrutins.map((s) => {
                    const coche = nouveauParti.scrutins_codes.includes(s.code_scrutin);
                    return (
                      <label
                        key={s.id}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-[10px] cursor-pointer transition ${
                          coche
                            ? 'bg-amber-50 border-amber-400 text-slate-900 font-black'
                            : 'bg-white border-slate-200 text-slate-700 font-bold hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={coche}
                          onChange={() => basculerScrutinSelectionne(s.code_scrutin)}
                          className="accent-amber-600 w-4 h-4"
                        />
                        <span className="truncate">{s.nom_scrutin}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                    Sigle *
                  </label>
                  <input
                    type="text"
                    required
                    value={nouveauParti.sigle_parti}
                    onChange={(e) => setNouveauParti({ ...nouveauParti, sigle_parti: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-black uppercase text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                    Nom complet du parti *
                  </label>
                  <input
                    type="text"
                    required
                    value={nouveauParti.nom_parti}
                    onChange={(e) => setNouveauParti({ ...nouveauParti, nom_parti: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold uppercase text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 bg-slate-50 border border-slate-300 px-3 py-2 rounded-xl">
                  <span className="text-[10px] font-bold text-slate-700 uppercase">Couleur :</span>
                  <input
                    type="color"
                    value={nouveauParti.couleur_hex}
                    onChange={(e) => setNouveauParti({ ...nouveauParti, couleur_hex: e.target.value })}
                    className="w-6 h-6 bg-transparent border-0 cursor-pointer"
                  />
                </div>

                <label className="flex items-center gap-2 bg-amber-50 border border-amber-300 px-4 py-2 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={nouveauParti.est_parti_client}
                    onChange={(e) =>
                      setNouveauParti({ ...nouveauParti, est_parti_client: e.target.checked })
                    }
                    className="accent-amber-600 w-4 h-4"
                  />
                  <span className="font-black text-amber-800 text-[10px] uppercase">Notre Parti</span>
                </label>
              </div>

              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2.5">
                <div className="space-y-2">
                  <span className="text-[10px] font-black text-slate-800 uppercase block">
                    Rattachement distinct des bureaux de vote par élection
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {nouveauParti.scrutins_codes.map((code) => {
                      const nomSc = scrutins.find((s) => s.code_scrutin === code)?.nom_scrutin || code;
                      const sc = nouveauParti.scopes_par_scrutin[code] || creerScopeParDefaut();
                      const actif = code === scrutinActifModal;
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => activerOngletScrutinModal(code)}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase border transition cursor-pointer ${
                            actif
                              ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-50'
                          }`}
                        >
                          {nomSc} ({sc.tous ? 'Tous' : `${sc.bureauxIds?.length || 0} BV`})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {scrutinActifModal && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200">
                      <span className="text-[10px] font-bold text-slate-700">
                        Sélection pour :{' '}
                        <strong className="text-amber-800 uppercase">
                          {scrutins.find((s) => s.code_scrutin === scrutinActifModal)?.nom_scrutin ||
                            scrutinActifModal}
                        </strong>
                      </span>
                      <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={scopeActifModal.tous}
                          onChange={(e) => setTousBureauxPourScrutinActif(e.target.checked)}
                          className="accent-amber-600"
                        />
                        <span>Tous les bureaux du scrutin</span>
                      </label>
                    </div>

                    {!scopeActifModal.tous && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={filtreBureauModal}
                            onChange={(e) => setFiltreBureauModal(e.target.value)}
                            placeholder="Filtrer par région, département, arrondissement, centre ou bureau..."
                            className="flex-1 min-w-[220px] bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={toutCocherFiltres}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[10px] cursor-pointer"
                          >
                            Cocher filtrés
                          </button>
                          <button
                            type="button"
                            onClick={toutDecocherFiltres}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-[10px] cursor-pointer"
                          >
                            Décocher filtrés
                          </button>
                        </div>

                        <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
                          {bureauxFiltresModal.length === 0 ? (
                            <div className="p-3 text-center text-[10px] text-slate-500">
                              Aucun bureau disponible.
                            </div>
                          ) : (
                            bureauxFiltresModal.map((bv) => {
                              const coche = (scopeActifModal.bureauxIds || []).includes(bv.id);
                              const info = formaterBureauComplet(bv);
                              return (
                                <label
                                  key={bv.id}
                                  className="flex items-start justify-between gap-2 px-3 py-2 text-[10px] hover:bg-amber-50/60 cursor-pointer"
                                >
                                  <div className="flex items-start gap-2 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={coche}
                                      onChange={() => basculerBureauPourScrutinActif(bv.id)}
                                      className="accent-amber-600 mt-0.5"
                                    />
                                    <div className="min-w-0">
                                      <span className="font-black text-slate-900 block">
                                        {info.titre}
                                      </span>
                                      {info.geo && (
                                        <span className="text-slate-600 block font-medium">
                                          {info.geo}
                                        </span>
                                      )}
                                      {info.centre && (
                                        <span className="text-slate-500 block">{info.centre}</span>
                                      )}
                                    </div>
                                  </div>
                                  {bv.code_bureau && (
                                    <span className="text-amber-700 font-mono font-bold shrink-0">
                                      {bv.code_bureau}
                                    </span>
                                  )}
                                </label>
                              );
                            })
                          )}
                        </div>
                        <p className="text-[10px] text-amber-700 font-bold">
                          {(scopeActifModal.bureauxIds || []).length} bureau(x) sélectionné(s) pour ce scrutin
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2.5">
                {partiEnCoursEdition ? (
                  <button
                    type="button"
                    disabled={sauvegardeEnCours}
                    onClick={() => supprimerParti(partiEnCoursEdition.id)}
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-black text-xs uppercase shadow-md transition cursor-pointer"
                  >
                    Supprimer 🗑️
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setModaleAjoutOuverte(false);
                      setPartiEnCoursEdition(null);
                      setSnapshotInitialParti('');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs uppercase border border-slate-300 transition cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={!peutEnregistrerOuModifier}
                    className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black px-5 py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
                  >
                    {sauvegardeEnCours
                      ? 'Enregistrement...'
                      : partiEnCoursEdition
                        ? 'Modifier ✓'
                        : 'Enregistrer le Parti ✓'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-sm p-5 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto border ${
                notificationMsg.type === 'erreur'
                  ? 'bg-rose-100 border-rose-300 text-rose-600'
                  : 'bg-emerald-100 border-emerald-300 text-emerald-600'
              }`}
            >
              {notificationMsg.type === 'erreur' ? '❌' : '✅'}
            </div>
            <div>
              <h4 className="font-black text-slate-900 uppercase text-xs">
                {notificationMsg.type === 'erreur' ? 'ERREUR' : 'INFORMATION'}
              </h4>
              <p className="text-xs font-bold text-slate-700 mt-1.5">{notificationMsg.texte}</p>
            </div>
            <button
              type="button"
              onClick={() => setNotificationMsg(null)}
              className="w-full bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}