'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { supabase } from '@/lib/supabase';
import { genererPdfBillet, partagerBilletWhatsApp } from '@/lib/billetPdf';

const TAILLE_LOT = 500;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function estUuidValide(valeur) {
  return UUID_REGEX.test(String(valeur || '').trim());
}

function genererTokenQr() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `EVT-${code}`;
}

function genererSlug(titre) {
  return String(titre || 'evenement')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function formaterDateHeureBillet(valeur) {
  if (!valeur) return '';
  const brut = String(valeur).trim();
  const match = brut.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}:\d{2})/);
  if (match) {
    const [, annee, mois, jour, heure] = match;
    return `${jour}/${mois}/${annee} à ${heure}`;
  }
  return brut.replace('T', ' ');
}

function versDatetimeLocal(valeur) {
  if (!valeur) return '';
  const match = String(valeur).match(/^(\d{2})\/(\d{2})\/(\d{4})\s*(?:à|T)?\s*(\d{2}:\d{2})/);
  if (match) {
    const [, jour, mois, annee, heure] = match;
    return `${annee}-${mois}-${jour}T${heure}`;
  }
  return String(valeur).slice(0, 16);
}

function obtenirDatetimeLocalMaintenant() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
}

function formaterFcfa(montant) {
  return `${Number(montant || 0).toLocaleString('fr-FR')} FCFA`;
}

function capitaliserPhrase(texte) {
  const propre = String(texte || '').trim();
  if (!propre) return '';
  return propre.charAt(0).toUpperCase() + propre.slice(1);
}

function normaliserTables(listeOuChaine) {
  const brut = Array.isArray(listeOuChaine)
    ? listeOuChaine
    : String(listeOuChaine || '').split(/[,;\n|]+/);
  const set = new Set();
  brut.forEach((t) => {
    const propre = String(t || '').trim().toUpperCase();
    if (propre) set.add(propre);
  });
  return Array.from(set);
}

function obtenirBaseUrlPublique() {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/$/, '');
  }
  if (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_APP_URL) {
    return String(process.env.NEXT_PUBLIC_APP_URL).replace(/\/$/, '');
  }
  return '';
}

function compresserFichierEnDataUrl(fichier, maxDim = 900, qualite = 0.82) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result || '');
      if (!src.startsWith('data:image/')) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', qualite));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(fichier);
  });
}

async function chargerToutesLesLignes(buildQuery) {
  const toutes = [];
  let offset = 0;

  while (true) {
    const { data, error } = await buildQuery().range(offset, offset + TAILLE_LOT - 1);
    if (error) return { data: toutes, error };
    const lot = Array.isArray(data) ? data : [];
    toutes.push(...lot);
    if (lot.length < TAILLE_LOT) break;
    offset += TAILLE_LOT;
  }

  return { data: toutes, error: null };
}

const VILLES_SUGGEREES = ['YAOUNDÉ', 'DOUALA', 'MBALMAYO', 'BAFOUSSAM'];
const QUARTIERS_SUGGEREES = ['BASTOS', 'ESSOS', 'AKWA', 'BONAPRISO', 'CENTRE-VILLE'];

const TYPES_EVENEMENT = [
  'ÉVÉNEMENT',
  'MARIAGE',
  'ANNIVERSAIRE',
  'GALA',
  'SOIRÉE',
  'CÉRÉMONIE',
  'CONCERT',
  'CONFÉRENCE',
  'SÉMINAIRE',
  'COMPÉTITION',
];

const MODES_BILLETTERIE = [
  { value: 'INVITATION_UNIQUEMENT', label: 'INVITATION (SANS VENTE)' },
  { value: 'VENTE_TICKETS', label: 'VENTE DE TICKETS' },
];

const STATUTS_PUBLICATION = [
  { value: 'BROUILLON', label: 'BROUILLON' },
  { value: 'PUBLIE', label: 'PUBLIÉ' },
  { value: 'TERMINE', label: 'TERMINÉ' },
  { value: 'ANNULE', label: 'ANNULÉ' },
];

const STATUTS_INVITE = [
  { value: 'VALIDE', label: 'INVITÉ / VALIDE' },
  { value: 'CONFIRME', label: 'CONFIRMÉ (RSVP)' },
  { value: 'DECLINE', label: 'DÉCLINÉ' },
  { value: 'CONSOMME', label: 'CONSOMMÉ' },
];

const OPTIONS_DRESS_CODE = ['Chic / Soirée', 'Noir & Or', 'Noir & Rouge', 'Traditionnel', 'Décontracté'];
const OPTIONS_ACCES = ['Sur billet QR', 'VIP', 'Entrée nominative', 'Famille & amis'];
const OPTIONS_AMBIANCE = ['Festif', 'Gala', 'Privé', 'Professionnel'];
const OPTIONS_CADEAUX = ['Souhaités', 'Optionnels', 'Enveloppe', 'Non requis'];
const OPTIONS_TOLERANCE = [
  { value: 'STRICT', label: 'Strict (0 min)' },
  { value: 'RETARD_15', label: 'Retard toléré : 15 min' },
  { value: 'RETARD_30', label: 'Retard toléré : 30 min' },
  { value: 'RETARD_45', label: 'Retard toléré : 45 min' },
  { value: 'RETARD_60', label: 'Retard toléré : 60 min' },
  { value: 'PERSONNALISE', label: 'Retard toléré : saisir...' },
  { value: 'FLEXIBLE', label: 'Flexible' },
];
const CATEGORIES_BILLET_DEFAUT = [
  { nom: 'STANDARD', quota: 0, tables: [] },
  { nom: 'VIP', quota: 0, tables: ['TABLE 001', 'TABLE 002'] },
  { nom: 'TABLE', quota: 0, tables: ['TABLE 003', 'TABLE 004', 'TABLE 005'] },
  { nom: 'B2B', quota: 0, tables: [] },
  { nom: 'FAMILLE', quota: 0, tables: [] },
];
const FORMULES_POLITESSE = [
  "Nous avons l'honneur de vous convier à cette célébration.",
  'Votre présence illuminera ce moment précieux, soyez les bienvenus.',
  'C’est avec joie que nous vous invitons à partager cet événement.',
];

const BTN_EVENT_DEGRADE =
  'bg-gradient-to-r from-neutral-950 via-amber-500 to-yellow-400 hover:from-neutral-900 hover:via-amber-400 hover:to-yellow-300 text-white border border-yellow-300/60 shadow-lg shadow-amber-500/20 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]';

function BoutonListeModale({ label, valueLabel, disabled = false, onClick, className = '' }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`w-full bg-[#08162b] hover:bg-[#0d213e] border border-slate-600 hover:border-amber-400/70 rounded-xl px-2.5 py-2 text-left flex items-center justify-between gap-2 transition active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed ${className}`}
    >
      <span className="min-w-0 truncate">
        {label && (
          <span className="text-[9px] font-black uppercase text-amber-300/90 mr-1.5">
            {label} :
          </span>
        )}
        <span className="text-white font-bold uppercase text-[10px] sm:text-xs">
          {valueLabel || 'SÉLECTIONNER'}
        </span>
      </span>
      <span className="text-amber-300 font-black text-xs shrink-0">▾</span>
    </button>
  );
}

function BadgeStatutInvite({ inv, estModeInvitationUniquement }) {
  const classe = inv.est_present
    ? 'bg-emerald-950 text-emerald-300 border-emerald-400/40'
    : inv.statut === 'CONSOMME'
    ? 'bg-rose-950 text-rose-200 border-rose-500/40'
    : inv.statut === 'CONFIRME'
    ? 'bg-sky-950 text-sky-200 border-sky-400/40'
    : inv.statut === 'DECLINE'
    ? 'bg-slate-900 text-slate-400 border-slate-600'
    : 'bg-[#152947] text-amber-200 border-amber-400/40';

  const libelle = inv.est_present
    ? 'PRÉSENT'
    : inv.statut === 'CONSOMME'
    ? 'CONSOMMÉ'
    : inv.statut === 'CONFIRME'
    ? 'CONFIRMÉ'
    : inv.statut === 'DECLINE'
    ? 'DÉCLINÉ'
    : estModeInvitationUniquement
    ? 'INVITATION'
    : 'VALIDE';

  return (
    <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${classe}`}>
      {libelle}
    </span>
  );
}

export default function BilletterieModule({ entrepriseId = null, licenceExpiree = false }) {
  const [onglet, setOnglet] = useState('dashboard');
  const [evenements, setEvenements] = useState([]);
  const [evenementActif, setEvenementActif] = useState(null);
  const [typesBillets, setTypesBillets] = useState([]);
  const [invites, setInvites] = useState([]);
  const [scans, setScans] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [suppressionEnCoursId, setSuppressionEnCoursId] = useState(null);

  const [categoriesConfig, setCategoriesConfig] = useState(CATEGORIES_BILLET_DEFAUT);
  const [modalCategorieOuverte, setModalCategorieOuverte] = useState(false);
  const [rechercheCategorie, setRechercheCategorie] = useState('');
  const [nouvelleCatNom, setNouvelleCatNom] = useState('');
  const [nouvelleCatQuota, setNouvelleCatQuota] = useState('0');
  const [nouvelleCatTables, setNouvelleCatTables] = useState('');

  const [enLigne, setEnLigne] = useState(true);

  const [modaleSelect, setModaleSelect] = useState(null);
  const [modaleNotif, setModaleNotif] = useState(null);
  const [modaleConfirm, setModaleConfirm] = useState(null);

  const [inviteSelectionne, setInviteSelectionne] = useState(null);
  const [modalActionsInvitesOuvert, setModalActionsInvitesOuvert] = useState(false);

  // Modales contrôle QR (validation au scan + historique détaillé par ticket)
  const [modaleValidationScan, setModaleValidationScan] = useState(null);
  const [validationScanEnCours, setValidationScanEnCours] = useState(false);
  const [ticketScanSelectionne, setTicketScanSelectionne] = useState(null);

  const notifier = useCallback((type, message, titre = '') => {
    const titresDefaut = {
      success: 'CONFIRMATION',
      error: 'ATTENTION',
      info: 'INFORMATION',
    };
    setModaleNotif({
      type,
      titre: titre || titresDefaut[type] || 'NOTIFICATION',
      message: String(message || '').toUpperCase(),
    });
  }, []);

  const ouvrirSelectModale = useCallback(({ titre, options, valeurActuelle, onSelect }) => {
    setModaleSelect({
      titre: String(titre || 'CHOISIR UNE OPTION').toUpperCase(),
      options: Array.isArray(options) ? options : [],
      valeurActuelle,
      onSelect,
    });
  }, []);

  const [filtreStatut, setFiltreStatut] = useState('TOUS');
  const [rechercheInvite, setRechercheInvite] = useState('');

  const [modalEvenementOuvert, setModalEvenementOuvert] = useState(false);
  const [evenementEnEdition, setEvenementEnEdition] = useState(null);
  const [modalTicketOuvert, setModalTicketOuvert] = useState(false);
  const [ticketEnEdition, setTicketEnEdition] = useState(null);
  const [modalInviteOuvert, setModalInviteOuvert] = useState(false);
  const [inviteEnEdition, setInviteEnEdition] = useState(null);
  const [evenementInviteId, setEvenementInviteId] = useState('');

  const [modalImportOuvert, setModalImportOuvert] = useState(false);
  const [texteImport, setTexteImport] = useState('');
  const [importEnCours, setImportEnCours] = useState(false);
  const [envoiEmailId, setEnvoiEmailId] = useState(null);

  const [titre, setTitre] = useState('');
  const [typeEvenement, setTypeEvenement] = useState('ÉVÉNEMENT');
  const [modeBilletterie, setModeBilletterie] = useState('INVITATION_UNIQUEMENT');
  const [statutPublication, setStatutPublication] = useState('BROUILLON');
  const [dateEvenement, setDateEvenement] = useState('');
  const [dateFinEvenement, setDateFinEvenement] = useState('');
  const [capaciteMax, setCapaciteMax] = useState('');
  const [slugPublic, setSlugPublic] = useState('');
  const [enLigneEvt, setEnLigneEvt] = useState(false);
  const [lienStreaming, setLienStreaming] = useState('');
  const [ville, setVille] = useState('');
  const [quartier, setQuartier] = useState('');
  const [lienMaps, setLienMaps] = useState('');
  const [description, setDescription] = useState('');
  const [fichierVisuel, setFichierVisuel] = useState(null);
  const [apercuVisuel, setApercuVisuel] = useState(null);
  const [visuelSupprime, setVisuelSupprime] = useState(false);
  const inputGalerieRef = useRef(null);
  const inputCameraRef = useRef(null);

  const [dressCode, setDressCode] = useState('Chic / Soirée');
  const [typeAcces, setTypeAcces] = useState('Sur billet QR');
  const [ambiance, setAmbiance] = useState('Festif');
  const [cadeaux, setCadeaux] = useState('Optionnels');
  const [modeTolerance, setModeTolerance] = useState('RETARD_30');
  const [retardMinutes, setRetardMinutes] = useState('30');
  const [formulePolitesse, setFormulePolitesse] = useState(FORMULES_POLITESSE[0]);

  const [tktCategorie, setTktCategorie] = useState('STANDARD');
  const [tktNom, setTktNom] = useState('');
  const [tktDescription, setTktDescription] = useState('');
  const [tktPrixXaf, setTktPrixXaf] = useState('');
  const [tktQuotaMax, setTktQuotaMax] = useState('');
  const [tktTablesTexte, setTktTablesTexte] = useState('');
  const [tktEnVente, setTktEnVente] = useState(true);

  const [nomInvite, setNomInvite] = useState('');
  const [prenomInvite, setPrenomInvite] = useState('');
  const [telInvite, setTelInvite] = useState('');
  const [emailInvite, setEmailInvite] = useState('');
  const [categorieBillet, setCategorieBillet] = useState('STANDARD');
  const [typeBilletId, setTypeBilletId] = useState('');
  const [accompagnantsMax, setAccompagnantsMax] = useState(0);
  const [infoInvite, setInfoInvite] = useState('');
  const [statutInvite, setStatutInvite] = useState('VALIDE');

  const [scanActif, setScanActif] = useState(false);
  const [erreurCamera, setErreurCamera] = useState('');
  const [sensScan, setSensScan] = useState('ENTREE');
  const [codeManuel, setCodeManuel] = useState('');
  const [porteEntree, setPorteEntree] = useState('PORTE PRINCIPALE');
  const [agentScan, setAgentScan] = useState('');
  const [resultatScan, setResultatScan] = useState(null);
  const scannerRef = useRef(null);
  const scannerEnCoursRef = useRef(false);
  const demarrageScannerRef = useRef(false);
  const timerScannerRef = useRef(null);

  const evenementCible = evenementActif || evenements[0] || null;

  const estModeInvitationUniquement = useMemo(() => {
    if (!evenementCible) return true;
    const modeStocke = evenementCible.mode_billetterie;
    if (modeStocke === 'INVITATION_UNIQUEMENT') return true;
    if (modeStocke === 'VENTE_TICKETS') return false;
    return typesBillets.length === 0;
  }, [evenementCible, typesBillets.length]);

  const cleStorageCategories = useMemo(
    () => `4ts_cats_tables_${entrepriseId || 'global'}_${evenementActif?.id || 'default'}`,
    [entrepriseId, evenementActif?.id]
  );

  useEffect(() => {
    try {
      const brut = localStorage.getItem(cleStorageCategories);
      if (brut) {
        const parsed = JSON.parse(brut);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCategoriesConfig(parsed);
          return;
        }
      }
    } catch {}
    setCategoriesConfig(CATEGORIES_BILLET_DEFAUT);
  }, [cleStorageCategories]);

  useEffect(() => {
    try {
      localStorage.setItem(cleStorageCategories, JSON.stringify(categoriesConfig));
    } catch {}
  }, [cleStorageCategories, categoriesConfig]);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      setEnLigne(navigator.onLine);
    }
    const onOnline = () => setEnLigne(true);
    const onOffline = () => setEnLigne(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (onglet === 'tickets' && estModeInvitationUniquement) {
      setOnglet('invites');
    }
  }, [onglet, estModeInvitationUniquement]);

  const bloquerSiExpire = useCallback(
    (actionLabel = 'cette action') => {
      if (!licenceExpiree) return false;
      notifier(
        'error',
        `LICENCE EXPIRÉE — MODE LECTURE SEULE (${actionLabel.toUpperCase()} BLOQUÉE)`
      );
      return true;
    },
    [licenceExpiree, notifier]
  );

  const reinitialiserFormulaireTicket = () => {
    setTicketEnEdition(null);
    setTktCategorie('STANDARD');
    setTktNom('');
    setTktDescription('');
    setTktPrixXaf('');
    setTktQuotaMax('');
    setTktTablesTexte('');
    setTktEnVente(true);
  };

  const ouvrirCreationTicket = () => {
    if (bloquerSiExpire('création ticket')) return;
    reinitialiserFormulaireTicket();
    setModalTicketOuvert(true);
  };

  const ouvrirEditionTicket = (tkt) => {
    if (bloquerSiExpire('modification ticket')) return;
    const cat = String(tkt.categorie || 'STANDARD').toUpperCase();
    const catCfg = categoriesConfig.find((c) => c.nom === cat);
    setTicketEnEdition(tkt);
    setTktCategorie(cat);
    setTktNom(String(tkt.nom || '').toUpperCase());
    setTktDescription(tkt.description || '');
    setTktPrixXaf(String(Number(tkt.prix_xaf || 0)));
    setTktQuotaMax(tkt.quota_max ? String(tkt.quota_max) : '');
    setTktTablesTexte((catCfg?.tables || []).join(', '));
    setTktEnVente(Boolean(tkt.en_vente));
    setModalTicketOuvert(true);
  };

  const reinitialiserFormulaireEvenement = () => {
    setEvenementEnEdition(null);
    setTitre('');
    setTypeEvenement('ÉVÉNEMENT');
    setModeBilletterie('INVITATION_UNIQUEMENT');
    setStatutPublication('BROUILLON');
    setDateEvenement('');
    setDateFinEvenement('');
    setCapaciteMax('');
    setSlugPublic('');
    setEnLigneEvt(false);
    setLienStreaming('');
    setVille('');
    setQuartier('');
    setLienMaps('');
    setDescription('');
    setFichierVisuel(null);
    setApercuVisuel(null);
    setVisuelSupprime(false);
    setDressCode('Chic / Soirée');
    setTypeAcces('Sur billet QR');
    setAmbiance('Festif');
    setCadeaux('Optionnels');
    setModeTolerance('RETARD_30');
    setRetardMinutes('30');
    setFormulePolitesse(FORMULES_POLITESSE[0]);
  };

  const ouvrirEditionEvenement = (ev) => {
    if (bloquerSiExpire('modification')) return;
    const partiesLieu = String(ev.lieu || '').split('—').map((p) => p.trim());
    const lignes = String(ev.description || '').split('\n');
    const lignePolitesse = lignes.find((l) => l.toLowerCase().startsWith('politesse :'));
    const ligneDress = lignes.find((l) => l.toLowerCase().startsWith('dress code :'));
    const ligneTolerance = lignes.find((l) => l.toLowerCase().includes('tolérance :'));

    setEvenementEnEdition(ev);
    setTitre(String(ev.titre || '').toUpperCase());
    setTypeEvenement(ev.type_evenement || ev.categorie || 'ÉVÉNEMENT');
    setModeBilletterie(ev.mode_billetterie || 'INVITATION_UNIQUEMENT');
    setStatutPublication(ev.statut_publication || 'BROUILLON');
    setDateEvenement(
      ev.date_debut ? String(ev.date_debut).slice(0, 16) : versDatetimeLocal(ev.date_evenement)
    );
    setDateFinEvenement(ev.date_fin ? String(ev.date_fin).slice(0, 16) : '');
    setCapaciteMax(ev.capacite_max ? String(ev.capacite_max) : '');
    setSlugPublic(ev.slug_public || '');
    setEnLigneEvt(Boolean(ev.en_ligne));
    setLienStreaming(ev.lien_streaming || '');
    setVille(partiesLieu[0] || '');
    setQuartier(partiesLieu[1] || '');
    setLienMaps(ev.lien_maps || '');

    if (lignePolitesse) {
      setFormulePolitesse(capitaliserPhrase(lignePolitesse.replace(/^politesse\s*:\s*/i, '')));
    } else {
      setFormulePolitesse(FORMULES_POLITESSE[0]);
    }

    if (ligneDress) {
      const matchDress = ligneDress.match(/dress code\s*:\s*([^|]+)/i);
      if (matchDress?.[1]) setDressCode(capitaliserPhrase(matchDress[1].trim()));
    }

    if (ligneTolerance) {
      const matchMin = ligneTolerance.match(/(\d+)\s*min/i);
      if (matchMin?.[1]) {
        const mins = matchMin[1];
        setRetardMinutes(mins);
        if (['15', '30', '45', '60'].includes(mins)) setModeTolerance(`RETARD_${mins}`);
        else setModeTolerance('PERSONNALISE');
      } else if (/strict/i.test(ligneTolerance)) {
        setModeTolerance('STRICT');
        setRetardMinutes('0');
      } else if (/flexible/i.test(ligneTolerance)) {
        setModeTolerance('FLEXIBLE');
      }
    }

    const lignesLibres = lignes.filter(
      (l) =>
        l &&
        !l.toLowerCase().startsWith('dress code :') &&
        !l.toLowerCase().startsWith('politesse :')
    );
    setDescription(lignesLibres.join('\n').toLowerCase());
    setFichierVisuel(null);
    const visuelExistant = ev.visuel_supprime ? null : ev.visuel_url || ev.visuel_base64 || null;
    setApercuVisuel(visuelExistant);
    setVisuelSupprime(!visuelExistant);
    setModalEvenementOuvert(true);
  };

  const retirerVisuelFormulaire = () => {
    setFichierVisuel(null);
    setApercuVisuel(null);
    setVisuelSupprime(true);
    if (inputGalerieRef.current) inputGalerieRef.current.value = '';
    if (inputCameraRef.current) inputCameraRef.current.value = '';
  };

  const reinitialiserFormulaireInvite = (evId = '') => {
    setInviteEnEdition(null);
    setEvenementInviteId(evId || evenementActif?.id || evenements[0]?.id || '');
    setNomInvite('');
    setPrenomInvite('');
    setTelInvite('');
    setEmailInvite('');
    setCategorieBillet('STANDARD');
    setTypeBilletId('');
    setAccompagnantsMax(0);
    setInfoInvite('');
    setStatutInvite('VALIDE');
  };

  const ouvrirCreationInvite = (evId = '') => {
    if (bloquerSiExpire('ajout invité')) return;
    reinitialiserFormulaireInvite(evId);
    setModalInviteOuvert(true);
  };

  const ouvrirEditionInvite = (inv) => {
    if (bloquerSiExpire('modification invité')) return;
    setInviteEnEdition(inv);
    setEvenementInviteId(inv.evenement_id || evenementActif?.id || evenements[0]?.id || '');
    setNomInvite(String(inv.nom || '').toUpperCase());
    setPrenomInvite(String(inv.prenom || '').toUpperCase());
    setTelInvite(inv.telephone || '');
    setEmailInvite(inv.email_invite || '');
    setCategorieBillet(inv.categorie_billet || 'STANDARD');
    setTypeBilletId(inv.type_billet_id || '');
    setAccompagnantsMax(Number(inv.accompagnants_max || 0));
    setInfoInvite(String(inv.info_complementaire || '').toUpperCase());
    setStatutInvite(inv.statut || 'VALIDE');
    setModalInviteOuvert(true);
  };

  const chargerEvenements = useCallback(async () => {
    setChargement(true);
    let res;
    if (entrepriseId) {
      res = await chargerToutesLesLignes(() =>
        supabase
          .from('evenements_billets')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .order('cree_le', { ascending: false })
      );
      if (!res.error && res.data.length === 0) {
        res = await chargerToutesLesLignes(() =>
          supabase
            .from('evenements_billets')
            .select('*')
            .is('id_entreprise', null)
            .order('cree_le', { ascending: false })
        );
      }
    } else {
      res = await chargerToutesLesLignes(() =>
        supabase
          .from('evenements_billets')
          .select('*')
          .order('cree_le', { ascending: false })
      );
    }

    const { data, error } = res;
    if (error) {
      notifier('error', error.message);
    } else if (Array.isArray(data)) {
      setEvenements((prev) => {
        const fusion = data.map((ev) => {
          const local = prev.find((p) => p.id === ev.id);
          return {
            ...ev,
            mode_billetterie: local?.mode_billetterie || ev.mode_billetterie || null,
            visuel_url: local?.visuel_supprime ? null : ev.visuel_url || local?.visuel_url || null,
            visuel_base64: local?.visuel_supprime ? null : local?.visuel_base64 || null,
            visuel_supprime: Boolean(local?.visuel_supprime && !ev.visuel_url),
            formule_politesse: local?.formule_politesse || null,
          };
        });
        setEvenementActif((curr) => {
          if (curr && fusion.some((item) => item.id === curr.id)) {
            return fusion.find((item) => item.id === curr.id);
          }
          return fusion[0] || null;
        });
        return fusion;
      });
    }
    setChargement(false);
  }, [entrepriseId, notifier]);

  const chargerDetailsEvenement = useCallback(
    async (evenementId) => {
      if (!evenementId || !estUuidValide(evenementId)) {
        setInvites([]);
        setTypesBillets([]);
        setScans([]);
        return;
      }
      const [resInv, resTkt, resScans] = await Promise.all([
        chargerToutesLesLignes(() =>
          supabase
            .from('invites_billets')
            .select('*')
            .eq('evenement_id', evenementId)
            .order('cree_le', { ascending: false })
        ),
        chargerToutesLesLignes(() =>
          supabase
            .from('types_billets')
            .select('*')
            .eq('evenement_id', evenementId)
            .order('cree_le', { ascending: false })
        ),
        supabase
          .from('scans_journal')
          .select('*')
          .eq('evenement_id', evenementId)
          .order('cree_le', { ascending: false })
          .limit(200),
      ]);

      if (resInv.error) notifier('error', resInv.error.message);
      else setInvites(Array.isArray(resInv.data) ? resInv.data : []);
      if (!resTkt.error) setTypesBillets(Array.isArray(resTkt.data) ? resTkt.data : []);
      if (!resScans.error) setScans(Array.isArray(resScans.data) ? resScans.data : []);
    },
    [notifier]
  );

  useEffect(() => {
    chargerEvenements();
  }, [chargerEvenements]);

  useEffect(() => {
    if (evenementActif?.id && estUuidValide(evenementActif.id)) {
      chargerDetailsEvenement(evenementActif.id);
    } else if (!evenementActif?.id) {
      setInvites([]);
      setTypesBillets([]);
      setScans([]);
    }
  }, [evenementActif?.id, chargerDetailsEvenement]);

  useEffect(() => {
    if (!fichierVisuel) return;
    let actif = true;
    setVisuelSupprime(false);
    compresserFichierEnDataUrl(fichierVisuel).then((dataUrl) => {
      if (actif && dataUrl) setApercuVisuel(dataUrl);
    });
    return () => {
      actif = false;
    };
  }, [fichierVisuel]);

  const arreterScanner = useCallback(async () => {
    demarrageScannerRef.current = false;
    if (timerScannerRef.current) {
      clearTimeout(timerScannerRef.current);
      timerScannerRef.current = null;
    }
    const inst = scannerRef.current;
    scannerRef.current = null;
    if (inst) {
      const etaitActif = scannerEnCoursRef.current;
      scannerEnCoursRef.current = false;
      if (etaitActif) {
        try {
          await inst.stop();
        } catch {}
      }
      try {
        inst.clear();
      } catch {}
    }
    setScanActif(false);
  }, []);

  useEffect(() => {
    return () => {
      demarrageScannerRef.current = false;
      if (timerScannerRef.current) {
        clearTimeout(timerScannerRef.current);
        timerScannerRef.current = null;
      }
      const inst = scannerRef.current;
      scannerRef.current = null;
      if (inst && scannerEnCoursRef.current) {
        scannerEnCoursRef.current = false;
        Promise.resolve()
          .then(() => inst.stop())
          .catch(() => {})
          .finally(() => {
            try {
              inst.clear();
            } catch {}
          });
      }
    };
  }, []);

  const compteursCategories = useMemo(() => {
    const map = {};
    categoriesConfig.forEach((c) => {
      const nom = String(c.nom || '').toUpperCase();
      const quotaInitial = Number(c.quota || 0);
      const emis = invites.filter(
        (i) => String(i.categorie_billet || 'STANDARD').toUpperCase() === nom
      ).length;
      const consommes = invites.filter(
        (i) =>
          String(i.categorie_billet || 'STANDARD').toUpperCase() === nom &&
          i.statut === 'CONSOMME'
      ).length;
      const restants = quotaInitial > 0 ? Math.max(0, quotaInitial - emis) : null;
      map[nom] = { quotaInitial, emis, consommes, restants, tables: c.tables || [] };
    });
    return map;
  }, [categoriesConfig, invites]);

  const tablesDisponibles = useMemo(() => {
    const set = new Set();
    const catActuelle = String(categorieBillet || 'STANDARD').toUpperCase();
    (compteursCategories[catActuelle]?.tables || []).forEach((t) => set.add(t));
    categoriesConfig.forEach((c) => (c.tables || []).forEach((t) => set.add(t)));
    invites.forEach((i) => {
      const info = String(i.info_complementaire || '').trim().toUpperCase();
      if (info.startsWith('TABLE')) set.add(info);
    });
    return Array.from(set);
  }, [categoriesConfig, compteursCategories, categorieBillet, invites]);

  const categoriesFiltrees = useMemo(() => {
    const q = rechercheCategorie.trim().toLowerCase();
    if (!q) return categoriesConfig;
    return categoriesConfig.filter(
      (c) =>
        String(c.nom || '').toLowerCase().includes(q) ||
        (c.tables || []).some((t) => t.toLowerCase().includes(q))
    );
  }, [categoriesConfig, rechercheCategorie]);

  const ajouterOuMettreAJourCategorie = () => {
    const nomNet = nouvelleCatNom.trim().toUpperCase();
    if (!nomNet) {
      notifier('error', 'SAISISSEZ UN NOM DE CATÉGORIE');
      return;
    }
    const quotaNum = Math.max(0, Number(nouvelleCatQuota) || 0);
    const tablesNet = normaliserTables(nouvelleCatTables);

    setCategoriesConfig((prev) => {
      const existe = prev.some((c) => c.nom === nomNet);
      if (existe) {
        return prev.map((c) =>
          c.nom === nomNet
            ? {
                ...c,
                quota: quotaNum > 0 ? quotaNum : c.quota,
                tables: normaliserTables([...(c.tables || []), ...tablesNet]),
              }
            : c
        );
      }
      return [...prev, { nom: nomNet, quota: quotaNum, tables: tablesNet }];
    });

    setTktCategorie(nomNet);
    if (quotaNum > 0) setTktQuotaMax(String(quotaNum));
    if (tablesNet.length > 0) setTktTablesTexte(tablesNet.join(', '));
    setNouvelleCatNom('');
    setNouvelleCatQuota('0');
    setNouvelleCatTables('');
    setModalCategorieOuverte(false);
    notifier('success', `CATÉGORIE ${nomNet} PRÊTE`);
  };

  const libelleToleranceActuel = useMemo(() => {
    const mins = Math.max(0, Number(retardMinutes) || 0);
    if (modeTolerance === 'STRICT') return 'strict (0 min)';
    if (modeTolerance === 'FLEXIBLE') return 'flexible';
    if (modeTolerance === 'PERSONNALISE') {
      return mins > 0 ? `retard toléré : ${mins} min` : 'retard toléré : libre';
    }
    const preset = OPTIONS_TOLERANCE.find((o) => o.value === modeTolerance);
    return preset ? preset.label.toLowerCase() : `retard toléré : ${mins} min`;
  }, [modeTolerance, retardMinutes]);

  const construireDescriptionComplete = () => {
    const dressNet = String(dressCode || '').trim().toLowerCase() || 'chic / soirée';
    const resumePrefs = [
      `dress code : ${dressNet}`,
      `accès : ${typeAcces.toLowerCase()}`,
      `ambiance : ${ambiance.toLowerCase()}`,
      `cadeaux : ${cadeaux.toLowerCase()}`,
      `tolérance : ${libelleToleranceActuel}`,
    ].join(' | ');
    const politesseTexte = capitaliserPhrase(formulePolitesse) || FORMULES_POLITESSE[0];
    const politesseLigne = `politesse : ${politesseTexte.toLowerCase()}`;
    const noteLibre = description.trim().toLowerCase();
    return [resumePrefs, politesseLigne, noteLibre].filter(Boolean).join('\n');
  };

  const gererChangementDateFin = (nouvelleDateFin) => {
    if (dateEvenement && nouvelleDateFin && new Date(nouvelleDateFin) < new Date(dateEvenement)) {
      notifier('error', 'LA DATE DE FIN NE PEUT PAS ÊTRE INFÉRIEURE À LA DATE DE DÉBUT');
      setDateFinEvenement(dateEvenement);
      return;
    }
    setDateFinEvenement(nouvelleDateFin);
  };

  const enregistrerEvenement = async (e) => {
    e.preventDefault();
    if (bloquerSiExpire('enregistrement événement')) return;

    const villeNet = ville.trim().toUpperCase();
    const quartierNet = quartier.trim().toUpperCase();
    const lieuFinal =
      [villeNet, quartierNet].filter(Boolean).join(' — ') || (enLigneEvt ? 'EN LIGNE' : '');
    const dateFormatee = formaterDateHeureBillet(dateEvenement);
    if (!titre.trim() || !dateFormatee || !lieuFinal) {
      notifier('error', 'TITRE, DATE DE DÉBUT ET LIEU SONT OBLIGATOIRES');
      return;
    }

    if (dateFinEvenement && new Date(dateFinEvenement) < new Date(dateEvenement)) {
      notifier('error', 'LA DATE DE FIN NE PEUT PAS ÊTRE INFÉRIEURE À LA DATE DE DÉBUT');
      return;
    }

    const capNum = capaciteMax ? Number(capaciteMax) : null;
    if (capNum !== null && (!Number.isFinite(capNum) || capNum <= 0)) {
      notifier('error', 'LA CAPACITÉ DOIT ÊTRE SUPÉRIEURE À 0');
      return;
    }

    const edition = evenementEnEdition;
    const fichier = fichierVisuel;
    const apercu = apercuVisuel;
    const supprime = visuelSupprime;
    const politesseSnapshot = capitaliserPhrase(formulePolitesse) || FORMULES_POLITESSE[0];
    const descSnapshot = construireDescriptionComplete();
    const titreNet = titre.trim().toUpperCase();
    const mapsNet = lienMaps.trim() || null;
    const slugNet = (
      slugPublic.trim() || `${genererSlug(titreNet)}-${Date.now().toString().slice(-4)}`
    ).toLowerCase();

    const visuelOptimiste = supprime
      ? null
      : apercu || edition?.visuel_url || edition?.visuel_base64 || null;

    const payloadOptimiste = {
      id_entreprise: edition?.id_entreprise || entrepriseId || null,
      titre: titreNet,
      categorie: typeEvenement || 'ÉVÉNEMENT',
      type_evenement: typeEvenement || 'ÉVÉNEMENT',
      mode_billetterie: modeBilletterie || 'INVITATION_UNIQUEMENT',
      statut_publication: statutPublication || 'BROUILLON',
      date_evenement: dateFormatee,
      date_debut: new Date(dateEvenement).toISOString(),
      date_fin: dateFinEvenement ? new Date(dateFinEvenement).toISOString() : null,
      capacite_max: capNum,
      slug_public: slugNet,
      en_ligne: enLigneEvt,
      lien_streaming: enLigneEvt ? lienStreaming.trim() || null : null,
      lieu: lieuFinal,
      lien_maps: mapsNet,
      description: descSnapshot,
      visuel_url: visuelOptimiste,
      visuel_base64: supprime ? null : apercu || null,
      visuel_supprime: supprime,
      formule_politesse: politesseSnapshot,
    };

    setModalEvenementOuvert(false);
    setOnglet('evenements');
    reinitialiserFormulaireEvenement();

    let idTemporaire = null;
    const estEditionReelle = Boolean(edition?.id && estUuidValide(edition.id));

    if (estEditionReelle) {
      const maj = { ...edition, ...payloadOptimiste };
      setEvenements((prev) => prev.map((ev) => (ev.id === edition.id ? maj : ev)));
      if (evenementActif?.id === edition.id) setEvenementActif(maj);
      notifier('success', 'ÉVÉNEMENT MIS À JOUR');
    } else {
      idTemporaire = `tmp-${Date.now()}`;
      const cree = { id: idTemporaire, ...payloadOptimiste };
      setEvenements((prev) => [cree, ...prev]);
      setEvenementActif(cree);
      setInvites([]);
      notifier('success', 'ÉVÉNEMENT CRÉÉ');
    }

    try {
      let visuelUrl = supprime ? null : edition?.visuel_url || null;
      let visuelDataUrl = supprime ? null : apercu || null;

      if (fichier) {
        if (!visuelDataUrl) visuelDataUrl = await compresserFichierEnDataUrl(fichier);
        visuelUrl = visuelDataUrl || visuelUrl;
        const ext = fichier.name.split('.').pop() || 'jpg';
        const chemin = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
        const { error: errUp } = await supabase.storage
          .from('evenements-visuels')
          .upload(chemin, fichier, { upsert: true });
        if (!errUp) {
          const { data: pub } = supabase.storage.from('evenements-visuels').getPublicUrl(chemin);
          if (pub?.publicUrl) visuelUrl = pub.publicUrl;
        }
      }

      const payloadDb = {
        titre: titreNet,
        categorie: typeEvenement || 'ÉVÉNEMENT',
        type_evenement: typeEvenement || 'ÉVÉNEMENT',
        statut_publication: statutPublication || 'BROUILLON',
        date_evenement: dateFormatee,
        date_debut: new Date(dateEvenement).toISOString(),
        date_fin: dateFinEvenement ? new Date(dateFinEvenement).toISOString() : null,
        capacite_max: capNum,
        slug_public: slugNet,
        en_ligne: enLigneEvt,
        lien_streaming: enLigneEvt ? lienStreaming.trim() || null : null,
        lieu: lieuFinal,
        lien_maps: mapsNet,
        description: descSnapshot,
        visuel_url: visuelUrl,
      };

      if (estEditionReelle) {
        const { data, error } = await supabase
          .from('evenements_billets')
          .update(payloadDb)
          .eq('id', edition.id)
          .select();
        if (error) throw error;
        const ligne = Array.isArray(data) && data.length > 0 ? data[0] : null;
        const finalEv = {
          ...(ligne || edition),
          ...payloadDb,
          mode_billetterie: modeBilletterie || 'INVITATION_UNIQUEMENT',
          visuel_url: supprime ? null : ligne?.visuel_url || visuelUrl,
          visuel_base64: supprime ? null : visuelDataUrl,
          visuel_supprime: supprime,
          formule_politesse: politesseSnapshot,
        };
        setEvenements((prev) => prev.map((ev) => (ev.id === edition.id ? finalEv : ev)));
        if (evenementActif?.id === edition.id) setEvenementActif(finalEv);
      } else {
        const { data, error } = await supabase
          .from('evenements_billets')
          .insert({
            ...payloadDb,
            id_entreprise: entrepriseId || null,
            statut_paiement: 'GRATUIT_BETA',
          })
          .select();
        if (error) throw error;
        const ligne = Array.isArray(data) && data.length > 0 ? data[0] : null;
        const finalEv = {
          ...(ligne || { id: idTemporaire }),
          ...payloadDb,
          mode_billetterie: modeBilletterie || 'INVITATION_UNIQUEMENT',
          visuel_url: supprime ? null : ligne?.visuel_url || visuelUrl,
          visuel_base64: supprime ? null : visuelDataUrl,
          visuel_supprime: supprime,
          formule_politesse: politesseSnapshot,
        };
        setEvenements((prev) => prev.map((ev) => (ev.id === idTemporaire ? finalEv : ev)));
        setEvenementActif((curr) => (curr?.id === idTemporaire ? finalEv : curr));
      }
    } catch (err) {
      notifier('error', err.message || "ERREUR DE SYNCHRONISATION DE L'ÉVÉNEMENT");
    }
  };

  const executerSuppressionEvenement = async (ev) => {
    if (!ev?.id) return;
    if (!estUuidValide(ev.id)) {
      const restants = evenements.filter((item) => item.id !== ev.id);
      setEvenements(restants);
      if (evenementActif?.id === ev.id) {
        setEvenementActif(restants[0] || null);
        setInvites([]);
      }
      notifier('success', 'ÉVÉNEMENT SUPPRIMÉ');
      return;
    }

    setSuppressionEnCoursId(ev.id);
    try {
      await supabase.from('invites_billets').delete().eq('evenement_id', ev.id);
      const { data: supprimes, error } = await supabase
        .from('evenements_billets')
        .delete()
        .eq('id', ev.id)
        .select('id');

      let supprimeOk = !error && Array.isArray(supprimes) && supprimes.length > 0;
      if (!supprimeOk) {
        try {
          const resp = await fetch('/api/billetterie/supprimer-evenement', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: ev.id }),
          });
          if (resp.ok) {
            const json = await resp.json();
            if (json?.ok) supprimeOk = true;
          }
        } catch {}
      }

      if (!supprimeOk) {
        throw new Error(error?.message || 'SUPPRESSION REFUSÉE PAR SUPABASE');
      }

      const restants = evenements.filter((item) => item.id !== ev.id);
      setEvenements(restants);
      if (evenementActif?.id === ev.id) {
        const suivant = restants[0] || null;
        setEvenementActif(suivant);
        if (suivant?.id && estUuidValide(suivant.id)) {
          await chargerDetailsEvenement(suivant.id);
        } else {
          setInvites([]);
          setTypesBillets([]);
          setScans([]);
        }
      }
      await chargerEvenements();
      notifier('success', `ÉVÉNEMENT "${ev.titre}" SUPPRIMÉ`);
    } catch (err) {
      await chargerEvenements();
      notifier('error', err?.message || 'IMPOSSIBLE DE SUPPRIMER L’ÉVÉNEMENT');
    } finally {
      setSuppressionEnCoursId(null);
    }
  };

  const supprimerEvenement = (ev) => {
    if (bloquerSiExpire('suppression événement')) return;
    if (!ev?.id) return;
    setModaleConfirm({
      titre: 'SUPPRIMER L’ÉVÉNEMENT',
      message: `Supprimer définitivement l'événement "${ev.titre}" et tous ses invités ?`,
      labelConfirmer: 'SUPPRIMER',
      onConfirm: async () => {
        setModaleConfirm(null);
        await executerSuppressionEvenement(ev);
      },
    });
  };

  const enregistrerTypeBillet = async (e) => {
    e.preventDefault();
    if (bloquerSiExpire(ticketEnEdition ? 'modification ticket' : 'création ticket')) return;
    const cible = evenementActif || evenements[0];
    if (!cible || !estUuidValide(cible.id)) {
      notifier('error', "SYNCHRONISEZ L'ÉVÉNEMENT AVANT D'AJOUTER UN TICKET");
      return;
    }

    const catNet = String(tktCategorie || 'STANDARD').toUpperCase();
    const prixNum = Math.max(0, Number(tktPrixXaf) || 0);
    const quotaNum = tktQuotaMax ? Math.max(0, Number(tktQuotaMax)) : null;
    const tablesNet = normaliserTables(tktTablesTexte);

    if (cible.capacite_max && quotaNum) {
      const dejaAlloue = typesBillets
        .filter((t) => t.id !== ticketEnEdition?.id)
        .reduce((acc, t) => acc + Number(t.quota_max || 0), 0);
      if (dejaAlloue + quotaNum > Number(cible.capacite_max)) {
        notifier(
          'error',
          `QUOTA DÉPASSÉ (${dejaAlloue + quotaNum} / ${cible.capacite_max} PLACES)`
        );
        return;
      }
    }

    setCategoriesConfig((prev) => {
      const existe = prev.some((c) => c.nom === catNet);
      if (existe) {
        return prev.map((c) =>
          c.nom === catNet
            ? {
                ...c,
                quota: quotaNum ?? c.quota,
                tables: tablesNet.length > 0 ? tablesNet : c.tables,
              }
            : c
        );
      }
      return [...prev, { nom: catNet, quota: quotaNum || 0, tables: tablesNet }];
    });

    const payloadTicket = {
      evenement_id: cible.id,
      categorie: catNet,
      nom: (tktNom.trim() || catNet).toUpperCase(),
      description: tktDescription.trim() || null,
      prix_xaf: prixNum,
      devise: 'XAF',
      quota_max: quotaNum,
      en_vente: tktEnVente,
    };

    if (ticketEnEdition?.id && estUuidValide(ticketEnEdition.id)) {
      const { data, error } = await supabase
        .from('types_billets')
        .update(payloadTicket)
        .eq('id', ticketEnEdition.id)
        .select();
      if (error) {
        notifier('error', error.message);
        return;
      }
      const maj =
        Array.isArray(data) && data.length > 0 ? data[0] : { ...ticketEnEdition, ...payloadTicket };
      setTypesBillets((prev) => prev.map((item) => (item.id === ticketEnEdition.id ? maj : item)));
      notifier('success', 'TYPE DE TICKET MIS À JOUR');
    } else {
      const { data, error } = await supabase
        .from('types_billets')
        .insert(payloadTicket)
        .select();
      if (error) {
        notifier('error', error.message);
        return;
      }
      if (Array.isArray(data) && data.length > 0) {
        setTypesBillets((prev) => [data[0], ...prev]);
      }
      notifier('success', 'TYPE DE TICKET AJOUTÉ');
    }

    reinitialiserFormulaireTicket();
    setModalTicketOuvert(false);
  };

  const supprimerTypeBillet = (tkt) => {
    if (bloquerSiExpire('suppression ticket')) return;
    setModaleConfirm({
      titre: 'SUPPRIMER LE TICKET',
      message: `Supprimer le type de ticket "${tkt.nom}" ?`,
      labelConfirmer: 'SUPPRIMER',
      onConfirm: async () => {
        setModaleConfirm(null);
        if (!estUuidValide(tkt.id)) {
          setTypesBillets((prev) => prev.filter((item) => item.id !== tkt.id));
          return;
        }
        const { error } = await supabase.from('types_billets').delete().eq('id', tkt.id);
        if (error) {
          notifier('error', error.message);
          return;
        }
        setTypesBillets((prev) => prev.filter((item) => item.id !== tkt.id));
        notifier('success', 'TYPE DE TICKET SUPPRIMÉ');
      },
    });
  };

  const enregistrerInvite = async (e) => {
    e.preventDefault();
    if (bloquerSiExpire('enregistrement invité')) return;

    const evIdCible = evenementInviteId || evenementActif?.id || evenements[0]?.id;
    const cible =
      evenements.find((item) => item.id === evIdCible) || evenementActif || evenements[0];
    if (!cible || !nomInvite.trim()) return;

    const edition = inviteEnEdition;
    const tktChoisi = typesBillets.find((t) => t.id === typeBilletId) || null;
    const nomNet = nomInvite.trim().toUpperCase();
    const prenomNet = prenomInvite.trim() ? prenomInvite.trim().toUpperCase() : null;
    const telNet = telInvite.trim() || null;
    const emailNet = emailInvite.trim().toLowerCase() || null;
    const catNet = (tktChoisi?.categorie || categorieBillet || 'STANDARD').toUpperCase();
    const accNet = Math.max(0, Number(accompagnantsMax) || 0);
    const infoNet = infoInvite.trim() ? infoInvite.trim().toUpperCase() : null;
    const statutNet = statutInvite;

    setModalInviteOuvert(false);
    setOnglet('invites');
    setEvenementActif(cible);
    reinitialiserFormulaireInvite();

    const payloadInvite = {
      evenement_id: cible.id,
      type_billet_id: tktChoisi?.id && estUuidValide(tktChoisi.id) ? tktChoisi.id : null,
      nom: nomNet,
      prenom: prenomNet,
      telephone: telNet,
      email_invite: emailNet,
      categorie_billet: catNet,
      accompagnants_max: accNet,
      info_complementaire: infoNet,
      statut: statutNet,
    };

    if (edition?.id && estUuidValide(edition.id)) {
      const maj = { ...edition, ...payloadInvite };
      setInvites((prev) => prev.map((inv) => (inv.id === edition.id ? maj : inv)));
      notifier('success', 'INVITÉ MIS À JOUR');

      try {
        const { error } = await supabase
          .from('invites_billets')
          .update(payloadInvite)
          .eq('id', edition.id);
        if (error) throw error;
      } catch (err) {
        notifier('error', err.message || "ERREUR DE MISE À JOUR DE L'INVITÉ");
      }
    } else {
      const token = genererTokenQr();
      const idTmp = `tmp-inv-${Date.now()}`;
      const cree = {
        id: idTmp,
        ...payloadInvite,
        token_qr: token,
        statut: 'VALIDE',
        est_present: false,
      };
      setInvites((prev) => [cree, ...prev]);
      notifier('success', `INVITATION GÉNÉRÉE : ${token} — ${cible.titre}`);

      if (!estUuidValide(cible.id)) return;

      try {
        const { data, error } = await supabase
          .from('invites_billets')
          .insert({
            ...payloadInvite,
            token_qr: token,
            statut: 'VALIDE',
            est_present: false,
          })
          .select();
        if (error) throw error;
        const ligne = Array.isArray(data) && data.length > 0 ? data[0] : null;
        if (ligne) {
          setInvites((prev) => prev.map((inv) => (inv.id === idTmp ? ligne : inv)));
        }
      } catch (err) {
        notifier('error', err.message || "ERREUR D'ENREGISTREMENT DE L'INVITÉ");
      }
    }
  };

  const supprimerInvite = (inv) => {
    if (bloquerSiExpire('suppression invité')) return;
    if (!inv?.id) return;
    setModaleConfirm({
      titre: 'SUPPRIMER L’INVITÉ',
      message: `Supprimer l'invité "${inv.prenom ? `${inv.prenom} ` : ''}${inv.nom}" ?`,
      labelConfirmer: 'SUPPRIMER',
      onConfirm: async () => {
        setModaleConfirm(null);
        const precedent = invites;
        setInvites((prev) => prev.filter((item) => item.id !== inv.id));

        if (!estUuidValide(inv.id)) {
          notifier('success', 'INVITÉ SUPPRIMÉ');
          return;
        }

        try {
          const { data: supprimes, error } = await supabase
            .from('invites_billets')
            .delete()
            .eq('id', inv.id)
            .select('id');
          if (error) throw error;
          if (!Array.isArray(supprimes) || supprimes.length === 0) {
            throw new Error('SUPPRESSION INVITÉ REFUSÉE PAR SUPABASE (RLS)');
          }
          notifier('success', 'INVITÉ SUPPRIMÉ');
        } catch (err) {
          setInvites(precedent);
          notifier('error', err.message || 'IMPOSSIBLE DE SUPPRIMER');
        }
      },
    });
  };

  const extrairePolitesseEvenement = (ev) => {
    if (ev?.formule_politesse) return capitaliserPhrase(ev.formule_politesse);
    const ligne = String(ev?.description || '')
      .split('\n')
      .find((l) => l.toLowerCase().startsWith('politesse :'));
    if (ligne) return capitaliserPhrase(ligne.replace(/^politesse\s*:\s*/i, ''));
    return FORMULES_POLITESSE[0];
  };

  const preparerObjetBillet = (invite = null) => {
    const ev = evenementActif || evenements[0] || {};
    const supprime = Boolean(ev.visuel_supprime);
    const visuelActif = supprime ? null : ev.visuel_url || ev.visuel_base64 || null;
    const code = String(invite?.token_qr || '').trim().toUpperCase();
    const titreEvt = String(ev?.titre || 'ÉVÉNEMENT').trim().toUpperCase();
    const titreAvecCode = code ? `${code} — ${titreEvt}` : titreEvt;
    return {
      ...ev,
      nom_evenement: titreEvt,
      titre_et_code: titreAvecCode,
      type_billet: estModeInvitationUniquement ? 'INVITATION' : 'TICKET',
      visuel_url: visuelActif,
      visuel_base64: supprime
        ? null
        : ev.visuel_base64 || (String(visuelActif || '').startsWith('data:') ? visuelActif : null),
      visuel_supprime: supprime,
      date_evenement: formaterDateHeureBillet(ev?.date_evenement),
      formule_politesse: extrairePolitesseEvenement(ev),
    };
  };

  const obtenirLienBilletInvite = (invite) => {
    const token = String(invite?.token_qr || '').trim().toUpperCase();
    const baseUrl = obtenirBaseUrlPublique();
    return baseUrl && token ? `${baseUrl}/billet/${token}` : '';
  };

  const copierLienBillet = async (invite) => {
    const lien = obtenirLienBilletInvite(invite);
    if (!lien) {
      notifier('error', 'AUCUN LIEN DE BILLET DISPONIBLE');
      return;
    }
    try {
      await navigator.clipboard?.writeText(lien);
      notifier('success', `LIEN COPIÉ : ${lien}`);
    } catch {
      window.open(lien, '_blank', 'noopener,noreferrer');
    }
  };

  const copierTousLiensFiltres = async () => {
    const lignes = invitesFiltres
      .map((inv) => {
        const lien = obtenirLienBilletInvite(inv);
        const nomComplet = `${inv.prenom ? `${inv.prenom} ` : ''}${inv.nom}`.trim();
        return lien ? `${nomComplet} : ${lien}` : null;
      })
      .filter(Boolean);

    if (lignes.length === 0) {
      notifier('error', 'AUCUN LIEN À COPIER');
      return;
    }
    try {
      await navigator.clipboard?.writeText(lignes.join('\n'));
      notifier('success', `${lignes.length} LIEN(S) D'INVITATION COPIÉ(S)`);
    } catch {
      notifier('error', 'COPIE IMPOSSIBLE SUR CE NAVIGATEUR');
    }
  };

  const telechargerPdf = async (invite) => {
    const { doc, nomFichier } = await genererPdfBillet(preparerObjetBillet(invite), invite);
    doc.save(nomFichier);
  };

  const envoyerWhatsApp = async (invite) => {
    await partagerBilletWhatsApp(preparerObjetBillet(invite), invite);
  };

  const envoyerEmail = async (invite) => {
    if (!invite?.email_invite) {
      notifier('error', 'AUCUN E-MAIL RENSEIGNÉ POUR CET INVITÉ');
      return;
    }
    setEnvoiEmailId(invite.id);
    try {
      const lienBillet = obtenirLienBilletInvite(invite);
      const res = await fetch('/api/billetterie/envoyer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evenement: preparerObjetBillet(invite),
          invite,
          lienBillet,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Échec de l'envoi e-mail");
      }
      notifier('success', `E-MAIL ENVOYÉ À ${invite.email_invite.toUpperCase()}`);
    } catch (err) {
      const msg = String(err?.message || "ERREUR D'ENVOI E-MAIL");
      if (msg.toUpperCase().includes('RESEND_API_KEY')) {
        notifier(
          'error',
          'RESEND_API_KEY MANQUANTE — AJOUTEZ-LA DANS VERCEL / .ENV.LOCAL (LE LIEN /BILLET RESTE UTILISABLE)'
        );
      } else {
        notifier('error', msg);
      }
    } finally {
      setEnvoiEmailId(null);
    }
  };

  const importerInvitesEnLot = async (e) => {
    e.preventDefault();
    if (bloquerSiExpire('import invités')) return;
    const cible = evenementActif || evenements[0];
    if (!cible || !estUuidValide(cible.id)) {
      notifier('error', "SYNCHRONISEZ L'ÉVÉNEMENT AVANT D'IMPORTER DES INVITÉS");
      return;
    }

    const lignes = texteImport
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lignes.length === 0) {
      notifier('error', 'COLLEZ AU MOINS UNE LIGNE (NOM;PRÉNOM;TÉLÉPHONE;EMAIL;CATÉGORIE;TABLE)');
      return;
    }

    const nouveaux = lignes
      .map((ligne) => {
        const cols = ligne.split(/[;,\t]/).map((c) => c.trim());
        const nom = (cols[0] || '').toUpperCase();
        if (!nom) return null;
        return {
          evenement_id: cible.id,
          nom,
          prenom: cols[1] ? cols[1].toUpperCase() : null,
          telephone: cols[2] || null,
          email_invite: cols[3] ? cols[3].toLowerCase() : null,
          categorie_billet: (cols[4] || 'STANDARD').toUpperCase(),
          info_complementaire: cols[5] ? cols[5].toUpperCase() : null,
          accompagnants_max: 0,
          token_qr: genererTokenQr(),
          statut: 'VALIDE',
          est_present: false,
        };
      })
      .filter(Boolean);

    if (nouveaux.length === 0) {
      notifier('error', 'AUCUN INVITÉ VALIDE DÉTECTÉ');
      return;
    }

    setImportEnCours(true);
    try {
      const { data, error } = await supabase.from('invites_billets').insert(nouveaux).select();
      if (error) throw error;
      if (Array.isArray(data) && data.length > 0) {
        setInvites((prev) => [...data, ...prev]);
      }
      setTexteImport('');
      setModalImportOuvert(false);
      notifier('success', `${nouveaux.length} INVITÉ(S) IMPORTÉ(S) — ${cible.titre}`);
    } catch (err) {
      notifier('error', err.message || "ERREUR LORS DE L'IMPORT");
    } finally {
      setImportEnCours(false);
    }
  };

  // Ouvre la modale de validation au scan avec pré-sélection intelligente ENTRÉE / SORTIE
  const ouvrirModaleValidationScan = useCallback(
    (token) => {
      if (bloquerSiExpire('validation QR')) return;
      const propre = String(token || '').trim().toUpperCase();
      if (!propre) return;

      const inviteTrouve =
        invites.find((inv) => String(inv.token_qr || '').trim().toUpperCase() === propre) || null;
      const scansTicket = scans.filter(
        (s) => String(s.token_qr || '').trim().toUpperCase() === propre
      );
      const dernierScanValide = scansTicket.find((s) => s.resultat === 'VALIDE') || null;

      const dejaPresent =
        typeof inviteTrouve?.est_present === 'boolean'
          ? inviteTrouve.est_present
          : dernierScanValide?.sens === 'ENTREE';

      const sensDefaut = dejaPresent ? 'SORTIE' : 'ENTREE';
      setSensScan(sensDefaut);

      const nomComplet = inviteTrouve
        ? `${inviteTrouve.prenom ? `${inviteTrouve.prenom} ` : ''}${inviteTrouve.nom}`.trim()
        : '';

      setModaleValidationScan({
        token: propre,
        invite: inviteTrouve,
        nomInvite: nomComplet || 'INVITÉ NON RÉPERTORIÉ',
        dejaPresent,
        nombreScansPrecedents: scansTicket.length,
        sensChoisi: sensDefaut,
        heureScan: obtenirDatetimeLocalMaintenant(),
        porte: porteEntree.trim() || 'PORTE PRINCIPALE',
        agent: agentScan.trim() || '',
      });
    },
    [agentScan, bloquerSiExpire, invites, porteEntree, scans]
  );

  const confirmerValidationScan = useCallback(async () => {
    if (!modaleValidationScan) return;
    if (bloquerSiExpire('validation QR')) return;

    const { token, sensChoisi, heureScan, porte, agent } = modaleValidationScan;
    const porteNet = String(porte || '').trim().toUpperCase() || null;
    const agentNet = String(agent || '').trim().toUpperCase() || null;
    const sensNet = sensChoisi === 'SORTIE' ? 'SORTIE' : 'ENTREE';

    setValidationScanEnCours(true);
    try {
      const { data, error } = await supabase.rpc('valider_billet_qr', {
        p_token: token,
        p_porte: porteNet,
        p_agent: agentNet,
        p_sens: sensNet,
      });

      if (error) {
        const resErr = { resultat: 'INCONNU', message: error.message };
        setResultatScan(resErr);
        notifier('error', error.message);
        return;
      }

      if (porteNet) setPorteEntree(porteNet);
      if (agentNet) setAgentScan(agentNet);
      setSensScan(sensNet);

      const payloadRes = {
        ...(typeof data === 'object' && data !== null ? data : {}),
        sens: sensNet,
        heure_scan: heureScan,
      };
      setResultatScan(payloadRes);
      setCodeManuel('');
      setModaleValidationScan(null);

      if (evenementActif?.id && estUuidValide(evenementActif.id)) {
        await chargerDetailsEvenement(evenementActif.id);
      }

      if (payloadRes.resultat === 'VALIDE') {
        notifier(
          'success',
          `${sensNet} VALIDÉE — ${token} (${formaterDateHeureBillet(heureScan)})`
        );
      } else {
        notifier('error', payloadRes.message || `SCAN ${payloadRes.resultat || 'REFUSÉ'}`);
      }
    } finally {
      setValidationScanEnCours(false);
    }
  }, [
    bloquerSiExpire,
    chargerDetailsEvenement,
    evenementActif?.id,
    modaleValidationScan,
    notifier,
  ]);

  const demarrerScanner = useCallback(async () => {
    if (demarrageScannerRef.current) return;
    demarrageScannerRef.current = true;
    setErreurCamera('');
    await arreterScanner();
    demarrageScannerRef.current = true;
    setResultatScan(null);
    setScanActif(true);

    timerScannerRef.current = setTimeout(async () => {
      timerScannerRef.current = null;
      if (!demarrageScannerRef.current) return;
      try {
        const el = document.getElementById('reader-qr-billet');
        if (!el) {
          demarrageScannerRef.current = false;
          setScanActif(false);
          return;
        }
        const html5QrCode = new Html5Qrcode('reader-qr-billet');
        scannerRef.current = html5QrCode;
        await html5QrCode.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 200, height: 200 } },
          async (decodedText) => {
            scannerEnCoursRef.current = false;
            demarrageScannerRef.current = false;
            try {
              await html5QrCode.stop();
            } catch {}
            try {
              html5QrCode.clear();
            } catch {}
            scannerRef.current = null;
            setScanActif(false);
            ouvrirModaleValidationScan(decodedText);
          },
          () => {}
        );
        scannerEnCoursRef.current = true;
      } catch {
        scannerEnCoursRef.current = false;
        demarrageScannerRef.current = false;
        try {
          scannerRef.current?.clear();
        } catch {}
        scannerRef.current = null;
        setScanActif(false);
        const msg =
          'CAMÉRA BLOQUÉE OU INDISPONIBLE — AUTORISEZ L’ACCÈS DANS LE NAVIGATEUR OU SAISISSEZ LE CODE';
        setErreurCamera(msg);
        notifier('error', msg);
      }
    }, 140);
  }, [arreterScanner, notifier, ouvrirModaleValidationScan]);

  const statsEmargement = useMemo(() => {
    const total = invites.length;
    const consommes = invites.filter((i) => i.statut === 'CONSOMME').length;
    const confirmes = invites.filter((i) => i.statut === 'CONFIRME').length;
    const presents = invites.filter((i) => i.est_present).length;
    const valides = total - consommes;
    const tauxPresence = total > 0 ? Math.round((consommes / total) * 100) : 0;
    const totalQuotas = typesBillets.reduce((acc, t) => acc + Number(t.quota_max || 0), 0);
    const prixParId = Object.fromEntries(typesBillets.map((t) => [t.id, Number(t.prix_xaf || 0)]));
    const revenuEstime = invites.reduce((acc, inv) => acc + (prixParId[inv.type_billet_id] || 0), 0);
    return { total, consommes, confirmes, presents, valides, tauxPresence, totalQuotas, revenuEstime };
  }, [invites, typesBillets]);

  // Regroupement de l'historique des scans par ticket (token_qr)
  const ticketsScannes = useMemo(() => {
    const invitesParToken = new Map(
      invites.map((inv) => [String(inv.token_qr || '').trim().toUpperCase(), inv])
    );
    const groupes = new Map();

    scans.forEach((s) => {
      const token = String(s.token_qr || '').trim().toUpperCase() || 'INCONNU';
      if (!groupes.has(token)) {
        groupes.set(token, {
          token_qr: token,
          invite: invitesParToken.get(token) || null,
          historique: [],
          dernierScan: s,
        });
      }
      groupes.get(token).historique.push(s);
    });

    return Array.from(groupes.values()).map((grp) => {
      const histo = [...grp.historique].sort(
        (a, b) => new Date(b.cree_le || 0) - new Date(a.cree_le || 0)
      );
      const dernier = histo[0] || grp.dernierScan;
      const nbValides = histo.filter((h) => h.resultat === 'VALIDE').length;
      const estPresent =
        typeof grp.invite?.est_present === 'boolean'
          ? grp.invite.est_present
          : histo.find((h) => h.resultat === 'VALIDE')?.sens === 'ENTREE';

      return {
        ...grp,
        historique: histo,
        dernierScan: dernier,
        totalScans: histo.length,
        nbValides,
        estPresent,
      };
    });
  }, [invites, scans]);

  const invitesFiltres = useMemo(() => {
    const q = rechercheInvite.trim().toLowerCase();
    return invites.filter((inv) => {
      if (filtreStatut === 'VALIDE' && inv.statut === 'CONSOMME') return false;
      if (filtreStatut === 'CONSOMME' && inv.statut !== 'CONSOMME') return false;
      if (filtreStatut === 'PRESENT' && !inv.est_present) return false;
      if (!q) return true;
      const hay = [
        inv.nom,
        inv.prenom,
        inv.token_qr,
        inv.telephone,
        inv.info_complementaire,
        inv.categorie_billet,
        inv.porte_entree,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [invites, filtreStatut, rechercheInvite]);

  const onglets = useMemo(() => {
    const base = [
      { id: 'dashboard', label: "VUE D'ENSEMBLE" },
      { id: 'evenements', label: `ÉVÉNEMENTS (${evenements.length})` },
    ];
    if (!estModeInvitationUniquement) {
      base.push({ id: 'tickets', label: `TICKETS (${typesBillets.length})` });
    }
    base.push(
      { id: 'invites', label: `INVITÉS (${statsEmargement.consommes}/${statsEmargement.total})` },
      { id: 'scanner', label: 'CONTRÔLE QR' }
    );
    return base;
  }, [evenements.length, estModeInvitationUniquement, typesBillets.length, statsEmargement.consommes, statsEmargement.total]);

  const statutPubLabel =
    STATUTS_PUBLICATION.find((s) => s.value === statutPublication)?.label || statutPublication;
  const modeBilletterieLabel =
    MODES_BILLETTERIE.find((m) => m.value === modeBilletterie)?.label || modeBilletterie;
  const statutInviteLabel =
    STATUTS_INVITE.find((s) => s.value === statutInvite)?.label || statutInvite;
  const toleranceLabel =
    OPTIONS_TOLERANCE.find((o) => o.value === modeTolerance)?.label || libelleToleranceActuel;
  const ticketChoisiLabel =
    typesBillets.find((t) => t.id === typeBilletId)?.nom || `CATÉGORIE : ${categorieBillet}`;
  const compteurCatActive = compteursCategories[String(tktCategorie || 'STANDARD').toUpperCase()];

  return (
    <div className="w-full max-w-5xl mx-auto px-2.5 py-3 sm:p-4 space-y-3 text-slate-100 text-[11px] sm:text-xs overflow-x-hidden">
      <style jsx>{`
        @keyframes modalPop {
          from { opacity: 0; transform: translateY(10px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .animate-modal-pop { animation: modalPop 0.2s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .input-date-sombre { color-scheme: dark; }
        .input-date-sombre::-webkit-calendar-picker-indicator {
          filter: invert(1) brightness(1.2);
          opacity: 0.9;
          cursor: pointer;
        }
      `}</style>

      {licenceExpiree && (
        <div className="p-2.5 rounded-xl bg-amber-950/70 border border-amber-400/60 text-amber-200 font-bold uppercase text-center">
          LICENCE EXPIRÉE — CONSULTATION ET EXPORT DISPONIBLES, MODIFICATIONS VERROUILLÉES
        </div>
      )}

      {/* BARRE DE NAVIGATION PRINCIPALE */}
      <div className="bg-[#0f2544] p-2 rounded-2xl border border-slate-700/80 shadow-xl space-y-2">
        <div className={`grid grid-cols-2 ${onglets.length === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-5'} gap-1.5`}>
          {onglets.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (t.id !== 'scanner') {
                  setErreurCamera('');
                  arreterScanner();
                }
                setOnglet(t.id);
                if (t.id === 'evenements') chargerEvenements();
                if (t.id === 'scanner') demarrerScanner();
              }}
              className={`py-2 px-1.5 rounded-xl font-extrabold uppercase tracking-tight text-[10px] transition active:scale-95 break-words ${
                onglet === t.id
                  ? BTN_EVENT_DEGRADE
                  : 'bg-[#09182e] text-slate-300 hover:text-white border border-slate-700/70'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between px-1 text-[10px] gap-2">
          <span className="text-slate-400 truncate">
            {evenementCible ? (
              <>
                Actif : <strong className="text-amber-300 uppercase">{evenementCible.titre}</strong>
                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-800 text-amber-200 text-[9px] font-black">
                  {estModeInvitationUniquement ? 'INVITATION' : 'VENTE'}
                </span>
              </>
            ) : (
              'Aucun événement actif'
            )}
          </span>
          <span className={`font-black uppercase shrink-0 ${enLigne ? 'text-emerald-300' : 'text-amber-300'}`}>
            {enLigne ? '● EN LIGNE' : '● HORS LIGNE'}
          </span>
        </div>
      </div>

      {/* ONGLET 1 : VUE D'ENSEMBLE */}
      {onglet === 'dashboard' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-3.5">
              <div className="text-[9px] font-black uppercase text-slate-400">INVITATIONS</div>
              <div className="text-2xl font-black text-white mt-1">{statsEmargement.total}</div>
              <div className="text-[10px] text-amber-300 mt-0.5">
                {evenementCible?.capacite_max ? `/ ${evenementCible.capacite_max} places` : 'Capacité ∞'}
              </div>
            </div>
            <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-3.5">
              <div className="text-[9px] font-black uppercase text-slate-400">CONFIRMÉS (RSVP)</div>
              <div className="text-2xl font-black text-sky-300 mt-1">{statsEmargement.confirmes}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">Réponses positives</div>
            </div>
            <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-3.5">
              <div className="text-[9px] font-black uppercase text-slate-400">ENTRÉES</div>
              <div className="text-2xl font-black text-emerald-300 mt-1">{statsEmargement.consommes}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">{statsEmargement.tauxPresence}% d&apos;émargement</div>
            </div>
            <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-3.5">
              <div className="text-[9px] font-black uppercase text-slate-400">
                {estModeInvitationUniquement ? 'PRÉSENTS' : 'REVENU ESTIMÉ'}
              </div>
              <div className="text-lg sm:text-xl font-black text-amber-300 mt-1 truncate">
                {estModeInvitationUniquement
                  ? statsEmargement.presents
                  : formaterFcfa(statsEmargement.revenuEstime)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {estModeInvitationUniquement ? 'À l’intérieur' : `Quotas : ${statsEmargement.totalQuotas}`}
              </div>
            </div>
          </div>

          <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="text-xs sm:text-sm font-black uppercase text-white truncate">
                {evenementCible ? evenementCible.titre : 'AUCUN ÉVÉNEMENT'}
              </div>
              {evenementCible && (
                <>
                  <div className="text-slate-300">
                    {formaterDateHeureBillet(evenementCible.date_evenement)} • {evenementCible.lieu}
                  </div>
                  <div className="w-full max-w-xs h-1.5 bg-[#08162b] rounded-full overflow-hidden mt-1.5">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all"
                      style={{ width: `${statsEmargement.tauxPresence}%` }}
                    />
                  </div>
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={licenceExpiree}
                onClick={() => {
                  if (bloquerSiExpire('création événement')) return;
                  reinitialiserFormulaireEvenement();
                  setModalEvenementOuvert(true);
                }}
                className={`font-black uppercase px-3.5 py-2 rounded-xl text-[10px] disabled:opacity-40 ${BTN_EVENT_DEGRADE}`}
              >
                + ÉVÉNEMENT
              </button>
              {evenementCible && (
                <button
                  type="button"
                  onClick={() => setOnglet('invites')}
                  className="bg-[#152947] hover:bg-[#1e3961] border border-amber-400/40 text-amber-200 font-extrabold uppercase px-3.5 py-2 rounded-xl text-[10px]"
                >
                  VOIR INVITÉS
                </button>
              )}
            </div>
          </div>

          {evenementCible && invites.length > 0 && (
            <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase text-amber-300">
                  DERNIERS INVITÉS
                </span>
                <button
                  type="button"
                  onClick={() => setOnglet('invites')}
                  className="text-[10px] font-bold text-slate-300 hover:text-amber-300"
                >
                  Tout voir ›
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {invites.slice(0, 4).map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => setInviteSelectionne(inv)}
                    className="text-left bg-[#08162b] hover:bg-[#122a4d] border border-slate-700/70 hover:border-amber-400/50 rounded-xl px-3 py-2 flex items-center justify-between gap-2 transition"
                  >
                    <div className="min-w-0">
                      <div className="font-black uppercase text-white truncate">
                        {inv.prenom ? `${inv.prenom} ` : ''}{inv.nom}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono truncate">{inv.token_qr}</div>
                    </div>
                    <BadgeStatutInvite inv={inv} estModeInvitationUniquement={estModeInvitationUniquement} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ONGLET 2 : ÉVÉNEMENTS */}
      {onglet === 'evenements' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 bg-[#0f2544] border border-slate-700/80 rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-slate-300 truncate">
              {chargement ? 'Actualisation...' : `${evenements.length} événement(s)`}
            </div>
            <button
              type="button"
              disabled={licenceExpiree}
              onClick={() => {
                if (bloquerSiExpire('création événement')) return;
                reinitialiserFormulaireEvenement();
                setModalEvenementOuvert(true);
              }}
              className={`font-black uppercase px-3.5 py-2 rounded-xl text-[10px] sm:text-xs transition active:scale-95 shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${BTN_EVENT_DEGRADE}`}
            >
              + NOUVEL ÉVÉNEMENT
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {evenements.map((ev) => {
              const actif = evenementCible?.id === ev.id;
              const visuelSrc = ev.visuel_supprime ? null : ev.visuel_url || ev.visuel_base64 || null;
              const enSuppression = suppressionEnCoursId === ev.id;
              const modeEvInvitation = (ev.mode_billetterie || 'INVITATION_UNIQUEMENT') === 'INVITATION_UNIQUEMENT';
              return (
                <div
                  key={ev.id}
                  onClick={() => {
                    setEvenementActif(ev);
                    chargerDetailsEvenement(ev.id);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setEvenementActif(ev);
                      chargerDetailsEvenement(ev.id);
                    }
                  }}
                  className={`cursor-pointer rounded-2xl border p-3.5 transition flex items-start gap-3 min-w-0 ${
                    actif
                      ? 'bg-[#122c52] border-amber-400/90 shadow-lg'
                      : 'bg-[#0f2544] border-slate-700/80 hover:border-slate-500'
                  }`}
                >
                  {visuelSrc ? (
                    <img
                      src={visuelSrc}
                      alt={ev.titre}
                      className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-slate-600 shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-[#09182e] border border-slate-700 flex items-center justify-center text-slate-400 font-black uppercase text-[9px] shrink-0">
                      VISUEL
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-black text-xs sm:text-sm uppercase text-white truncate">
                        {ev.titre}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/50 text-amber-300 text-[9px] font-black uppercase shrink-0">
                        {modeEvInvitation ? 'INVITATION' : 'VENTE'}
                      </span>
                    </div>
                    <div className="text-slate-300 truncate">
                      {formaterDateHeureBillet(ev.date_evenement)} • {ev.lieu}
                    </div>
                    <div className="pt-1 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => {
                          setEvenementActif(ev);
                          chargerDetailsEvenement(ev.id);
                          setOnglet('invites');
                        }}
                        className="flex-1 bg-[#1b3c6b] hover:bg-[#244e8a] text-white font-extrabold uppercase py-1.5 rounded-lg text-[10px]"
                      >
                        INVITÉS
                      </button>
                      <button
                        type="button"
                        disabled={licenceExpiree || enSuppression}
                        onClick={() => ouvrirEditionEvenement(ev)}
                        className="bg-[#152947] hover:bg-[#1e3961] text-amber-200 border border-amber-400/35 font-extrabold uppercase px-2.5 py-1.5 rounded-lg text-[10px] disabled:opacity-40"
                      >
                        MODIF.
                      </button>
                      <button
                        type="button"
                        disabled={licenceExpiree || enSuppression}
                        onClick={() => supprimerEvenement(ev)}
                        className="bg-[#152947] hover:bg-rose-950 text-rose-200 border border-rose-400/35 font-extrabold uppercase px-2.5 py-1.5 rounded-lg text-[10px] disabled:opacity-40"
                      >
                        {enSuppression ? '...' : '✕'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ONGLET 3 : TICKETS & QUOTAS */}
      {onglet === 'tickets' && !estModeInvitationUniquement && (
        <div className="space-y-3">
          {evenementCible ? (
            <>
              <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl px-3.5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-black uppercase text-amber-300">
                    {evenementCible.titre} — TICKETS
                  </div>
                  <div className="text-[10px] text-slate-300">
                    Quotas alloués : {statsEmargement.totalQuotas}
                    {evenementCible.capacite_max
                      ? ` / ${evenementCible.capacite_max} places max`
                      : ' (capacité illimitée)'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={licenceExpiree}
                  onClick={ouvrirCreationTicket}
                  className={`font-black uppercase px-3.5 py-2 rounded-xl text-[10px] sm:text-xs disabled:opacity-40 ${BTN_EVENT_DEGRADE}`}
                >
                  + NOUVEAU TICKET
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {typesBillets.map((tkt) => {
                  const catNom = String(tkt.categorie || 'STANDARD').toUpperCase();
                  const infoCat = compteursCategories[catNom];
                  const pct =
                    infoCat?.quotaInitial > 0
                      ? Math.min(100, Math.round((infoCat.emis / infoCat.quotaInitial) * 100))
                      : 0;
                  return (
                    <div
                      key={tkt.id}
                      className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black uppercase text-white truncate">{tkt.nom}</span>
                        <span className="px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 text-[9px] font-black uppercase shrink-0">
                          {catNom}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-base font-black text-emerald-300">
                          {Number(tkt.prix_xaf || 0) === 0 ? 'GRATUIT' : formaterFcfa(tkt.prix_xaf)}
                        </span>
                        <span className={`text-[9px] font-black uppercase ${tkt.en_vente ? 'text-emerald-300' : 'text-slate-400'}`}>
                          {tkt.en_vente ? '● EN VENTE' : '● PAUSE'}
                        </span>
                      </div>

                      {infoCat?.quotaInitial > 0 ? (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] text-slate-300">
                            <span>{infoCat.emis} / {infoCat.quotaInitial} émis</span>
                            <span>reste {infoCat.restants}</span>
                          </div>
                          <div className="h-1.5 bg-[#08162b] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-amber-400 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400">
                          Quota : {tkt.quota_max || 'Illimité'}
                        </div>
                      )}

                      {infoCat?.tables?.length > 0 && (
                        <div className="text-[10px] text-amber-200/80 truncate">
                          Tables : {infoCat.tables.join(', ')}
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={licenceExpiree}
                          onClick={() => ouvrirEditionTicket(tkt)}
                          className="bg-[#1b3c6b] hover:bg-[#244e8a] text-amber-200 border border-amber-400/35 py-1.5 rounded-lg font-extrabold uppercase text-[10px] disabled:opacity-40"
                        >
                          MODIF.
                        </button>
                        <button
                          type="button"
                          disabled={licenceExpiree}
                          onClick={() => supprimerTypeBillet(tkt)}
                          className="bg-[#152947] hover:bg-rose-950 text-rose-200 border border-rose-400/35 py-1.5 rounded-lg font-extrabold uppercase text-[10px] disabled:opacity-40"
                        >
                          SUPPR.
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-6 text-center text-slate-300 uppercase font-bold">
              CRÉEZ D&apos;ABORD UN ÉVÉNEMENT
            </div>
          )}
        </div>
      )}

      {/* ONGLET 4 : INVITÉS */}
      {onglet === 'invites' && (
        <div className="space-y-3">
          {evenements.length > 0 ? (
            <>
              <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-3 sm:p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <BoutonListeModale
                      label="ÉVT"
                      valueLabel={
                        evenementCible
                          ? `${evenementCible.titre} (${formaterDateHeureBillet(evenementCible.date_evenement)})`
                          : 'CHOISIR UN ÉVÉNEMENT'
                      }
                      onClick={() =>
                        ouvrirSelectModale({
                          titre: 'CHOISIR UN ÉVÉNEMENT',
                          valeurActuelle: evenementCible?.id,
                          options: evenements.map((ev) => ({
                            value: ev.id,
                            label: ev.titre,
                            subtitle: `${formaterDateHeureBillet(ev.date_evenement)} • ${ev.lieu}`,
                          })),
                          onSelect: (val) => {
                            const choisi = evenements.find((ev) => ev.id === val);
                            if (choisi) {
                              setEvenementActif(choisi);
                              chargerDetailsEvenement(choisi.id);
                            }
                          },
                        })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setModalActionsInvitesOuvert(true)}
                      className="bg-[#152947] hover:bg-[#1e3961] text-amber-200 border border-amber-400/40 font-black uppercase px-3 py-2 rounded-xl text-[10px] sm:text-xs transition active:scale-95"
                    >
                      ACTIONS ▾
                    </button>
                    <button
                      type="button"
                      disabled={licenceExpiree}
                      onClick={() => ouvrirCreationInvite(evenementCible?.id || '')}
                      className={`font-black uppercase px-3.5 py-2 rounded-xl text-[10px] sm:text-xs transition active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed ${BTN_EVENT_DEGRADE}`}
                    >
                      + INVITÉ
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1.5 border-t border-slate-700/60">
                  <div className="grid grid-cols-4 gap-1 sm:col-span-2">
                    <button
                      type="button"
                      onClick={() => setFiltreStatut('TOUS')}
                      className={`py-1.5 px-1.5 rounded-lg font-extrabold uppercase text-[10px] border transition ${
                        filtreStatut === 'TOUS'
                          ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                          : 'bg-[#08162b] border-slate-700 text-slate-300'
                      }`}
                    >
                      TOUS ({statsEmargement.total})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiltreStatut('VALIDE')}
                      className={`py-1.5 px-1.5 rounded-lg font-extrabold uppercase text-[10px] border transition ${
                        filtreStatut === 'VALIDE'
                          ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                          : 'bg-[#08162b] border-slate-700 text-slate-300'
                      }`}
                    >
                      VALIDES ({statsEmargement.valides})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiltreStatut('CONSOMME')}
                      className={`py-1.5 px-1.5 rounded-lg font-extrabold uppercase text-[10px] border transition ${
                        filtreStatut === 'CONSOMME'
                          ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                          : 'bg-[#08162b] border-slate-700 text-slate-300'
                      }`}
                    >
                      ENTRÉS ({statsEmargement.consommes})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiltreStatut('PRESENT')}
                      className={`py-1.5 px-1.5 rounded-lg font-extrabold uppercase text-[10px] border transition ${
                        filtreStatut === 'PRESENT'
                          ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                          : 'bg-[#08162b] border-slate-700 text-slate-300'
                      }`}
                    >
                      PRÉS. ({statsEmargement.presents})
                    </button>
                  </div>

                  <input
                    value={rechercheInvite}
                    onChange={(e) => setRechercheInvite(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    placeholder="RECHERCHE NOM / QR..."
                    className="bg-[#08162b] border border-slate-600 rounded-lg px-2.5 py-1.5 text-white placeholder-slate-400 text-[10px] font-bold focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {invitesFiltres.length === 0 ? (
                <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-6 text-center text-slate-400 font-bold uppercase">
                  AUCUN INVITÉ TROUVÉ
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {invitesFiltres.map((inv) => (
                    <div
                      key={inv.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setInviteSelectionne(inv)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setInviteSelectionne(inv);
                        }
                      }}
                      className="cursor-pointer bg-[#0f2544] hover:bg-[#132d54] border border-slate-700/80 hover:border-amber-400/60 rounded-2xl px-3.5 py-3 transition flex items-center justify-between gap-3 active:scale-[0.99]"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="font-black uppercase text-white flex flex-wrap items-center gap-1.5">
                          <span className="truncate">
                            {inv.prenom ? `${inv.prenom} ` : ''}
                            {inv.nom}
                          </span>
                          <BadgeStatutInvite
                            inv={inv}
                            estModeInvitationUniquement={estModeInvitationUniquement}
                          />
                          {inv.categorie_billet && inv.categorie_billet !== 'STANDARD' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[9px] font-black">
                              {inv.categorie_billet}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-300 uppercase truncate">
                          {inv.token_qr}
                          {inv.telephone ? ` • ${inv.telephone}` : ''}
                          {inv.info_complementaire ? ` • ${inv.info_complementaire}` : ''}
                          {Number(inv.accompagnants_max || 0) > 0 ? ` • +${inv.accompagnants_max}` : ''}
                        </div>
                      </div>
                      <span className="text-amber-300 font-black text-base shrink-0">›</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="bg-[#0f2544] border border-slate-700/80 rounded-2xl p-6 text-center space-y-3">
              <div className="text-slate-300 uppercase font-bold">CRÉEZ D&apos;ABORD UN ÉVÉNEMENT</div>
              <button
                type="button"
                disabled={licenceExpiree}
                onClick={() => {
                  if (bloquerSiExpire('création événement')) return;
                  reinitialiserFormulaireEvenement();
                  setModalEvenementOuvert(true);
                }}
                className={`font-black uppercase px-4 py-2 rounded-xl disabled:opacity-45 disabled:cursor-not-allowed ${BTN_EVENT_DEGRADE}`}
              >
                + NOUVEL ÉVÉNEMENT
              </button>
            </div>
          )}
        </div>
      )}

      {/* ONGLET 5 : CONTRÔLE QR */}
      {onglet === 'scanner' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="bg-[#0f2544] border border-slate-700/80 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300">CONTRÔLE QR</h3>
              <button
                type="button"
                onClick={() => {
                  if (scanActif) {
                    setErreurCamera('');
                    arreterScanner();
                  } else {
                    demarrerScanner();
                  }
                }}
                className={`font-black uppercase px-3 py-1.5 rounded-xl text-[10px] transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
              >
                {scanActif ? 'STOP CAMÉRA' : 'ACTIVER CAMÉRA'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSensScan('ENTREE')}
                className={`py-2 rounded-xl font-black uppercase text-[10px] border transition ${
                  sensScan === 'ENTREE'
                    ? 'bg-emerald-600 border-emerald-400 text-white'
                    : 'bg-[#08162b] border-slate-700 text-slate-300'
                }`}
              >
                → ENTRÉE
              </button>
              <button
                type="button"
                onClick={() => setSensScan('SORTIE')}
                className={`py-2 rounded-xl font-black uppercase text-[10px] border transition ${
                  sensScan === 'SORTIE'
                    ? 'bg-amber-600 border-amber-400 text-white'
                    : 'bg-[#08162b] border-slate-700 text-slate-300'
                }`}
              >
                ← SORTIE
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                placeholder="PORTE (EX : PORTE VIP)"
                value={porteEntree}
                onChange={(e) => setPorteEntree(e.target.value.toUpperCase())}
                onFocus={(e) => e.target.select()}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
              <input
                placeholder="AGENT / HÔTESSE"
                value={agentScan}
                onChange={(e) => setAgentScan(e.target.value.toUpperCase())}
                onFocus={(e) => e.target.select()}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
            </div>

            {erreurCamera && (
              <div className="p-2.5 rounded-xl bg-amber-950/70 border border-amber-400/50 text-amber-200 text-[10px] font-bold uppercase flex items-center justify-between gap-2">
                <span className="min-w-0">{erreurCamera}</span>
                <button
                  type="button"
                  onClick={demarrerScanner}
                  className="bg-[#1b3c6b] hover:bg-[#244e8a] text-white px-2.5 py-1 rounded-lg text-[9px] font-black uppercase shrink-0"
                >
                  RÉESSAYER
                </button>
              </div>
            )}

            <div id="reader-qr-billet" className="w-full rounded-2xl overflow-hidden bg-[#08162b] min-h-[210px]" />

            <div className="grid grid-cols-3 gap-1.5">
              <input
                placeholder="EVT-XXXXXXXX"
                value={codeManuel}
                onChange={(e) => setCodeManuel(e.target.value.toUpperCase())}
                onFocus={(e) => e.target.select()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    ouvrirModaleValidationScan(codeManuel);
                  }
                }}
                className="col-span-2 bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
              <button
                type="button"
                disabled={licenceExpiree}
                onClick={() => ouvrirModaleValidationScan(codeManuel)}
                className="bg-[#1b3c6b] hover:bg-[#244e8a] text-white font-black uppercase px-2 py-2 rounded-xl transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                VÉRIFIER
              </button>
            </div>

            {resultatScan && (
              <div
                className={`p-3 rounded-2xl border font-black uppercase text-center space-y-1 break-words ${
                  resultatScan.resultat === 'VALIDE'
                    ? 'bg-[#122c52] border-amber-400 text-amber-200'
                    : 'bg-slate-950 border-rose-500/60 text-rose-200'
                }`}
              >
                <div>{resultatScan.message}</div>
                {resultatScan.invite && (
                  <div className="text-slate-100">
                    {resultatScan.invite.prenom || ''} {resultatScan.invite.nom}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* HISTORIQUE GROUPÉ PAR TICKET */}
          <div className="bg-[#0f2544] border border-slate-700/80 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300">
                TICKETS SCANNÉS ({ticketsScannes.length})
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-emerald-950 border border-emerald-400/40 text-[10px] font-black text-emerald-300">
                {statsEmargement.presents} PRÉSENTS
              </span>
            </div>
            <div className="space-y-1.5 max-h-[380px] overflow-y-auto">
              {ticketsScannes.length === 0 && (
                <div className="text-slate-400 text-center py-6">Aucun ticket scanné.</div>
              )}
              {ticketsScannes.map((grp) => {
                const dernier = grp.dernierScan;
                const nomAffiche = grp.invite
                  ? `${grp.invite.prenom ? `${grp.invite.prenom} ` : ''}${grp.invite.nom}`.trim()
                  : grp.token_qr;
                return (
                  <button
                    key={grp.token_qr}
                    type="button"
                    onClick={() => setTicketScanSelectionne(grp)}
                    className="w-full text-left bg-[#08162b] hover:bg-[#122a4d] border border-slate-700/70 hover:border-amber-400/60 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 transition active:scale-[0.99]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-black uppercase text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{nomAffiche}</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 text-[9px] font-black shrink-0">
                          {grp.totalScans} SCAN{grp.totalScans > 1 ? 'S' : ''}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono truncate">
                        {grp.token_qr} • {dernier?.sens || '-'} • {dernier?.porte_entree || '-'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${
                          grp.estPresent
                            ? 'bg-emerald-950 text-emerald-300 border-emerald-400/40'
                            : dernier?.resultat === 'VALIDE'
                            ? 'bg-sky-950 text-sky-200 border-sky-400/40'
                            : 'bg-rose-950 text-rose-300 border-rose-500/40'
                        }`}
                      >
                        {grp.estPresent ? 'PRÉSENT' : dernier?.resultat || 'SORTI'}
                      </span>
                      <span className="text-amber-300 font-black text-sm">›</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODALE : VALIDATION AU SCAN (ENTRÉE / SORTIE + HEURE + NOM) */}
      {modaleValidationScan && (
        <div
          className="fixed inset-0 z-[94] bg-[#040a14]/88 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => !validationScanEnCours && setModaleValidationScan(null)}
        >
          <div
            className="animate-modal-pop w-full max-w-md bg-[#0f2544] border border-amber-400/70 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-700/80 pb-2.5">
              <div className="min-w-0 space-y-0.5">
                <div className="text-[10px] font-black uppercase text-amber-300">
                  VALIDATION DU BILLET
                </div>
                <h3 className="text-sm font-black uppercase text-white truncate">
                  {modaleValidationScan.nomInvite}
                </h3>
                <div className="text-[10px] font-mono text-slate-300 flex items-center gap-2 flex-wrap">
                  <span>{modaleValidationScan.token}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                      modaleValidationScan.dejaPresent
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-400/40'
                        : 'bg-sky-950 text-sky-200 border border-sky-400/40'
                    }`}
                  >
                    {modaleValidationScan.dejaPresent ? 'DÉJÀ À L’INTÉRIEUR' : 'PREMIER PASSAGE'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={validationScanEnCours}
                onClick={() => setModaleValidationScan(null)}
                className="w-8 h-8 rounded-xl bg-[#08162b] text-slate-300 hover:text-white font-bold shrink-0"
              >
                ✕
              </button>
            </div>

            {modaleValidationScan.invite && (
              <div className="bg-[#08162b] border border-slate-700/80 rounded-2xl px-3 py-2 grid grid-cols-2 gap-2 text-[10px]">
                <div>
                  <span className="text-slate-400 uppercase font-bold block">Catégorie</span>
                  <strong className="text-amber-200">
                    {modaleValidationScan.invite.categorie_billet || 'STANDARD'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 uppercase font-bold block">Table / Info</span>
                  <strong className="text-white">
                    {modaleValidationScan.invite.info_complementaire || '-'}
                  </strong>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-[10px] font-extrabold uppercase text-amber-200">
                SENS DU MOUVEMENT
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setModaleValidationScan((prev) => ({ ...prev, sensChoisi: 'ENTREE' }))
                  }
                  className={`py-2.5 rounded-xl font-black uppercase text-[11px] border transition active:scale-95 ${
                    modaleValidationScan.sensChoisi === 'ENTREE'
                      ? 'bg-emerald-600 border-emerald-300 text-white shadow-lg shadow-emerald-600/25'
                      : 'bg-[#08162b] border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  → ENTRÉE
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setModaleValidationScan((prev) => ({ ...prev, sensChoisi: 'SORTIE' }))
                  }
                  className={`py-2.5 rounded-xl font-black uppercase text-[11px] border transition active:scale-95 ${
                    modaleValidationScan.sensChoisi === 'SORTIE'
                      ? 'bg-amber-600 border-amber-300 text-white shadow-lg shadow-amber-600/25'
                      : 'bg-[#08162b] border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  ← SORTIE
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                HEURE DU SCAN
              </label>
              <input
                type="datetime-local"
                value={modaleValidationScan.heureScan}
                onChange={(e) =>
                  setModaleValidationScan((prev) => ({ ...prev, heureScan: e.target.value }))
                }
                className="input-date-sombre w-full bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white font-bold focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="PORTE"
                value={modaleValidationScan.porte}
                onChange={(e) =>
                  setModaleValidationScan((prev) => ({
                    ...prev,
                    porte: e.target.value.toUpperCase(),
                  }))
                }
                onFocus={(e) => e.target.select()}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white uppercase font-bold"
              />
              <input
                placeholder="AGENT / HÔTESSE"
                value={modaleValidationScan.agent}
                onChange={(e) =>
                  setModaleValidationScan((prev) => ({
                    ...prev,
                    agent: e.target.value.toUpperCase(),
                  }))
                }
                onFocus={(e) => e.target.select()}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white uppercase font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={validationScanEnCours}
                onClick={() => setModaleValidationScan(null)}
                className="bg-[#08162b] hover:bg-[#102647] text-slate-300 border border-slate-700 font-extrabold uppercase py-2.5 rounded-xl"
              >
                ANNULER
              </button>
              <button
                type="button"
                disabled={validationScanEnCours}
                onClick={confirmerValidationScan}
                className={`font-black uppercase py-2.5 rounded-xl transition active:scale-95 disabled:opacity-50 ${
                  modaleValidationScan.sensChoisi === 'SORTIE'
                    ? 'bg-amber-600 hover:bg-amber-500 text-white border border-amber-300/60'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-300/60'
                }`}
              >
                {validationScanEnCours
                  ? 'VALIDATION...'
                  : modaleValidationScan.sensChoisi === 'SORTIE'
                  ? 'VALIDER SORTIE'
                  : 'VALIDER ENTRÉE'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE : HISTORIQUE DÉTAILLÉ D'UN TICKET SCANNÉ */}
      {ticketScanSelectionne && (
        <div
          className="fixed inset-0 z-[93] bg-[#040a14]/88 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setTicketScanSelectionne(null)}
        >
          <div
            className="animate-modal-pop w-full max-w-md bg-[#0f2544] border border-amber-400/60 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3 max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-700/80 pb-2.5 shrink-0">
              <div className="min-w-0 space-y-0.5">
                <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300 truncate">
                  {ticketScanSelectionne.invite
                    ? `${
                        ticketScanSelectionne.invite.prenom
                          ? `${ticketScanSelectionne.invite.prenom} `
                          : ''
                      }${ticketScanSelectionne.invite.nom}`
                    : ticketScanSelectionne.token_qr}
                </h3>
                <div className="text-[10px] font-mono text-slate-300 flex items-center gap-2 flex-wrap">
                  <span>{ticketScanSelectionne.token_qr}</span>
                  <span>• {ticketScanSelectionne.totalScans} scan(s)</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                      ticketScanSelectionne.estPresent
                        ? 'bg-emerald-950 text-emerald-300'
                        : 'bg-slate-800 text-amber-200'
                    }`}
                  >
                    {ticketScanSelectionne.estPresent ? 'PRÉSENT' : 'HORS SALLE'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTicketScanSelectionne(null)}
                className="w-8 h-8 rounded-xl bg-[#08162b] text-slate-300 hover:text-white font-bold shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto space-y-1.5 pr-0.5">
              {ticketScanSelectionne.historique.map((h, idx) => (
                <div
                  key={h.id || `${ticketScanSelectionne.token_qr}-${idx}`}
                  className="bg-[#08162b] border border-slate-700/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-black uppercase text-white text-[10px]">
                      {h.sens || 'SCAN'} • {h.porte_entree || 'PORTE PRINCIPALE'}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {h.cree_le ? formaterDateHeureBillet(h.cree_le) : 'Horodatage indisponible'}
                      {h.scanne_par ? ` • ${h.scanne_par}` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[9px] font-black uppercase shrink-0 ${
                      h.resultat === 'VALIDE'
                        ? 'bg-emerald-950 text-emerald-300'
                        : 'bg-rose-950 text-rose-300'
                    }`}
                  >
                    {h.resultat}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={licenceExpiree}
              onClick={() => {
                const token = ticketScanSelectionne.token_qr;
                setTicketScanSelectionne(null);
                ouvrirModaleValidationScan(token);
              }}
              className={`w-full font-black uppercase py-2.5 rounded-xl text-[10px] shrink-0 disabled:opacity-40 ${BTN_EVENT_DEGRADE}`}
            >
              NOUVEAU SCAN (ENTRÉE / SORTIE)
            </button>
          </div>
        </div>
      )}

      {/* MODALE : ACTIONS GROUPEES ONGLET INVITES */}
      {modalActionsInvitesOuvert && (
        <div
          className="fixed inset-0 z-[85] bg-[#040a14]/85 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setModalActionsInvitesOuvert(false)}
        >
          <div
            className="animate-modal-pop w-full max-w-xs bg-[#0f2544] border border-amber-400/60 rounded-3xl p-4 shadow-2xl space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2">
              <h3 className="text-xs font-black uppercase text-amber-300">ACTIONS INVITÉS</h3>
              <button
                type="button"
                onClick={() => setModalActionsInvitesOuvert(false)}
                className="w-7 h-7 rounded-lg bg-[#08162b] text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>
            <button
              type="button"
              disabled={!evenementCible || licenceExpiree}
              onClick={() => {
                setModalActionsInvitesOuvert(false);
                if (evenementCible) ouvrirEditionEvenement(evenementCible);
              }}
              className="w-full text-left bg-[#1b3c6b] hover:bg-[#244e8a] text-white font-black uppercase px-3.5 py-2.5 rounded-xl text-[11px] disabled:opacity-40"
            >
              MODIFIER L&apos;ÉVÉNEMENT
            </button>
            <button
              type="button"
              onClick={() => {
                setModalActionsInvitesOuvert(false);
                copierTousLiensFiltres();
              }}
              className="w-full text-left bg-[#152947] hover:bg-[#1e3961] text-emerald-200 border border-emerald-400/40 font-black uppercase px-3.5 py-2.5 rounded-xl text-[11px]"
            >
              COPIER TOUS LES LIENS
            </button>
            <button
              type="button"
              disabled={licenceExpiree}
              onClick={() => {
                setModalActionsInvitesOuvert(false);
                if (bloquerSiExpire('import invités')) return;
                setModalImportOuvert(true);
              }}
              className="w-full text-left bg-[#152947] hover:bg-[#1e3961] text-amber-200 border border-amber-400/40 font-black uppercase px-3.5 py-2.5 rounded-xl text-[11px] disabled:opacity-40"
            >
              + IMPORT EN LOT (EXCEL / CSV)
            </button>
          </div>
        </div>
      )}

      {/* MODALE : FICHE DÉTAILS & ACTIONS INVITÉ */}
      {inviteSelectionne && (
        <div
          className="fixed inset-0 z-[88] bg-[#050d1a]/85 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setInviteSelectionne(null)}
        >
          <div
            className="animate-modal-pop w-full max-w-md bg-[#0f2544] border border-amber-400/60 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-700/80 pb-2.5">
              <div className="min-w-0 space-y-1">
                <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300 truncate">
                  {inviteSelectionne.prenom ? `${inviteSelectionne.prenom} ` : ''}
                  {inviteSelectionne.nom}
                </h3>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-mono text-slate-300">{inviteSelectionne.token_qr}</span>
                  <BadgeStatutInvite
                    inv={inviteSelectionne}
                    estModeInvitationUniquement={estModeInvitationUniquement}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInviteSelectionne(null)}
                className="w-8 h-8 rounded-xl bg-[#09182e] text-slate-300 hover:text-white font-bold shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="bg-[#08162b] border border-slate-700/80 rounded-2xl p-3 grid grid-cols-2 gap-y-1.5 gap-x-3 text-[11px] text-slate-200">
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Catégorie</span>
                <strong>{inviteSelectionne.categorie_billet || 'STANDARD'}</strong>
              </div>
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Table / Info</span>
                <strong>{inviteSelectionne.info_complementaire || '-'}</strong>
              </div>
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Téléphone</span>
                <strong>{inviteSelectionne.telephone || '-'}</strong>
              </div>
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Accompagnants</span>
                <strong>+{Number(inviteSelectionne.accompagnants_max || 0)}</strong>
              </div>
              <div className="col-span-2">
                <span className="text-slate-400 block text-[9px] uppercase font-bold">E-mail</span>
                <strong className="truncate block">{inviteSelectionne.email_invite || '-'}</strong>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => telechargerPdf(inviteSelectionne)}
                className="bg-[#1b3c6b] hover:bg-[#244e8a] text-white font-black uppercase py-2.5 rounded-xl text-[10px]"
              >
                TÉLÉCHARGER PDF
              </button>
              <button
                type="button"
                onClick={() => envoyerWhatsApp(inviteSelectionne)}
                className="bg-[#152947] hover:bg-[#1e3961] text-emerald-200 border border-emerald-400/40 font-black uppercase py-2.5 rounded-xl text-[10px]"
              >
                ENVOYER WHATSAPP
              </button>
              <button
                type="button"
                onClick={() => copierLienBillet(inviteSelectionne)}
                className="bg-[#152947] hover:bg-[#1e3961] text-amber-300 border border-amber-400/40 font-black uppercase py-2.5 rounded-xl text-[10px]"
              >
                COPIER LE LIEN
              </button>
              <button
                type="button"
                disabled={!inviteSelectionne.email_invite || envoiEmailId === inviteSelectionne.id}
                onClick={() => envoyerEmail(inviteSelectionne)}
                className="bg-[#152947] hover:bg-[#1e3961] text-sky-200 border border-sky-400/40 font-black uppercase py-2.5 rounded-xl text-[10px] disabled:opacity-35 disabled:cursor-not-allowed"
              >
                {envoiEmailId === inviteSelectionne.id ? 'ENVOI...' : 'ENVOYER MAIL'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-700/70">
              <button
                type="button"
                disabled={licenceExpiree}
                onClick={() => {
                  const cible = inviteSelectionne;
                  setInviteSelectionne(null);
                  ouvrirEditionInvite(cible);
                }}
                className="bg-[#152947] hover:bg-[#1e3961] text-amber-200 border border-amber-400/35 font-extrabold uppercase py-2 rounded-xl text-[10px] disabled:opacity-40"
              >
                MODIFIER
              </button>
              <button
                type="button"
                disabled={licenceExpiree}
                onClick={() => {
                  const cible = inviteSelectionne;
                  setInviteSelectionne(null);
                  supprimerInvite(cible);
                }}
                className="bg-[#152947] hover:bg-rose-950 text-rose-200 border border-rose-400/35 font-extrabold uppercase py-2 rounded-xl text-[10px] disabled:opacity-40"
              >
                SUPPRIMER
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE : RECHERCHE / CRÉATION CATÉGORIE + QUOTA + TABLES */}
      {modalCategorieOuverte && (
        <div
          className="fixed inset-0 z-[95] bg-[#040a14]/85 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setModalCategorieOuverte(false)}
        >
          <div
            className="animate-modal-pop w-full max-w-md bg-[#0f2544] border border-amber-400/60 rounded-3xl p-4 shadow-2xl space-y-3 max-h-[86vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300">
                CATÉGORIES, QUOTAS &amp; TABLES
              </h3>
              <button
                type="button"
                onClick={() => setModalCategorieOuverte(false)}
                className="w-7 h-7 rounded-lg bg-[#08162b] text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>

            <input
              value={rechercheCategorie}
              onChange={(e) => setRechercheCategorie(e.target.value)}
              onFocus={(e) => e.target.select()}
              placeholder="RECHERCHER UNE CATÉGORIE OU TABLE..."
              className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white placeholder-slate-400 font-bold"
            />

            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {categoriesFiltrees.map((cat) => {
                const stats = compteursCategories[cat.nom] || {
                  quotaInitial: cat.quota || 0,
                  emis: 0,
                  consommes: 0,
                  restants: null,
                  tables: cat.tables || [],
                };
                const actif = cat.nom === String(tktCategorie || '').toUpperCase();
                return (
                  <button
                    key={cat.nom}
                    type="button"
                    onClick={() => {
                      setTktCategorie(cat.nom);
                      setCategorieBillet(cat.nom);
                      if (stats.quotaInitial > 0) setTktQuotaMax(String(stats.quotaInitial));
                      if (stats.tables.length > 0) setTktTablesTexte(stats.tables.join(', '));
                      setModalCategorieOuverte(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl border transition ${
                      actif
                        ? 'bg-[#1a3a66] border-amber-400 text-amber-200'
                        : 'bg-[#08162b] hover:bg-[#112748] border-slate-700/80 text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black uppercase text-xs">{cat.nom}</span>
                      <span className="text-[10px] font-bold text-emerald-300">
                        {stats.quotaInitial > 0
                          ? `Reste ${stats.restants}/${stats.quotaInitial}`
                          : `${stats.emis} émis`}
                      </span>
                    </div>
                    {stats.tables.length > 0 && (
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">
                        Tables : {stats.tables.join(', ')}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="bg-[#08162b] border border-slate-700/80 rounded-2xl p-3 space-y-2">
              <div className="text-[10px] font-black uppercase text-amber-300">
                CRÉER / METTRE À JOUR UNE CATÉGORIE
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={nouvelleCatNom}
                  onChange={(e) => setNouvelleCatNom(e.target.value.toUpperCase())}
                  onFocus={(e) => e.target.select()}
                  placeholder="EX : VVIP"
                  className="col-span-2 bg-[#0d213e] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
                />
                <input
                  type="number"
                  min={0}
                  value={nouvelleCatQuota}
                  onChange={(e) => setNouvelleCatQuota(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder="NB TICKETS"
                  className="bg-[#0d213e] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 font-bold"
                />
              </div>
              <input
                value={nouvelleCatTables}
                onChange={(e) => setNouvelleCatTables(e.target.value.toUpperCase())}
                onFocus={(e) => e.target.select()}
                placeholder="TABLES ASSOCIÉES (EX : TABLE 01, TABLE 02, TABLE 03)"
                className="w-full bg-[#0d213e] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
              <button
                type="button"
                onClick={ajouterOuMettreAJourCategorie}
                className={`w-full font-black uppercase py-2 rounded-xl text-[10px] ${BTN_EVENT_DEGRADE}`}
              >
                ENREGISTRER &amp; SÉLECTIONNER
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE : LISTE DÉROULANTE STYLISÉE */}
      {modaleSelect && (
        <div
          className="fixed inset-0 z-[90] bg-[#040a14]/85 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setModaleSelect(null)}
        >
          <div
            className="animate-modal-pop w-full max-w-sm bg-[#0f2544] border border-amber-400/60 rounded-3xl p-4 shadow-2xl space-y-2.5 max-h-[82vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5 shrink-0">
              <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300">{modaleSelect.titre}</h3>
              <button
                type="button"
                onClick={() => setModaleSelect(null)}
                className="w-7 h-7 rounded-lg bg-[#08162b] text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>
            <div className="overflow-y-auto space-y-1.5 pr-0.5">
              {modaleSelect.options.map((opt) => {
                const actif = String(opt.value) === String(modaleSelect.valeurActuelle);
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => {
                      modaleSelect.onSelect(opt.value);
                      setModaleSelect(null);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                      actif
                        ? 'bg-[#1a3a66] border-amber-400 text-amber-200 font-black'
                        : 'bg-[#08162b] hover:bg-[#112748] border-slate-700/80 text-slate-100 font-bold'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs uppercase truncate">{opt.label}</div>
                      {opt.subtitle && <div className="text-[10px] text-slate-400 truncate">{opt.subtitle}</div>}
                    </div>
                    {actif && <span className="text-amber-300 font-black shrink-0">✓</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODALE : CONFIRMATION STYLISÉE */}
      {modaleConfirm && (
        <div className="fixed inset-0 z-[92] bg-[#040a14]/85 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="animate-modal-pop w-full max-w-sm bg-[#0f2544] border border-amber-400/50 rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300">{modaleConfirm.titre}</h3>
              <button
                type="button"
                onClick={() => setModaleConfirm(null)}
                className="w-7 h-7 rounded-lg bg-[#08162b] text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>
            <p className="text-slate-200 text-xs leading-relaxed">{modaleConfirm.message}</p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModaleConfirm(null)}
                className="bg-[#08162b] hover:bg-[#102647] text-slate-200 border border-slate-700 font-extrabold uppercase py-2.5 rounded-xl"
              >
                ANNULER
              </button>
              <button
                type="button"
                onClick={modaleConfirm.onConfirm}
                className="bg-rose-600 hover:bg-rose-500 text-white font-black uppercase py-2.5 rounded-xl shadow-lg shadow-rose-600/25 transition active:scale-95"
              >
                {modaleConfirm.labelConfirmer || 'CONFIRMER'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE : NOTIFICATION STYLISÉE */}
      {modaleNotif && (
        <div className="fixed inset-0 z-[96] bg-[#040a14]/85 backdrop-blur-sm flex items-center justify-center p-3">
          <div
            className={`animate-modal-pop w-full max-w-md bg-[#0f2544] rounded-3xl p-5 shadow-2xl space-y-4 border ${
              modaleNotif.type === 'error'
                ? 'border-rose-500/70'
                : modaleNotif.type === 'success'
                ? 'border-emerald-400/60'
                : 'border-amber-400/60'
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <span
                className={`text-xs sm:text-sm font-black uppercase tracking-wider ${
                  modaleNotif.type === 'error'
                    ? 'text-rose-300'
                    : modaleNotif.type === 'success'
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                }`}
              >
                {modaleNotif.titre}
              </span>
              <button
                type="button"
                onClick={() => setModaleNotif(null)}
                className="w-7 h-7 rounded-lg bg-[#08162b] text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>
            <div className="text-slate-100 text-xs font-bold leading-relaxed break-words">
              {modaleNotif.message}
            </div>
            <button
              type="button"
              onClick={() => setModaleNotif(null)}
              className={`w-full font-black uppercase py-2.5 rounded-xl transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* MODALE : CRÉER / MODIFIER UN ÉVÉNEMENT */}
      {modalEvenementOuvert && (
        <div className="fixed inset-0 z-50 bg-[#050d1a]/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <form
            onSubmit={enregistrerEvenement}
            className="animate-modal-pop w-full max-w-xl bg-[#0f2544] border border-slate-600 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-amber-300">
                {evenementEnEdition ? 'MODIFIER L’ÉVÉNEMENT' : 'CRÉER UN ÉVÉNEMENT'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireEvenement();
                  setModalEvenementOuvert(false);
                }}
                className="w-8 h-8 rounded-xl bg-[#09182e] text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">TITRE *</label>
                <input
                  required
                  placeholder="EX : ANNIVERSAIRE"
                  value={titre}
                  onChange={(e) => setTitre(e.target.value.toUpperCase())}
                  onFocus={(e) => e.target.select()}
                  className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-amber-200">
                  MODE BILLETTERIE
                </label>
                <BoutonListeModale
                  valueLabel={modeBilletterieLabel}
                  onClick={() =>
                    ouvrirSelectModale({
                      titre: 'MODE BILLETTERIE',
                      valeurActuelle: modeBilletterie,
                      options: MODES_BILLETTERIE,
                      onSelect: setModeBilletterie,
                    })
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:col-span-2">
                <div className="space-y-1">
                  <label className="block text-[10px] font-extrabold uppercase text-slate-300">TYPE</label>
                  <BoutonListeModale
                    valueLabel={typeEvenement}
                    onClick={() =>
                      ouvrirSelectModale({
                        titre: 'TYPE D’ÉVÉNEMENT',
                        valeurActuelle: typeEvenement,
                        options: TYPES_EVENEMENT.map((t) => ({ value: t, label: t })),
                        onSelect: setTypeEvenement,
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10px] font-extrabold uppercase text-slate-300">STATUT</label>
                  <BoutonListeModale
                    valueLabel={statutPubLabel}
                    onClick={() =>
                      ouvrirSelectModale({
                        titre: 'STATUT DE PUBLICATION',
                        valeurActuelle: statutPublication,
                        options: STATUTS_PUBLICATION,
                        onSelect: setStatutPublication,
                      })
                    }
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">DÉBUT *</label>
                <input
                  required
                  type="datetime-local"
                  value={dateEvenement}
                  onChange={(e) => {
                    const debut = e.target.value;
                    setDateEvenement(debut);
                    if (dateFinEvenement && debut && new Date(dateFinEvenement) < new Date(debut)) {
                      setDateFinEvenement(debut);
                    }
                  }}
                  className="input-date-sombre w-full bg-[#08162b] border border-slate-500 rounded-xl px-2.5 py-2 text-white font-bold focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">FIN (≥ DÉBUT)</label>
                <input
                  type="datetime-local"
                  min={dateEvenement || undefined}
                  value={dateFinEvenement}
                  onChange={(e) => gererChangementDateFin(e.target.value)}
                  className="input-date-sombre w-full bg-[#08162b] border border-slate-500 rounded-xl px-2.5 py-2 text-white font-bold focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                  VILLE {enLigneEvt ? '' : '*'}
                </label>
                <input
                  required={!enLigneEvt}
                  list="villes-4ts"
                  placeholder="EX : YAOUNDÉ"
                  value={ville}
                  onChange={(e) => setVille(e.target.value.toUpperCase())}
                  onFocus={(e) => e.target.select()}
                  className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold focus:outline-none focus:border-amber-400"
                />
                <datalist id="villes-4ts">
                  {VILLES_SUGGEREES.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">QUARTIER</label>
                <input
                  list="quartiers-4ts"
                  placeholder="EX : BASTOS"
                  value={quartier}
                  onChange={(e) => setQuartier(e.target.value.toUpperCase())}
                  onFocus={(e) => e.target.select()}
                  className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold focus:outline-none focus:border-amber-400"
                />
                <datalist id="quartiers-4ts">
                  {QUARTIERS_SUGGEREES.map((q) => (
                    <option key={q} value={q} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                  CAPACITÉ MAX (VIDE = ∞)
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder="EX : 100"
                  value={capaciteMax}
                  onChange={(e) => setCapaciteMax(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase text-slate-300">SLUG URL PUBLIQUE</label>
                <input
                  placeholder="anniversaire-kts"
                  value={slugPublic}
                  onChange={(e) => setSlugPublic(e.target.value.toLowerCase())}
                  onFocus={(e) => e.target.select()}
                  className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 font-mono text-[10px]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-[10px] font-bold text-slate-300">
              <input
                type="checkbox"
                checked={enLigneEvt}
                onChange={(e) => setEnLigneEvt(e.target.checked)}
              />
              ÉVÉNEMENT EN LIGNE (DIFFUSION VIA LIEN)
            </label>

            {enLigneEvt && (
              <input
                type="url"
                placeholder="https://meet.google.com/... ou lien live"
                value={lienStreaming}
                onChange={(e) => setLienStreaming(e.target.value)}
                className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white"
              />
            )}

            <div className="space-y-1">
              <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                LIEN GOOGLE MAPS (OPTIONNEL)
              </label>
              <input
                type="url"
                placeholder="https://maps.google.com/..."
                value={lienMaps}
                onChange={(e) => setLienMaps(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 font-medium focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="bg-[#08162b] border border-slate-700/80 rounded-2xl p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[10px] font-black uppercase text-amber-300">
                  FORMULE DE POLITESSE
                </label>
                <button
                  type="button"
                  onClick={() => setFormulePolitesse(FORMULES_POLITESSE[0])}
                  className="text-[10px] font-bold text-slate-300 hover:text-amber-300 underline"
                >
                  Par défaut
                </button>
              </div>
              <input
                type="text"
                list="politesse-4ts"
                value={formulePolitesse}
                onChange={(e) => setFormulePolitesse(e.target.value)}
                onFocus={(e) => e.target.select()}
                placeholder="Saisissez ou modifiez la formule d'invitation..."
                className="w-full bg-[#0d213e] border border-slate-600 rounded-xl px-2.5 py-2 text-white font-medium focus:outline-none focus:border-amber-400"
              />
              <datalist id="politesse-4ts">
                {FORMULES_POLITESSE.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </div>

            <div className="bg-[#08162b] border border-slate-700/80 rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-amber-200">DRESS CODE</label>
                <input
                  type="text"
                  list="dresscode-4ts"
                  value={dressCode}
                  onChange={(e) => setDressCode(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder="Ex : Chic / Soirée, Tenue blanche..."
                  className="w-full bg-[#0d213e] border border-slate-600 rounded-xl px-2.5 py-2 text-white font-semibold focus:outline-none focus:border-amber-400"
                />
                <datalist id="dresscode-4ts">
                  {OPTIONS_DRESS_CODE.map((opt) => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-amber-200">ACCÈS</label>
                <BoutonListeModale
                  valueLabel={typeAcces}
                  onClick={() =>
                    ouvrirSelectModale({
                      titre: 'TYPE D’ACCÈS',
                      valeurActuelle: typeAcces,
                      options: OPTIONS_ACCES.map((opt) => ({ value: opt, label: opt })),
                      onSelect: setTypeAcces,
                    })
                  }
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-amber-200">AMBIANCE</label>
                <BoutonListeModale
                  valueLabel={ambiance}
                  onClick={() =>
                    ouvrirSelectModale({
                      titre: 'AMBIANCE',
                      valeurActuelle: ambiance,
                      options: OPTIONS_AMBIANCE.map((opt) => ({ value: opt, label: opt })),
                      onSelect: setAmbiance,
                    })
                  }
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-amber-200">CADEAUX</label>
                <BoutonListeModale
                  valueLabel={cadeaux}
                  onClick={() =>
                    ouvrirSelectModale({
                      titre: 'CADEAUX',
                      valeurActuelle: cadeaux,
                      options: OPTIONS_CADEAUX.map((opt) => ({ value: opt, label: opt })),
                      onSelect: setCadeaux,
                    })
                  }
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5 pt-1 border-t border-slate-700/60">
                <label className="text-[10px] font-extrabold uppercase text-amber-200">
                  TOLÉRANCE &amp; TEMPS DE RETARD TOLÉRABLE
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <BoutonListeModale
                    valueLabel={toleranceLabel}
                    onClick={() =>
                      ouvrirSelectModale({
                        titre: 'TOLÉRANCE DE RETARD',
                        valeurActuelle: modeTolerance,
                        options: OPTIONS_TOLERANCE,
                        onSelect: (val) => {
                          setModeTolerance(val);
                          if (val === 'STRICT') setRetardMinutes('0');
                          else if (val === 'RETARD_15') setRetardMinutes('15');
                          else if (val === 'RETARD_30') setRetardMinutes('30');
                          else if (val === 'RETARD_45') setRetardMinutes('45');
                          else if (val === 'RETARD_60') setRetardMinutes('60');
                        },
                      })
                    }
                  />
                  <div className="flex items-center gap-1.5 bg-[#0d213e] border border-slate-600 rounded-xl px-2.5 py-1.5">
                    <input
                      type="number"
                      min={0}
                      max={300}
                      disabled={modeTolerance === 'STRICT' || modeTolerance === 'FLEXIBLE'}
                      value={retardMinutes}
                      onChange={(e) => {
                        setRetardMinutes(e.target.value);
                        setModeTolerance('PERSONNALISE');
                      }}
                      onFocus={(e) => e.target.select()}
                      placeholder="Minutes"
                      className="w-full bg-transparent text-white font-bold focus:outline-none disabled:opacity-40"
                    />
                    <span className="text-[10px] font-extrabold uppercase text-amber-300 shrink-0">
                      MIN RETARD
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-extrabold uppercase text-slate-300">
                COMMENTAIRE (MINUSCULES)
              </label>
              <textarea
                rows={4}
                placeholder="détails libres, consignes, plan d'accès..."
                value={description}
                onChange={(e) => setDescription(e.target.value.toLowerCase())}
                className="w-full min-h-[96px] bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white placeholder-slate-400 lowercase font-medium resize-y focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="bg-[#08162b] border border-dashed border-slate-600 rounded-2xl p-3 flex items-start justify-between gap-2.5">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="text-[10px] font-black uppercase text-amber-300">VISUEL / LOGO</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => inputGalerieRef.current?.click()}
                    className="bg-[#1b3c6b] hover:bg-[#244e8a] text-white font-extrabold uppercase px-2 py-2 rounded-xl text-[10px] transition active:scale-95"
                  >
                    {apercuVisuel ? 'CHANGER' : 'JOINDRE'}
                  </button>
                  <button
                    type="button"
                    onClick={() => inputCameraRef.current?.click()}
                    className="bg-[#152947] hover:bg-[#1e3961] text-slate-100 border border-slate-500/50 font-extrabold uppercase px-2 py-2 rounded-xl text-[10px] transition active:scale-95"
                  >
                    CAMÉRA
                  </button>
                  {apercuVisuel && (
                    <button
                      type="button"
                      onClick={retirerVisuelFormulaire}
                      className="col-span-2 sm:col-span-1 bg-[#152947] hover:bg-rose-950 text-rose-200 border border-rose-400/40 font-extrabold uppercase px-2 py-2 rounded-xl text-[10px] transition active:scale-95"
                    >
                      RETIRER
                    </button>
                  )}
                </div>
                <input
                  ref={inputGalerieRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => setFichierVisuel(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <input
                  ref={inputCameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => setFichierVisuel(e.target.files?.[0] || null)}
                  className="hidden"
                />
                {fichierVisuel && (
                  <div className="text-[10px] text-slate-300 break-words uppercase">{fichierVisuel.name}</div>
                )}
              </div>
              {apercuVisuel && (
                <img
                  src={apercuVisuel}
                  alt="Aperçu"
                  className="w-16 h-16 rounded-xl object-cover border border-amber-400/60 shrink-0"
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireEvenement();
                  setModalEvenementOuvert(false);
                }}
                className="bg-[#09182e] hover:bg-[#102647] text-slate-300 border border-slate-700 font-extrabold uppercase py-2.5 rounded-xl transition"
              >
                ANNULER
              </button>
              <button
                type="submit"
                className={`font-black uppercase py-2.5 rounded-xl transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
              >
                {evenementEnEdition ? 'METTRE À JOUR' : 'VALIDER'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE : NOUVEAU / MODIFIER TYPE DE TICKET */}
      {modalTicketOuvert && evenementCible && (
        <div className="fixed inset-0 z-50 bg-[#050d1a]/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <form
            onSubmit={enregistrerTypeBillet}
            className="animate-modal-pop w-full max-w-md bg-[#0f2544] border border-slate-600 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300">
                {ticketEnEdition ? 'MODIFIER TYPE DE TICKET' : 'NOUVEAU TYPE DE TICKET'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireTicket();
                  setModalTicketOuvert(false);
                }}
                className="w-8 h-8 rounded-xl bg-[#09182e] text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-extrabold uppercase text-amber-200">
                CATÉGORIE (CLIC : RECHERCHER / CRÉER + QUOTA + TABLES)
              </label>
              <BoutonListeModale
                label="CATÉGORIE"
                valueLabel={
                  compteurCatActive?.quotaInitial > 0
                    ? `${tktCategorie} (${compteurCatActive.emis}/${compteurCatActive.quotaInitial})`
                    : tktCategorie
                }
                onClick={() => setModalCategorieOuverte(true)}
              />
            </div>

            <input
              required
              placeholder="NOM DU TICKET (EX : PASS VIP)"
              value={tktNom}
              onChange={(e) => setTktNom(e.target.value.toUpperCase())}
              onFocus={(e) => e.target.select()}
              className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white placeholder-slate-400 font-bold"
            />

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block text-[9px] font-black uppercase text-amber-300">
                  MONTANT DU TICKET
                </label>
                <div className="relative flex items-center bg-[#08162b] border border-slate-600 rounded-xl overflow-hidden focus-within:border-amber-400">
                  <input
                    type="number"
                    min={0}
                    placeholder="Montant (0 = gratuit)"
                    value={tktPrixXaf}
                    onChange={(e) => setTktPrixXaf(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    className="w-full bg-transparent px-3 py-2 pr-14 text-white placeholder-slate-500 font-bold focus:outline-none"
                  />
                  <span className="absolute right-2.5 text-[10px] font-black uppercase text-amber-300 bg-amber-400/10 border border-amber-400/30 px-1.5 py-0.5 rounded pointer-events-none">
                    FCFA
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[9px] font-black uppercase text-slate-300">
                  QUOTA CATÉGORIE
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder="QUOTA (VIDE = ∞)"
                  value={tktQuotaMax}
                  onChange={(e) => setTktQuotaMax(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white placeholder-slate-400 font-bold"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[9px] font-black uppercase text-amber-200">
                TABLES DE LA CATÉGORIE (OPTIONNEL)
              </label>
              <input
                placeholder="EX : TABLE 001, TABLE 002, TABLE 005"
                value={tktTablesTexte}
                onChange={(e) => setTktTablesTexte(e.target.value.toUpperCase())}
                onFocus={(e) => e.target.select()}
                className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
            </div>

            <input
              placeholder="AVANTAGES INCLUS..."
              value={tktDescription}
              onChange={(e) => setTktDescription(e.target.value)}
              className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white placeholder-slate-400"
            />

            <label className="flex items-center gap-2 text-[10px] font-bold text-slate-300">
              <input
                type="checkbox"
                checked={tktEnVente}
                onChange={(e) => setTktEnVente(e.target.checked)}
              />
              MISE EN VENTE IMMÉDIATE
            </label>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireTicket();
                  setModalTicketOuvert(false);
                }}
                className="bg-[#09182e] text-slate-300 border border-slate-700 font-extrabold uppercase py-2.5 rounded-xl"
              >
                ANNULER
              </button>
              <button
                type="submit"
                className={`font-black uppercase py-2.5 rounded-xl transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
              >
                {ticketEnEdition ? 'ENREGISTRER' : 'AJOUTER'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE : AJOUTER / MODIFIER UN INVITÉ */}
      {modalInviteOuvert && evenements.length > 0 && (
        <div className="fixed inset-0 z-50 bg-[#050d1a]/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <form
            onSubmit={enregistrerInvite}
            className="animate-modal-pop w-full max-w-md bg-[#0f2544] border border-slate-600 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300 break-words">
                {inviteEnEdition ? 'MODIFIER INVITÉ' : 'NOUVEL INVITÉ'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireInvite();
                  setModalInviteOuvert(false);
                }}
                className="w-8 h-8 rounded-xl bg-[#09182e] text-slate-300 hover:text-white font-bold shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-extrabold uppercase text-amber-200">
                ÉVÉNEMENT CIBLE *
              </label>
              <BoutonListeModale
                valueLabel={
                  evenements.find((ev) => ev.id === (evenementInviteId || evenementCible?.id))
                    ?.titre || 'CHOISIR'
                }
                onClick={() =>
                  ouvrirSelectModale({
                    titre: 'ÉVÉNEMENT CIBLE',
                    valeurActuelle: evenementInviteId || evenementCible?.id,
                    options: evenements.map((ev) => ({
                      value: ev.id,
                      label: ev.titre,
                      subtitle: formaterDateHeureBillet(ev.date_evenement),
                    })),
                    onSelect: setEvenementInviteId,
                  })
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="NOM *"
                value={nomInvite}
                onChange={(e) => setNomInvite(e.target.value.toUpperCase())}
                onFocus={(e) => e.target.select()}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
              <input
                placeholder="PRÉNOM"
                value={prenomInvite}
                onChange={(e) => setPrenomInvite(e.target.value.toUpperCase())}
                onFocus={(e) => e.target.select()}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
              />
              <input
                placeholder="WHATSAPP"
                value={telInvite}
                onChange={(e) => setTelInvite(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 font-bold"
              />
              <input
                type="email"
                placeholder="E-MAIL (OPTIONNEL)"
                value={emailInvite}
                onChange={(e) => setEmailInvite(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 font-bold"
              />

              {!estModeInvitationUniquement && typesBillets.length > 0 ? (
                <BoutonListeModale
                  valueLabel={ticketChoisiLabel}
                  onClick={() =>
                    ouvrirSelectModale({
                      titre: 'TYPE DE TICKET',
                      valeurActuelle: typeBilletId,
                      options: [
                        { value: '', label: 'TICKET : STANDARD', subtitle: 'Catégorie par défaut' },
                        ...typesBillets.map((t) => ({
                          value: t.id,
                          label: t.nom,
                          subtitle: formaterFcfa(t.prix_xaf),
                        })),
                      ],
                      onSelect: (val) => {
                        setTypeBilletId(val);
                        const trouvé = typesBillets.find((t) => t.id === val);
                        if (trouvé?.categorie) setCategorieBillet(trouvé.categorie);
                      },
                    })
                  }
                />
              ) : (
                <BoutonListeModale
                  label="CATÉGORIE"
                  valueLabel={categorieBillet}
                  onClick={() => setModalCategorieOuverte(true)}
                />
              )}

              <input
                type="number"
                min={0}
                max={20}
                placeholder="ACCOMPAGNANTS (+)"
                value={accompagnantsMax}
                onChange={(e) => setAccompagnantsMax(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 font-bold"
              />

              <div className="col-span-2 flex gap-1.5">
                <input
                  list="tables-4ts"
                  placeholder="TABLE / VIP"
                  value={infoInvite}
                  onChange={(e) => setInfoInvite(e.target.value.toUpperCase())}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 bg-[#08162b] border border-slate-600 rounded-xl px-2.5 py-2 text-white placeholder-slate-400 uppercase font-bold"
                />
                {tablesDisponibles.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      ouvrirSelectModale({
                        titre: 'CHOISIR UNE TABLE',
                        valeurActuelle: infoInvite,
                        options: tablesDisponibles.map((tbl) => ({ value: tbl, label: tbl })),
                        onSelect: setInfoInvite,
                      })
                    }
                    className="bg-[#1b3c6b] hover:bg-[#244e8a] text-amber-200 font-black uppercase px-3 rounded-xl text-[10px] shrink-0"
                  >
                    TABLES
                  </button>
                )}
              </div>
              <datalist id="tables-4ts">
                {tablesDisponibles.map((tbl) => (
                  <option key={tbl} value={tbl} />
                ))}
              </datalist>
            </div>

            {inviteEnEdition && (
              <BoutonListeModale
                label="STATUT"
                valueLabel={statutInviteLabel}
                onClick={() =>
                  ouvrirSelectModale({
                    titre: 'STATUT DE L’INVITATION',
                    valeurActuelle: statutInvite,
                    options: STATUTS_INVITE,
                    onSelect: setStatutInvite,
                  })
                }
              />
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  reinitialiserFormulaireInvite();
                  setModalInviteOuvert(false);
                }}
                className="bg-[#09182e] text-slate-300 border border-slate-700 font-extrabold uppercase py-2.5 rounded-xl"
              >
                ANNULER
              </button>
              <button
                type="submit"
                className={`font-black uppercase py-2.5 rounded-xl transition active:scale-95 ${BTN_EVENT_DEGRADE}`}
              >
                {inviteEnEdition ? 'ENREGISTRER' : 'GÉNÉRER QR'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE : IMPORT RAPIDE D'INVITÉS */}
      {modalImportOuvert && evenements.length > 0 && (
        <div className="fixed inset-0 z-50 bg-[#050d1a]/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <form
            onSubmit={importerInvitesEnLot}
            className="animate-modal-pop w-full max-w-lg bg-[#0f2544] border border-slate-600 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <h3 className="text-xs sm:text-sm font-black uppercase text-amber-300">
                IMPORT RAPIDE D&apos;INVITÉS
              </h3>
              <button
                type="button"
                onClick={() => setModalImportOuvert(false)}
                className="w-8 h-8 rounded-xl bg-[#09182e] text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>

            <p className="text-[10px] text-slate-300 leading-relaxed">
              Collez une ligne par invité (séparateur <strong>;</strong>, <strong>,</strong> ou tabulation Excel) :
              <br />
              <span className="text-amber-200 font-mono">
                NOM;PRÉNOM;TÉLÉPHONE;EMAIL;CATÉGORIE;TABLE
              </span>
            </p>

            <textarea
              rows={6}
              placeholder={
                'KENMOE;STEPHANE;655597099;stephane@exemple.com;VIP;TABLE 1\nDUPONT;MARIE;699000000;;STANDARD;TABLE 4'
              }
              value={texteImport}
              onChange={(e) => setTexteImport(e.target.value)}
              className="w-full bg-[#08162b] border border-slate-600 rounded-xl px-3 py-2 text-white placeholder-slate-500 font-mono text-[10px] focus:outline-none focus:border-amber-400"
            />

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalImportOuvert(false)}
                className="bg-[#09182e] text-slate-300 border border-slate-700 font-extrabold uppercase py-2.5 rounded-xl"
              >
                ANNULER
              </button>
              <button
                type="submit"
                disabled={importEnCours}
                className={`font-black uppercase py-2.5 rounded-xl transition active:scale-95 disabled:opacity-50 ${BTN_EVENT_DEGRADE}`}
              >
                {importEnCours ? 'IMPORT...' : 'IMPORTER & GÉNÉRER QR'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}