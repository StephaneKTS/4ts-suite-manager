'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';
import { jsPDF } from 'jspdf';

const CLES_PERMISSION_SAISIE_PV = [
  'electorat_saisie_pv',
  'saisie_terrain_scan_pv',
  'saisie_pv',
  'scan_pv',
];

const ROLES_PLEIN_ACCES = new Set([
  'ADMINISTRATEUR',
  'ADMIN',
  'SUPER_ADMIN',
  'SUPERADMIN',
  'DIRECTEUR',
]);

const parserJsonSafe = (valeur) => {
  if (!valeur) return null;
  if (typeof valeur === 'object') return valeur;
  if (typeof valeur === 'string') {
    try {
      return JSON.parse(valeur);
    } catch {
      return null;
    }
  }
  return null;
};

const lireDroitsSaisiePv = () => {
  const defaut = { lecture: true, creation: true, modification: true, suppression: true };
  const aucun = { lecture: false, creation: false, modification: false, suppression: false };
  if (typeof window === 'undefined') return defaut;

  try {
    const clesUser = [
      'utilisateur_connecte',
      'user_session',
      '4ts_user',
      'utilisateur',
      'currentUser',
    ];
    let user = null;

    for (const cle of clesUser) {
      const raw = localStorage.getItem(cle) || sessionStorage.getItem(cle);
      const parsed = parserJsonSafe(raw);
      const candidat = parsed?.utilisateur || parsed?.user || parsed;
      if (candidat && typeof candidat === 'object' && !Array.isArray(candidat)) {
        user = candidat;
        break;
      }
    }

    const permsSession = parserJsonSafe(
      localStorage.getItem('permissions_utilisateur') ||
        sessionStorage.getItem('permissions_utilisateur')
    );
    const permsUser = parserJsonSafe(user?.permissions);
    const perms =
      permsSession && typeof permsSession === 'object' && Object.keys(permsSession).length > 0
        ? permsSession
        : permsUser;

    const email = String(
      user?.email || localStorage.getItem('emailConnecte') || ''
    )
      .trim()
      .toLowerCase();
    const role = String(user?.nom_role || user?.role || '')
      .trim()
      .toUpperCase();

    if (
      email === 'stephs7352@gmail.com' ||
      ROLES_PLEIN_ACCES.has(role) ||
      perms?._plein_acces === true ||
      user?._plein_acces === true
    ) {
      return defaut;
    }

    if (!perms || typeof perms !== 'object') return defaut;
    if (perms._aucun_acces === true) return aucun;

    const cleTrouvee = CLES_PERMISSION_SAISIE_PV.find((c) =>
      Object.prototype.hasOwnProperty.call(perms, c)
    );
    if (!cleTrouvee) {
      return perms._strict === true ? aucun : defaut;
    }

    const p = perms[cleTrouvee];
    if (typeof p === 'boolean') {
      return { lecture: p, creation: p, modification: p, suppression: p };
    }
    if (!p || typeof p !== 'object') return aucun;

    const lecture = Boolean(p.lecture ?? p.voir ?? p.acces ?? false);
    return {
      lecture,
      creation: Boolean(p.creation ?? p.ajouter ?? false),
      modification: Boolean(p.modification ?? p.modifier ?? false),
      suppression: Boolean(p.suppression ?? p.supprimer ?? false),
    };
  } catch (e) {
    return defaut;
  }
};

const verifierLicenceExpiree = () => {
  if (typeof window === 'undefined') return false;
  const flag =
    localStorage.getItem('licence_expiree') || localStorage.getItem('4ts_licence_expiree');
  return flag === 'true' || flag === '1';
};

const normaliserTel = (val) => {
  const digits = String(val || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00237') && digits.length >= 14) return digits.slice(2);
  if (digits.length === 9 && digits.startsWith('6')) return `237${digits}`;
  return digits;
};

const formaterNomCompletUtilisateur = (u) => {
  if (!u || typeof u !== 'object') return '';
  const nom = String(u.nom_complet || u.nom || '').trim().toUpperCase();
  const prenom = String(u.prenom || '').trim().toUpperCase();
  const combine = `${nom} ${prenom}`.trim();
  if (combine) return combine;
  return String(u.email || '').trim().toUpperCase();
};

const lireSessionLocaleUtilisateur = () => {
  if (typeof window === 'undefined') return null;
  const clesSession = [
    'utilisateur_connecte',
    'user_session',
    '4ts_user',
    'utilisateur',
    'currentUser',
  ];

  for (const cle of clesSession) {
    try {
      const raw = localStorage.getItem(cle) || sessionStorage.getItem(cle);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const candidat = parsed?.utilisateur || parsed?.user || parsed;
      if (candidat && typeof candidat === 'object' && !Array.isArray(candidat)) {
        const emailSecours =
          candidat.email ||
          localStorage.getItem('emailConnecte') ||
          sessionStorage.getItem('emailConnecte') ||
          '';
        const telSecours =
          candidat.telephone ||
          localStorage.getItem('telephoneConnecte') ||
          sessionStorage.getItem('telephoneConnecte') ||
          '';
        return {
          ...candidat,
          email: emailSecours,
          telephone: telSecours,
        };
      }
    } catch (e) {}
  }

  const emailDirect =
    localStorage.getItem('emailConnecte') || sessionStorage.getItem('emailConnecte') || '';
  const telDirect =
    localStorage.getItem('telephoneConnecte') || sessionStorage.getItem('telephoneConnecte') || '';
  if (emailDirect || telDirect) {
    return { email: emailDirect, telephone: telDirect };
  }
  return null;
};

const extraireBureauxAffectesUtilisateur = (u, entrepriseId = '') => {
  const ids = [];
  let raw = u?.bureaux_vote_autorises ?? u?.bureaux_autorises;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = raw ? raw.split(',') : [];
    }
  }
  if (Array.isArray(raw)) {
    raw.forEach((v) => {
      if (v !== null && v !== undefined && String(v).trim() !== '') {
        ids.push(String(v).trim());
      }
    });
  }
  const def = u?.id_bureau_vote_defaut || u?.id_bureau_defaut;
  if (def !== null && def !== undefined && String(def).trim() !== '') {
    ids.push(String(def).trim());
  }
  if (ids.length > 0) return [...new Set(ids)];

  if (typeof window !== 'undefined' && entrepriseId) {
    try {
      const rawReg = localStorage.getItem(`4ts_bureaux_users_${String(entrepriseId).trim()}_ELECTORAT`);
      const reg = rawReg ? JSON.parse(rawReg) : {};
      const cleId = u?.id ? `ID:${String(u.id).trim()}` : '';
      const cleEmail = u?.email ? `EMAIL:${String(u.email).trim().toLowerCase()}` : '';
      const cleNom = `NOM:${String(u?.nom_complet || '').trim().toUpperCase()}_${String(u?.prenom || '').trim().toUpperCase()}`;
      const entree = (cleId && reg[cleId]) || (cleEmail && reg[cleEmail]) || reg[cleNom];
      if (entree && Array.isArray(entree.bureaux_vote_autorises)) {
        return [...new Set(entree.bureaux_vote_autorises.map(String).filter(Boolean))];
      }
    } catch {}
  }
  return [];
};

export default function SaisieTerrainScanPv({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const moduleActuel = 'ELECTORAT';

  const [droits, setDroits] = useState(() => lireDroitsSaisiePv());
  const [licenceExpiree, setLicenceExpiree] = useState(() => verifierLicenceExpiree());

  const [scrutins, setScrutins] = useState([]);
  const [typeScrutinActif, setTypeScrutinActif] = useState('');

  const [bureaux, setBureaux] = useState([]);
  const [listesCandidates, setListesCandidates] = useState([]);
  const [mesPvTransmis, setMesPvTransmis] = useState([]);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState(null);

  const [modaleConfirmationOuverte, setModaleConfirmationOuverte] = useState(false);
  const [raisonAbsenceScan, setRaisonAbsenceScan] = useState('');
  const [certifieAbsenceScan, setCertifieAbsenceScan] = useState(false);

  const [pvConsulte, setPvConsulte] = useState(null);

  const [modaleConfirmationSuppressionOuverte, setModaleConfirmationSuppressionOuverte] = useState(false);
  const [pvASupprimer, setPvASupprimer] = useState(null);

  const [bureauSelectionneId, setBureauSelectionneId] = useState('');
  const [rechercheBureauInput, setRechercheBureauInput] = useState('');
  const [modalBureauOuverte, setModalBureauOuverte] = useState(false);

  const [inscritsPv, setInscritsPv] = useState('');
  const [votantsPv, setVotantsPv] = useState('');
  const [bulletinsNuls, setBulletinsNuls] = useState('');
  const [voixParListe, setVoixParListe] = useState({});

  const [utilisateurConnecte, setUtilisateurConnecte] = useState(() => lireSessionLocaleUtilisateur());
  const [nomScrutateur, setNomScrutateur] = useState(() =>
    formaterNomCompletUtilisateur(lireSessionLocaleUtilisateur())
  );
  const [telScrutateur, setTelScrutateur] = useState(() =>
    String(lireSessionLocaleUtilisateur()?.telephone || '').trim()
  );
  const [chargementUtilisateur, setChargementUtilisateur] = useState(false);

  const [pagesScannees, setPagesScannees] = useState([]);
  const [filtreContrasteActif, setFiltreContrasteActif] = useState(true);
  const [traitementScanEnCours, setTraitementScanEnCours] = useState(false);
  const fileInputScanRef = useRef(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');

      const sessionUser = lireSessionLocaleUtilisateur();
      const sessionEntId = sessionUser?.id_entreprise || sessionUser?.entreprise_id || null;

      if (sessionUser) {
        setUtilisateurConnecte(sessionUser);
        const nomInit = formaterNomCompletUtilisateur(sessionUser);
        const telInit = String(sessionUser.telephone || '').trim();
        if (nomInit) setNomScrutateur(nomInit);
        if (telInit) setTelScrutateur(telInit);
      }

      if (entParam) setEntrepriseId(entParam);
      else if (sessionEntId && (!propEntrepriseId || propEntrepriseId === '4TS-234321'))
        setEntrepriseId(sessionEntId);
      else if (propEntrepriseId) setEntrepriseId(propEntrepriseId);
    }
  }, [propEntrepriseId]);

  const roleConnecte = useMemo(
    () =>
      String(utilisateurConnecte?.nom_role || utilisateurConnecte?.role || '')
        .trim()
        .toUpperCase(),
    [utilisateurConnecte]
  );

  const emailConnecte = useMemo(
    () => String(utilisateurConnecte?.email || '').trim().toLowerCase(),
    [utilisateurConnecte]
  );

  const estAdminOuSuperAdmin = useMemo(
    () =>
      emailConnecte === 'stephs7352@gmail.com' ||
      ROLES_PLEIN_ACCES.has(roleConnecte) ||
      utilisateurConnecte?._plein_acces === true ||
      utilisateurConnecte?.permissions?._plein_acces === true,
    [emailConnecte, roleConnecte, utilisateurConnecte]
  );

  const idsBureauxAffectes = useMemo(
    () => extraireBureauxAffectesUtilisateur(utilisateurConnecte, entrepriseId),
    [utilisateurConnecte, entrepriseId]
  );

  const bureauxAutorises = useMemo(() => {
    if (estAdminOuSuperAdmin) return bureaux;
    if (idsBureauxAffectes.length === 0) return [];
    const setIds = new Set(idsBureauxAffectes.map(String));
    return bureaux.filter((b) => setIds.has(String(b.id)));
  }, [estAdminOuSuperAdmin, bureaux, idsBureauxAffectes]);

  useEffect(() => {
    if (estAdminOuSuperAdmin || bureauxAutorises.length === 0) return;
    if (!bureauSelectionneId) {
      const defId = utilisateurConnecte?.id_bureau_vote_defaut;
      const defExiste = defId && bureauxAutorises.some((b) => String(b.id) === String(defId));
      const candidat = defExiste ? bureauxAutorises.find((b) => String(b.id) === String(defId)) : bureauxAutorises[0];
      if (candidat && !pvDejaTransmisPourCeBureau(candidat.id)) {
        setBureauSelectionneId(candidat.id);
      }
    }
  }, [estAdminOuSuperAdmin, bureauxAutorises, utilisateurConnecte, typeScrutinActif, mesPvTransmis]);

  const peutTransmettre = useMemo(
    () => !licenceExpiree && (droits.creation || droits.modification),
    [licenceExpiree, droits.creation, droits.modification]
  );

  const peutSupprimer = useMemo(
    () => !licenceExpiree && estAdminOuSuperAdmin && droits.suppression,
    [licenceExpiree, estAdminOuSuperAdmin, droits.suppression]
  );

  const chargerCoordonneesUtilisateurConnecte = async (currentEntId) => {
    const sessionLocale = lireSessionLocaleUtilisateur();
    const baseUser = sessionLocale || utilisateurConnecte;

    if (baseUser) {
      const nomLocal = formaterNomCompletUtilisateur(baseUser);
      const telLocal = String(baseUser.telephone || '').trim();
      if (nomLocal) setNomScrutateur(nomLocal);
      if (telLocal) setTelScrutateur(telLocal);
    }

    const cacheUsers =
      localSync.recupererDonneesLocales(`utilisateurs_${currentEntId}_${moduleActuel}`) || [];

    const trouverDansListe = (liste) => {
      if (!Array.isArray(liste) || liste.length === 0 || !baseUser) return null;
      const idCible = baseUser.id ? String(baseUser.id).trim() : '';
      const emailCible = String(baseUser.email || '').trim().toLowerCase();
      const telCible = normaliserTel(baseUser.telephone);

      return (
        liste.find((u) => {
          if (idCible && u.id && String(u.id).trim() === idCible) return true;
          if (emailCible && u.email && String(u.email).trim().toLowerCase() === emailCible) return true;
          if (telCible && u.telephone && normaliserTel(u.telephone) === telCible) return true;
          return false;
        }) || null
      );
    };

    const matchCache = trouverDansListe(cacheUsers);
    if (matchCache) {
      setUtilisateurConnecte((prev) => ({ ...prev, ...matchCache }));
      const nomCache = formaterNomCompletUtilisateur(matchCache);
      const telCache = String(matchCache.telephone || '').trim();
      if (nomCache) setNomScrutateur(nomCache);
      if (telCache) setTelScrutateur(telCache);
    }

    if (!navigator.onLine || !currentEntId) return;

    setChargementUtilisateur(true);
    try {
      const { data: usersDb, error } = await supabase
        .from('utilisateurs')
        .select('*')
        .eq('id_entreprise', currentEntId);

      if (!error && Array.isArray(usersDb) && usersDb.length > 0) {
        const matchDb = trouverDansListe(usersDb);
        if (matchDb) {
          setUtilisateurConnecte((prev) => ({ ...prev, ...matchDb }));
          const nomDb = formaterNomCompletUtilisateur(matchDb);
          const telDb = String(matchDb.telephone || '').trim();
          if (nomDb) setNomScrutateur(nomDb);
          if (telDb) setTelScrutateur(telDb);
        }
      }
    } catch (err) {
      console.error('Erreur lecture utilisateur connecté :', err.message);
    } finally {
      setChargementUtilisateur(false);
    }
  };

  const chargerReferentiels = async () => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    await chargerCoordonneesUtilisateurConnecte(currentEntId);

    const scrutinsLocaux = localSync.recupererDonneesLocales(`electorat_scrutins_${currentEntId}`) || [];
    const actifsLocaux = scrutinsLocaux.filter((s) => s.est_actif !== false);
    if (actifsLocaux.length > 0) {
      setScrutins(actifsLocaux);
      setTypeScrutinActif((prev) =>
        actifsLocaux.some((s) => s.code_scrutin === prev) ? prev : actifsLocaux[0].code_scrutin
      );
    }

    const bvLocaux = localSync.recupererDonneesLocales(`electorat_bv_${currentEntId}`);
    const listesLocales = localSync.recupererDonneesLocales(`electorat_listes_${currentEntId}`);
    const pvLocaux = localSync.recupererDonneesLocales(`electorat_pv_${currentEntId}`) || [];

    if (bvLocaux) setBureaux(bvLocaux);
    if (listesLocales) setListesCandidates(listesLocales);
    if (pvLocaux.length > 0) setMesPvTransmis(pvLocaux);

    try {
      const [resScrutins, resBv, resListes, resPv] = await Promise.all([
        supabase
          .from('electorat_scrutins')
          .select('*')
          .eq('id_entreprise', currentEntId)
          .eq('est_actif', true)
          .order('created_at', { ascending: false }),
        supabase
          .from('electorat_bureaux_vote')
          .select('*')
          .eq('id_entreprise', currentEntId)
          .order('commune', { ascending: true }),
        supabase
          .from('electorat_listes_candidates')
          .select('*')
          .eq('id_entreprise', currentEntId)
          .order('ordre_affichage', { ascending: true }),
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
      if (resListes.data) {
        setListesCandidates(resListes.data);
        localSync.sauvegarderDonneesLocales(`electorat_listes_${currentEntId}`, resListes.data);
      }

      if (resPv.data) {
        const pvNonPousses = pvLocaux.filter((p) => String(p.id).startsWith('local_'));
        const mapPv = new Map();

        resPv.data.forEach((p) => mapPv.set(`${p.id_bureau}_${p.type_scrutin}`, p));
        pvNonPousses.forEach((p) => {
          const cle = `${p.id_bureau}_${p.type_scrutin}`;
          if (!mapPv.has(cle)) mapPv.set(cle, p);
        });

        const fusionPv = Array.from(mapPv.values()).sort(
          (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
        );
        setMesPvTransmis(fusionPv);
        localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, fusionPv);
      }
    } catch (err) {
      console.error('Mode hors-ligne actif ou erreur réseau :', err.message);
    }
  };

  useEffect(() => {
    if (entrepriseId && droits.lecture) {
      localSync.synchroniserVersCloud(supabase).then(() => {
        chargerReferentiels();
      });
    }
  }, [entrepriseId, droits.lecture]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const synchroniserSession = () => {
      setDroits(lireDroitsSaisiePv());
      setLicenceExpiree(verifierLicenceExpiree());
      const courant = lireSessionLocaleUtilisateur();
      if (courant) {
        setUtilisateurConnecte(courant);
        const nomMaj = formaterNomCompletUtilisateur(courant);
        const telMaj = String(courant.telephone || '').trim();
        if (nomMaj) setNomScrutateur(nomMaj);
        if (telMaj) setTelScrutateur(telMaj);
      }
    };
    window.addEventListener('storage', synchroniserSession);
    window.addEventListener('4ts_personnel_updated', synchroniserSession);
    return () => {
      window.removeEventListener('storage', synchroniserSession);
      window.removeEventListener('4ts_personnel_updated', synchroniserSession);
    };
  }, []);

  const scrutinCourant = scrutins.find((s) => s.code_scrutin === typeScrutinActif) || null;
  const labelScrutinActif = scrutinCourant ? scrutinCourant.nom_scrutin : 'AUCUN SCRUTIN';

  const pvDejaTransmisPourCeBureau = (bureauId) => {
    if (!typeScrutinActif) return false;
    return mesPvTransmis.some(
      (pv) =>
        String(pv.id_bureau) === String(bureauId) && String(pv.type_scrutin) === String(typeScrutinActif)
    );
  };

  const bureauActif =
    bureauxAutorises.find((b) => String(b.id) === String(bureauSelectionneId)) || null;

  useEffect(() => {
    if (bureauActif) {
      setInscritsPv(String(bureauActif.nombre_inscrits || '0'));
      setVotantsPv('');
      setBulletinsNuls('');
      setVoixParListe({});
    } else {
      setInscritsPv('');
    }
  }, [bureauActif]);

  const listesPourScrutinActif = !typeScrutinActif
    ? []
    : listesCandidates.filter((l) => {
        if (l.type_scrutin !== typeScrutinActif) return false;
        if (!bureauActif) return true;
        const circNorm = (l.circonscription || '').trim().toUpperCase();
        if (!circNorm || circNorm === 'NATIONALE' || circNorm === 'TOUTES') return true;
        return (
          circNorm === (bureauActif.departement || '').trim().toUpperCase() ||
          circNorm === (bureauActif.commune || '').trim().toUpperCase()
        );
      });

  const numInscrits = Math.max(0, parseInt(inscritsPv || '0', 10));
  const numVotants = Math.max(0, parseInt(votantsPv || '0', 10));
  const numNuls = Math.max(0, parseInt(bulletinsNuls || '0', 10));

  const depassementInscrits = numInscrits > 0 && numVotants > numInscrits;
  const depassementVotants = numNuls > numVotants;
  const suffragesExprimesCalcules = Math.max(0, numVotants - numNuls);

  const totalVoixSaisies = listesPourScrutinActif.reduce(
    (acc, liste) => acc + Math.max(0, parseInt(voixParListe[liste.id] || '0', 10)),
    0
  );

  const voixRestantesARepartir = suffragesExprimesCalcules - totalVoixSaisies;
  const depassementExprimes = totalVoixSaisies > suffragesExprimesCalcules;

  const coherenceArithmetique =
    bureauActif !== null &&
    numInscrits > 0 &&
    numVotants > 0 &&
    !depassementInscrits &&
    !depassementVotants &&
    suffragesExprimesCalcules === totalVoixSaisies;

  const handleChangeVotants = (val) => {
    if (val === '') {
      setVotantsPv('');
      return;
    }
    let parsed = Math.max(0, parseInt(val, 10) || 0);
    if (numInscrits > 0 && parsed > numInscrits) parsed = numInscrits;
    setVotantsPv(String(parsed));
    if (numNuls > parsed) setBulletinsNuls(String(parsed));
  };

  const handleChangeNuls = (val) => {
    if (val === '') {
      setBulletinsNuls('');
      return;
    }
    let parsed = Math.max(0, parseInt(val, 10) || 0);
    if (parsed > numVotants) parsed = numVotants;
    setBulletinsNuls(String(parsed));
  };

  const handleChangeVoixListe = (listeId, val) => {
    if (val === '') {
      setVoixParListe((prev) => ({ ...prev, [listeId]: '' }));
      return;
    }
    let parsed = Math.max(0, parseInt(val, 10) || 0);
    const voixAutresListes = listesPourScrutinActif.reduce((acc, l) => {
      if (l.id === listeId) return acc;
      return acc + Math.max(0, parseInt(voixParListe[l.id] || '0', 10));
    }, 0);

    const maxAutorisePourCetteListe = Math.max(0, suffragesExprimesCalcules - voixAutresListes);
    if (parsed > maxAutorisePourCetteListe) parsed = maxAutorisePourCetteListe;

    setVoixParListe((prev) => ({ ...prev, [listeId]: String(parsed) }));
  };

  const traiterPhotoScan = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setTraitementScanEnCours(true);

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const maxLargeur = 1600;
          const ratio = img.width > maxLargeur ? maxLargeur / img.width : 1;
          canvas.width = Math.round(img.width * ratio);
          canvas.height = Math.round(img.height * ratio);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          if (filtreContrasteActif) {
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imageData.data;
            for (let i = 0; i < data.length; i += 4) {
              const gris = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              let contraste = (gris - 128) * 1.65 + 138;
              if (contraste > 235) contraste = 255;
              if (contraste < 35) contraste = 0;
              data[i] = contraste;
              data[i + 1] = contraste;
              data[i + 2] = contraste;
            }
            ctx.putImageData(imageData, 0, 0);
          }
          setPagesScannees((prev) => [...prev, canvas.toDataURL('image/jpeg', 0.82)]);
          setTraitementScanEnCours(false);
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const genererPdfDepuisScans = () => {
    if (pagesScannees.length === 0) return null;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    pagesScannees.forEach((imgData, idx) => {
      if (idx > 0) pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 5, 5, 200, 287, undefined, 'FAST');
    });
    return pdf.output('blob');
  };

  const telechargerPdfLocal = () => {
    const blob = genererPdfDepuisScans();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PV_${typeScrutinActif}_${bureauActif ? bureauActif.code_bureau : 'BV'}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const verifierAvantEnvoi = (e) => {
    e.preventDefault();
    if (!peutTransmettre) {
      return setNotificationMsg({
        type: 'erreur',
        texte: licenceExpiree
          ? 'Licence expirée : transmission désactivée (mode lecture seule).'
          : "Vous n'avez pas le droit de transmettre un PV.",
      });
    }
    if (!typeScrutinActif)
      return setNotificationMsg({
        type: 'erreur',
        texte: 'Aucun scrutin actif disponible. Créez un scrutin dans Scrutins Électoraux.',
      });
    if (!bureauActif)
      return setNotificationMsg({
        type: 'erreur',
        texte: estAdminOuSuperAdmin
          ? 'Veuillez sélectionner votre bureau de vote.'
          : 'Aucun bureau de vote affecté à votre compte. Contactez l’administrateur.',
      });
    if (pvDejaTransmisPourCeBureau(bureauActif.id)) {
      return setNotificationMsg({
        type: 'erreur',
        texte: `Ce bureau (${bureauActif.nom_bureau}) a déjà transmis son PV pour ce scrutin (${labelScrutinActif}). Un doublon est impossible.`,
      });
    }
    if (!nomScrutateur.trim())
      return setNotificationMsg({
        type: 'erreur',
        texte:
          "Impossible de récupérer le nom du représentant depuis la table des utilisateurs. Vérifiez que l'exploitant est bien connecté et enregistré en base.",
      });
    if (numInscrits <= 0)
      return setNotificationMsg({
        type: 'erreur',
        texte: 'Ce bureau de vote ne possède aucun inscrit enregistré.',
      });
    if (numVotants <= 0)
      return setNotificationMsg({
        type: 'erreur',
        texte: 'Veuillez saisir un nombre de votants supérieur à 0.',
      });
    if (depassementInscrits)
      return setNotificationMsg({
        type: 'erreur',
        texte: `ALERTE FRAUDE : Votants (${numVotants}) > Inscrits (${numInscrits}).`,
      });
    if (depassementVotants)
      return setNotificationMsg({
        type: 'erreur',
        texte: `ANOMALIE : Nuls (${numNuls}) > Votants (${numVotants}).`,
      });
    if (depassementExprimes)
      return setNotificationMsg({
        type: 'erreur',
        texte: `ALERTE FRAUDE : Cumul des voix (${totalVoixSaisies}) > Exprimés (${suffragesExprimesCalcules}).`,
      });
    if (totalVoixSaisies !== suffragesExprimesCalcules) {
      return setNotificationMsg({
        type: 'erreur',
        texte: `INCOHÉRENCE : Le total des voix (${totalVoixSaisies}) doit égaler les exprimés (${suffragesExprimesCalcules}).`,
      });
    }

    setRaisonAbsenceScan('');
    setCertifieAbsenceScan(false);
    setModaleConfirmationOuverte(true);
  };

  const envoyerPvAuQg = async () => {
    if (!peutTransmettre) {
      setModaleConfirmationOuverte(false);
      return setNotificationMsg({
        type: 'erreur',
        texte: licenceExpiree
          ? 'Licence expirée : transmission désactivée (mode lecture seule).'
          : "Vous n'avez pas le droit de transmettre un PV.",
      });
    }
    if (pagesScannees.length === 0) {
      if (!certifieAbsenceScan) {
        return alert("Veuillez cocher la case certifiant l'impossibilité de scanner le PV.");
      }
      if (!raisonAbsenceScan.trim()) {
        return alert("Veuillez indiquer les raisons pour lesquelles vous n'avez pas pu scanner le PV.");
      }
    }

    setModaleConfirmationOuverte(false);
    if (sauvegardeEnCours) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      let urlPdfFinale = null;
      const nomFichierPdf =
        `PV_${typeScrutinActif}_${bureauActif.commune}_${bureauActif.code_bureau}_${Date.now()}.pdf`.replace(
          /\s+/g,
          '_'
        );

      if (pagesScannees.length > 0) {
        const pdfBlob = genererPdfDepuisScans();
        if (pdfBlob && navigator.onLine) {
          const cheminStockage = `${currentEntId}/${nomFichierPdf}`;
          const { error: errUpload } = await supabase.storage
            .from('electorat-pv-scans')
            .upload(cheminStockage, pdfBlob, {
              contentType: 'application/pdf',
              upsert: true,
            });
          if (!errUpload) {
            const { data: publicUrlData } = supabase.storage
              .from('electorat-pv-scans')
              .getPublicUrl(cheminStockage);
            urlPdfFinale = publicUrlData?.publicUrl || null;
          }
        }
      }

      const detailVoixArray = listesPourScrutinActif.map((l) => ({
        id_liste: l.id,
        sigle: l.sigle_parti,
        nom_parti: l.nom_parti,
        couleur: l.couleur_hex,
        est_parti_client: l.est_parti_client,
        voix: parseInt(voixParListe[l.id] || '0', 10),
      }));

      const payloadPv = {
        id_entreprise: currentEntId,
        module: moduleActuel,
        id_bureau: bureauActif.id,
        type_scrutin: typeScrutinActif,
        inscrits_pv: numInscrits,
        votants_pv: numVotants,
        bulletins_nuls: numNuls,
        suffrages_exprimes: suffragesExprimesCalcules,
        detail_voix: detailVoixArray,
        url_pv_pdf: urlPdfFinale,
        nom_fichier_pdf: pagesScannees.length > 0 ? nomFichierPdf : null,
        nom_scrutateur: nomScrutateur.trim().toUpperCase(),
        telephone_scrutateur: telScrutateur.trim(),
        statut_validation: 'EN_ATTENTE',
        raison_absence_scan: pagesScannees.length === 0 ? raisonAbsenceScan.trim() : null,
      };

      const { data: existant } = await supabase
        .from('electorat_pv_resultats')
        .select('id')
        .eq('id_entreprise', currentEntId)
        .eq('id_bureau', bureauActif.id)
        .eq('type_scrutin', typeScrutinActif)
        .maybeSingle();

      let savedPv = null;
      let errDb = null;

      if (existant && existant.id) {
        const resUpdate = await supabase
          .from('electorat_pv_resultats')
          .update(payloadPv)
          .eq('id', existant.id)
          .select()
          .single();
        savedPv = resUpdate.data;
        errDb = resUpdate.error;
      } else {
        const resInsert = await supabase
          .from('electorat_pv_resultats')
          .insert([payloadPv])
          .select()
          .single();
        savedPv = resInsert.data;
        errDb = resInsert.error;
      }

      if (errDb) {
        if (navigator.onLine) {
          throw new Error(`Erreur serveur Supabase : ${errDb.message} (Code: ${errDb.code})`);
        }
        const pvLocal = {
          id: `local_${Date.now()}`,
          created_at: new Date().toISOString(),
          ...payloadPv,
        };
        localSync.ajouterFileAttente('INSERT', 'electorat_pv_resultats', payloadPv);
        setMesPvTransmis((prev) => {
          const filtres = prev.filter(
            (p) =>
              !(
                String(p.id_bureau) === String(bureauActif.id) &&
                String(p.type_scrutin) === String(typeScrutinActif)
              )
          );
          const maj = [pvLocal, ...filtres];
          localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, maj);
          return maj;
        });
        setNotificationMsg({
          type: 'succes',
          texte: '✅ Hors-ligne : PV sauvegardé en local (synchronisation en attente).',
        });
      } else {
        setMesPvTransmis((prev) => {
          const filtres = prev.filter(
            (p) =>
              !(
                String(p.id_bureau) === String(bureauActif.id) &&
                String(p.type_scrutin) === String(typeScrutinActif)
              )
          );
          const maj = [savedPv, ...filtres];
          localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, maj);
          return maj;
        });
        setNotificationMsg({
          type: 'succes',
          texte: `✅ PV transmis en temps réel au QG pour ${bureauActif.nom_bureau}.`,
        });
      }

      setPagesScannees([]);
      setVoixParListe({});
      setVotantsPv('');
      setBulletinsNuls('');
      setRaisonAbsenceScan('');
      setCertifieAbsenceScan(false);
      setBureauSelectionneId('');
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: err.message });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const demanderSuppressionPv = (pv) => {
    if (!estAdminOuSuperAdmin) {
      return alert('Action réservée aux Administrateurs et Super Administrateurs.');
    }
    if (licenceExpiree || !droits.suppression) {
      return setNotificationMsg({
        type: 'erreur',
        texte: licenceExpiree
          ? 'Licence expirée : suppression désactivée (mode lecture seule).'
          : "Vous n'avez pas le droit de supprimer un PV.",
      });
    }
    setPvASupprimer(pv);
    setModaleConfirmationSuppressionOuverte(true);
  };

  const confirmerSuppressionPv = async () => {
    if (!pvASupprimer || !peutSupprimer) return;
    const pvId = pvASupprimer.id;
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    try {
      if (navigator.onLine && !String(pvId).startsWith('local_')) {
        const { error } = await supabase.from('electorat_pv_resultats').delete().eq('id', pvId);
        if (error) throw error;
      }

      const majPv = mesPvTransmis.filter((p) => p.id !== pvId);
      setMesPvTransmis(majPv);
      localSync.sauvegarderDonneesLocales(`electorat_pv_${currentEntId}`, majPv);

      setModaleConfirmationSuppressionOuverte(false);
      setPvASupprimer(null);
      setPvConsulte(null);
      setNotificationMsg({
        type: 'succes',
        texte: '🗑️ PV supprimé avec succès. Le bureau est de nouveau disponible pour saisie.',
      });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur lors de la suppression : ' + err.message });
    }
  };

  const bureauxFiltresModal = bureauxAutorises.filter((b) => {
    const q = rechercheBureauInput.toLowerCase();
    return (
      (b.nom_bureau || '').toLowerCase().includes(q) ||
      (b.commune || '').toLowerCase().includes(q) ||
      (b.centre_vote || '').toLowerCase().includes(q)
    );
  });

  const pvVisibles = useMemo(() => {
    if (estAdminOuSuperAdmin) return mesPvTransmis;
    const setIds = new Set(idsBureauxAffectes.map(String));
    return mesPvTransmis.filter((pv) => setIds.has(String(pv.id_bureau)));
  }, [estAdminOuSuperAdmin, mesPvTransmis, idsBureauxAffectes]);

  const bureauPvConsulte = pvConsulte
    ? bureaux.find((bx) => String(bx.id) === String(pvConsulte.id_bureau))
    : null;

  const detailVoixConsulte =
    pvConsulte && Array.isArray(pvConsulte.detail_voix) ? pvConsulte.detail_voix : [];

  if (!droits.lecture) {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-6 text-center space-y-2 text-slate-900 shadow-sm">
        <div className="text-2xl">🔒</div>
        <h4 className="font-black uppercase text-xs text-rose-700">
          Accès refusé — Saisie Terrain &amp; Scan PV
        </h4>
        <p className="text-xs text-slate-600">
          Votre profil ne dispose pas du droit de lecture sur le module{' '}
          <strong>electorat_saisie_pv</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs font-sans text-slate-900">
      {licenceExpiree && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2">
          <span>🔒</span>
          <span>
            Licence expirée : consultation active, transmission et suppression désactivées.
          </span>
        </div>
      )}

      <div className="bg-white px-4 py-3.5 rounded-xl border border-slate-300 shadow-md flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">📱</span>
          <div>
            <h3 className="font-black uppercase text-xs sm:text-sm text-slate-900 tracking-wider">
              SAISIE TERRAIN &amp; SCAN PV
            </h3>
            <p className="text-[10px] text-slate-600 mt-0.5">
              Remontée rapide des résultats et numérisation des PV
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={chargerReferentiels}
            className="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer shadow-xs"
          >
            🔄 Synchro
          </button>

          {scrutins.length > 0 ? (
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-300 gap-1 overflow-x-auto max-w-full">
              {scrutins.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setTypeScrutinActif(s.code_scrutin);
                    setBureauSelectionneId('');
                  }}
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
          ) : (
            <span className="bg-amber-50 text-amber-800 border border-amber-300 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase">
              Aucun scrutin actif
            </span>
          )}
        </div>
      </div>

      <form onSubmit={verifierAvantEnvoi} className="space-y-4">
        <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3">
          <div className="flex justify-between items-center border-b border-slate-200 pb-2.5">
            <span className="font-black text-black uppercase text-xs flex items-center gap-1.5">
              <span>📍</span> 1. IDENTIFICATION DU BUREAU ({labelScrutinActif})
            </span>
            <span className="bg-emerald-50 text-emerald-700 border border-emerald-300 px-2.5 py-0.5 rounded-full text-[9px] font-black">
              {estAdminOuSuperAdmin
                ? 'Tous bureaux (Admin)'
                : `${bureauxAutorises.length} bureau(x) affecté(s)`}
            </span>
          </div>

          <div>
            <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase">
              Bureau de Vote Assigné *
            </label>
            <button
              type="button"
              disabled={!typeScrutinActif || (!estAdminOuSuperAdmin && bureauxAutorises.length === 0)}
              onClick={() => {
                setRechercheBureauInput('');
                setModalBureauOuverte(true);
              }}
              className="w-full bg-slate-50 border border-slate-300 disabled:opacity-50 rounded-lg p-2.5 font-black text-slate-900 text-xs text-left flex justify-between items-center hover:border-red-600 transition cursor-pointer"
            >
              <span className="truncate">
                {!typeScrutinActif
                  ? '-- Créez d’abord un scrutin dans Scrutins Électoraux --'
                  : !estAdminOuSuperAdmin && bureauxAutorises.length === 0
                    ? '-- Aucun bureau de vote affecté à ce scrutateur --'
                    : bureauActif
                      ? `${bureauActif.commune} — ${bureauActif.centre_vote} (${bureauActif.nom_bureau}) ${
                          pvDejaTransmisPourCeBureau(bureauActif.id) ? ' [✅ PV DÉJÀ TRANSMIS]' : ''
                        }`
                      : '-- Cliquez pour sélectionner votre bureau de vote --'}
              </span>
              <span className="text-red-600 shrink-0">🔍</span>
            </button>
            {!estAdminOuSuperAdmin && bureauxAutorises.length === 0 && (
              <p className="text-[10px] text-rose-600 font-bold mt-1">
                ⚠️ Aucun bureau de vote ne vous est affecté. Demandez à l’administrateur de vous
                affecter un bureau dans Gestion du personnel.
              </p>
            )}
            {bureauActif && pvDejaTransmisPourCeBureau(bureauActif.id) && (
              <p className="text-[10px] text-red-600 font-bold mt-1">
                ⚠️ Ce bureau a déjà transmis son PV pour le scrutin {labelScrutinActif}. La saisie est
                verrouillée pour éviter les doublons.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase flex items-center justify-between">
                <span>Nom du Représentant *</span>
                <span className="text-[8.5px] text-emerald-700 font-bold">
                  {chargementUtilisateur
                    ? '⏳ Lecture base...'
                    : utilisateurConnecte
                      ? '🔒 Compte connecté'
                      : '⚠️ Non connecté'}
                </span>
              </label>
              <input
                type="text"
                readOnly
                tabIndex={-1}
                required
                value={nomScrutateur}
                placeholder="EXPLOITANT NON CONNECTÉ"
                className="w-full bg-slate-200/80 border border-slate-300 rounded-lg p-2 font-bold text-slate-800 text-xs uppercase cursor-not-allowed select-none"
              />
            </div>
            <div>
              <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase flex items-center justify-between">
                <span>Téléphone Scrutateur</span>
                <span className="text-[8.5px] text-slate-500 font-bold">🔒 Table utilisateurs</span>
              </label>
              <input
                type="tel"
                readOnly
                tabIndex={-1}
                value={telScrutateur}
                placeholder="NON RENSEIGNÉ"
                className="w-full bg-slate-200/80 border border-slate-300 rounded-lg p-2 font-mono font-bold text-slate-800 text-xs cursor-not-allowed select-none"
              />
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3.5">
          <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-200 pb-2.5">
            <span className="font-black text-black uppercase text-xs flex items-center gap-1.5">
              <span>📊</span> 2. RÉSULTATS DU PROCÈS-VERBAL
            </span>
            {numVotants > 0 && (
              <span
                className={`px-2.5 py-0.5 rounded text-[9.5px] font-black uppercase ${
                  coherenceArithmetique
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                    : 'bg-red-50 text-red-700 border border-red-300'
                }`}
              >
                {coherenceArithmetique
                  ? `✓ PV Cohérent (${totalVoixSaisies} / ${suffragesExprimesCalcules} exprimés)`
                  : depassementInscrits
                    ? `🚨 FRAUDE : Votants (${numVotants}) > Inscrits (${numInscrits})`
                    : depassementVotants
                      ? `⚠️ Nuls (${numNuls}) > Votants (${numVotants})`
                      : voixRestantesARepartir > 0
                        ? `⚠️ Reste ${voixRestantesARepartir} voix à répartir`
                        : `🚨 Surplus de ${Math.abs(voixRestantesARepartir)} voix`}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block font-black mb-1 text-[9.5px] text-slate-700 uppercase flex items-center justify-between">
                <span>Inscrits</span>
                <span className="text-[8.5px] text-slate-500 font-bold">🔒 Fixe</span>
              </label>
              <input
                type="number"
                readOnly
                tabIndex={-1}
                value={inscritsPv}
                placeholder="0"
                className="w-full bg-slate-200/80 border border-slate-300 rounded-lg p-2 font-mono font-black text-slate-700 text-center text-xs cursor-not-allowed select-none"
              />
            </div>

            <div>
              <label className="block font-black mb-1 text-[9.5px] text-slate-700 uppercase">
                Votants *{' '}
                {numInscrits > 0 && (
                  <span className="text-slate-500 font-normal">(max {numInscrits})</span>
                )}
              </label>
              <input
                type="number"
                min="0"
                max={numInscrits > 0 ? numInscrits : undefined}
                disabled={
                  !bureauActif ||
                  !peutTransmettre ||
                  pvDejaTransmisPourCeBureau(bureauActif?.id)
                }
                required
                value={votantsPv}
                onChange={(e) => handleChangeVotants(e.target.value)}
                placeholder="0"
                className={`w-full border rounded-lg p-2 font-mono font-black text-center text-xs focus:outline-none ${
                  !bureauActif ||
                  !peutTransmettre ||
                  pvDejaTransmisPourCeBureau(bureauActif?.id)
                    ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                    : depassementInscrits
                      ? 'bg-red-50 border-red-600 text-red-700'
                      : 'bg-slate-50 border-slate-300 text-red-600 focus:border-red-600'
                }`}
              />
            </div>

            <div>
              <label className="block font-black mb-1 text-[9.5px] text-slate-700 uppercase">
                Nuls{' '}
                {numVotants > 0 && (
                  <span className="text-slate-500 font-normal">(max {numVotants})</span>
                )}
              </label>
              <input
                type="number"
                min="0"
                max={numVotants}
                disabled={
                  !bureauActif ||
                  !peutTransmettre ||
                  numVotants === 0 ||
                  pvDejaTransmisPourCeBureau(bureauActif?.id)
                }
                value={bulletinsNuls}
                onChange={(e) => handleChangeNuls(e.target.value)}
                placeholder="0"
                className={`w-full border rounded-lg p-2 font-mono font-black text-center text-xs focus:outline-none ${
                  !bureauActif ||
                  !peutTransmettre ||
                  numVotants === 0 ||
                  pvDejaTransmisPourCeBureau(bureauActif?.id)
                    ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                    : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-red-600'
                }`}
              />
            </div>

            <div>
              <label className="block font-black mb-1 text-[9.5px] text-emerald-700 uppercase">
                Exprimés <span className="text-[8.5px] font-normal">(Vot. - Nuls)</span>
              </label>
              <div className="w-full bg-emerald-50 border border-emerald-300 rounded-lg p-2 font-mono font-black text-emerald-800 text-center text-xs">
                {suffragesExprimesCalcules}
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <span className="block font-black text-[10px] text-slate-800 uppercase">
              Voix par liste ({labelScrutinActif}) :
            </span>
            {listesPourScrutinActif.length === 0 ? (
              <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-amber-800 font-bold text-[10px]">
                Aucune liste enregistrée pour ce scrutin.
              </div>
            ) : (
              <div className="space-y-2">
                {listesPourScrutinActif.map((liste) => {
                  const voixActuelles = Math.max(0, parseInt(voixParListe[liste.id] || '0', 10));
                  const maxPourCetteListe = voixActuelles + Math.max(0, voixRestantesARepartir);
                  return (
                    <div
                      key={liste.id}
                      className={`flex items-center justify-between p-2.5 rounded-lg border ${
                        liste.est_parti_client
                          ? 'bg-amber-50/60 border-amber-400'
                          : 'bg-slate-50 border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 pr-2">
                        <span
                          className="w-4 h-4 rounded-full shrink-0 border border-slate-400 shadow-xs"
                          style={{ backgroundColor: liste.couleur_hex || '#334155' }}
                        />
                        <div className="min-w-0">
                          <span className="font-black text-slate-900 text-xs uppercase block truncate">
                            {liste.sigle_parti}{' '}
                            {liste.est_parti_client && (
                              <span className="bg-amber-600 text-white px-1.5 py-0.5 rounded text-[8.5px] ml-1">
                                NOTRE PARTI
                              </span>
                            )}
                          </span>
                          <span className="text-[10px] text-slate-600 block truncate">
                            {liste.nom_parti}
                          </span>
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max={maxPourCetteListe}
                        disabled={
                          !peutTransmettre ||
                          suffragesExprimesCalcules === 0 ||
                          pvDejaTransmisPourCeBureau(bureauActif?.id)
                        }
                        placeholder="0"
                        value={voixParListe[liste.id] || ''}
                        onChange={(e) => handleChangeVoixListe(liste.id, e.target.value)}
                        className={`w-24 border rounded-lg p-2 font-mono font-black text-right text-xs focus:outline-none shadow-xs ${
                          !peutTransmettre ||
                          suffragesExprimesCalcules === 0 ||
                          pvDejaTransmisPourCeBureau(bureauActif?.id)
                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                            : 'bg-white border-slate-300 text-red-600 focus:border-red-600'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3">
          <div className="flex justify-between items-center border-b border-slate-200 pb-2.5">
            <span className="font-black text-black uppercase text-xs flex items-center gap-1.5">
              <span>📸</span> 3. SCANNER LE PROCÈS-VERBAL SIGNÉ (PDF)
            </span>
            <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={filtreContrasteActif}
                onChange={(e) => setFiltreContrasteActif(e.target.checked)}
                className="accent-red-600 w-3.5 h-3.5"
              />
              <span>Mode N&amp;B Haute Lisibilité</span>
            </label>
          </div>

          <input
            ref={fileInputScanRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            onChange={traiterPhotoScan}
            className="hidden"
          />

          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              disabled={
                !peutTransmettre ||
                traitementScanEnCours ||
                pvDejaTransmisPourCeBureau(bureauActif?.id)
              }
              onClick={() => fileInputScanRef.current?.click()}
              className={`flex-1 font-black py-3 px-3 rounded-xl text-xs uppercase shadow-md transition flex items-center justify-center gap-2 ${
                !peutTransmettre
                  ? 'bg-slate-400 text-slate-100 cursor-not-allowed'
                  : pagesScannees.length > 0
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                    : 'bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white cursor-pointer'
              }`}
            >
              <span>{pagesScannees.length > 0 ? '✅' : '📷'}</span>
              <span>
                {traitementScanEnCours
                  ? 'Amélioration en cours...'
                  : pagesScannees.length === 0
                    ? 'Photographier / Scanner le PV (Requis)'
                    : `PV Scanné (${pagesScannees.length} page(s)) - Ajouter`}
              </span>
            </button>
            {pagesScannees.length > 0 && (
              <button
                type="button"
                onClick={telechargerPdfLocal}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-black py-3 px-4 rounded-xl text-xs uppercase transition cursor-pointer"
              >
                📄 Voir PDF
              </button>
            )}
          </div>

          {pagesScannees.length > 0 && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {pagesScannees.map((src, idx) => (
                <div
                  key={idx}
                  className="relative bg-slate-100 rounded-xl p-1.5 border border-slate-300 shadow-xs"
                >
                  <img
                    src={src}
                    alt={`Page ${idx + 1}`}
                    className="w-full h-24 object-cover rounded-lg"
                  />
                  <span className="absolute bottom-2.5 left-2.5 bg-white text-slate-900 text-[9px] font-black px-1.5 py-0.5 rounded border border-slate-300">
                    Page {idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPagesScannees((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-2.5 right-2.5 bg-red-600 text-white w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center cursor-pointer shadow-xs"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={
            !peutTransmettre ||
            sauvegardeEnCours ||
            !typeScrutinActif ||
            !bureauActif ||
            pvDejaTransmisPourCeBureau(bureauActif?.id)
          }
          className="w-full bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black py-3.5 rounded-xl text-xs uppercase tracking-wider shadow-lg transition cursor-pointer"
        >
          {licenceExpiree
            ? '🔒 LICENCE EXPIRÉE (LECTURE SEULE)'
            : !peutTransmettre
              ? '🔒 TRANSMISSION NON AUTORISÉE'
              : sauvegardeEnCours
                ? 'Transmission au QG...'
                : pvDejaTransmisPourCeBureau(bureauActif?.id)
                  ? '🔒 PV DÉJÀ TRANSMIS POUR CE BUREAU'
                  : '🚀 Transmettre le PV et les Résultats au QG'}
        </button>
      </form>

      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl text-slate-900 mt-6">
        <div className="p-3.5 bg-slate-100 border-b border-slate-200 flex justify-between items-center">
          <span className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
            <span>📋</span> PV TRANSMIS ({pvVisibles.length})
          </span>
          <span className="text-[10px] text-red-600 font-extrabold uppercase bg-red-50 px-2 py-0.5 rounded border border-red-200">
            Cliquer pour consulter
          </span>
        </div>

        <div className="divide-y divide-slate-200 max-h-64 overflow-y-auto">
          {pvVisibles.length === 0 ? (
            <div className="p-6 text-center text-slate-500 font-bold text-xs">
              Aucun PV transmis pour le moment.
            </div>
          ) : (
            pvVisibles.map((pv) => {
              const b = bureaux.find((bx) => String(bx.id) === String(pv.id_bureau));
              const scr = scrutins.find((s) => s.code_scrutin === pv.type_scrutin);
              const estLocalUniquement = String(pv.id).startsWith('local_');
              return (
                <div
                  key={pv.id}
                  onClick={() => setPvConsulte(pv)}
                  title="Cliquez pour ouvrir et consulter le détail complet de ce PV"
                  className="p-3.5 flex justify-between items-center hover:bg-red-50/60 active:bg-red-50 cursor-pointer transition group"
                >
                  <div className="min-w-0 pr-2">
                    <span className="font-black text-slate-900 group-hover:text-red-700 uppercase text-xs block truncate transition">
                      {b
                        ? `${b.commune ? b.commune + ' — ' : ''}${b.nom_bureau}`
                        : `Bureau #${pv.id_bureau}`}{' '}
                      ({scr ? scr.nom_scrutin : pv.type_scrutin})
                    </span>
                    <span className="text-[10px] text-slate-600 mt-0.5 block font-medium">
                      Inscrits : {pv.inscrits_pv} • Votants : {pv.votants_pv} • Exprimés :{' '}
                      {pv.suffrages_exprimes}
                      {pv.raison_absence_scan ? ` • ⚠️ Sans scan (${pv.raison_absence_scan})` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="bg-slate-100 group-hover:bg-red-600 text-slate-700 group-hover:text-white border border-slate-300 group-hover:border-red-600 font-black px-2.5 py-1 rounded-lg text-[9.5px] uppercase transition">
                      👁️ Consulter
                    </span>
                    {estLocalUniquement ? (
                      <span className="bg-amber-100 text-amber-800 border border-amber-300 font-bold px-2.5 py-1 rounded-lg text-[9px] uppercase">
                        ⏳ Local uniquement
                      </span>
                    ) : (
                      <span className="bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold px-2.5 py-1 rounded-lg text-[9px] uppercase">
                        Cloud ✓
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {pvConsulte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-slate-900 text-white px-4 py-3.5 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="text-lg">📄</span>
                <div>
                  <h4 className="font-black uppercase text-xs tracking-wider">
                    PROCÈS-VERBAL —{' '}
                    {scrutins.find((s) => s.code_scrutin === pvConsulte.type_scrutin)?.nom_scrutin ||
                      pvConsulte.type_scrutin}
                  </h4>
                  <p className="text-[10px] text-slate-300">
                    {bureauPvConsulte
                      ? `${bureauPvConsulte.commune ? bureauPvConsulte.commune + ' • ' : ''}${
                          bureauPvConsulte.centre_vote || ''
                        } (${bureauPvConsulte.nom_bureau})`
                      : `Bureau #${pvConsulte.id_bureau}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPvConsulte(null)}
                className="text-slate-300 hover:text-white bg-slate-800 hover:bg-red-600 w-7 h-7 rounded-lg flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="text-[10px] text-slate-700 space-y-0.5">
                  <div>
                    Scrutateur :{' '}
                    <strong className="text-slate-900 uppercase">
                      {pvConsulte.nom_scrutateur || 'Non renseigné'}
                    </strong>
                  </div>
                  {pvConsulte.telephone_scrutateur && (
                    <div>
                      Téléphone :{' '}
                      <strong className="font-mono text-slate-900">
                        {pvConsulte.telephone_scrutateur}
                      </strong>
                    </div>
                  )}
                  {pvConsulte.created_at && (
                    <div>
                      Transmis le :{' '}
                      <strong>{new Date(pvConsulte.created_at).toLocaleString('fr-FR')}</strong>
                    </div>
                  )}
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase border ${
                    pvConsulte.statut_validation === 'VALIDE'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : pvConsulte.statut_validation === 'REJETE'
                        ? 'bg-red-50 text-red-700 border-red-300'
                        : 'bg-amber-50 text-amber-700 border-amber-300'
                  }`}
                >
                  {pvConsulte.statut_validation || 'EN_ATTENTE'}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="bg-slate-100 border border-slate-300 rounded-xl p-2.5">
                  <span className="block text-[9px] font-black text-slate-600 uppercase">
                    Inscrits
                  </span>
                  <span className="font-mono font-black text-sm text-slate-900">
                    {pvConsulte.inscrits_pv ?? 0}
                  </span>
                </div>
                <div className="bg-slate-100 border border-slate-300 rounded-xl p-2.5">
                  <span className="block text-[9px] font-black text-slate-600 uppercase">
                    Votants
                  </span>
                  <span className="font-mono font-black text-sm text-red-600">
                    {pvConsulte.votants_pv ?? 0}
                  </span>
                </div>
                <div className="bg-slate-100 border border-slate-300 rounded-xl p-2.5">
                  <span className="block text-[9px] font-black text-slate-600 uppercase">
                    Nuls
                  </span>
                  <span className="font-mono font-black text-sm text-slate-900">
                    {pvConsulte.bulletins_nuls ?? 0}
                  </span>
                </div>
                <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-2.5">
                  <span className="block text-[9px] font-black text-emerald-700 uppercase">
                    Exprimés
                  </span>
                  <span className="font-mono font-black text-sm text-emerald-800">
                    {pvConsulte.suffrages_exprimes ?? 0}
                  </span>
                </div>
              </div>

              {pvConsulte.inscrits_pv > 0 && (
                <div className="text-[10px] text-slate-600 font-bold text-right">
                  Taux de participation :{' '}
                  <span className="text-slate-900 font-black">
                    {((pvConsulte.votants_pv / pvConsulte.inscrits_pv) * 100).toFixed(1)}%
                  </span>
                </div>
              )}

              <div className="space-y-2">
                <h5 className="font-black uppercase text-[10px] text-slate-800 border-b border-slate-200 pb-1.5">
                  Répartition des suffrages exprimés par liste
                </h5>
                {detailVoixConsulte.length === 0 ? (
                  <p className="text-center text-slate-500 italic py-3 text-[11px]">
                    Aucun détail de voix enregistré.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {detailVoixConsulte.map((item, index) => {
                      const pct =
                        pvConsulte.suffrages_exprimes > 0
                          ? ((item.voix / pvConsulte.suffrages_exprimes) * 100).toFixed(1)
                          : '0.0';
                      return (
                        <div
                          key={item.id_liste || index}
                          className={`flex items-center justify-between p-2.5 rounded-xl border ${
                            item.est_parti_client
                              ? 'bg-amber-50/70 border-amber-400'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 pr-2">
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0 border border-slate-400"
                              style={{ backgroundColor: item.couleur || '#334155' }}
                            />
                            <div className="min-w-0">
                              <span className="font-black text-slate-900 text-xs uppercase block truncate">
                                {item.sigle}{' '}
                                {item.est_parti_client && (
                                  <span className="bg-amber-600 text-white px-1.5 py-0.5 rounded text-[8px] ml-1">
                                    NOTRE PARTI
                                  </span>
                                )}
                              </span>
                              <span className="text-[10px] text-slate-600 block truncate">
                                {item.nom_parti}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-mono font-black text-xs text-slate-900 block">
                              {item.voix} voix
                            </span>
                            <span className="font-mono text-[10px] font-bold text-slate-500">
                              {pct}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {pvConsulte.url_pv_pdf ? (
                <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 flex items-center justify-between gap-3">
                  <div className="text-[10px] text-emerald-900 font-bold">
                    ✅ Copie numérique du PV signée disponible
                  </div>
                  <a
                    href={pvConsulte.url_pv_pdf}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-black px-3.5 py-2 rounded-lg text-[10px] uppercase shadow-xs transition shrink-0"
                  >
                    📄 Ouvrir le PDF scanné
                  </a>
                </div>
              ) : (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-1">
                  <span className="font-black text-[10px] text-amber-900 uppercase block">
                    ⚠️ PV transmis sans scan numérique
                  </span>
                  <p className="text-[10px] text-slate-700 font-medium">
                    Motif indiqué :{' '}
                    <strong>
                      {pvConsulte.raison_absence_scan || 'Aucune justification enregistrée'}
                    </strong>
                  </p>
                </div>
              )}
            </div>

            <div className="bg-slate-100 px-4 py-3 border-t border-slate-200 flex justify-between items-center">
              <div>
                {estAdminOuSuperAdmin && droits.suppression && (
                  <button
                    type="button"
                    disabled={licenceExpiree}
                    onClick={() => demanderSuppressionPv(pvConsulte)}
                    className={`font-black px-3 py-2 rounded-xl text-[10px] uppercase shadow-xs transition flex items-center gap-1.5 ${
                      licenceExpiree
                        ? 'bg-slate-400 text-slate-100 cursor-not-allowed'
                        : 'bg-red-600 hover:bg-red-500 text-white cursor-pointer'
                    }`}
                  >
                    <span>🗑️</span>
                    <span>Supprimer (Test)</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPvConsulte(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-black px-5 py-2 rounded-xl text-xs uppercase transition cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {modaleConfirmationSuppressionOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-md p-5 text-center space-y-4">
            <div className="w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto border bg-red-100 border-red-300 text-red-600">
              ⚠️
            </div>
            <div>
              <h4 className="font-black text-slate-900 uppercase text-xs tracking-wider">
                CONFIRMATION DE SUPPRESSION
              </h4>
              <p className="text-xs text-slate-700 mt-2 font-bold">
                Voulez-vous vraiment supprimer ce PV transmis pour recommencer la saisie ?
              </p>
              <p className="text-[10px] text-slate-500 mt-1">
                Cette action libérera le bureau de vote et effacera les données de test.
              </p>
            </div>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModaleConfirmationSuppressionOuverte(false);
                  setPvASupprimer(null);
                }}
                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2.5 rounded-xl text-xs uppercase border border-slate-300 transition cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!peutSupprimer}
                onClick={confirmerSuppressionPv}
                className="flex-1 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
              >
                Oui, Supprimer ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {modaleConfirmationOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-md p-5 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto border ${
                pagesScannees.length > 0
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-700'
                  : 'bg-amber-100 border-amber-300 text-amber-700'
              }`}
            >
              {pagesScannees.length > 0 ? '📄' : '⚠️'}
            </div>

            <div>
              <h4 className="font-black text-slate-900 uppercase text-xs tracking-wider">
                {pagesScannees.length > 0
                  ? 'CONFIRMATION DE TRANSMISSION'
                  : 'PROCÈS-VERBAL NON SCANNÉ'}
              </h4>

              {pagesScannees.length > 0 ? (
                <p className="text-xs text-slate-700 mt-1.5 font-bold">
                  Voulez-vous réellement envoyer ce Procès-Verbal et les résultats au QG pour le
                  bureau <span className="text-red-600">{bureauActif?.nom_bureau}</span> ?
                </p>
              ) : (
                <div className="mt-2 text-left bg-amber-50 border border-amber-300 p-3 rounded-xl space-y-2">
                  <p className="text-[11px] font-black text-amber-900 uppercase">
                    Alerte : Vous n&apos;avez pas photographié ou scanné le PV pour ce bureau.
                  </p>
                  <p className="text-[10px] text-slate-700">
                    Il est fortement recommandé de le faire. Si vous êtes dans l&apos;impossibilité
                    technique de le faire, veuillez cocher la case ci-dessous et indiquer la raison
                    exacte pour autoriser l&apos;envoi :
                  </p>

                  <label className="flex items-center gap-2 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={certifieAbsenceScan}
                      onChange={(e) => setCertifieAbsenceScan(e.target.checked)}
                      className="accent-red-600 w-4 h-4 shrink-0"
                    />
                    <span className="text-[10px] font-bold text-slate-900 uppercase">
                      Je certifie être dans l&apos;impossibilité absolue de scanner le PV
                    </span>
                  </label>

                  {certifieAbsenceScan && (
                    <div className="pt-1">
                      <label className="block text-[9.5px] font-bold text-slate-700 uppercase mb-1">
                        Indiquez les raisons (Obligatoire) *
                      </label>
                      <textarea
                        rows="2"
                        value={raisonAbsenceScan}
                        onChange={(e) => setRaisonAbsenceScan(e.target.value)}
                        placeholder="Ex: Téléphone déchargé, appareil photo cassé, absence de connexion caméra..."
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-red-600"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="mt-3 bg-slate-100 p-2.5 rounded-xl border border-slate-200 text-[10px] text-slate-700 font-mono space-y-0.5 text-left">
                <div>
                  Représentant : <strong>{nomScrutateur}</strong>
                </div>
                {telScrutateur && (
                  <div>
                    Téléphone : <strong>{telScrutateur}</strong>
                  </div>
                )}
                <div>
                  Bureau : <strong>{bureauActif?.nom_bureau}</strong>
                </div>
                <div>
                  Inscrits : <strong>{numInscrits}</strong> | Votants : <strong>{numVotants}</strong>
                </div>
                <div>
                  Nuls : <strong>{numNuls}</strong> | Exprimés :{' '}
                  <strong>{suffragesExprimesCalcules}</strong>
                </div>
                <div>
                  Pièce jointe :{' '}
                  <strong className={pagesScannees.length > 0 ? 'text-emerald-700' : 'text-red-600'}>
                    {pagesScannees.length > 0
                      ? `${pagesScannees.length} page(s) scannée(s)`
                      : 'Aucune (Sans scan)'}
                  </strong>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setModaleConfirmationOuverte(false)}
                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2.5 rounded-xl text-xs uppercase border border-slate-300 transition cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={envoyerPvAuQg}
                disabled={
                  !peutTransmettre ||
                  (pagesScannees.length === 0 && (!certifieAbsenceScan || !raisonAbsenceScan.trim()))
                }
                className="flex-1 bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black py-2.5 rounded-xl text-xs uppercase shadow-md transition cursor-pointer"
              >
                Oui, Envoyer ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {modalBureauOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 flex justify-between items-center">
              <h4 className="font-black text-slate-900 uppercase text-xs tracking-wider">
                🔍 SÉLECTIONNER UN BUREAU DE VOTE ({labelScrutinActif})
              </h4>
              <button
                type="button"
                onClick={() => setModalBureauOuverte(false)}
                className="text-slate-500 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 w-6 h-6 rounded-md flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3 border-b border-slate-200 bg-slate-50">
              <input
                type="text"
                autoFocus
                value={rechercheBureauInput}
                onChange={(e) => setRechercheBureauInput(e.target.value)}
                placeholder="Rechercher par commune, centre ou code..."
                className="w-full bg-white border border-slate-300 rounded-lg p-2.5 font-bold text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-red-600 shadow-xs"
              />
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 p-2 flex-1 space-y-1">
              {bureauxFiltresModal.length === 0 ? (
                <p className="text-center text-slate-500 italic py-8 text-xs font-bold">
                  {estAdminOuSuperAdmin
                    ? 'Aucun bureau trouvé.'
                    : 'Aucun bureau de vote affecté à votre compte.'}
                </p>
              ) : (
                bureauxFiltresModal.map((b) => {
                  const dejaTransmis = pvDejaTransmisPourCeBureau(b.id);
                  return (
                    <div
                      key={b.id}
                      onClick={() => {
                        if (dejaTransmis) {
                          alert(
                            `Ce bureau (${b.nom_bureau}) a déjà transmis son PV pour le scrutin ${labelScrutinActif}. Clôturé.`
                          );
                          return;
                        }
                        setBureauSelectionneId(b.id);
                        setModalBureauOuverte(false);
                      }}
                      className={`p-3 rounded-xl border transition flex justify-between items-center ${
                        dejaTransmis
                          ? 'bg-slate-100 border-slate-300 opacity-75 cursor-not-allowed'
                          : 'border-slate-200 hover:border-red-600 hover:bg-red-50/50 cursor-pointer'
                      }`}
                    >
                      <div>
                        <span className="font-black text-slate-900 uppercase block text-xs">
                          {b.commune} — {b.nom_bureau}
                        </span>
                        <span className="text-[10px] text-slate-600 font-medium">
                          {b.centre_vote} ({b.nombre_inscrits} inscrits)
                        </span>
                      </div>
                      {dejaTransmis ? (
                        <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 font-black px-2 py-1 rounded text-[9px] uppercase">
                          ✓ PV Transmis (Clôturé)
                        </span>
                      ) : (
                        <span className="text-red-600 text-[10px] font-bold">Sélectionner →</span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {notificationMsg && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-300 w-full max-w-sm p-5 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl mx-auto border ${
                notificationMsg.type === 'erreur'
                  ? 'bg-red-100 border-red-300 text-red-600'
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