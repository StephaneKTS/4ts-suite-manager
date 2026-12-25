'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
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

const formaterNombre = (val) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return '0';
  return Math.trunc(n).toLocaleString('fr-FR');
};

const normaliserCodeScrutin = (val) =>
  String(val || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

const obtenirCandidatsTypeScrutin = (code) => {
  const norm = normaliserCodeScrutin(code);
  const candidats = [norm];
  if (norm === 'MUNICIAPLES') candidats.push('MUNICIPALES');
  if (norm === 'MUNICIPALES') candidats.push('MUNICIAPLES');
  if (norm === 'LEGISLATIVES') candidats.push('LEGISLATIVE');
  return [...new Set(candidats.filter(Boolean))];
};

const codesScrutinEquivalents = (a, b) => {
  const normA = normaliserCodeScrutin(a);
  const normB = normaliserCodeScrutin(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  return new Set(obtenirCandidatsTypeScrutin(normA)).has(normB);
};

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

    const email = String(user?.email || localStorage.getItem('emailConnecte') || '')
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

const estErreurColonneObservationsManquante = (err) => {
  const code = String(err?.code || '');
  const msg = `${err?.message || ''} ${err?.details || ''} ${err?.hint || ''}`.toLowerCase();
  return (
    msg.includes('observations_scrutateur') &&
    (code === 'PGRST204' || msg.includes('schema cache') || msg.includes('column'))
  );
};

const sauvegarderObservationLocaleSecours = (entrepriseCible, pvId, observation) => {
  if (typeof window === 'undefined' || !entrepriseCible || !pvId) return;
  try {
    const cle = `4ts_obs_pv_${String(entrepriseCible).trim()}`;
    const raw = localStorage.getItem(cle);
    const mapObs = raw ? JSON.parse(raw) : {};
    if (observation) mapObs[String(pvId)] = observation;
    else delete mapObs[String(pvId)];
    localStorage.setItem(cle, JSON.stringify(mapObs));
  } catch {}
};

const lireObservationLocaleSecours = (entrepriseCible, pvId) => {
  if (typeof window === 'undefined' || !entrepriseCible || !pvId) return '';
  try {
    const cle = `4ts_obs_pv_${String(entrepriseCible).trim()}`;
    const raw = localStorage.getItem(cle);
    const mapObs = raw ? JSON.parse(raw) : {};
    return String(mapObs?.[String(pvId)] || '');
  } catch {
    return '';
  }
};

const construireCleBrouillonPv = (entrepriseCible, bureauId, codeScrutin, pvId = '') => {
  const base = `${String(entrepriseCible || '').trim()}_${String(bureauId || '').trim()}_${normaliserCodeScrutin(codeScrutin)}`;
  return pvId ? `${base}_EDIT_${String(pvId)}` : base;
};

const sauvegarderBrouillonLocalPv = (cle, brouillon) => {
  if (typeof window === 'undefined' || !cle) return;
  try {
    const cleStockage = `4ts_brouillon_pv_${cle}`;
    if (!brouillon) {
      localStorage.removeItem(cleStockage);
      return;
    }
    const { pagesScannees: _ignore, ...texteSeul } = brouillon;
    localStorage.setItem(cleStockage, JSON.stringify({ ...texteSeul, pagesScannees: [] }));
  } catch {}
};

const lireBrouillonLocalPv = (cle) => {
  if (typeof window === 'undefined' || !cle) return null;
  try {
    const raw = localStorage.getItem(`4ts_brouillon_pv_${cle}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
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
        return { ...candidat, email: emailSecours, telephone: telSecours };
      }
    } catch {}
  }

  const emailDirect =
    localStorage.getItem('emailConnecte') || sessionStorage.getItem('emailConnecte') || '';
  const telDirect =
    localStorage.getItem('telephoneConnecte') || sessionStorage.getItem('telephoneConnecte') || '';
  if (emailDirect || telDirect) return { email: emailDirect, telephone: telDirect };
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
      if (v !== null && v !== undefined && String(v).trim() !== '') ids.push(String(v).trim());
    });
  }
  const def = u?.id_bureau_vote_defaut || u?.id_bureau_defaut;
  if (def !== null && def !== undefined && String(def).trim() !== '') ids.push(String(def).trim());
  if (ids.length > 0) return [...new Set(ids)];

  if (typeof window !== 'undefined' && entrepriseId) {
    try {
      const rawReg = localStorage.getItem(
        `4ts_bureaux_users_${String(entrepriseId).trim()}_ELECTORAT`
      );
      const reg = rawReg ? JSON.parse(rawReg) : {};
      const cleId = u?.id ? `ID:${String(u.id).trim()}` : '';
      const cleEmail = u?.email ? `EMAIL:${String(u.email).trim().toLowerCase()}` : '';
      const cleNom = `NOM:${String(u?.nom_complet || '').trim().toUpperCase()}_${String(
        u?.prenom || ''
      )
        .trim()
        .toUpperCase()}`;
      const entree = (cleId && reg[cleId]) || (cleEmail && reg[cleEmail]) || reg[cleNom];
      if (entree && Array.isArray(entree.bureaux_vote_autorises)) {
        return [...new Set(entree.bureaux_vote_autorises.map(String).filter(Boolean))];
      }
    } catch {}
  }
  return [];
};

const appliquerContrasteScanSurCanvas = (canvas, ctx, filtreContrasteActif) => {
  if (!filtreContrasteActif) return;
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
};

const avecDelaiMax = (promise, ms = 12000) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Délai réseau dépassé (réessai en file)')), ms)
    ),
  ]);

const construireBlobPdfRapide = (pages) => {
  if (!Array.isArray(pages) || pages.length === 0) return null;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: false });
  pages.forEach((imgData, idx) => {
    if (idx > 0) pdf.addPage();
    pdf.addImage(imgData, 'JPEG', 5, 5, 200, 287, undefined, 'FAST');
  });
  return pdf.output('blob');
};

const nettoyerPvPourCacheLocal = (liste) =>
  (Array.isArray(liste) ? liste : []).map(({ scans_locaux: _s, ...reste }) => reste);

export default function SaisieTerrainScanPv({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
  const moduleActuel = 'ELECTORAT';

  const [droits, setDroits] = useState(() => lireDroitsSaisiePv());
  const [licenceExpiree, setLicenceExpiree] = useState(() => verifierLicenceExpiree());

  const [scrutins, setScrutins] = useState([]);
  const [typeScrutinActif, setTypeScrutinActif] = useState('');

  const [bureaux, setBureaux] = useState([]);
  const [listesCandidates, setListesCandidates] = useState([]);
  const [rattachementsParScrutinMap, setRattachementsParScrutinMap] = useState({});
  const [scrutinsPartiMap, setScrutinsPartiMap] = useState({});
  const [mesPvTransmis, setMesPvTransmis] = useState([]);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState(null);

  const [modaleConfirmationOuverte, setModaleConfirmationOuverte] = useState(false);
  const [raisonAbsenceScan, setRaisonAbsenceScan] = useState('');
  const [observationsPv, setObservationsPv] = useState('');
  const [certifieAbsenceScan, setCertifieAbsenceScan] = useState(false);

  const [pvEnModification, setPvEnModification] = useState(null);
  const [pvExistantScanUrl, setPvExistantScanUrl] = useState(null);
  const [pvExistantScanNom, setPvExistantScanNom] = useState(null);
  const [conserverScanExistant, setConserverScanExistant] = useState(true);

  const [scansParClePv, setScansParClePv] = useState({});

  const [pvDoublonAlerte, setPvDoublonAlerte] = useState(null);
  const [commentaireEditDraft, setCommentaireEditDraft] = useState('');
  const [motifReouvertureDraft, setMotifReouvertureDraft] = useState('');
  const [miseAJourCommentaireEnCours, setMiseAJourCommentaireEnCours] = useState(false);
  const [envoiReouvertureEnCours, setEnvoiReouvertureEnCours] = useState(false);

  const [pvConsulte, setPvConsulte] = useState(null);

  const [modaleConfirmationSuppressionOuverte, setModaleConfirmationSuppressionOuverte] =
    useState(false);
  const [pvASupprimer, setPvASupprimer] = useState(null);

  const [bureauSelectionneId, setBureauSelectionneId] = useState('');
  const [rechercheBureauInput, setRechercheBureauInput] = useState('');
  const [modalBureauOuverte, setModalBureauOuverte] = useState(false);

  const [inscritsPv, setInscritsPv] = useState('');
  const [votantsPv, setVotantsPv] = useState('');
  const [bulletinsNuls, setBulletinsNuls] = useState('');
  const [voixParListe, setVoixParListe] = useState({});

  const [utilisateurConnecte, setUtilisateurConnecte] = useState(() =>
    lireSessionLocaleUtilisateur()
  );
  const [nomScrutateur, setNomScrutateur] = useState(() =>
    formaterNomCompletUtilisateur(lireSessionLocaleUtilisateur())
  );
  const [telScrutateur, setTelScrutateur] = useState(() =>
    String(lireSessionLocaleUtilisateur()?.telephone || '').trim()
  );
  const [chargementUtilisateur, setChargementUtilisateur] = useState(false);

  const [pagesScannees, setPagesScannees] = useState([]);
  const [filtreContrasteActif, setFiltreContrasteActif] = useState(false);
  const [traitementScanEnCours, setTraitementScanEnCours] = useState(false);
  const fileInputScanRef = useRef(null);

  // Cache PDF pré-compilé en arrière-plan
  const cachePdfRef = useRef({ signature: '', blob: null });

  // État caméra arrière intégrée
  const [cameraModalOuverte, setCameraModalOuverte] = useState(false);
  const [cameraErreur, setCameraErreur] = useState('');
  const [cameraDemarrage, setCameraDemarrage] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState('environment');
  const videoCameraRef = useRef(null);
  const streamCameraRef = useRef(null);

  const cleSessionFormulaireRef = useRef('');
  const brouillonsMemoireRef = useRef({});
  const hydratationEnCoursRef = useRef(false);

  const entrepriseIdRef = useRef(entrepriseId);
  useEffect(() => {
    entrepriseIdRef.current = entrepriseId;
  }, [entrepriseId]);

  useEffect(() => {
    if (pagesScannees.length === 0) {
      cachePdfRef.current = { signature: '', blob: null };
      return;
    }
    const signature = `${pagesScannees.length}:${pagesScannees[0].slice(0, 48)}:${pagesScannees[pagesScannees.length - 1].slice(-32)}`;
    if (cachePdfRef.current.signature === signature) return;
    let annule = false;
    const planifier =
      typeof requestIdleCallback === 'function'
        ? (cb) => requestIdleCallback(cb, { timeout: 400 })
        : (cb) => setTimeout(cb, 50);
    const handle = planifier(() => {
      if (annule) return;
      const blob = construireBlobPdfRapide(pagesScannees);
      if (!annule) cachePdfRef.current = { signature, blob };
    });
    return () => {
      annule = true;
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(handle);
      else clearTimeout(handle);
    };
  }, [pagesScannees]);

  const stopperCameraStream = useCallback(() => {
    if (streamCameraRef.current) {
      streamCameraRef.current.getTracks().forEach((track) => track.stop());
      streamCameraRef.current = null;
    }
    if (videoCameraRef.current) {
      videoCameraRef.current.srcObject = null;
    }
  }, []);

  const demarrerCameraArriere = useCallback(
    async (modeSouhaite = 'environment') => {
      stopperCameraStream();
      setCameraErreur('');
      setCameraDemarrage(true);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraDemarrage(false);
        setCameraErreur(
          'Caméra intégrée non supportée sur ce navigateur. Utilisez l’import photo ci-dessous.'
        );
        return;
      }

      try {
        let stream = null;

        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { exact: modeSouhaite },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          if (modeSouhaite === 'environment' && navigator.mediaDevices.enumerateDevices) {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const cameras = devices.filter((d) => d.kind === 'videoinput');
            const cameraArriere = cameras.find((d) =>
              /back|rear|environment|arriere|arrière/i.test(d.label)
            );
            if (cameraArriere?.deviceId) {
              stream = await navigator.mediaDevices.getUserMedia({
                video: { deviceId: { exact: cameraArriere.deviceId } },
                audio: false,
              });
            }
          }
          if (!stream) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: modeSouhaite },
              audio: false,
            });
          }
        }

        streamCameraRef.current = stream;
        setCameraFacingMode(modeSouhaite);

        if (videoCameraRef.current) {
          videoCameraRef.current.srcObject = stream;
          await videoCameraRef.current.play().catch(() => {});
        }
      } catch (err) {
        setCameraErreur(
          err?.name === 'NotAllowedError'
            ? 'Accès caméra refusé. Autorisez la caméra dans le navigateur ou utilisez l’import photo.'
            : 'Impossible d’ouvrir la caméra arrière automatiquement. Utilisez l’import photo.'
        );
      } finally {
        setCameraDemarrage(false);
      }
    },
    [stopperCameraStream]
  );

  useEffect(() => {
    if (!cameraModalOuverte) {
      stopperCameraStream();
      return;
    }
    demarrerCameraArriere(cameraFacingMode);
    return () => stopperCameraStream();
  }, [cameraModalOuverte, demarrerCameraArriere, stopperCameraStream]);

  const ajouterPageScanDansEtat = useCallback(
    (dataUrl) => {
      setPagesScannees((prev) => {
        const maj = [...prev, dataUrl];
        if (bureauSelectionneId) {
          const cle = `${bureauSelectionneId}_${normaliserCodeScrutin(typeScrutinActif)}`;
          setScansParClePv((m) => ({ ...m, [cle]: maj }));
        }
        return maj;
      });
    },
    [bureauSelectionneId, typeScrutinActif]
  );

  const capturerPhotoCameraArriere = () => {
    const video = videoCameraRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    setTraitementScanEnCours(true);
    try {
      const canvas = document.createElement('canvas');
      const maxLargeur = 1080;
      const ratio = video.videoWidth > maxLargeur ? maxLargeur / video.videoWidth : 1;
      canvas.width = Math.round(video.videoWidth * ratio);
      canvas.height = Math.round(video.videoHeight * ratio);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      appliquerContrasteScanSurCanvas(canvas, ctx, filtreContrasteActif);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
      ajouterPageScanDansEtat(dataUrl);
    } finally {
      setTraitementScanEnCours(false);
    }
  };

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
          if (emailCible && u.email && String(u.email).trim().toLowerCase() === emailCible)
            return true;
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

    const scrutinsLocaux =
      localSync.recupererDonneesLocales(`electorat_scrutins_${currentEntId}`) || [];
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
        const mapCloud = {};
        resPivotBv.data.forEach((row) => {
          if (!row?.parti_id || !row?.bureau_id) return;
          const codeKey = normaliserCodeScrutin(row.scrutin_code) || '__LEGACY__';
          if (!mapCloud[row.parti_id]) mapCloud[row.parti_id] = {};
          if (!mapCloud[row.parti_id][codeKey]) {
            mapCloud[row.parti_id][codeKey] = { tous: false, bureauxIds: [] };
          }
          if (!mapCloud[row.parti_id][codeKey].bureauxIds.includes(String(row.bureau_id))) {
            mapCloud[row.parti_id][codeKey].bureauxIds.push(String(row.bureau_id));
          }
        });
        setRattachementsParScrutinMap((prev) => {
          const fusion = { ...prev };
          Object.entries(mapCloud).forEach(([partiId, scopes]) => {
            fusion[partiId] = { ...(fusion[partiId] || {}), ...scopes };
          });
          localSync.sauvegarderObjetLocal?.(
            `electorat_rattachements_bv_scrutin_${currentEntId}`,
            fusion
          );
          return fusion;
        });
      }

      if (!resPivotScrutins.error && Array.isArray(resPivotScrutins.data)) {
        const mapScrutinsCloud = {};
        resPivotScrutins.data.forEach((row) => {
          if (!row?.parti_id || !row?.scrutin_code) return;
          if (!mapScrutinsCloud[row.parti_id]) mapScrutinsCloud[row.parti_id] = [];
          if (!mapScrutinsCloud[row.parti_id].includes(row.scrutin_code)) {
            mapScrutinsCloud[row.parti_id].push(row.scrutin_code);
          }
        });
        setScrutinsPartiMap(mapScrutinsCloud);
        localSync.sauvegarderObjetLocal?.(
          `electorat_rattachements_scrutins_${currentEntId}`,
          mapScrutinsCloud
        );
      }

      if (resPv.data) {
        const pvNonPousses = pvLocaux.filter((p) => String(p.id).startsWith('local_'));
        const mapPv = new Map();

        resPv.data.forEach((p) => {
          const obsSecours = lireObservationLocaleSecours(currentEntId, p.id);
          const enrichi =
            !p.observations_scrutateur && obsSecours
              ? { ...p, observations_scrutateur: obsSecours }
              : p;
          mapPv.set(`${p.id_bureau}_${normaliserCodeScrutin(p.type_scrutin)}`, enrichi);
        });
        pvNonPousses.forEach((p) => {
          const cle = `${p.id_bureau}_${normaliserCodeScrutin(p.type_scrutin)}`;
          if (!mapPv.has(cle)) mapPv.set(cle, p);
        });

        const fusionPv = Array.from(mapPv.values()).sort(
          (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
        );
        setMesPvTransmis(fusionPv);
        localSync.sauvegarderDonneesLocales(
          `electorat_pv_${currentEntId}`,
          nettoyerPvPourCacheLocal(fusionPv)
        );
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

  const recupererPvExistantPourBureau = (bureauId, codeScrutin = typeScrutinActif) => {
    if (!codeScrutin || !bureauId) return null;
    return (
      mesPvTransmis.find(
        (pv) =>
          String(pv.id_bureau) === String(bureauId) &&
          codesScrutinEquivalents(pv.type_scrutin, codeScrutin)
      ) || null
    );
  };

  const pvDejaTransmisPourCeBureau = (bureauId) =>
    Boolean(recupererPvExistantPourBureau(bureauId));

  const peutModifierDirectementPv = (pv) => {
    if (!pv) return false;
    const statut = String(pv.statut_validation || 'EN_ATTENTE').toUpperCase();
    const reouv = String(pv.demande_reouverture_statut || '').toUpperCase();
    return statut === 'EN_ATTENTE' || reouv === 'ACCEPTEE';
  };

  const autresScrutinsDisponiblesPourBureau = (bureauId) => {
    if (!bureauId) return [];
    return scrutins.filter(
      (s) =>
        !codesScrutinEquivalents(s.code_scrutin, typeScrutinActif) &&
        !recupererPvExistantPourBureau(bureauId, s.code_scrutin)
    );
  };

  const bureauxNonTransmisDisponibles = useMemo(
    () => bureauxAutorises.filter((b) => !pvDejaTransmisPourCeBureau(b.id)),
    [bureauxAutorises, mesPvTransmis, typeScrutinActif]
  );

  const bureauActif = bureauSelectionneId
    ? bureauxAutorises.find((b) => String(b.id) === String(bureauSelectionneId)) || null
    : null;

  useEffect(() => {
    if (!bureauActif) {
      cleSessionFormulaireRef.current = '';
      setInscritsPv('');
      setVotantsPv('');
      setBulletinsNuls('');
      setVoixParListe({});
      setObservationsPv('');
      setRaisonAbsenceScan('');
      setPagesScannees([]);
      setPvEnModification(null);
      setPvExistantScanUrl(null);
      setPvExistantScanNom(null);
      setConserverScanExistant(true);
      return;
    }

    const cleSession = construireCleBrouillonPv(
      entrepriseIdRef.current,
      bureauActif.id,
      typeScrutinActif,
      pvEnModification?.id || ''
    );

    if (cleSessionFormulaireRef.current === cleSession) {
      return;
    }

    hydratationEnCoursRef.current = true;
    cleSessionFormulaireRef.current = cleSession;

    setInscritsPv(String(bureauActif.nombre_inscrits || '0'));

    const brouillonMemoire = brouillonsMemoireRef.current[cleSession];
    const brouillonLocal = lireBrouillonLocalPv(cleSession);
    const brouillonActif = brouillonMemoire || brouillonLocal;

    const cleScanSimple = `${bureauActif.id}_${normaliserCodeScrutin(typeScrutinActif)}`;
    const scansCached =
      (brouillonActif &&
      Array.isArray(brouillonActif.pagesScannees) &&
      brouillonActif.pagesScannees.length > 0
        ? brouillonActif.pagesScannees
        : null) ||
      scansParClePv[cleScanSimple] ||
      (pvEnModification?.id ? scansParClePv[String(pvEnModification.id)] : null) ||
      [];

    if (pvEnModification && String(pvEnModification.id_bureau) === String(bureauActif.id)) {
      const mapVoix = {};
      (Array.isArray(pvEnModification.detail_voix) ? pvEnModification.detail_voix : []).forEach(
        (d) => {
          if (d.id_liste) mapVoix[d.id_liste] = String(d.voix ?? 0);
        }
      );

      setVotantsPv(
        brouillonActif?.votantsPv !== undefined
          ? String(brouillonActif.votantsPv)
          : String(pvEnModification.votants_pv ?? '')
      );
      setBulletinsNuls(
        brouillonActif?.bulletinsNuls !== undefined
          ? String(brouillonActif.bulletinsNuls)
          : String(pvEnModification.bulletins_nuls ?? '')
      );
      setVoixParListe(
        brouillonActif?.voixParListe && Object.keys(brouillonActif.voixParListe).length > 0
          ? brouillonActif.voixParListe
          : mapVoix
      );
      setObservationsPv(
        brouillonActif?.observationsPv !== undefined
          ? String(brouillonActif.observationsPv)
          : pvEnModification.observations_scrutateur ||
              lireObservationLocaleSecours(entrepriseIdRef.current, pvEnModification.id)
      );
      setRaisonAbsenceScan(
        brouillonActif?.raisonAbsenceScan !== undefined
          ? String(brouillonActif.raisonAbsenceScan)
          : pvEnModification.raison_absence_scan || ''
      );
      setPvExistantScanUrl(pvEnModification.url_pv_pdf || null);
      setPvExistantScanNom(pvEnModification.nom_fichier_pdf || null);
      setConserverScanExistant(
        brouillonActif?.conserverScanExistant !== undefined
          ? Boolean(brouillonActif.conserverScanExistant)
          : Boolean(pvEnModification.url_pv_pdf || pvEnModification.nom_fichier_pdf)
      );
      setPagesScannees(Array.isArray(scansCached) ? scansCached : []);
    } else {
      setVotantsPv(brouillonActif?.votantsPv ? String(brouillonActif.votantsPv) : '');
      setBulletinsNuls(brouillonActif?.bulletinsNuls ? String(brouillonActif.bulletinsNuls) : '');
      setVoixParListe(
        brouillonActif?.voixParListe && typeof brouillonActif.voixParListe === 'object'
          ? brouillonActif.voixParListe
          : {}
      );
      setObservationsPv(
        brouillonActif?.observationsPv ? String(brouillonActif.observationsPv) : ''
      );
      setRaisonAbsenceScan(
        brouillonActif?.raisonAbsenceScan ? String(brouillonActif.raisonAbsenceScan) : ''
      );
      setPagesScannees(Array.isArray(scansCached) ? scansCached : []);
      setPvExistantScanUrl(null);
      setPvExistantScanNom(null);
      setConserverScanExistant(true);
    }

    setTimeout(() => {
      hydratationEnCoursRef.current = false;
    }, 0);
  }, [bureauActif, pvEnModification, typeScrutinActif]);

  useEffect(() => {
    if (!bureauActif || hydratationEnCoursRef.current) return;
    const cleSession = construireCleBrouillonPv(
      entrepriseIdRef.current,
      bureauActif.id,
      typeScrutinActif,
      pvEnModification?.id || ''
    );
    const snapshot = {
      votantsPv,
      bulletinsNuls,
      voixParListe,
      observationsPv,
      raisonAbsenceScan,
      conserverScanExistant,
      pagesScannees,
      misAJourLe: Date.now(),
    };
    brouillonsMemoireRef.current[cleSession] = snapshot;
    sauvegarderBrouillonLocalPv(cleSession, snapshot);
  }, [
    bureauActif,
    typeScrutinActif,
    pvEnModification,
    votantsPv,
    bulletinsNuls,
    voixParListe,
    observationsPv,
    raisonAbsenceScan,
    conserverScanExistant,
    pagesScannees,
  ]);

  const gererSelectionBureau = (bureau) => {
    const pvExistant = recupererPvExistantPourBureau(bureau.id);
    if (pvExistant) {
      setModalBureauOuverte(false);
      setBureauSelectionneId('');
      setPvEnModification(null);
      setPvDoublonAlerte({ bureau, pv: pvExistant });
      setCommentaireEditDraft(
        pvExistant.observations_scrutateur ||
          lireObservationLocaleSecours(entrepriseId, pvExistant.id)
      );
      setMotifReouvertureDraft(pvExistant.demande_reouverture_motif || '');
      return;
    }
    setPvDoublonAlerte(null);
    setPvEnModification(null);
    setBureauSelectionneId(bureau.id);
    setModalBureauOuverte(false);
  };

  const activerModificationPvExistant = (bureau, pv) => {
    if (!peutModifierDirectementPv(pv)) return;
    setPvDoublonAlerte(null);
    setPvEnModification(pv);
    setBureauSelectionneId(bureau.id);
  };

  const envoyerDemandeReouvertureQg = async () => {
    if (!pvDoublonAlerte?.pv) return;
    const motif = motifReouvertureDraft.trim();
    if (!motif) {
      return setNotificationMsg({
        type: 'erreur',
        texte: 'Veuillez renseigner un motif détaillé pour demander la réouverture au QG.',
      });
    }

    setEnvoiReouvertureEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const pvCible = pvDoublonAlerte.pv;
    const majReouv = {
      demande_reouverture_statut: 'EN_ATTENTE',
      demande_reouverture_motif: motif,
      demande_reouverture_par: nomScrutateur.trim().toUpperCase() || 'SCRUTATEUR',
      demande_reouverture_date: new Date().toISOString(),
    };

    try {
      const majListe = (liste) =>
        liste.map((item) => (item.id === pvCible.id ? { ...item, ...majReouv } : item));

      setMesPvTransmis((prev) => {
        const maj = majListe(prev);
        localSync.sauvegarderDonneesLocales(
          `electorat_pv_${currentEntId}`,
          nettoyerPvPourCacheLocal(maj)
        );
        return maj;
      });

      if (navigator.onLine && !String(pvCible.id).startsWith('local_')) {
        const { error } = await supabase
          .from('electorat_pv_resultats')
          .update(majReouv)
          .eq('id', pvCible.id);
        if (error) throw error;
      } else if (!String(pvCible.id).startsWith('local_')) {
        localSync.ajouterFileAttente('UPSERT', 'electorat_pv_resultats', {
          id: pvCible.id,
          id_entreprise: currentEntId,
          ...majReouv,
        });
      }

      setPvDoublonAlerte((prev) =>
        prev ? { ...prev, pv: { ...prev.pv, ...majReouv } } : null
      );
      setNotificationMsg({
        type: 'succes',
        texte:
          '📩 Requête motivée envoyée au QG. Vous pourrez modifier ce PV dès acceptation de la réouverture.',
      });
    } catch (err) {
      setNotificationMsg({
        type: 'erreur',
        texte: 'Erreur envoi requête réouverture : ' + err.message,
      });
    } finally {
      setEnvoiReouvertureEnCours(false);
    }
  };

  const enregistrerCommentairePvExistant = async () => {
    if (!pvDoublonAlerte?.pv) return;
    if (licenceExpiree || !droits.modification) {
      return setNotificationMsg({
        type: 'erreur',
        texte: licenceExpiree
          ? 'Licence expirée : modification impossible.'
          : "Vous n'avez pas le droit de modifier le commentaire de ce PV.",
      });
    }

    setMiseAJourCommentaireEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const nouveauCommentaire = commentaireEditDraft.trim();
    const pvCible = pvDoublonAlerte.pv;
    let observationIgnoreeDb = false;

    try {
      sauvegarderObservationLocaleSecours(currentEntId, pvCible.id, nouveauCommentaire || null);

      const majListeLocale = (liste) =>
        liste.map((item) =>
          item.id === pvCible.id
            ? { ...item, observations_scrutateur: nouveauCommentaire || null }
            : item
        );

      setMesPvTransmis((prev) => {
        const maj = majListeLocale(prev);
        localSync.sauvegarderDonneesLocales(
          `electorat_pv_${currentEntId}`,
          nettoyerPvPourCacheLocal(maj)
        );
        return maj;
      });

      if (navigator.onLine && !String(pvCible.id).startsWith('local_')) {
        const { error } = await supabase
          .from('electorat_pv_resultats')
          .update({ observations_scrutateur: nouveauCommentaire || null })
          .eq('id', pvCible.id);

        if (error) {
          if (estErreurColonneObservationsManquante(error)) {
            observationIgnoreeDb = true;
          } else {
            localSync.ajouterFileAttente('UPSERT', 'electorat_pv_resultats', {
              id: pvCible.id,
              id_entreprise: currentEntId,
              observations_scrutateur: nouveauCommentaire || null,
            });
          }
        }
      } else if (!String(pvCible.id).startsWith('local_')) {
        localSync.ajouterFileAttente('UPSERT', 'electorat_pv_resultats', {
          id: pvCible.id,
          id_entreprise: currentEntId,
          observations_scrutateur: nouveauCommentaire || null,
        });
      }

      setPvDoublonAlerte(null);
      setNotificationMsg({
        type: 'succes',
        texte: observationIgnoreeDb
          ? '📝 Commentaire enregistré en local (colonne absente du cache Supabase).'
          : '📝 Commentaire mis à jour sur le PV déjà transmis.',
      });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur mise à jour : ' + err.message });
    } finally {
      setMiseAJourCommentaireEnCours(false);
    }
  };

  const obtenirScrutinsParti = (parti) => {
    const depuisMap = scrutinsPartiMap[parti.id] || [];
    const depuisChamp = Array.isArray(parti.scrutins_codes) ? parti.scrutins_codes : [];
    return [...new Set([...depuisMap, ...depuisChamp, parti.type_scrutin].filter(Boolean))];
  };

  const partiParticipeAuScrutinActif = (parti) => {
    if (!typeScrutinActif) return false;
    const codes = obtenirScrutinsParti(parti).map(normaliserCodeScrutin);
    const cibleNorm = normaliserCodeScrutin(typeScrutinActif);
    const scrutinNorm = normaliserCodeScrutin(scrutinCourant?.type_scrutin);
    return (
      codes.includes(cibleNorm) ||
      (scrutinNorm && codes.includes(scrutinNorm)) ||
      normaliserCodeScrutin(parti.type_scrutin) === cibleNorm
    );
  };

  const partiEstRattacheAuBureauPourScrutin = (partiId, bureauId, codeScrutin) => {
    const parParti = rattachementsParScrutinMap[partiId];
    if (!parParti || typeof parParti !== 'object') return false;

    const codeNorm = normaliserCodeScrutin(codeScrutin);
    const scope =
      parParti[codeScrutin] ||
      parParti[codeNorm] ||
      Object.entries(parParti).find(([k]) => normaliserCodeScrutin(k) === codeNorm)?.[1];

    if (scope) {
      if (Boolean(scope.tous) && (!scope.bureauxIds || scope.bureauxIds.length === 0)) {
        return true;
      }
      const ids = Array.isArray(scope.bureauxIds) ? scope.bureauxIds.map(String) : [];
      return ids.includes(String(bureauId));
    }

    if (parParti.__LEGACY__) {
      if (parParti.__LEGACY__.tous) return true;
      const ids = Array.isArray(parParti.__LEGACY__.bureauxIds)
        ? parParti.__LEGACY__.bureauxIds.map(String)
        : [];
      return ids.includes(String(bureauId));
    }

    return false;
  };

  const listesPourScrutinActif = useMemo(() => {
    if (!typeScrutinActif || !bureauActif) return [];

    return listesCandidates.filter((l) => {
      if (!partiParticipeAuScrutinActif(l)) return false;
      if (!partiEstRattacheAuBureauPourScrutin(l.id, bureauActif.id, typeScrutinActif)) {
        return false;
      }

      const circNorm = String(l.circonscription || '').trim().toUpperCase();
      if (!circNorm || circNorm === 'NATIONALE' || circNorm === 'TOUTES') return true;
      return (
        circNorm === String(bureauActif.departement || '').trim().toUpperCase() ||
        circNorm === String(bureauActif.commune || '').trim().toUpperCase()
      );
    });
  }, [
    typeScrutinActif,
    bureauActif,
    listesCandidates,
    rattachementsParScrutinMap,
    scrutinsPartiMap,
    scrutinCourant,
  ]);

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

  const saisieVerrouilleePourBureau = useMemo(() => {
    if (!bureauActif) return false;
    const pvExistant = recupererPvExistantPourBureau(bureauActif.id);
    if (!pvExistant) return false;
    if (pvEnModification && pvEnModification.id === pvExistant.id) return false;
    return true;
  }, [bureauActif, mesPvTransmis, typeScrutinActif, pvEnModification]);

  const aUnScanDisponible =
    pagesScannees.length > 0 || (conserverScanExistant && Boolean(pvExistantScanUrl));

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

  const handleClicScanPv = () => {
    if (!bureauActif) {
      return setNotificationMsg({
        type: 'erreur',
        texte: 'Veuillez d’abord sélectionner un bureau de vote à l’étape 1.',
      });
    }
    if (!peutTransmettre) {
      return setNotificationMsg({
        type: 'erreur',
        texte: licenceExpiree
          ? 'Licence expirée : scan désactivé (mode lecture seule).'
          : "Vous n'avez pas le droit de scanner un PV.",
      });
    }
    if (saisieVerrouilleePourBureau) {
      const pvExistant = recupererPvExistantPourBureau(bureauActif.id);
      if (pvExistant) {
        setPvDoublonAlerte({ bureau: bureauActif, pv: pvExistant });
        setCommentaireEditDraft(
          pvExistant.observations_scrutateur ||
            lireObservationLocaleSecours(entrepriseId, pvExistant.id)
        );
        setMotifReouvertureDraft(pvExistant.demande_reouverture_motif || '');
      }
      return;
    }
    if (numVotants <= 0) {
      return setNotificationMsg({
        type: 'erreur',
        texte:
          'Veuillez saisir le nombre de votants et répartir toutes les voix avant de scanner le PV.',
      });
    }
    if (!coherenceArithmetique) {
      return setNotificationMsg({
        type: 'erreur',
        texte:
          voixRestantesARepartir > 0
            ? `Les voix n'ont pas été entièrement réparties : il reste ${formaterNombre(
                voixRestantesARepartir
              )} voix à répartir avant de pouvoir scanner le PV.`
            : 'Vérifiez la cohérence des inscrits, votants et bulletins nuls avant de scanner le PV.',
      });
    }
    setCameraFacingMode('environment');
    setCameraModalOuverte(true);
  };

  const traiterPhotoScan = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setTraitementScanEnCours(true);

    let restants = files.length;

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const maxLargeur = 1080;
          const ratio = img.width > maxLargeur ? maxLargeur / img.width : 1;
          canvas.width = Math.round(img.width * ratio);
          canvas.height = Math.round(img.height * ratio);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          appliquerContrasteScanSurCanvas(canvas, ctx, filtreContrasteActif);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
          ajouterPageScanDansEtat(dataUrl);
          restants -= 1;
          if (restants <= 0) setTraitementScanEnCours(false);
        };
        img.onerror = () => {
          restants -= 1;
          if (restants <= 0) setTraitementScanEnCours(false);
        };
        img.src = event.target.result;
      };
      reader.onerror = () => {
        restants -= 1;
        if (restants <= 0) setTraitementScanEnCours(false);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const supprimerPageScan = (index) => {
    setPagesScannees((prev) => {
      const maj = prev.filter((_, i) => i !== index);
      if (bureauActif) {
        const cle = `${bureauActif.id}_${normaliserCodeScrutin(typeScrutinActif)}`;
        setScansParClePv((m) => ({ ...m, [cle]: maj }));
      }
      return maj;
    });
  };

  const effacerTousScans = () => {
    setPagesScannees([]);
    setConserverScanExistant(false);
    cachePdfRef.current = { signature: '', blob: null };
    if (bureauActif) {
      const cle = `${bureauActif.id}_${normaliserCodeScrutin(typeScrutinActif)}`;
      setScansParClePv((m) => {
        const copy = { ...m };
        delete copy[cle];
        return copy;
      });
    }
  };

  const genererPdfDepuisScans = () => {
    if (pagesScannees.length === 0) return null;
    if (cachePdfRef.current.blob) return cachePdfRef.current.blob;
    const blob = construireBlobPdfRapide(pagesScannees);
    cachePdfRef.current = { signature: 'on-demand', blob };
    return blob;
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
      return setNotificationMsg({ type: 'erreur', texte: 'Aucun scrutin actif disponible.' });
    if (!bureauActif)
      return setNotificationMsg({ type: 'erreur', texte: 'Veuillez sélectionner un bureau.' });
    if (saisieVerrouilleePourBureau) {
      const pvExistant = recupererPvExistantPourBureau(bureauActif.id);
      if (pvExistant) {
        setPvDoublonAlerte({ bureau: bureauActif, pv: pvExistant });
        setCommentaireEditDraft(
          pvExistant.observations_scrutateur ||
            lireObservationLocaleSecours(entrepriseId, pvExistant.id)
        );
        setMotifReouvertureDraft(pvExistant.demande_reouverture_motif || '');
      }
      return;
    }
    if (!nomScrutateur.trim())
      return setNotificationMsg({
        type: 'erreur',
        texte: 'Impossible de récupérer le nom du représentant connecté.',
      });
    if (numInscrits <= 0)
      return setNotificationMsg({ type: 'erreur', texte: 'Aucun inscrit enregistré.' });
    if (numVotants <= 0)
      return setNotificationMsg({ type: 'erreur', texte: 'Saisissez un nombre de votants > 0.' });
    if (depassementInscrits || depassementVotants || depassementExprimes)
      return setNotificationMsg({ type: 'erreur', texte: 'Incohérence arithmétique détectée.' });
    if (totalVoixSaisies !== suffragesExprimesCalcules) {
      return setNotificationMsg({
        type: 'erreur',
        texte: `Il reste ${formaterNombre(voixRestantesARepartir)} voix à répartir.`,
      });
    }

    setRaisonAbsenceScan(editionRaisonInitiale());
    setCertifieAbsenceScan(false);
    setModaleConfirmationOuverte(true);
  };

  const editionRaisonInitiale = () =>
    pvEnModification?.raison_absence_scan || raisonAbsenceScan || '';

  const envoyerPvAuQg = async () => {
    if (!peutTransmettre || !bureauActif) {
      setModaleConfirmationOuverte(false);
      return;
    }
    if (!aUnScanDisponible) {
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
    const bureauSnapshot = bureauActif;
    const editionSnapshot = pvEnModification;
    const observationTrim = observationsPv.trim();
    const raisonTrim = raisonAbsenceScan.trim();
    const pdfBlob = pagesScannees.length > 0 ? genererPdfDepuisScans() : null;
    const nomFichierPdf = pdfBlob
      ? `PV_${typeScrutinActif}_${bureauSnapshot.commune}_${bureauSnapshot.code_bureau}_${Date.now()}.pdf`.replace(
          /\s+/g,
          '_'
        )
      : conserverScanExistant
        ? editionSnapshot?.nom_fichier_pdf || null
        : null;

    const detailVoixArray = listesPourScrutinActif.map((l) => ({
      id_liste: l.id,
      sigle: l.sigle_parti,
      nom_parti: l.nom_parti,
      couleur: l.couleur_hex,
      est_parti_client: l.est_parti_client,
      voix: parseInt(voixParListe[l.id] || '0', 10),
    }));

    const payloadPvBase = {
      id_entreprise: currentEntId,
      module: moduleActuel,
      id_bureau: bureauSnapshot.id,
      type_scrutin: typeScrutinActif,
      inscrits_pv: numInscrits,
      votants_pv: numVotants,
      bulletins_nuls: numNuls,
      suffrages_exprimes: suffragesExprimesCalcules,
      detail_voix: detailVoixArray,
      url_pv_pdf: conserverScanExistant ? editionSnapshot?.url_pv_pdf || null : null,
      nom_fichier_pdf: nomFichierPdf,
      nom_scrutateur: nomScrutateur.trim().toUpperCase(),
      telephone_scrutateur: telScrutateur.trim(),
      statut_validation: 'EN_ATTENTE',
      demande_reouverture_statut: null,
      raison_absence_scan: !aUnScanDisponible ? raisonTrim : null,
    };

    const pvOptimiste = {
      id: editionSnapshot?.id || `local_${Date.now()}`,
      created_at: editionSnapshot?.created_at || new Date().toISOString(),
      ...payloadPvBase,
      observations_scrutateur: observationTrim || null,
    };

    if (observationTrim) {
      sauvegarderObservationLocaleSecours(currentEntId, pvOptimiste.id, observationTrim);
    }

    const cleScan = `${bureauSnapshot.id}_${normaliserCodeScrutin(typeScrutinActif)}`;
    if (pagesScannees.length > 0) {
      setScansParClePv((m) => ({
        ...m,
        [cleScan]: pagesScannees,
        [String(pvOptimiste.id)]: pagesScannees,
      }));
    } else if (!conserverScanExistant) {
      setScansParClePv((m) => {
        const copy = { ...m };
        delete copy[cleScan];
        if (editionSnapshot?.id) delete copy[String(editionSnapshot.id)];
        return copy;
      });
    }

    const cleBrouillonCourant = construireCleBrouillonPv(
      currentEntId,
      bureauSnapshot.id,
      typeScrutinActif,
      editionSnapshot?.id || ''
    );
    const cleBrouillonStandard = construireCleBrouillonPv(
      currentEntId,
      bureauSnapshot.id,
      typeScrutinActif,
      ''
    );
    delete brouillonsMemoireRef.current[cleBrouillonCourant];
    delete brouillonsMemoireRef.current[cleBrouillonStandard];
    sauvegarderBrouillonLocalPv(cleBrouillonCourant, null);
    sauvegarderBrouillonLocalPv(cleBrouillonStandard, null);

    setMesPvTransmis((prev) => {
      const filtres = prev.filter(
        (p) =>
          !(
            String(p.id_bureau) === String(bureauSnapshot.id) &&
            codesScrutinEquivalents(p.type_scrutin, typeScrutinActif)
          )
      );
      const maj = [pvOptimiste, ...filtres];
      localSync.sauvegarderDonneesLocales(
        `electorat_pv_${currentEntId}`,
        nettoyerPvPourCacheLocal(maj)
      );
      return maj;
    });

    cleSessionFormulaireRef.current = '';
    cachePdfRef.current = { signature: '', blob: null };
    setPagesScannees([]);
    setVoixParListe({});
    setVotantsPv('');
    setBulletinsNuls('');
    setRaisonAbsenceScan('');
    setObservationsPv('');
    setCertifieAbsenceScan(false);
    setPvEnModification(null);
    setPvExistantScanUrl(null);
    setPvExistantScanNom(null);
    setConserverScanExistant(true);
    setBureauSelectionneId('');

    try {
      if (!navigator.onLine) {
        localSync.ajouterFileAttente('INSERT', 'electorat_pv_resultats', payloadPvBase);
        setNotificationMsg({
          type: 'succes',
          texte: '✅ Hors-ligne : PV sauvegardé en local.',
        });
        return;
      }

      const cheminStockage = pdfBlob ? `${currentEntId}/${nomFichierPdf}` : null;
      const uploadPromise = pdfBlob
        ? avecDelaiMax(
            supabase.storage
              .from('electorat-pv-scans')
              .upload(cheminStockage, pdfBlob, {
                contentType: 'application/pdf',
                upsert: true,
                cacheControl: '3600',
              }),
            15000
          )
            .then(({ error }) => {
              if (error) return null;
              const { data: publicUrlData } = supabase.storage
                .from('electorat-pv-scans')
                .getPublicUrl(cheminStockage);
              return publicUrlData?.publicUrl || null;
            })
            .catch(() => null)
        : Promise.resolve(conserverScanExistant ? editionSnapshot?.url_pv_pdf || null : null);

      const upsertPvAvecRepli = async (urlPdfInitiale) => {
        const candidatsScrutin = obtenirCandidatsTypeScrutin(typeScrutinActif);
        let resDb = null;
        let observationIgnoreeDb = false;
        const baseAvecUrl = { ...payloadPvBase, url_pv_pdf: urlPdfInitiale };

        for (const codeCandidat of candidatsScrutin) {
          const payloadCandidatBase = { ...baseAvecUrl, type_scrutin: codeCandidat };
          const payloadCandidatObs =
            observationTrim && !observationIgnoreeDb
              ? { ...payloadCandidatBase, observations_scrutateur: observationTrim }
              : payloadCandidatBase;

          resDb = await avecDelaiMax(
            supabase
              .from('electorat_pv_resultats')
              .upsert(payloadCandidatObs, {
                onConflict: 'id_entreprise,id_bureau,type_scrutin',
                ignoreDuplicates: false,
              })
              .select('id, created_at, type_scrutin')
              .maybeSingle(),
            12000
          );

          if (
            resDb.error &&
            estErreurColonneObservationsManquante(resDb.error) &&
            observationTrim
          ) {
            observationIgnoreeDb = true;
            resDb = await avecDelaiMax(
              supabase
                .from('electorat_pv_resultats')
                .upsert(payloadCandidatBase, {
                  onConflict: 'id_entreprise,id_bureau,type_scrutin',
                  ignoreDuplicates: false,
                })
                .select('id, created_at, type_scrutin')
                .maybeSingle(),
              12000
            );
          }

          const estErreurCheckScrutin =
            resDb.error &&
            String(resDb.error.code || '') === '23514' &&
            `${resDb.error.message || ''}`.includes('electorat_pv_resultats_type_scrutin_check');

          if (!resDb.error || !estErreurCheckScrutin) break;
        }

        return { resDb, observationIgnoreeDb };
      };

      // Exécution parallèle : upsert chiffres et upload PDF démarrent en même temps
      const [{ resDb, observationIgnoreeDb }, urlPdfFinale] = await Promise.all([
        upsertPvAvecRepli(conserverScanExistant ? editionSnapshot?.url_pv_pdf || null : null),
        uploadPromise,
      ]);

      if (resDb?.error) throw new Error(resDb.error.message);

      const idReel = resDb?.data?.id || pvOptimiste.id;
      const typeScrutinReel = resDb?.data?.type_scrutin || typeScrutinActif;

      if (observationIgnoreeDb && observationTrim) {
        sauvegarderObservationLocaleSecours(currentEntId, idReel, observationTrim);
      }

      if (
        urlPdfFinale &&
        urlPdfFinale !== editionSnapshot?.url_pv_pdf &&
        !String(idReel).startsWith('local_')
      ) {
        supabase
          .from('electorat_pv_resultats')
          .update({ url_pv_pdf: urlPdfFinale })
          .eq('id', idReel)
          .then(() => {});
      }

      const pvConfirme = {
        ...pvOptimiste,
        id: idReel,
        type_scrutin: typeScrutinReel,
        url_pv_pdf: urlPdfFinale,
        created_at: resDb?.data?.created_at || pvOptimiste.created_at,
      };

      setMesPvTransmis((prev) => {
        const filtres = prev.filter(
          (p) =>
            p.id !== pvOptimiste.id &&
            !(
              String(p.id_bureau) === String(bureauSnapshot.id) &&
              codesScrutinEquivalents(p.type_scrutin, typeScrutinActif)
            )
        );
        const maj = [pvConfirme, ...filtres];
        localSync.sauvegarderDonneesLocales(
          `electorat_pv_${currentEntId}`,
          nettoyerPvPourCacheLocal(maj)
        );
        return maj;
      });

      setNotificationMsg({
        type: 'succes',
        texte: editionSnapshot
          ? `✅ PV modifié et renvoyé au QG pour ${bureauSnapshot.nom_bureau}.`
          : observationIgnoreeDb
            ? `✅ PV transmis au QG pour ${bureauSnapshot.nom_bureau} (observation gardée en local).`
            : `✅ PV transmis au QG pour ${bureauSnapshot.nom_bureau}.`,
      });
    } catch (err) {
      localSync.ajouterFileAttente('UPSERT', 'electorat_pv_resultats', payloadPvBase);
      setNotificationMsg({
        type: 'succes',
        texte: `⚡ Mis en file de synchro rapide (${err.message}).`,
      });
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const demanderSuppressionPv = (pv) => {
    if (!estAdminOuSuperAdmin) return alert('Action réservée aux Administrateurs.');
    if (!peutSupprimer) return;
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

      sauvegarderObservationLocaleSecours(currentEntId, pvId, null);
      const majPv = mesPvTransmis.filter((p) => p.id !== pvId);
      setMesPvTransmis(majPv);
      localSync.sauvegarderDonneesLocales(
        `electorat_pv_${currentEntId}`,
        nettoyerPvPourCacheLocal(majPv)
      );

      setModaleConfirmationSuppressionOuverte(false);
      setPvASupprimer(null);
      setPvConsulte(null);
      setNotificationMsg({
        type: 'succes',
        texte: '🗑️ PV supprimé avec succès.',
      });
    } catch (err) {
      setNotificationMsg({ type: 'erreur', texte: 'Erreur suppression : ' + err.message });
    }
  };

  const bureauxFiltresModal = bureauxAutorises.filter((b) => {
    const q = rechercheBureauInput.toLowerCase();
    return (
      (b.nom_bureau || '').toLowerCase().includes(q) ||
      (b.commune || '').toLowerCase().includes(q) ||
      (b.centre_vote || '').toLowerCase().includes(q) ||
      (b.code_bureau || '').toLowerCase().includes(q)
    );
  });

  const pvVisibles = useMemo(() => {
    if (estAdminOuSuperAdmin) return mesPvTransmis;
    const setIds = new Set(idsBureauxAffectes.map(String));
    return mesPvTransmis.filter((pv) => setIds.has(String(pv.id_bureau)));
  }, [estAdminOuSuperAdmin, mesPvTransmis, idsBureauxAffectes]);

  const detailVoixConsulte =
    pvConsulte && Array.isArray(pvConsulte.detail_voix) ? pvConsulte.detail_voix : [];

  const scansConsulteLocaux = pvConsulte
    ? scansParClePv[String(pvConsulte.id)] ||
      scansParClePv[
        `${pvConsulte.id_bureau}_${normaliserCodeScrutin(pvConsulte.type_scrutin)}`
      ] ||
      []
    : [];

  if (!droits.lecture) {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-6 text-center space-y-2 text-slate-900 shadow-sm">
        <div className="text-2xl">🔒</div>
        <h4 className="font-black uppercase text-xs text-rose-700">Accès refusé</h4>
      </div>
    );
  }

  const autresScrutinsDoublon = pvDoublonAlerte?.bureau
    ? autresScrutinsDisponiblesPourBureau(pvDoublonAlerte.bureau.id)
    : [];

  return (
    <div className="space-y-4 text-xs font-sans text-slate-900">
      {licenceExpiree && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2">
          <span>🔒</span>
          <span>Licence expirée : mode lecture seule.</span>
        </div>
      )}

      {pvEnModification && (
        <div className="bg-blue-50 border-2 border-blue-400 text-blue-950 px-4 py-3 rounded-xl flex flex-wrap justify-between items-center gap-2 shadow-sm">
          <div className="font-bold text-xs">
            ✏️ <strong>MODE MODIFICATION</strong> — Vous corrigez le PV déjà transmis pour{' '}
            <strong>{bureauActif?.nom_bureau}</strong> ({labelScrutinActif}).
          </div>
          <button
            type="button"
            onClick={() => {
              cleSessionFormulaireRef.current = '';
              setPvEnModification(null);
              setBureauSelectionneId('');
            }}
            className="bg-blue-900 text-white px-3 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer"
          >
            Annuler la modification
          </button>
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

          {scrutins.length > 0 && (
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-300 gap-1 overflow-x-auto max-w-full">
              {scrutins.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    cleSessionFormulaireRef.current = '';
                    setTypeScrutinActif(s.code_scrutin);
                    setBureauSelectionneId('');
                    setPvEnModification(null);
                    setPvDoublonAlerte(null);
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
          )}
        </div>
      </div>

      {pvDoublonAlerte && (
        <div className="bg-amber-50 border-2 border-amber-400 rounded-xl p-4 shadow-lg space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <h4 className="font-black uppercase text-xs text-amber-950">
                ⚠️ PV déjà transmis — {pvDoublonAlerte.bureau?.nom_bureau} ({labelScrutinActif})
              </h4>
              <p className="text-[11px] text-amber-900 font-medium">
                Transmis par <strong>{pvDoublonAlerte.pv.nom_scrutateur || 'Non renseigné'}</strong>{' '}
                {pvDoublonAlerte.pv.created_at
                  ? `le ${new Date(pvDoublonAlerte.pv.created_at).toLocaleString('fr-FR')} `
                  : ''}
                • Statut : <strong>{pvDoublonAlerte.pv.statut_validation || 'EN_ATTENTE'}</strong>
                {pvDoublonAlerte.pv.demande_reouverture_statut
                  ? ` • Réouverture : ${pvDoublonAlerte.pv.demande_reouverture_statut}`
                  : ''}
              </p>
              <p className="text-[10.5px] text-slate-700">
                Inscrits : <strong>{formaterNombre(pvDoublonAlerte.pv.inscrits_pv)}</strong> •
                Votants : <strong>{formaterNombre(pvDoublonAlerte.pv.votants_pv)}</strong> •
                Exprimés : <strong>{formaterNombre(pvDoublonAlerte.pv.suffrages_exprimes)}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPvDoublonAlerte(null)}
              className="text-amber-900 hover:bg-amber-200/70 px-2 py-1 rounded-lg font-black text-xs cursor-pointer"
            >
              ✕
            </button>
          </div>

          {autresScrutinsDoublon.length > 0 && (
            <div className="bg-white/90 border border-amber-300 rounded-lg p-3 space-y-2">
              <div className="text-[10px] font-black uppercase text-slate-900">
                Souhaitez-vous remplir ce même bureau pour une autre élection disponible ?
              </div>
              <div className="flex flex-wrap gap-2">
                {autresScrutinsDoublon.map((scr) => (
                  <button
                    key={scr.id}
                    type="button"
                    onClick={() => {
                      cleSessionFormulaireRef.current = '';
                      setTypeScrutinActif(scr.code_scrutin);
                      setBureauSelectionneId(pvDoublonAlerte.bureau.id);
                      setPvDoublonAlerte(null);
                    }}
                    className="bg-blue-600 hover:bg-blue-500 text-white font-black px-3 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer"
                  >
                    🗳️ Remplir pour {scr.nom_scrutin}
                  </button>
                ))}
              </div>
            </div>
          )}

          {peutModifierDirectementPv(pvDoublonAlerte.pv) ? (
            <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[10.5px] text-emerald-950 font-semibold">
                Ce PV est encore <strong>en attente de validation</strong> (ou réouvert par le
                QG) : vous pouvez le modifier directement.
              </div>
              <button
                type="button"
                disabled={licenceExpiree || !droits.modification}
                onClick={() =>
                  activerModificationPvExistant(pvDoublonAlerte.bureau, pvDoublonAlerte.pv)
                }
                className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black px-3.5 py-2 rounded-lg text-[10px] uppercase cursor-pointer"
              >
                ✏️ Modifier ce PV
              </button>
            </div>
          ) : (
            <div className="bg-red-50 border border-red-300 rounded-lg p-3 space-y-2">
              <div className="text-[10.5px] text-red-950 font-bold">
                🔒 Ce PV a déjà été réceptionné/validé par le QG. Pour le modifier, envoyez une
                requête motivée au QG :
              </div>
              <textarea
                rows="2"
                disabled={envoiReouvertureEnCours}
                value={motifReouvertureDraft}
                onChange={(e) => setMotifReouvertureDraft(e.target.value)}
                placeholder="Ex: Erreur de report sur le bulletin nul constatée sur le PV signé..."
                className="w-full bg-white border border-red-300 rounded-lg p-2 text-xs text-slate-900"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={envoiReouvertureEnCours}
                  onClick={envoyerDemandeReouvertureQg}
                  className="bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-black px-4 py-2 rounded-lg text-[10px] uppercase cursor-pointer"
                >
                  {envoiReouvertureEnCours
                    ? 'Envoi...'
                    : '📩 Envoyer la requête de réouverture au QG'}
                </button>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block font-black text-[10px] uppercase text-amber-950">
              Ou modifier uniquement le commentaire / observation
            </label>
            <textarea
              rows="2"
              disabled={licenceExpiree || !droits.modification || miseAJourCommentaireEnCours}
              value={commentaireEditDraft}
              onChange={(e) => setCommentaireEditDraft(e.target.value)}
              className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs text-slate-900"
            />
            <div className="flex flex-wrap gap-2 justify-end">
              {bureauxNonTransmisDisponibles.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPvDoublonAlerte(null);
                    setRechercheBureauInput('');
                    setModalBureauOuverte(true);
                  }}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-black px-3.5 py-2 rounded-lg text-[10px] uppercase cursor-pointer"
                >
                  🔍 Choisir un autre bureau ({formaterNombre(bureauxNonTransmisDisponibles.length)})
                </button>
              )}
              <button
                type="button"
                disabled={licenceExpiree || !droits.modification || miseAJourCommentaireEnCours}
                onClick={enregistrerCommentairePvExistant}
                className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-black px-4 py-2 rounded-lg text-[10px] uppercase cursor-pointer"
              >
                {miseAJourCommentaireEnCours ? 'Enregistrement...' : '💾 Enregistrer le commentaire'}
              </button>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={verifierAvantEnvoi} className="space-y-4">
        <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3">
          <div className="flex justify-between items-center border-b border-slate-200 pb-2.5">
            <span className="font-black text-black uppercase text-xs flex items-center gap-1.5">
              <span>📍</span> 1. IDENTIFICATION DU BUREAU ({labelScrutinActif})
            </span>
            <span className="bg-emerald-50 text-emerald-700 border border-emerald-300 px-2.5 py-0.5 rounded-full text-[9px] font-black">
              {estAdminOuSuperAdmin
                ? 'Tous bureaux (Admin)'
                : `${formaterNombre(bureauxAutorises.length)} bureau(x) affecté(s)`}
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
                {bureauActif
                  ? `${bureauActif.commune} — ${bureauActif.centre_vote} (${bureauActif.nom_bureau}) ${
                      pvEnModification ? ' [✏️ MODIFICATION]' : ''
                    }`
                  : '-- Cliquez pour sélectionner votre bureau de vote --'}
              </span>
              <span className="text-red-600 shrink-0">🔍</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase">
                Nom du Représentant *
              </label>
              <input
                type="text"
                readOnly
                tabIndex={-1}
                required
                value={nomScrutateur}
                className="w-full bg-slate-200/80 border border-slate-300 rounded-lg p-2 font-bold text-slate-800 text-xs uppercase cursor-not-allowed select-none"
              />
            </div>
            <div>
              <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase">
                Téléphone Scrutateur
              </label>
              <input
                type="tel"
                readOnly
                tabIndex={-1}
                value={telScrutateur}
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
            {bureauActif && numVotants > 0 && (
              <span
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-black uppercase border-2 shadow-xs ${
                  coherenceArithmetique
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-400'
                    : 'bg-red-50 text-red-700 border-red-400'
                }`}
              >
                {coherenceArithmetique
                  ? `✓ PV Cohérent (${formaterNombre(totalVoixSaisies)} / ${formaterNombre(
                      suffragesExprimesCalcules
                    )} exprimés)`
                  : `⚠️ RESTE ${formaterNombre(voixRestantesARepartir)} VOIX À RÉPARTIR`}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block font-black mb-1 text-[9.5px] text-slate-700 uppercase">
                Inscrits
              </label>
              <input
                type="text"
                readOnly
                tabIndex={-1}
                value={inscritsPv ? formaterNombre(inscritsPv) : '0'}
                className="w-full bg-slate-200/80 border border-slate-300 rounded-lg p-2 font-mono font-black text-slate-700 text-center text-xs cursor-not-allowed select-none"
              />
            </div>
            <div>
              <label className="block font-black mb-1 text-[9.5px] text-slate-700 uppercase">
                Votants *
              </label>
              <input
                type="number"
                min="0"
                max={numInscrits > 0 ? numInscrits : undefined}
                disabled={!bureauActif || !peutTransmettre || saisieVerrouilleePourBureau}
                required
                value={votantsPv}
                onChange={(e) => handleChangeVotants(e.target.value)}
                className="w-full border border-slate-300 rounded-lg p-2 font-mono font-black text-center text-xs text-red-600 disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-black mb-1 text-[9.5px] text-slate-700 uppercase">
                Nuls
              </label>
              <input
                type="number"
                min="0"
                max={numVotants}
                disabled={
                  !bureauActif || !peutTransmettre || numVotants === 0 || saisieVerrouilleePourBureau
                }
                value={bulletinsNuls}
                onChange={(e) => handleChangeNuls(e.target.value)}
                className="w-full border border-slate-300 rounded-lg p-2 font-mono font-black text-center text-xs disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-black mb-1 text-[9.5px] text-emerald-700 uppercase">
                Exprimés
              </label>
              <div className="w-full bg-emerald-50 border border-emerald-300 rounded-lg p-2 font-mono font-black text-emerald-800 text-center text-xs">
                {formaterNombre(suffragesExprimesCalcules)}
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <span className="block font-black text-[10px] text-slate-800 uppercase">
              Voix par liste ({labelScrutinActif}) :
            </span>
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
                      className="w-4 h-4 rounded-full shrink-0 border border-slate-400"
                      style={{ backgroundColor: liste.couleur_hex || '#334155' }}
                    />
                    <div className="min-w-0">
                      <span className="font-black text-slate-900 text-xs uppercase block truncate">
                        {liste.sigle_parti}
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
                      saisieVerrouilleePourBureau
                    }
                    placeholder="0"
                    value={voixParListe[liste.id] || ''}
                    onChange={(e) => handleChangeVoixListe(liste.id, e.target.value)}
                    className="w-24 border border-slate-300 rounded-lg p-2 font-mono font-black text-right text-xs text-red-600 disabled:bg-slate-100"
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-3">
          <div className="flex justify-between items-center border-b border-slate-200 pb-2.5">
            <span className="font-black text-black uppercase text-xs">
              📸 3. SCANNER LE PROCÈS-VERBAL SIGNÉ (PDF)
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
              onClick={handleClicScanPv}
              className="flex-1 bg-gradient-to-r from-red-600 to-orange-600 text-white font-black py-3 px-3 rounded-xl text-xs uppercase cursor-pointer"
            >
              {traitementScanEnCours
                ? 'Traitement du scan...'
                : pagesScannees.length === 0
                  ? aUnScanDisponible
                    ? '➕ Ajouter / Rescanner (Caméra arrière)'
                    : '📷 Photographier / Scanner le PV (Caméra arrière)'
                  : `➕ Ajouter une page (${formaterNombre(pagesScannees.length)} scannée(s))`}
            </button>
            <button
              type="button"
              onClick={() => fileInputScanRef.current?.click()}
              className="bg-slate-100 border border-slate-300 font-black py-3 px-3 rounded-xl text-xs uppercase cursor-pointer"
            >
              🖼️ Galerie
            </button>
            {pagesScannees.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={telechargerPdfLocal}
                  className="bg-slate-100 border border-slate-300 font-black py-3 px-4 rounded-xl text-xs uppercase cursor-pointer"
                >
                  📄 Voir PDF
                </button>
                <button
                  type="button"
                  onClick={effacerTousScans}
                  className="bg-rose-50 text-rose-700 border border-rose-300 font-black py-3 px-3 rounded-xl text-xs uppercase cursor-pointer"
                >
                  🗑️ Effacer tout
                </button>
              </>
            )}
          </div>

          {pvEnModification && pvExistantScanUrl && conserverScanExistant && (
            <div className="bg-blue-50 border border-blue-300 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-blue-950 font-semibold">
                📎 Scan déjà transmis conservé :{' '}
                <strong>{pvExistantScanNom || 'PV_enregistre.pdf'}</strong>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={pvExistantScanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="bg-blue-900 text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase"
                >
                  👁️ Ouvrir PDF
                </a>
                <button
                  type="button"
                  onClick={() => setConserverScanExistant(false)}
                  className="bg-white text-rose-700 border border-rose-300 px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase cursor-pointer"
                >
                  Retirer
                </button>
              </div>
            </div>
          )}

          {pagesScannees.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
              {pagesScannees.map((imgData, idx) => (
                <div
                  key={idx}
                  className="relative border border-slate-300 rounded-xl overflow-hidden bg-slate-100"
                >
                  <img
                    src={imgData}
                    alt={`Page PV ${idx + 1}`}
                    className="w-full h-36 object-cover"
                  />
                  <div className="px-2 py-1 bg-slate-900/85 text-white flex items-center justify-between text-[10px] font-bold">
                    <span>Page {idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => supprimerPageScan(idx)}
                      className="text-rose-300 hover:text-white font-black cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-md space-y-2">
          <label className="block font-black text-black uppercase text-xs">
            📝 4. OBSERVATIONS / COMMENTAIRES (OPTIONNEL)
          </label>
          <textarea
            rows="2"
            disabled={!bureauActif || !peutTransmettre || saisieVerrouilleePourBureau}
            value={observationsPv}
            onChange={(e) => setObservationsPv(e.target.value)}
            className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-xs"
          />
        </div>

        <button
          type="submit"
          disabled={
            !peutTransmettre ||
            sauvegardeEnCours ||
            !typeScrutinActif ||
            !bureauActif ||
            !coherenceArithmetique ||
            saisieVerrouilleePourBureau
          }
          className="w-full bg-gradient-to-r from-red-600 to-orange-600 disabled:opacity-50 text-white font-black py-3.5 rounded-xl text-xs uppercase tracking-wider shadow-lg cursor-pointer"
        >
          {sauvegardeEnCours
            ? '⚡ Transmission rapide au QG...'
            : pvEnModification
              ? '💾 Enregistrer la modification et renvoyer au QG'
              : '🚀 Transmettre le PV et les Résultats au QG'}
        </button>
      </form>

      {/* Modale Caméra Arrière Automatique */}
      {cameraModalOuverte && (
        <div className="fixed inset-0 bg-slate-950/95 flex flex-col justify-between z-50 p-4 text-white">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h4 className="font-black uppercase text-xs">
                📷 Caméra {cameraFacingMode === 'environment' ? 'Arrière (Active)' : 'Avant'}
              </h4>
              <p className="text-[10px] text-slate-300">
                Cadrez le procès-verbal puis appuyez sur Capturer ({pagesScannees.length} page(s))
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  demarrerCameraArriere(
                    cameraFacingMode === 'environment' ? 'user' : 'environment'
                  )
                }
                className="bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase cursor-pointer"
              >
                🔄 Inverser
              </button>
              <button
                type="button"
                onClick={() => setCameraModalOuverte(false)}
                className="bg-rose-600 hover:bg-rose-500 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center my-3 overflow-hidden rounded-2xl bg-black relative">
            {cameraDemarrage && (
              <div className="text-xs font-bold text-slate-300">
                Activation de la caméra arrière...
              </div>
            )}
            {cameraErreur ? (
              <div className="p-5 text-center space-y-3 max-w-sm">
                <p className="text-xs text-amber-300 font-bold">{cameraErreur}</p>
                <button
                  type="button"
                  onClick={() => {
                    setCameraModalOuverte(false);
                    fileInputScanRef.current?.click();
                  }}
                  className="bg-orange-600 text-white font-black px-4 py-2 rounded-xl text-xs uppercase cursor-pointer"
                >
                  Ouvrir l&apos;appareil photo système
                </button>
              </div>
            ) : (
              <video
                ref={videoCameraRef}
                autoPlay
                playsInline
                muted
                className="max-h-full w-full object-contain"
              />
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={filtreContrasteActif}
                onChange={(e) => setFiltreContrasteActif(e.target.checked)}
                className="accent-red-600 w-4 h-4"
              />
              <span>Mode N&amp;B Haute Lisibilité</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={Boolean(cameraErreur) || cameraDemarrage}
                onClick={capturerPhotoCameraArriere}
                className="bg-gradient-to-r from-red-600 to-orange-600 disabled:opacity-50 text-white font-black px-5 py-3 rounded-xl text-xs uppercase cursor-pointer"
              >
                📸 Capturer la page
              </button>
              {pagesScannees.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCameraModalOuverte(false)}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-black px-4 py-3 rounded-xl text-xs uppercase cursor-pointer"
                >
                  Terminer ({pagesScannees.length})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xl text-slate-900 mt-6">
        <div className="p-3.5 bg-slate-100 border-b border-slate-200 flex justify-between items-center">
          <span className="font-black uppercase text-xs">
            📋 PV TRANSMIS ({formaterNombre(pvVisibles.length)})
          </span>
        </div>
        <div className="divide-y divide-slate-200 max-h-64 overflow-y-auto">
          {pvVisibles.map((pv) => {
            const b = bureaux.find((bx) => String(bx.id) === String(pv.id_bureau));
            const scr = scrutins.find((s) => codesScrutinEquivalents(s.code_scrutin, pv.type_scrutin));
            return (
              <div
                key={pv.id}
                onClick={() => setPvConsulte(pv)}
                className="p-3.5 flex justify-between items-center hover:bg-red-50/60 cursor-pointer"
              >
                <div>
                  <span className="font-black text-slate-900 uppercase text-xs block">
                    {b ? `${b.commune ? b.commune + ' — ' : ''}${b.nom_bureau}` : `Bureau #${pv.id_bureau}`}{' '}
                    ({scr ? scr.nom_scrutin : pv.type_scrutin})
                  </span>
                  <span className="text-[10px] text-slate-600">
                    Scrutateur : {pv.nom_scrutateur || '—'} • Statut :{' '}
                    {pv.statut_validation || 'EN_ATTENTE'}
                    {pv.demande_reouverture_statut === 'EN_ATTENTE'
                      ? ' • 📩 Réouverture demandée'
                      : pv.demande_reouverture_statut === 'ACCEPTEE'
                        ? ' • 🔓 Réouverture acceptée'
                        : ''}
                  </span>
                </div>
                <span className="bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold px-2.5 py-1 rounded-lg text-[9px] uppercase">
                  {String(pv.id).startsWith('local_') ? 'Local' : 'Cloud ✓'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {pvConsulte && (
        <div className="fixed inset-0 bg-slate-950/80 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-300 w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white px-4 py-3 flex justify-between items-center">
              <h4 className="font-black uppercase text-xs">PROCÈS-VERBAL</h4>
              <button
                type="button"
                onClick={() => setPvConsulte(null)}
                className="text-slate-300 hover:text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs overflow-y-auto flex-1">
              <div>
                Scrutateur : <strong>{pvConsulte.nom_scrutateur || '—'}</strong> • Statut :{' '}
                <strong>{pvConsulte.statut_validation || 'EN_ATTENTE'}</strong>
              </div>
              <div>
                Inscrits : <strong>{formaterNombre(pvConsulte.inscrits_pv)}</strong> • Votants :{' '}
                <strong>{formaterNombre(pvConsulte.votants_pv)}</strong> • Exprimés :{' '}
                <strong>{formaterNombre(pvConsulte.suffrages_exprimes)}</strong>
              </div>
              {(pvConsulte.observations_scrutateur ||
                lireObservationLocaleSecours(entrepriseId, pvConsulte.id)) && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px]">
                  Observation :{' '}
                  <strong>
                    {pvConsulte.observations_scrutateur ||
                      lireObservationLocaleSecours(entrepriseId, pvConsulte.id)}
                  </strong>
                </div>
              )}

              {pvConsulte.url_pv_pdf && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-blue-950 truncate">
                    📄 {pvConsulte.nom_fichier_pdf || 'PV_scanne.pdf'}
                  </span>
                  <a
                    href={pvConsulte.url_pv_pdf}
                    target="_blank"
                    rel="noreferrer"
                    className="bg-blue-900 text-white px-3 py-1 rounded-lg text-[10px] font-black uppercase shrink-0"
                  >
                    Ouvrir PDF
                  </a>
                </div>
              )}

              {scansConsulteLocaux.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {scansConsulteLocaux.map((imgData, idx) => (
                    <div
                      key={idx}
                      className="border border-slate-200 rounded-lg overflow-hidden bg-slate-100"
                    >
                      <img
                        src={imgData}
                        alt={`Scan ${idx + 1}`}
                        className="w-full h-32 object-cover"
                      />
                    </div>
                  ))}
                </div>
              )}

              {detailVoixConsulte.map((d, i) => (
                <div key={i} className="flex justify-between border-b border-slate-100 py-1">
                  <span>
                    {d.sigle} — {d.nom_parti}
                  </span>
                  <strong>{formaterNombre(d.voix)} voix</strong>
                </div>
              ))}
            </div>
            <div className="bg-slate-100 px-4 py-3 flex justify-between">
              {estAdminOuSuperAdmin && droits.suppression && (
                <button
                  type="button"
                  onClick={() => demanderSuppressionPv(pvConsulte)}
                  className="bg-red-600 text-white font-black px-3 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer"
                >
                  🗑️ Supprimer
                </button>
              )}
              <button
                type="button"
                onClick={() => setPvConsulte(null)}
                className="bg-slate-900 text-white font-black px-4 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {modaleConfirmationSuppressionOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-5 max-w-md w-full text-center space-y-4">
            <h4 className="font-black uppercase text-xs">Confirmation de suppression</h4>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModaleConfirmationSuppressionOuverte(false)}
                className="flex-1 bg-slate-200 py-2 rounded-xl font-bold text-xs uppercase cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={confirmerSuppressionPv}
                className="flex-1 bg-red-600 text-white py-2 rounded-xl font-black text-xs uppercase cursor-pointer"
              >
                Oui, Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {modaleConfirmationOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-5 max-w-md w-full space-y-3">
            <h4 className="font-black uppercase text-xs text-center">
              {aUnScanDisponible ? 'Confirmation de transmission' : 'PV non scanné'}
            </h4>
            {!aUnScanDisponible && (
              <div className="bg-amber-50 border border-amber-300 p-3 rounded-xl space-y-2">
                <label className="flex items-center gap-2 text-[10px] font-bold">
                  <input
                    type="checkbox"
                    checked={certifieAbsenceScan}
                    onChange={(e) => setCertifieAbsenceScan(e.target.checked)}
                  />
                  <span>Je certifie l&apos;impossibilité de scanner le PV</span>
                </label>
                {certifieAbsenceScan && (
                  <textarea
                    rows="2"
                    value={raisonAbsenceScan}
                    onChange={(e) => setRaisonAbsenceScan(e.target.value)}
                    placeholder="Motif obligatoire..."
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs"
                  />
                )}
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModaleConfirmationOuverte(false)}
                className="flex-1 bg-slate-200 py-2 rounded-xl font-bold text-xs uppercase cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={envoyerPvAuQg}
                className="flex-1 bg-red-600 text-white py-2 rounded-xl font-black text-xs uppercase cursor-pointer"
              >
                Oui, Envoyer
              </button>
            </div>
          </div>
        </div>
      )}

      {modalBureauOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border border-slate-300 w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
            <div className="bg-slate-100 px-4 py-3 border-b flex justify-between items-center">
              <h4 className="font-black uppercase text-xs">
                🔍 Sélectionner un bureau ({labelScrutinActif})
              </h4>
              <button
                type="button"
                onClick={() => setModalBureauOuverte(false)}
                className="font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-3 border-b">
              <input
                type="text"
                autoFocus
                value={rechercheBureauInput}
                onChange={(e) => setRechercheBureauInput(e.target.value)}
                placeholder="Rechercher..."
                className="w-full border border-slate-300 rounded-lg p-2 text-xs"
              />
            </div>
            <div className="overflow-y-auto p-2 space-y-1 flex-1">
              {bureauxFiltresModal.map((b) => {
                const pvEx = recupererPvExistantPourBureau(b.id);
                return (
                  <div
                    key={b.id}
                    onClick={() => gererSelectionBureau(b)}
                    className={`p-3 rounded-xl border flex justify-between items-center cursor-pointer ${
                      pvEx
                        ? 'bg-amber-50 border-amber-300 hover:bg-amber-100'
                        : 'border-slate-200 hover:border-red-600 hover:bg-red-50/50'
                    }`}
                  >
                    <div>
                      <span className="font-black uppercase text-xs block">
                        {b.commune} — {b.nom_bureau}
                      </span>
                      <span className="text-[10px] text-slate-600">
                        {b.centre_vote} ({formaterNombre(b.nombre_inscrits)} inscrits)
                      </span>
                    </div>
                    {pvEx ? (
                      <span className="bg-amber-100 text-amber-900 border border-amber-300 font-black px-2 py-1 rounded text-[9px] uppercase">
                        ✓ Déjà transmis ({pvEx.statut_validation || 'EN_ATTENTE'})
                      </span>
                    ) : (
                      <span className="text-red-600 text-[10px] font-bold">Sélectionner →</span>
                    )}
                  </div>
                );
              })}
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