'use client';

import { useState, useEffect, Suspense, useRef, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { supabaseAncien } from '@/lib/supabaseAncien';
import { usePermissions } from '@/lib/usePermissions';
import { localSync } from '@/lib/localSync';
import { verifierLicenceExpiree } from '@/lib/licenceLectureSeule';
import {
  CLE_CONFIG_ALERTE_LICENCE,
  CONFIG_ALERTE_DEFAUT,
  chargerConfigAlerteLicence,
  evaluerEtatLicence,
} from '@/lib/licenceAlertes';
import SimulateurCadre from './components/SimulateurCadre';
import PanneauSuperAdmin from '../components/PanneauSuperAdmin';
import BoutonMiseAJour from '../components/BoutonMiseAJour';
import DashboardDirigeant from './components/DashboardDirigeant';

import GestionCaisses from './components/GestionCaisses';
import GestionTarifsCaisses from './components/GestionTarifsCaisses';
import GestionEmplacements from './components/GestionEmplacements';
import GestionVentesHistoriques from './components/GestionVentesHistoriques';
import GestionArticles from './components/GestionArticles';
import GestionDepots from './components/GestionDepots';
import GestionClients from './components/GestionClients';
import GestionCategoriesClients from './components/GestionCategoriesClients';
import GestionChallengesCommerciaux from './components/GestionChallengesCommerciaux';
import GestionFournisseurs from './components/GestionFournisseurs';
import GestionFamilles from './components/GestionFamilles';
import GestionMouvements from './components/GestionMouvements';
import GestionProduction from './components/GestionProduction';
import GestionJournalCaisse from './components/GestionJournalCaisse';
import GestionPlanComptable from './components/GestionPlanComptable';
import GestionRoles from './components/GestionRoles';
import GestionUtilisateurs from './components/GestionUtilisateurs';
import EspaceSouscription from './components/EspaceSouscription';
import GestionCommandesLivraison from './components/GestionCommandesLivraison';
import GrilleTarifaireLivraison from './components/GrilleTarifaireLivraison';
import MonProfil from './components/MonProfil';
import ModuleLivraison from './livraison/page';
import GestionTaxesRistournes from './components/GestionTaxesRistournes';
import MenuExplorer from './components/MenuExplorer';
import BilletterieModule from './components/BilletterieModule';
import GestionCommandesClientsQR from './components/GestionCommandesClientsQR';
import GestionTables from './components/GestionTables';

import GestionTontineParticipants from './components/GestionTontineParticipants';
import GestionTontineCycles from './components/GestionTontineCycles';
import GestionTontineCotisations from './components/GestionTontineCotisations';
import GestionTontineEmprunts from './components/GestionTontineEmprunts';
import GestionElections from './components/GestionElections';

// ✅ INTÉGRATION DES COMPOSANTS DU MODULE ELECTORAT & CARTOGRAPHIE
import GestionScrutinsElectoraux from './components/GestionScrutinsElectoraux';
import SaisieTerrainScanPv from './components/SaisieTerrainScanPv';
import WarRoomQgCompilation from './components/WarRoomQgCompilation';
import GestionBureauxVote from './components/GestionBureauxVote';
import GestionListesPartis from './components/GestionListesPartis';
import GestionCartographieCameroun from './components/GestionCartographieCameroun';

import WidgetNotificationsUtilisateur from './components/WidgetNotificationsUtilisateur';

const EMAIL_SUPER_ADMIN = 'stephs7352@gmail.com';
const TIMEOUT_DASHBOARD_MS = 4000;
const CLE_BATCŒUR_SESSION = '4ts_session_alive_ts';
const CLE_COFFRE_OFFLINE = '4ts_auth_offline_vault_v1';
const CLE_NOEL_ACTIF = '4ts_noel_actif';
const CLE_NOEL_DERNIER_JOUR = '4ts_noel_artifice_dernier_jour';
const CLE_NOUVELLE_CONNEXION = '4ts_nouvelle_connexion';

const MODULES_SUPER_ADMIN_UNIQUEMENT = new Set(['super_admin_panel']);

const CARTES_3D_COMPTABILITE = [
  {
    clePermission: 'ventes_historiques',
    moduleId: 'journal',
    nomAffichage: 'Saisie des Opérations',
    icone: '📝',
    badge: 'Journal',
    titre: 'Saisie des Opérations',
    description: 'Entrées, dépenses multi-lignes et pièces auto.',
    darkStyle:
      'from-cyan-950/90 via-[#0d1c38] to-[#081022] border-cyan-500/45 shadow-[0_6px_0_rgba(8,145,178,0.45)] hover:border-cyan-300',
    lightStyle:
      'from-white via-cyan-50/50 to-sky-100/70 border-cyan-700/25 shadow-[0_6px_0_rgba(14,116,144,0.2)] hover:border-cyan-600',
    badgeDark: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/35',
    badgeLight: 'bg-cyan-700/10 text-cyan-800 border-cyan-700/25',
    iconBoxDark: 'bg-cyan-950/80 border-cyan-400/30 shadow-inner',
    iconBoxLight: 'bg-white border-cyan-200 shadow-sm',
  },
  {
    clePermission: 'ventes_historiques',
    moduleId: 'plan_comptable',
    nomAffichage: 'Plan Comptable',
    icone: '📚',
    badge: 'OHADA',
    titre: 'Plan Comptable',
    description: 'Gestion et consultation du plan comptable.',
    darkStyle:
      'from-indigo-950/90 via-[#151d42] to-[#090f24] border-indigo-400/45 shadow-[0_6px_0_rgba(79,70,229,0.45)] hover:border-indigo-300',
    lightStyle:
      'from-white via-indigo-50/50 to-violet-100/70 border-indigo-700/25 shadow-[0_6px_0_rgba(67,56,202,0.2)] hover:border-indigo-600',
    badgeDark: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/35',
    badgeLight: 'bg-indigo-700/10 text-indigo-800 border-indigo-700/25',
    iconBoxDark: 'bg-indigo-950/80 border-indigo-400/30 shadow-inner',
    iconBoxLight: 'bg-white border-indigo-200 shadow-sm',
  },
  {
    clePermission: 'caisses',
    moduleId: 'caisses',
    nomAffichage: 'Gestion Caisses',
    icone: '🏧',
    badge: 'Trésorerie',
    titre: 'Création Caisse',
    description: "Gestion et création des caisses de l'entreprise.",
    darkStyle:
      'from-emerald-950/90 via-[#0d2b2b] to-[#07161d] border-emerald-400/45 shadow-[0_6px_0_rgba(5,150,105,0.45)] hover:border-emerald-300',
    lightStyle:
      'from-white via-emerald-50/50 to-teal-100/70 border-emerald-700/25 shadow-[0_6px_0_rgba(4,120,87,0.2)] hover:border-emerald-600',
    badgeDark: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
    badgeLight: 'bg-emerald-700/10 text-emerald-800 border-emerald-700/25',
    iconBoxDark: 'bg-emerald-950/80 border-emerald-400/30 shadow-inner',
    iconBoxLight: 'bg-white border-emerald-200 shadow-sm',
  },
];

const GUIDE_PARTENAIRE_LIVRAISON = [
  {
    id: 'appli',
    titre: '1. Présentation de l’application',
    resume: '4TS Suite Manager (Module Livraison) permet de suivre vos stocks déposés, vos commandes et vos rapports depuis mobile, tablette ou ordinateur.',
    etapes: [
      'Ouvrez le lien HTTPS reçu par WhatsApp dans votre navigateur.',
      'Installez l’application sur votre écran d’accueil (PWA) pour un accès rapide et une meilleure stabilité.',
      'Les actions autorisées dépendent de votre matrice de permissions (saisie, consultation ou supervision).',
    ],
  },
  {
    id: 'connexion',
    titre: '2. Comment se connecter',
    resume: 'Utilisez l’identifiant sans indicatif (ex. 6XXXXXXXX ou email) et le mot de passe 4TS@... fournis par votre gestionnaire.',
    etapes: [
      'Vérifiez que l’identifiant et l’entreprise/module correspondent bien à votre accès.',
      'Saisissez le mot de passe fourni puis validez la connexion.',
      'Vous pouvez modifier votre mot de passe depuis votre espace une fois connecté.',
    ],
  },
  {
    id: 'commande',
    titre: '3. Créer une commande de livraison',
    resume: 'Saisissez une commande liée à votre dépôt partenaire ou à votre stock disponible selon vos droits.',
    etapes: [
      'Ouvrez l’onglet Livraisons / Commandes puis cliquez sur « + Nouvelle commande ».',
      'Sélectionnez le destinataire, l’adresse/zone et les articles avec leurs quantités.',
      'Contrôlez le récapitulatif et validez pour générer la commande et la mise à jour du suivi.',
    ],
  },
  {
    id: 'articles',
    titre: '4. Consulter la liste des articles',
    resume: 'Retrouvez l’ensemble des références rattachées à votre compte et à votre dépôt.',
    etapes: [
      'Accédez à la section Articles / Catalogue du module Livraison.',
      'Utilisez la barre de recherche (nom, code ou référence) pour filtrer rapidement.',
      'Cliquez sur une ligne pour consulter le détail, le conditionnement ou la disponibilité.',
    ],
  },
  {
    id: 'statistiques',
    titre: '5. Lancer les statistiques sur un article',
    resume: 'Analysez la rotation, les sorties et l’évolution d’un article précis avant de réapprovisionner.',
    etapes: [
      'Ouvrez la fiche de l’article ou sélectionnez-le dans la liste.',
      'Cliquez sur « Statistiques » (ou l’icône graphique) pour charger l’historique.',
      'Ajustez la période (jour, semaine, mois) pour comparer commandes, livraisons et ruptures.',
    ],
  },
  {
    id: 'rapport-stock',
    titre: '6. Afficher un rapport de stock',
    resume: 'Contrôlez les quantités disponibles, réservées et les écarts éventuels sur votre dépôt attitré.',
    etapes: [
      'Ouvrez Rapports > Rapport de stock.',
      'Filtrez par dépôt partenaire, statut de stockage ou date de clôture.',
      'Vérifiez le stock réel avant de lancer une nouvelle campagne de commandes.',
    ],
  },
  {
    id: 'rapport-livraison',
    titre: '7. Consulter les rapports de livraison',
    resume: 'Suivez l’état d’avancement des courses : en cours, livrées, reportées ou annulées.',
    etapes: [
      'Ouvrez Rapports > Rapports de livraison.',
      'Filtrez par plage de dates, statut ou référence de bon.',
      'Consultez ou exportez le récapitulatif pour votre rapprochement quotidien.',
    ],
  },
  {
    id: 'explorer',
    titre: '8. Utiliser le menu gratuit Explorer',
    resume: 'Le bouton Explorer sur l’écran de connexion permet de découvrir l’interface en lecture/démo sans compte partenaire.',
    etapes: [
      'Depuis la page de connexion, cliquez sur « Explorer ».',
      'Parcourez les écrans de démonstration autorisés (les zones sensibles comme Comptabilité ou Mon Profil restent masquées).',
      'Revenez ensuite sur la connexion pour saisir vos identifiants réels.',
    ],
  },
];

const BOUQUETS_FEUX_ARTIFICE = [
  { top: '28%', left: '22%', baseDelay: 0, colors: ['#f97316', '#facc15', '#ef4444', '#ffffff'] },
  { top: '24%', left: '78%', baseDelay: 600, colors: ['#22c55e', '#38bdf8', '#facc15', '#ffffff'] },
  { top: '52%', left: '50%', baseDelay: 1200, colors: ['#facc15', '#ef4444', '#a855f7', '#38bdf8', '#ffffff'] },
  { top: '36%', left: '34%', baseDelay: 2100, colors: ['#fb7185', '#facc15', '#22c55e', '#ffffff'] },
  { top: '34%', left: '68%', baseDelay: 2800, colors: ['#38bdf8', '#f97316', '#facc15', '#ef4444'] },
];

const ANGLES_ETINCELLES = Array.from({ length: 14 }, (_, i) => (i * 360) / 14);

function lireSessionPartenaireLocale(entrepriseIdCible) {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('partenaire_livraison_session');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.id_fournisseur) return null;
    if (
      entrepriseIdCible &&
      parsed.id_entreprise &&
      String(parsed.id_entreprise) !== String(entrepriseIdCible)
    ) {
      return null;
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

function obtenirCleJourLocal(date = new Date()) {
  const annee = date.getFullYear();
  const mois = String(date.getMonth() + 1).padStart(2, '0');
  const jour = String(date.getDate()).padStart(2, '0');
  return `${annee}-${mois}-${jour}`;
}

function lireConfigAlerteLocale() {
  if (typeof window === 'undefined') return CONFIG_ALERTE_DEFAUT;
  try {
    const brut = localStorage.getItem(CLE_CONFIG_ALERTE_LICENCE);
    if (!brut) return CONFIG_ALERTE_DEFAUT;
    const parsed = typeof brut === 'string' ? JSON.parse(brut) : brut;
    return {
      ...CONFIG_ALERTE_DEFAUT,
      ...(parsed || {}),
      paliersJours: {
        ...CONFIG_ALERTE_DEFAUT.paliersJours,
        ...(parsed?.paliersJours || {}),
      },
    };
  } catch (e) {
    return CONFIG_ALERTE_DEFAUT;
  }
}

function effacerCleNavigation(entrepriseIdCible) {
  if (typeof window === 'undefined' || !entrepriseIdCible) return;
  try {
    const cle = `4ts_nav_state_${entrepriseIdCible}`;
    sessionStorage.removeItem(cle);
    localStorage.removeItem(cle);
  } catch (e) {}
}

function lireNavigationPersistee(entrepriseIdCible, estExplorerInvite) {
  if (typeof window === 'undefined' || estExplorerInvite || !entrepriseIdCible) {
    return null;
  }
  try {
    const cle = `4ts_nav_state_${entrepriseIdCible}`;
    const nouvelleConnexion =
      localStorage.getItem(CLE_NOUVELLE_CONNEXION) ||
      sessionStorage.getItem(CLE_NOUVELLE_CONNEXION);
    if (nouvelleConnexion) {
      effacerCleNavigation(entrepriseIdCible);
      return null;
    }

    const brut = sessionStorage.getItem(cle);
    if (!brut) return null;
    const parsed = JSON.parse(brut);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      moduleActif: typeof parsed.moduleActif === 'string' ? parsed.moduleActif : null,
      ongletNavigation:
        typeof parsed.ongletNavigation === 'string' ? parsed.ongletNavigation : 'accueil',
      vueDirigeantActive: Boolean(parsed.vueDirigeantActive),
      moduleCourant: typeof parsed.moduleCourant === 'string' ? parsed.moduleCourant : null,
      sousVues:
        parsed.sousVues && typeof parsed.sousVues === 'object' ? parsed.sousVues : {},
    };
  } catch (e) {
    return null;
  }
}

function sauvegarderNavigationPersistee(entrepriseIdCible, etat, estExplorerInvite) {
  if (typeof window === 'undefined' || estExplorerInvite || !entrepriseIdCible) return;
  try {
    const cle = `4ts_nav_state_${entrepriseIdCible}`;
    const payload = JSON.stringify({
      moduleActif: etat.moduleActif || null,
      ongletNavigation: etat.ongletNavigation || 'accueil',
      vueDirigeantActive: Boolean(etat.vueDirigeantActive),
      moduleCourant: etat.moduleCourant || null,
      sousVues: etat.sousVues && typeof etat.sousVues === 'object' ? etat.sousVues : {},
    });
    sessionStorage.setItem(cle, payload);
  } catch (e) {}
}

function ChapeauNoelSvg() {
  return (
    <svg
      viewBox="0 0 64 48"
      aria-hidden="true"
      className="pointer-events-none absolute -top-[7px] -left-[5px] w-[22px] h-[17px] -rotate-[28deg] drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)] z-10"
    >
      <path
        d="M8 39 C13 18, 28 8, 46 11 L52 36 Z"
        fill="#dc2626"
        stroke="#7f1d1d"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <rect
        x="5"
        y="34"
        width="50"
        height="8.5"
        rx="4.2"
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth="1.2"
      />
      <circle cx="49" cy="10.5" r="6" fill="#ffffff" stroke="#0f172a" strokeWidth="1.2" />
    </svg>
  );
}

function FeuxArtificeNoel({ actif, onFermer }) {
  useEffect(() => {
    if (!actif) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onFermer?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [actif, onFermer]);

  if (!actif) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Message de Joyeuses Fêtes — appuyer pour fermer"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onFermer?.();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-slate-950/45 backdrop-blur-[2px] cursor-pointer select-none"
    >
      {BOUQUETS_FEUX_ARTIFICE.map((bouquet, bIdx) => (
        <div
          key={bIdx}
          style={{ top: bouquet.top, left: bouquet.left }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
        >
          <span
            style={{
              backgroundColor: bouquet.colors[0],
              animationDelay: `${bouquet.baseDelay}ms`,
            }}
            className="ts-noel-flash absolute -translate-x-1/2 -translate-y-1/2 h-10 w-10 rounded-full opacity-0"
          />
          {ANGLES_ETINCELLES.map((deg, idx) => {
            const rad = (deg * Math.PI) / 180;
            const rayon = idx % 2 === 0 ? 155 : 105;
            const tx = `${Math.round(Math.cos(rad) * rayon)}px`;
            const ty = `${Math.round(Math.sin(rad) * rayon)}px`;
            const color = bouquet.colors[idx % bouquet.colors.length];
            const sizeClass = idx % 2 === 0 ? 'h-3 w-3' : 'h-2 w-2';
            return (
              <span
                key={idx}
                style={{
                  '--tx': tx,
                  '--ty': ty,
                  backgroundColor: color,
                  animationDelay: `${bouquet.baseDelay + (idx % 3) * 45}ms`,
                }}
                className={`ts-noel-particule absolute rounded-full opacity-0 ${sizeClass}`}
              />
            );
          })}
        </div>
      ))}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onFermer?.();
        }}
        className="ts-noel-message relative z-10 mx-4 max-w-md rounded-2xl border-2 border-amber-300/80 bg-gradient-to-br from-[#0f172a]/95 via-[#7f1d1d]/90 to-[#14532d]/90 px-6 py-5 text-center shadow-[0_0_45px_rgba(250,204,21,0.45)] cursor-pointer focus:outline-none"
      >
        <div className="text-3xl mb-1 tracking-widest">🎄 ✨ 🎆</div>
        <h2 className="text-base sm:text-xl font-black uppercase tracking-wide text-amber-300 drop-shadow">
          Joyeuses Fêtes de Noël
        </h2>
        <p className="mt-1 text-sm sm:text-base font-extrabold text-white drop-shadow">
          &amp; Très Bonne Année 2027 !
        </p>
        <p className="mt-2 text-[11px] sm:text-xs font-medium text-amber-100/90">
          Merci pour votre confiance. Santé, succès et prospérité.
        </p>
        <span className="mt-3 inline-block rounded-full bg-black/35 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200/95">
          Toucher l&apos;écran pour fermer
        </span>
      </button>
    </div>
  );
}

function maintenirContinuitéSessionLocale() {
  if (typeof window === 'undefined') return;
  try {
    const maintenant = String(Date.now());
    localStorage.setItem(CLE_BATCŒUR_SESSION, maintenant);
    sessionStorage.setItem('4ts_session_active', '1');
    sessionStorage.setItem('4ts_session_last_activity', maintenant);
    sessionStorage.removeItem('4ts_app_closed');
  } catch (e) {}
}

function detecterModeExplorerPublic(searchParams) {
  if (searchParams?.get('vue') === 'explorer' || searchParams?.get('mode') === 'public') {
    return true;
  }
  if (typeof window === 'undefined') return false;
  try {
    if (
      localStorage.getItem('4ts_mode_explorer_public') === '1' ||
      localStorage.getItem('4ts_acces_gratuit_explorer') === '1' ||
      sessionStorage.getItem('4ts_mode_explorer_public') === '1'
    ) {
      return true;
    }
    const rawObj = localStorage.getItem('utilisateur_connecte');
    if (rawObj) {
      const parsedUser = JSON.parse(rawObj);
      if (
        parsedUser?.mode_explorer_public === true ||
        String(parsedUser?.role || '').toUpperCase() === 'EXPLORATEUR_GRATUIT' ||
        String(parsedUser?.nom_role || '').toUpperCase() === 'EXPLORATEUR_GRATUIT'
      ) {
        return true;
      }
    }
  } catch (e) {}
  return false;
}

function lireSessionLocaleInitiale() {
  if (typeof window === 'undefined') {
    return {
      userLocal: '',
      emailLocal: '',
      roleLocal: '',
      entLocal: '',
      modLocal: 'BOUTIQUE',
      explorerPublic: false,
    };
  }

  let userLocal = localStorage.getItem('utilisateurConnecte') || '';
  let emailLocal = localStorage.getItem('emailConnecte') || '';
  let roleLocal = localStorage.getItem('roleUtilisateur') || '';
  let entLocal =
    localStorage.getItem('entrepriseId') || localStorage.getItem('entreprise_id') || '';
  const modLocal = (
    localStorage.getItem('module_actif') ||
    localStorage.getItem('moduleActif') ||
    'BOUTIQUE'
  ).toUpperCase();
  let explorerPublic =
    localStorage.getItem('4ts_mode_explorer_public') === '1' ||
    localStorage.getItem('4ts_acces_gratuit_explorer') === '1' ||
    sessionStorage.getItem('4ts_mode_explorer_public') === '1';

  try {
    const rawObj = localStorage.getItem('utilisateur_connecte');
    if (rawObj) {
      const parsedUser = JSON.parse(rawObj);
      if (
        parsedUser?.mode_explorer_public === true ||
        String(parsedUser?.role || '').toUpperCase() === 'EXPLORATEUR_GRATUIT' ||
        String(parsedUser?.nom_role || '').toUpperCase() === 'EXPLORATEUR_GRATUIT'
      ) {
        explorerPublic = true;
      }
      if (!userLocal && (parsedUser?.nom_complet || parsedUser?.nom || parsedUser?.telephone)) {
        userLocal = String(parsedUser.nom_complet || parsedUser.nom || parsedUser.telephone).trim();
      }
      if (!emailLocal && (parsedUser?.email || parsedUser?.telephone || parsedUser?.identifiant)) {
        emailLocal = String(parsedUser.email || parsedUser.telephone || parsedUser.identifiant).trim();
      }
      if (!roleLocal && (parsedUser?.nom_role || parsedUser?.role)) {
        roleLocal = String(parsedUser.nom_role || parsedUser.role).trim();
      }
      if (!entLocal && (parsedUser?.id_entreprise || parsedUser?.entrepriseId)) {
        entLocal = String(parsedUser.id_entreprise || parsedUser.entrepriseId).trim();
      }
    }
  } catch (e) {}

  return {
    userLocal: userLocal.toUpperCase(),
    emailLocal,
    roleLocal: roleLocal.toUpperCase(),
    entLocal,
    modLocal,
    explorerPublic,
  };
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const entrepriseIdParam = searchParams.get('entreprise');

  const [mounted, setMounted] = useState(false);
  const [authentifie, setAuthentifie] = useState(false);
  const [modeExplorerPublic, setModeExplorerPublic] = useState(false);
  const [sessionPartenaire, setSessionPartenaire] = useState(null);

  const [baseActive, setBaseActive] = useState('NOUVELLE');
  const clientActif = baseActive === 'ANCIENNE' ? supabaseAncien : supabase;

  const [isOnline, setIsOnline] = useState(true);
  const [nbEnAttenteSync, setNbEnAttenteSync] = useState(0);

  const [entrepriseId, setEntrepriseId] = useState(entrepriseIdParam || null);

  const [infosEntreprise, setInfosEntreprise] = useState({
    nom_entreprise: '4TS SUITE MANAGER',
    email: '',
    telephone: '',
    espaces_souscrits: [],
    module_actif: 'BOUTIQUE',
    logo: '',
    mot_de_passe: '',
    date_expiration: null,
    duree_abonnement_mois: 1,
    statut_licence: 'ACTIF',
  });

  const [configAlerteLicence, setConfigAlerteLicence] = useState(() => lireConfigAlerteLocale());

  const [moduleActif, setModuleActif] = useState(null);
  const [ongletNavigation, setOngletNavigation] = useState('accueil');
  const [sousVuesModules, setSousVuesModules] = useState({});
  const [nombreCommandesEnAttente, setNombreCommandesEnAttente] = useState(0);

  const [guideOuvert, setGuideOuvert] = useState(false);
  const [chapitreGuideActif, setChapitreGuideActif] = useState(GUIDE_PARTENAIRE_LIVRAISON[0].id);

  const [moduleCourant, setModuleCourant] = useState('BOUTIQUE');
  const [utilisateurConnecte, setUtilisateurConnecte] = useState('');
  const [emailConnecte, setEmailConnecte] = useState('');
  const [roleUtilisateurConnecte, setRoleUtilisateurConnecte] = useState('');
  const [logoEntreprise, setLogoEntreprise] = useState('');

  const [isDarkMode, setIsDarkMode] = useState(true);
  const [themeNoelActif, setThemeNoelActif] = useState(true);
  const [afficherArtifice, setAfficherArtifice] = useState(false);
  const artificeLanceRef = useRef(false);
  const timerArtificeRef = useRef(null);

  const [audioActiveGlobal, setAudioActiveGlobal] = useState(true);
  const fileDAbsolueAudio = useRef([]);
  const enTrainDeJouerAudio = useRef(false);
  const idsCommandesConnuesGlobal = useRef(new Set());

  const [vueDirigeantActive, setVueDirigeantActive] = useState(false);
  const initDirigeantRef = useRef(false);

  const estMoisDeDecembre = new Date().getMonth() === 11;
  const afficherNoel = estMoisDeDecembre && themeNoelActif;

  const fermerArtificeInstant = () => {
    if (timerArtificeRef.current) {
      clearTimeout(timerArtificeRef.current);
      timerArtificeRef.current = null;
    }
    setAfficherArtifice(false);
  };

  const mettreAJourCompteurSync = () => {
    if (typeof localSync?.compterFileAttente === 'function') {
      setNbEnAttenteSync(localSync.compterFileAttente());
    }
  };

  const changerSousVueModule = useCallback((cleModule, valeurSousVue) => {
    if (!cleModule) return;
    maintenirContinuitéSessionLocale();
    setSousVuesModules((prev) => ({
      ...prev,
      [cleModule]: valeurSousVue,
    }));
  }, []);

  const allerAccueilModule = () => {
    maintenirContinuitéSessionLocale();
    setVueDirigeantActive(false);
    setModuleActif(null);
    setOngletNavigation('accueil');
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('4ts_onglet_dashboard', 'accueil');
      } catch (e) {}
    }
  };

  useEffect(() => {
    setMounted(true);

    if (typeof window === 'undefined') return;

    maintenirContinuitéSessionLocale();
    setConfigAlerteLicence(lireConfigAlerteLocale());

    const enLigneActuel = typeof navigator !== 'undefined' ? navigator.onLine : true;
    setIsOnline(enLigneActuel);
    mettreAJourCompteurSync();

    const prefNoel = localStorage.getItem(CLE_NOEL_ACTIF);
    const noelAutorise = prefNoel !== '0' && prefNoel !== 'false';
    setThemeNoelActif(noelAutorise);

    const session = lireSessionLocaleInitiale();
    const estExplorerInvite = detecterModeExplorerPublic(searchParams) || session.explorerPublic;
    setModeExplorerPublic(estExplorerInvite);

    const basePref = localStorage.getItem('4ts_base_preferee') || 'NOUVELLE';
    setBaseActive(basePref);

    const themeLocal = localStorage.getItem('4ts_theme_mode');
    if (themeLocal !== null) {
      setIsDarkMode(themeLocal === 'dark');
    } else {
      localStorage.setItem('4ts_theme_mode', 'dark');
      setIsDarkMode(true);
    }

    const preferenceAudio = localStorage.getItem('4ts_audio_active');
    if (preferenceAudio !== null) {
      setAudioActiveGlobal(preferenceAudio === 'true');
    }

    if (estExplorerInvite) {
      setSessionPartenaire(null);
      localStorage.setItem('4ts_mode_explorer_public', '1');
      localStorage.setItem('4ts_acces_gratuit_explorer', '1');
      localStorage.setItem('4ts_onglet_dashboard', 'explorer');
      setOngletNavigation('explorer');
      setVueDirigeantActive(false);
      setModuleActif(null);
      setModuleCourant('EXPLORER');
      setUtilisateurConnecte('VISITEUR EXPLORATEUR');
      setRoleUtilisateurConnecte('EXPLORATEUR_GRATUIT');
      setEntrepriseId(entrepriseIdParam || session.entLocal || '4TS-290136');
      setAuthentifie(true);
      return;
    }

    const idEntEffectif = entrepriseIdParam || session.entLocal || null;
    const partSess = lireSessionPartenaireLocale(idEntEffectif);
    setSessionPartenaire(partSess);

    const identifiantPresent = Boolean(
      session.userLocal || session.emailLocal || partSess?.id_fournisseur
    );

    if (!identifiantPresent && !idEntEffectif) {
      setAuthentifie(false);
      router.replace('/connexion');
      return;
    }

    const entrepriseFinale = idEntEffectif || partSess?.id_entreprise || session.entLocal || '';
    if (entrepriseFinale) {
      setEntrepriseId(entrepriseFinale);
      localStorage.setItem('entrepriseId', entrepriseFinale);
    }

    const marqueurNouvelleConnexion =
      localStorage.getItem(CLE_NOUVELLE_CONNEXION) ||
      sessionStorage.getItem(CLE_NOUVELLE_CONNEXION);

    if (marqueurNouvelleConnexion) {
      localStorage.removeItem(CLE_NOUVELLE_CONNEXION);
      sessionStorage.removeItem(CLE_NOUVELLE_CONNEXION);
      initDirigeantRef.current = false;
      effacerCleNavigation(session.entLocal);
      effacerCleNavigation(entrepriseIdParam);
      effacerCleNavigation(entrepriseFinale);
    }

    if (partSess?.id_fournisseur) {
      const nomPart = String(partSess.nom_fournisseur || partSess.nom || 'PARTENAIRE').toUpperCase();
      setUtilisateurConnecte(nomPart);
      setRoleUtilisateurConnecte('PARTENAIRE_LIVRAISON');
      setModuleCourant('LIVRAISON');
    } else {
      setUtilisateurConnecte(session.userLocal || session.emailLocal.toUpperCase() || 'UTILISATEUR');
      if (session.roleLocal) {
        setRoleUtilisateurConnecte(session.roleLocal);
      }
      if (session.modLocal) {
        setModuleCourant(session.modLocal);
      }
    }
    setEmailConnecte(session.emailLocal || '');

    const changementEntrepriseUrl = Boolean(
      entrepriseIdParam && session.entLocal && entrepriseIdParam !== session.entLocal
    );

    if (changementEntrepriseUrl) {
      initDirigeantRef.current = false;
      setModuleActif(null);
      setOngletNavigation('accueil');
      setVueDirigeantActive(false);
      setSousVuesModules({});
    } else {
      const navSauvegardee = lireNavigationPersistee(entrepriseFinale, false);
      if (navSauvegardee) {
        const modRestaure =
          navSauvegardee.moduleActif &&
          !MODULES_SUPER_ADMIN_UNIQUEMENT.has(navSauvegardee.moduleActif)
            ? navSauvegardee.moduleActif
            : null;
        setModuleActif(modRestaure);
        setOngletNavigation(
          partSess?.id_fournisseur && navSauvegardee.ongletNavigation === 'rapports'
            ? 'accueil'
            : navSauvegardee.ongletNavigation || 'accueil'
        );
        setVueDirigeantActive(partSess?.id_fournisseur ? false : Boolean(navSauvegardee.vueDirigeantActive));
        setSousVuesModules(navSauvegardee.sousVues || {});
        if (!partSess?.id_fournisseur && navSauvegardee.moduleCourant) {
          setModuleCourant(navSauvegardee.moduleCourant.toUpperCase());
        }
        initDirigeantRef.current = true;
      } else {
        setModuleActif(null);
        setOngletNavigation('accueil');
        setVueDirigeantActive(false);
        setSousVuesModules({});
      }
    }

    setAuthentifie(true);

    if (entrepriseFinale) {
      const objetCache = localSync.recupererObjetLocal(`dashboard_ent_${entrepriseFinale}`, {
        ignorerExpiration: true,
      });
      if (objetCache && typeof objetCache === 'object') {
        setInfosEntreprise((prev) => ({ ...prev, ...objetCache }));
        setLogoEntreprise(objetCache.logo || '');
      } else {
        const cacheVal = localStorage.getItem(`4ts_dashboard_cache_${entrepriseFinale}`);
        if (cacheVal) {
          try {
            const parsedEnt = JSON.parse(cacheVal);
            setInfosEntreprise((prev) => ({ ...prev, ...parsedEnt }));
            setLogoEntreprise(parsedEnt.logo || '');
          } catch (e) {}
        }
      }

      const cachedCmds = localSync.recupererDonneesLocales(`qr_attente_${entrepriseFinale}`, {
        ignorerExpiration: true,
      });
      if (Array.isArray(cachedCmds)) {
        setNombreCommandesEnAttente(cachedCmds.length);
      }
    }
  }, [entrepriseIdParam, router, searchParams]);

  // ✅ Chargement de la configuration du compteur d'alerte de licence (sync localStorage + Supabase)
  useEffect(() => {
    if (!mounted || modeExplorerPublic) return;

    let actif = true;
    const rafraichirConfig = async () => {
      const locale = lireConfigAlerteLocale();
      if (actif) setConfigAlerteLicence(locale);
      if (!isOnline) return;
      try {
        const distante = await chargerConfigAlerteLicence();
        if (actif && distante) {
          setConfigAlerteLicence(distante);
          if (typeof window !== 'undefined') {
            localStorage.setItem(CLE_CONFIG_ALERTE_LICENCE, JSON.stringify(distante));
          }
        }
      } catch (e) {}
    };

    rafraichirConfig();

    const onStorage = (e) => {
      if (e.key === CLE_CONFIG_ALERTE_LICENCE) {
        setConfigAlerteLicence(lireConfigAlerteLocale());
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      actif = false;
      window.removeEventListener('storage', onStorage);
    };
  }, [mounted, modeExplorerPublic, isOnline]);

  // ✅ 1 seule fois par jour, dès la première ouverture dans la journée
  useEffect(() => {
    if (!mounted || !authentifie || !estMoisDeDecembre || !themeNoelActif || artificeLanceRef.current) {
      return;
    }
    artificeLanceRef.current = true;

    const jourCourant = obtenirCleJourLocal();
    let dernierJour = '';
    try {
      dernierJour = localStorage.getItem(CLE_NOEL_DERNIER_JOUR) || '';
      if (dernierJour === jourCourant) {
        return;
      }
      localStorage.setItem(CLE_NOEL_DERNIER_JOUR, jourCourant);
    } catch (e) {}

    setAfficherArtifice(true);
    if (timerArtificeRef.current) clearTimeout(timerArtificeRef.current);
    timerArtificeRef.current = setTimeout(() => setAfficherArtifice(false), 5000);
    return () => {
      if (timerArtificeRef.current) clearTimeout(timerArtificeRef.current);
    };
  }, [mounted, authentifie, estMoisDeDecembre, themeNoelActif]);

  const rafraichirCompteurEnAttente = useCallback(
    async (idEnt) => {
      if (modeExplorerPublic || !idEnt || !isOnline) return;
      try {
        const { data, error } = await localSync.avecTimeout(
          clientActif
            .from('commandes_clients_qr')
            .select('id, statut')
            .eq('id_entreprise', idEnt)
            .eq('statut', 'EN_ATTENTE'),
          TIMEOUT_DASHBOARD_MS
        );

        if (!error && data) {
          setNombreCommandesEnAttente(data.length);
          localSync.sauvegarderDonneesLocales(`qr_attente_${idEnt}`, data);
        }
      } catch (e) {}
    },
    [modeExplorerPublic, isOnline, clientActif]
  );

  useEffect(() => {
    if (!mounted) return;

    const handleOnline = async () => {
      setIsOnline(true);
      maintenirContinuitéSessionLocale();
      if (modeExplorerPublic) return;
      try {
        await localSync.synchroniserVersCloud(clientActif);
      } catch (e) {}
      mettreAJourCompteurSync();
      if (entrepriseId) {
        rafraichirCompteurEnAttente(entrepriseId);
      }
      window.dispatchEvent(new CustomEvent('4ts:sync-done', { detail: { entrepriseId } }));
    };

    const handleOffline = () => {
      setIsOnline(false);
      mettreAJourCompteurSync();
    };

    const handleSyncDone = () => {
      mettreAJourCompteurSync();
      if (entrepriseId && navigator.onLine && !modeExplorerPublic) {
        rafraichirCompteurEnAttente(entrepriseId);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('4ts:sync-done', handleSyncDone);

    const intervalSyncBadge = setInterval(() => {
      maintenirContinuitéSessionLocale();
      mettreAJourCompteurSync();
    }, 5000);

    if (!modeExplorerPublic && navigator.onLine) {
      localSync
        .synchroniserVersCloud(clientActif)
        .then(() => {
          mettreAJourCompteurSync();
          window.dispatchEvent(new CustomEvent('4ts:sync-done', { detail: { entrepriseId } }));
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('4ts:sync-done', handleSyncDone);
      clearInterval(intervalSyncBadge);
    };
  }, [mounted, clientActif, modeExplorerPublic, entrepriseId, rafraichirCompteurEnAttente]);

  const formaterNumeroElegant = (numeroBrut) => {
    if (!numeroBrut) return 'CMD-000';
    const parts = numeroBrut.split('-');
    if (parts.length > 1) {
      const suffixe = parts[parts.length - 1];
      const prefixeRef = parts[parts.length - 2] || '';
      if (suffixe.length <= 4 && !isNaN(suffixe)) {
        return `CMD-${suffixe}`;
      }
      return `${prefixeRef}-${suffixe}`.toUpperCase();
    }
    return numeroBrut;
  };

  const traiterFileDAbsolueGlobal = async () => {
    if (enTrainDeJouerAudio.current || fileDAbsolueAudio.current.length === 0 || !audioActiveGlobal) {
      return;
    }
    enTrainDeJouerAudio.current = true;
    const tacheCourante = fileDAbsolueAudio.current.shift();

    try {
      if (tacheCourante.type === 'ALERTE_ET_VOIX') {
        await executerSonFortGlobal();
        await executerVoixGlobal(tacheCourante.texte);
      }
    } catch (e) {
      console.log('Erreur lecture audio globale :', e);
    } finally {
      enTrainDeJouerAudio.current = false;
      if (fileDAbsolueAudio.current.length > 0) {
        traiterFileDAbsolueGlobal();
      }
    }
  };

  const ajouterAlerteCompleteGlobal = (texte) => {
    if (!audioActiveGlobal) return;
    fileDAbsolueAudio.current.push({ type: 'ALERTE_ET_VOIX', texte });
    traiterFileDAbsolueGlobal();
  };

  const executerSonFortGlobal = () => {
    return new Promise(async (resolve) => {
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        const audioCtx = new AudioContext();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        const dureeBipMs = 250;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(880, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.8, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dureeBipMs / 1000);

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(audioCtx.currentTime);
        osc.stop(audioCtx.currentTime + dureeBipMs / 1000);

        setTimeout(resolve, dureeBipMs);
      } catch (e) {
        resolve();
      }
    });
  };

  const executerVoixGlobal = (texte) => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.resume();
          const utterance = new SpeechSynthesisUtterance(texte);
          utterance.lang = 'fr-FR';
          utterance.rate = 1.0;
          utterance.pitch = 1.0;
          utterance.volume = 1.0;
          utterance.onend = () => resolve();
          utterance.onerror = () => resolve();
          window.speechSynthesis.speak(utterance);
        } catch (e) {
          resolve();
        }
      } else {
        resolve();
      }
    });
  };

  const declencherVibrationGlobal = () => {
    if (!audioActiveGlobal) return;
    if (typeof window !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate([400, 100, 400]);
      } catch (e) {}
    }
  };

  const notifierNouvelleCommandeGlobal = (cmd) => {
    const nomClientPropre = (cmd.nom_client || 'Client').replace(/[^a-zA-ZÀ-ÿ0-9 ]/g, ' ');
    const numeroElegant = formaterNumeroElegant(cmd.numero_commande);
    const messageVocal = `Attention ! Nouvelle commande, ${numeroElegant}. Pour le client, ${nomClientPropre}. Table, ${cmd.numero_table || 'non spécifiée'}.`;

    if (audioActiveGlobal) {
      declencherVibrationGlobal();
      ajouterAlerteCompleteGlobal(messageVocal);
    }
    if (entrepriseId) {
      rafraichirCompteurEnAttente(entrepriseId);
    }
  };

  useEffect(() => {
    if (!mounted || !authentifie || modeExplorerPublic || !entrepriseId || !isOnline) return;

    async function initialiserCommandesConnues() {
      try {
        const { data } = await localSync.avecTimeout(
          clientActif
            .from('commandes_clients_qr')
            .select('id, statut')
            .eq('id_entreprise', entrepriseId)
            .order('created_at', { ascending: false })
            .limit(50),
          TIMEOUT_DASHBOARD_MS
        );
        if (data) {
          data.forEach((c) => idsCommandesConnuesGlobal.current.add(c.id));
          const enAttenteInit = data.filter((c) => c.statut === 'EN_ATTENTE').length;
          setNombreCommandesEnAttente(enAttenteInit);
          localSync.sauvegarderDonneesLocales(`qr_attente_${entrepriseId}`, data);
        }
      } catch (e) {}
    }
    initialiserCommandesConnues();

    const nomCanalGlobal = `commandes-global-realtime-${entrepriseId}`;
    supabase.getChannels().forEach((c) => {
      if (c.topic.includes(nomCanalGlobal)) {
        supabase.removeChannel(c);
      }
    });

    const canalGlobal = supabase
      .channel(nomCanalGlobal)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'commandes_clients_qr',
          filter: `id_entreprise=eq.${entrepriseId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const nouvelleCmd = payload.new;
            if (nouvelleCmd && !idsCommandesConnuesGlobal.current.has(nouvelleCmd.id)) {
              idsCommandesConnuesGlobal.current.add(nouvelleCmd.id);
              notifierNouvelleCommandeGlobal(nouvelleCmd);
            }
          }
          rafraichirCompteurEnAttente(entrepriseId);
        }
      )
      .subscribe();

    const intervalSecoursGlobal = setInterval(async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const { data } = await localSync.avecTimeout(
          clientActif
            .from('commandes_clients_qr')
            .select('*')
            .eq('id_entreprise', entrepriseId)
            .order('created_at', { ascending: false })
            .limit(10),
          TIMEOUT_DASHBOARD_MS
        );

        if (data) {
          data.forEach((cmd) => {
            if (!idsCommandesConnuesGlobal.current.has(cmd.id)) {
              const diffMs = new Date() - new Date(cmd.created_at);
              if (diffMs < 120000) {
                idsCommandesConnuesGlobal.current.add(cmd.id);
                notifierNouvelleCommandeGlobal(cmd);
              } else {
                idsCommandesConnuesGlobal.current.add(cmd.id);
              }
            }
          });
          rafraichirCompteurEnAttente(entrepriseId);
        }
      } catch (e) {}
    }, 15000);

    return () => {
      supabase.removeChannel(canalGlobal);
      clearInterval(intervalSecoursGlobal);
    };
  }, [
    mounted,
    authentifie,
    modeExplorerPublic,
    entrepriseId,
    audioActiveGlobal,
    baseActive,
    isOnline,
    rafraichirCompteurEnAttente,
  ]);

  useEffect(() => {
    if (!mounted || modeExplorerPublic) return;

    const synchroniserModuleStockage = () => {
      if (typeof window !== 'undefined') {
        const partSess = lireSessionPartenaireLocale(entrepriseId);
        setSessionPartenaire(partSess);
        if (partSess?.id_fournisseur) {
          setModuleCourant('LIVRAISON');
          return;
        }
        const modStock = (
          localStorage.getItem('module_actif') ||
          localStorage.getItem('moduleActif') ||
          ''
        ).toUpperCase();
        if (modStock && modStock !== moduleCourant) {
          setModuleCourant(modStock);
        }
      }
    };

    window.addEventListener('storage', synchroniserModuleStockage);
    const intervalId = setInterval(synchroniserModuleStockage, 3000);

    return () => {
      window.removeEventListener('storage', synchroniserModuleStockage);
      clearInterval(intervalId);
    };
  }, [mounted, modeExplorerPublic, moduleCourant, entrepriseId]);

  const basculerTheme = () => {
    const nouveauMode = !isDarkMode;
    setIsDarkMode(nouveauMode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('4ts_theme_mode', nouveauMode ? 'dark' : 'light');
    }
  };

  const basculerNoel = () => {
    const prochainEtat = !themeNoelActif;
    setThemeNoelActif(prochainEtat);
    if (typeof window !== 'undefined') {
      localStorage.setItem(CLE_NOEL_ACTIF, prochainEtat ? '1' : '0');
    }
    if (timerArtificeRef.current) clearTimeout(timerArtificeRef.current);
    if (prochainEtat && estMoisDeDecembre) {
      try {
        localStorage.setItem(CLE_NOEL_DERNIER_JOUR, obtenirCleJourLocal());
      } catch (e) {}
      setAfficherArtifice(true);
      timerArtificeRef.current = setTimeout(() => setAfficherArtifice(false), 5000);
    } else {
      setAfficherArtifice(false);
    }
  };

  useEffect(() => {
    if (!mounted || !authentifie || modeExplorerPublic || !entrepriseId) return;

    const cleCacheDashboard = `4ts_dashboard_cache_${entrepriseId}`;
    const cleSyncEntreprise = `dashboard_ent_${entrepriseId}`;
    const cleSyncUsers = `dashboard_users_${entrepriseId}`;

    const synchroniserCoffreAuthLocal = (entData) => {
      if (typeof window === 'undefined' || !entData?.id_entreprise) return;
      try {
        const rawUser = localStorage.getItem('utilisateur_connecte');
        const parsedUser = rawUser ? JSON.parse(rawUser) : null;
        const rawPerms = localStorage.getItem('permissions_utilisateur');
        const parsedPerms = rawPerms ? JSON.parse(rawPerms) : { _plein_acces: true };

        const existantRaw = localStorage.getItem(CLE_COFFRE_OFFLINE);
        const existantParsed = existantRaw ? JSON.parse(existantRaw) : [];
        const liste = Array.isArray(existantParsed) ? existantParsed : [];

        const entIdStr = String(entData.id_entreprise).trim();
        const emailStr = String(parsedUser?.email || emailConnecte || '')
          .trim()
          .toLowerCase();
        const telStr = String(parsedUser?.telephone || '').trim();

        const indexExistant = liste.findIndex(
          (item) =>
            String(item?.entrepriseId || '') === entIdStr &&
            ((emailStr && String(item?.email || '').toLowerCase() === emailStr) ||
              (telStr && String(item?.telephone || '').trim() === telStr) ||
              (!emailStr && !telStr))
        );
        const precedente = indexExistant !== -1 ? liste[indexExistant] : null;

        const entreeMaj = {
          ...precedente,
          identifiantSaisi:
            precedente?.identifiantSaisi || emailStr || telStr || entIdStr.toLowerCase(),
          email: emailStr || precedente?.email || '',
          telephone: telStr || precedente?.telephone || '',
          nomComplet: String(
            utilisateurConnecte || entData.nom_entreprise || entIdStr
          ).toUpperCase(),
          entrepriseId: entIdStr,
          nomEntreprise: entData.nom_entreprise || entIdStr,
          mdpStocke: precedente?.mdpStocke || '',
          pinUtilise: precedente?.pinUtilise || '',
          matrixPermissions: parsedPerms || precedente?.matrixPermissions || { _plein_acces: true },
          moduleActifEntreprise: String(
            moduleCourant || entData.module_actif || 'BOUTIQUE'
          ).toUpperCase(),
          sessionUtilisateurObj: parsedUser || precedente?.sessionUtilisateurObj || null,
          misAJourLe: Date.now(),
        };

        const filtree = liste.filter((_, idx) => idx !== indexExistant);
        filtree.unshift(entreeMaj);

        if (typeof localSync?.sauvegarderCoffreAuth === 'function') {
          void localSync.sauvegarderCoffreAuth(filtree);
        } else {
          localStorage.setItem(CLE_COFFRE_OFFLINE, JSON.stringify(filtree.slice(0, 30)));
        }
      } catch (e) {}
    };

    const appliquerUtilisateursLocaux = (listeUsers) => {
      if (!Array.isArray(listeUsers) || listeUsers.length === 0) return;

      const emailCourantNorm = (emailConnecte || '').toLowerCase().trim();
      const emailProprioNorm = (infosEntreprise?.email || '').toLowerCase().trim();

      const exactUser =
        listeUsers.find(
          (u) =>
            (u.email && u.email.toLowerCase().trim() === emailCourantNorm) ||
            (u.telephone && String(u.telephone).trim() === (emailConnecte || '').trim()) ||
            (u.nom_complet &&
              u.nom_complet.toUpperCase().trim() === (utilisateurConnecte || '').trim())
        ) || listeUsers[0];

      if (exactUser) {
        if (exactUser.nom_complet) {
          const nomDb = exactUser.nom_complet.toUpperCase();
          setUtilisateurConnecte(nomDb);
          if (typeof window !== 'undefined') {
            localStorage.setItem('utilisateurConnecte', nomDb);
          }
        }
        if (exactUser.nom_role) {
          setRoleUtilisateurConnecte(exactUser.nom_role.trim().toUpperCase());
        }
      }

      const estAdmin =
        emailCourantNorm === EMAIL_SUPER_ADMIN ||
        (exactUser?.nom_role || '').trim().toUpperCase() === 'ADMINISTRATEUR' ||
        (emailCourantNorm !== '' &&
          emailProprioNorm !== '' &&
          emailCourantNorm === emailProprioNorm);

      let modulesAutorisesFinal = [];
      if (estAdmin) {
        const rawSouscrits = Array.isArray(infosEntreprise?.espaces_souscrits)
          ? infosEntreprise.espaces_souscrits
          : [];
        modulesAutorisesFinal = rawSouscrits
          .map((m) => String(m || '').trim().toUpperCase())
          .filter(Boolean);
      } else if (exactUser) {
        const bruts = [];
        if (Array.isArray(exactUser.modules_cibles)) {
          exactUser.modules_cibles.forEach((m) =>
            bruts.push(String(m || '').trim().toUpperCase())
          );
        }
        if (exactUser.module) {
          bruts.push(String(exactUser.module).trim().toUpperCase());
        }
        modulesAutorisesFinal = [...new Set(bruts)].filter(Boolean);
      }

      const modActuelStorage =
        typeof window !== 'undefined'
          ? (localStorage.getItem('module_actif') || localStorage.getItem('moduleActif') || '')
              .trim()
              .toUpperCase()
          : '';

      if (modulesAutorisesFinal.length > 0 && !modulesAutorisesFinal.includes(modActuelStorage)) {
        const moduleSecours = modulesAutorisesFinal[0];
        setModuleCourant(moduleSecours);
        if (typeof window !== 'undefined') {
          localStorage.setItem('moduleActif', moduleSecours);
          localStorage.setItem('module_actif', moduleSecours);
          localStorage.setItem('4ts_onglet_dashboard', 'accueil');
        }
        setModuleActif(null);
        setOngletNavigation('accueil');
        setVueDirigeantActive(false);
      } else if (modActuelStorage && modulesAutorisesFinal.includes(modActuelStorage)) {
        setModuleCourant(modActuelStorage);
      }
    };

    const cacheUsersInitial = localSync.recupererDonneesLocales(cleSyncUsers, {
      ignorerExpiration: true,
    });
    if (cacheUsersInitial.length > 0 && !sessionPartenaire?.id_fournisseur) {
      appliquerUtilisateursLocaux(cacheUsersInitial);
    }

    if (!isOnline) return;

    async function fetchEntrepriseData() {
      try {
        const { data: entData } = await localSync.avecTimeout(
          clientActif
            .from('entreprises')
            .select('*')
            .eq('id_entreprise', entrepriseId)
            .maybeSingle(),
          TIMEOUT_DASHBOARD_MS
        );

        if (entData) {
          setInfosEntreprise((prev) => ({ ...prev, ...entData }));
          setEntrepriseId(entData.id_entreprise);
          setLogoEntreprise(entData.logo || '');

          localSync.sauvegarderObjetLocal(cleSyncEntreprise, entData);
          if (typeof window !== 'undefined') {
            localStorage.setItem('entrepriseId', entData.id_entreprise);
            localStorage.setItem(cleCacheDashboard, JSON.stringify(entData));
            localStorage.setItem(`cache_entreprise_${entData.id_entreprise}`, JSON.stringify(entData));
          }
          synchroniserCoffreAuthLocal(entData);
        }

        if (!sessionPartenaire?.id_fournisseur && (utilisateurConnecte || emailConnecte)) {
          const { data: userData } = await localSync.avecTimeout(
            clientActif
              .from('utilisateurs')
              .select('*')
              .eq('id_entreprise', entrepriseId),
            TIMEOUT_DASHBOARD_MS
          );

          if (Array.isArray(userData) && userData.length > 0) {
            localSync.sauvegarderDonneesLocales(cleSyncUsers, userData);
            appliquerUtilisateursLocaux(userData);
          }
        }
      } catch (err) {
        console.warn('Sync entreprise différée / hors ligne :', err?.message || err);
      }
    }

    fetchEntrepriseData();
  }, [mounted, authentifie, modeExplorerPublic, entrepriseId, baseActive, isOnline, sessionPartenaire?.id_fournisseur]);

  const estPartenaireConnecte = Boolean(
    !modeExplorerPublic &&
      moduleCourant === 'LIVRAISON' &&
      sessionPartenaire?.id_fournisseur
  );

  const estModeBoutique = moduleCourant === 'BOUTIQUE';
  const estModeLivraison = moduleCourant === 'LIVRAISON';
  const estModeTontine = moduleCourant === 'TONTINE';
  const estModeElectorat = moduleCourant === 'ELECTORAT';
  const emailActuel = (emailConnecte || '').toLowerCase().trim();
  const emailProprietaireEntreprise = (infosEntreprise.email || '').toLowerCase().trim();

  const estSuperAdmin = !modeExplorerPublic && !estPartenaireConnecte && emailActuel === EMAIL_SUPER_ADMIN;
  const estProprietaireEntreprise =
    !modeExplorerPublic &&
    !estPartenaireConnecte &&
    emailActuel !== '' &&
    emailProprietaireEntreprise !== '' &&
    emailActuel === emailProprietaireEntreprise;

  const estAdministrateurGlobal =
    !modeExplorerPublic &&
    !estPartenaireConnecte &&
    (estSuperAdmin || roleUtilisateurConnecte === 'ADMINISTRATEUR' || estProprietaireEntreprise);

  // ✅ Sauvegarde automatique de la fenêtre ouverte & sous-vues pour survivre au rechargement (F5)
  useEffect(() => {
    if (!mounted || !authentifie || modeExplorerPublic || !entrepriseId) return;
    if (moduleActif && MODULES_SUPER_ADMIN_UNIQUEMENT.has(moduleActif) && !estSuperAdmin) {
      return;
    }
    sauvegarderNavigationPersistee(
      entrepriseId,
      {
        moduleActif,
        ongletNavigation,
        vueDirigeantActive,
        moduleCourant,
        sousVues: sousVuesModules,
      },
      modeExplorerPublic
    );
  }, [
    mounted,
    authentifie,
    modeExplorerPublic,
    entrepriseId,
    moduleActif,
    ongletNavigation,
    vueDirigeantActive,
    moduleCourant,
    sousVuesModules,
    estSuperAdmin,
  ]);

  const etatLicence = !modeExplorerPublic
    ? evaluerEtatLicence(infosEntreprise, configAlerteLicence)
    : {
        dateExpiration: null,
        joursRestants: null,
        seuilJours: 7,
        enAlerte: false,
        estExpiree: false,
        libelleJour: '',
      };

  const licenceExpiree =
    !modeExplorerPublic &&
    (etatLicence.estExpiree || verifierLicenceExpiree(infosEntreprise, entrepriseId));

  const afficherAlerteLicence =
    !modeExplorerPublic && !licenceExpiree && Boolean(etatLicence.enAlerte);

  const entrepriseIdEffectifDirigeant =
    entrepriseId ||
    entrepriseIdParam ||
    (typeof window !== 'undefined'
      ? localStorage.getItem('entrepriseId') || localStorage.getItem('entreprise_id') || '4TS-530797'
      : '4TS-530797');

  const modulesSouscrits = (() => {
    if (estSuperAdmin) {
      return ['BOUTIQUE', 'LIVRAISON', 'TONTINE', 'ELECTORAT'];
    }
    const bruts = Array.isArray(infosEntreprise?.espaces_souscrits)
      ? infosEntreprise.espaces_souscrits
      : [];
    const normalises = bruts.map((m) => String(m || '').toUpperCase()).filter(Boolean);
    if (normalises.length > 0) return normalises;
    return ['BOUTIQUE', 'LIVRAISON'];
  })();

  // ✅ À chaque nouvelle connexion du Directeur, ouverture directe du Dashboard Directeur sur l'accueil
  useEffect(() => {
    if (!mounted || !authentifie || modeExplorerPublic || estPartenaireConnecte) return;
    if (!estAdministrateurGlobal) {
      setVueDirigeantActive(false);
      return;
    }
    if (initDirigeantRef.current) return;

    if (ongletNavigation === 'accueil' && !moduleActif) {
      initDirigeantRef.current = true;
      setVueDirigeantActive(true);
    }
  }, [
    mounted,
    authentifie,
    modeExplorerPublic,
    estPartenaireConnecte,
    estAdministrateurGlobal,
    ongletNavigation,
    moduleActif,
  ]);

  useEffect(() => {
    if (!mounted || !licenceExpiree) return;

    const bloquerSuppressionDom = (event) => {
      const cible = event.target instanceof Element ? event.target : null;
      if (!cible) return;

      const bouton = cible.closest('button, [role="button"]');
      if (!bouton) return;
      if (bouton.closest('[data-allow-renouvellement="true"]')) return;

      const texte = (bouton.textContent || '').trim().toLowerCase();
      const aria = (bouton.getAttribute('aria-label') || '').toLowerCase();
      const title = (bouton.getAttribute('title') || '').toLowerCase();
      const estSuppression =
        bouton.hasAttribute('data-action-delete') ||
        bouton.hasAttribute('data-action-supprimer') ||
        texte.includes('supprimer') ||
        texte.includes('🗑') ||
        aria.includes('supprimer') ||
        title.includes('supprimer');

      if (estSuppression) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        bouton.setAttribute('disabled', 'true');
        bouton.style.opacity = '0.4';
        bouton.style.filter = 'grayscale(100%)';
        bouton.style.pointerEvents = 'none';
        bouton.style.cursor = 'not-allowed';
      }
    };

    const marquerBoutonsSuppression = () => {
      document.querySelectorAll('button, [role="button"]').forEach((bouton) => {
        if (bouton.closest('[data-allow-renouvellement="true"]')) return;
        const texte = (bouton.textContent || '').trim().toLowerCase();
        if (texte.includes('supprimer') || texte.includes('🗑')) {
          bouton.setAttribute('data-action-delete', 'true');
        }
      });
    };

    marquerBoutonsSuppression();
    const observer = new MutationObserver(marquerBoutonsSuppression);
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('click', bloquerSuppressionDom, true);
    document.addEventListener('pointerdown', bloquerSuppressionDom, true);

    return () => {
      observer.disconnect();
      document.removeEventListener('click', bloquerSuppressionDom, true);
      document.removeEventListener('pointerdown', bloquerSuppressionDom, true);
    };
  }, [mounted, licenceExpiree]);

  useEffect(() => {
    if ((estModeElectorat || estPartenaireConnecte) && ongletNavigation === 'rapports') {
      setOngletNavigation('accueil');
    }
  }, [estModeElectorat, estPartenaireConnecte, ongletNavigation]);

  const entrepriseIdNotif =
    entrepriseId ||
    entrepriseIdParam ||
    (typeof window !== 'undefined'
      ? localStorage.getItem('entrepriseId') || localStorage.getItem('entreprise_id') || ''
      : '');

  const {
    verifierPermission,
    verifierCreation,
    verifierModification,
    verifierSuppression,
  } = usePermissions(entrepriseId, utilisateurConnecte, emailConnecte, moduleCourant);

  const autoriserLecture = (cle) =>
    estSuperAdmin ||
    (estPartenaireConnecte && cle === 'fournisseurs') ||
    verifierPermission(cle, estAdministrateurGlobal);

  const droitCreer = (cle) =>
    !licenceExpiree &&
    (estSuperAdmin || verifierCreation(cle, estAdministrateurGlobal));

  const droitModifier = (cle) =>
    !licenceExpiree &&
    (estSuperAdmin || verifierModification(cle, estAdministrateurGlobal));

  const droitSupprimer = (cle) =>
    !licenceExpiree &&
    (estSuperAdmin || verifierSuppression(cle, estAdministrateurGlobal));

  const tenterAccesModule = (moduleId, nomModuleAffichage) => {
    if (modeExplorerPublic) return;
    maintenirContinuitéSessionLocale();
    if (
      estSuperAdmin ||
      !isOnline ||
      (estPartenaireConnecte && moduleId === 'fournisseurs') ||
      verifierPermission(moduleId, estAdministrateurGlobal)
    ) {
      setVueDirigeantActive(false);
      setModuleActif(moduleId);
    } else {
      alert(`⛔ Accès refusé : Vous n'avez pas les droits de lecture sur le module "${nomModuleAffichage}".`);
    }
  };

  const quitterVersConnexion = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(CLE_NOUVELLE_CONNEXION);
      localStorage.removeItem('4ts_mode_explorer_public');
      localStorage.removeItem('4ts_acces_gratuit_explorer');
      localStorage.removeItem('4ts_onglet_dashboard');
      localStorage.removeItem('vue_active');
      sessionStorage.removeItem(CLE_NOUVELLE_CONNEXION);
      sessionStorage.removeItem('4ts_mode_explorer_public');
      sessionStorage.removeItem('4ts_onglet_dashboard');
      effacerCleNavigation(entrepriseId);
    }
    router.replace('/connexion');
  };

  const rendreModuleActif = () => {
    if (moduleActif === 'billetterie') {
      return <BilletterieModule entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }

    if (modeExplorerPublic) {
      return null;
    }

    if (moduleActif === 'souscription') {
      return (
        <div data-allow-renouvellement="true">
          <EspaceSouscription entrepriseId={entrepriseId} isDarkMode={isDarkMode} />
        </div>
      );
    }

    if (moduleActif === 'commandes_clients_qr') {
      return <GestionCommandesClientsQR entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }

    if (moduleActif === 'gestion_tables') {
      return (
        <GestionTables
          entrepriseId={entrepriseId}
          isDarkMode={isDarkMode}
          autoriserCreation={droitCreer('gestion_tables')}
          autoriserModification={droitModifier('gestion_tables')}
          autoriserSuppression={droitSupprimer('gestion_tables')}
        />
      );
    }

    if (moduleActif === 'tontine_participants') {
      return <GestionTontineParticipants entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }
    if (moduleActif === 'tontine_cycles') {
      return <GestionTontineCycles entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }
    if (moduleActif === 'tontine_cotisations') {
      return <GestionTontineCotisations entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }
    if (moduleActif === 'tontine_emprunts') {
      return <GestionTontineEmprunts entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }
    if (moduleActif === 'tontine_elections') {
      return <GestionElections entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }

    if (moduleActif === 'electorat_scrutins') {
      return <GestionScrutinsElectoraux entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }
    if (moduleActif === 'electorat_terrain') {
      return <SaisieTerrainScanPv entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }
    if (moduleActif === 'electorat_qg') {
      return <WarRoomQgCompilation entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }
    if (moduleActif === 'electorat_bureaux') {
      return <GestionBureauxVote entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }
    if (moduleActif === 'electorat_partis') {
      return <GestionListesPartis entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }
    if (moduleActif === 'electorat_cartographie') {
      return <GestionCartographieCameroun entrepriseId={entrepriseId} userEmail={emailConnecte} />;
    }

    if (moduleActif === 'super_admin_panel' && estSuperAdmin) {
      return (
        <div className="space-y-4 w-full min-w-full">
          <PanneauSuperAdmin isDarkMode={isDarkMode} />
        </div>
      );
    }

    if (estModeLivraison && moduleActif === 'module_livraison_specifique') {
      return <ModuleLivraison entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
    }

    switch (moduleActif) {
      case 'taxes_ristournes':
        return <GestionTaxesRistournes entrepriseId={entrepriseId} isDarkMode={isDarkMode} />;
      case 'commandes_livraison':
        return (
          <GestionCommandesLivraison
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('commandes_livraison')}
            autoriserModification={droitModifier('commandes_livraison')}
            autoriserSuppression={droitSupprimer('commandes_livraison')}
          />
        );
      case 'grille_tarifaire':
        return (
          <GrilleTarifaireLivraison
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('grille_tarifaire')}
            autoriserModification={droitModifier('grille_tarifaire')}
            autoriserSuppression={droitSupprimer('grille_tarifaire')}
          />
        );
      case 'challenges_commerciaux':
        return (
          <GestionChallengesCommerciaux
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('challenges_commerciaux')}
            autoriserModification={droitModifier('challenges_commerciaux')}
            autoriserSuppression={droitSupprimer('challenges_commerciaux')}
          />
        );
      case 'caisses':
        return (
          <GestionCaisses
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('caisses')}
            autoriserModification={droitModifier('caisses')}
            autoriserSuppression={droitSupprimer('caisses')}
          />
        );
      case 'tarifs_caisses':
        return (
          <GestionTarifsCaisses
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            onRetourAccueil={allerAccueilModule}
          />
        );
      case 'emplacements':
        return (
          <GestionEmplacements
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('emplacements_stock')}
            autoriserModification={droitModifier('emplacements_stock')}
            autoriserSuppression={droitSupprimer('emplacements_stock')}
          />
        );
      case 'ventes':
        return (
          <GestionVentesHistoriques
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            isOnline={isOnline}
            clientActif={clientActif}
            autoriserCreation={droitCreer('caisse')}
            autoriserModification={droitModifier('caisse')}
            autoriserSuppression={droitSupprimer('caisse')}
          />
        );
      case 'articles':
        return (
          <GestionArticles
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('articles_stock')}
            autoriserModification={droitModifier('articles_stock')}
            autoriserSuppression={droitSupprimer('articles_stock')}
          />
        );
      case 'depots':
        return (
          <GestionDepots
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('depots_stock')}
            autoriserModification={droitModifier('depots_stock')}
            autoriserSuppression={droitSupprimer('depots_stock')}
          />
        );
      case 'clients':
        return (
          <GestionClients
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('clients')}
            autoriserModification={droitModifier('clients')}
            autoriserSuppression={droitSupprimer('clients')}
          />
        );
      case 'categories':
        return (
          <GestionCategoriesClients
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('categories_clients')}
            autoriserModification={droitModifier('categories_clients')}
            autoriserSuppression={droitSupprimer('categories_clients')}
          />
        );
      case 'fournisseurs':
        return (
          <GestionFournisseurs
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('fournisseurs')}
            autoriserModification={droitModifier('fournisseurs')}
            autoriserSuppression={droitSupprimer('fournisseurs')}
          />
        );
      case 'familles':
        return (
          <GestionFamilles
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('familles_articles')}
            autoriserModification={droitModifier('familles_articles')}
            autoriserSuppression={droitSupprimer('familles_articles')}
          />
        );
      case 'mouvements':
        return (
          <GestionMouvements
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            isOnline={isOnline}
            sousVueInitiale={sousVuesModules.mouvements || null}
            onChangerSousVue={(val) => changerSousVueModule('mouvements', val)}
            autoriserCreation={droitCreer('mouvements_stock')}
            autoriserModification={droitModifier('mouvements_stock')}
            autoriserSuppression={droitSupprimer('mouvements_stock')}
          />
        );
      case 'production':
        if (!estModeBoutique) return null;
        return (
          <GestionProduction
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('gestion_production')}
            autoriserModification={droitModifier('gestion_production')}
            autoriserSuppression={droitSupprimer('gestion_production')}
          />
        );
      case 'plan_comptable':
        return (
          <GestionPlanComptable
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('plan_comptable')}
            autoriserModification={droitModifier('plan_comptable')}
            autoriserSuppression={droitSupprimer('plan_comptable')}
          />
        );
      case 'journal':
        return (
          <GestionJournalCaisse
            entrepriseId={entrepriseId}
            vueInitiale="saisie_operations"
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('plan_comptable')}
            autoriserModification={droitModifier('plan_comptable')}
            autoriserSuppression={droitSupprimer('plan_comptable')}
          />
        );
      case 'grand_livre':
        return (
          <GestionJournalCaisse
            entrepriseId={entrepriseId}
            vueInitiale="grand_livre"
            isDarkMode={isDarkMode}
          />
        );
      case 'controle':
        return (
          <GestionJournalCaisse
            entrepriseId={entrepriseId}
            vueInitiale="controle_cloture"
            isDarkMode={isDarkMode}
          />
        );
      case 'roles':
        return (
          <GestionRoles
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('roles_utilisateurs')}
            autoriserModification={droitModifier('roles_utilisateurs')}
            autoriserSuppression={droitSupprimer('roles_utilisateurs')}
          />
        );
      case 'utilisateurs':
        return (
          <GestionUtilisateurs
            entrepriseId={entrepriseId}
            isDarkMode={isDarkMode}
            autoriserCreation={droitCreer('roles_utilisateurs')}
            autoriserModification={droitModifier('roles_utilisateurs')}
            autoriserSuppression={droitSupprimer('roles_utilisateurs')}
          />
        );
      default:
        return null;
    }
  };

  if (!mounted || !authentifie) {
    return (
      <div className="h-screen bg-slate-900 text-slate-100 flex items-center justify-center font-sans text-xs">
        Vérification des droits d&apos;accès sécurisés...
      </div>
    );
  }

  const bgPrincipal = isDarkMode ? 'bg-[#050b18] text-slate-100' : 'bg-slate-100 text-slate-900';
  const bgHeaderNav = isDarkMode
    ? 'bg-gradient-to-r from-[#0a1931] via-[#0d2347] to-[#0a1931] border-cyan-500/30 text-white shadow-cyan-950/40'
    : 'bg-white border-blue-600/30 text-slate-900 shadow-sm';
  const logoBoxClass = isDarkMode
    ? 'bg-cyan-950/60 border-cyan-500/40'
    : 'bg-slate-100 border-slate-300 shadow-2xs';
  const subTextClass = isDarkMode ? 'text-cyan-300' : 'text-blue-600 font-bold';

  // ✅ Cartes d'accueil en 3D (conserve taille, grille, padding et libellés d'origine)
  const cardClass = isDarkMode
    ? 'relative overflow-hidden bg-gradient-to-br from-[#101c3a] via-[#0b1329] to-[#060c1b] hover:from-[#162752] hover:via-[#0f1d3e] hover:to-[#081229] border border-cyan-400/30 hover:border-cyan-300/80 text-slate-100 shadow-[0_5px_0_rgba(2,6,23,0.95),0_10px_18px_rgba(6,182,212,0.12)] hover:-translate-y-0.5 active:translate-y-[3px] active:shadow-[0_2px_0_rgba(2,6,23,0.95)] before:content-[""] before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-[1px] before:bg-gradient-to-r before:from-transparent before:via-cyan-300/45 before:to-transparent'
    : 'relative overflow-hidden bg-gradient-to-br from-white via-slate-50 to-blue-50/70 hover:from-white hover:via-blue-50/60 hover:to-sky-100/70 border border-blue-600/30 hover:border-blue-500 text-slate-900 shadow-[0_5px_0_rgba(30,64,175,0.16),0_10px_16px_rgba(15,23,42,0.08)] hover:-translate-y-0.5 active:translate-y-[3px] active:shadow-[0_2px_0_rgba(30,64,175,0.16)] before:content-[""] before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-[1px] before:bg-gradient-to-r before:from-transparent before:via-white before:to-transparent';

  const ongletEffectif = modeExplorerPublic ? 'explorer' : ongletNavigation;
  const moduleEffectif = modeExplorerPublic && moduleActif !== 'billetterie' ? null : moduleActif;
  const afficherDashboardDirigeant =
    !modeExplorerPublic &&
    !estPartenaireConnecte &&
    estAdministrateurGlobal &&
    ongletEffectif === 'accueil' &&
    !moduleEffectif &&
    vueDirigeantActive;

  const chapitreGuideCourant =
    GUIDE_PARTENAIRE_LIVRAISON.find((c) => c.id === chapitreGuideActif) ||
    GUIDE_PARTENAIRE_LIVRAISON[0];

  const contenuApp = (
    <div
      data-licence-expiree={licenceExpiree ? 'true' : 'false'}
      className={`h-full w-full min-h-[100vh] md:min-h-full ${bgPrincipal} flex flex-col justify-between font-sans relative overflow-x-hidden text-xs`}
    >
      <FeuxArtificeNoel actif={afficherArtifice} onFermer={fermerArtificeInstant} />

      {afficherNoel && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 rounded-none border-[3px] border-transparent ts-cadre-noel-overlay"
        />
      )}

      <style jsx global>{`
        [data-licence-expiree='true'] [data-action-mutation='true']:not([data-allow-renouvellement='true']),
        [data-licence-expiree='true'] [data-action-delete='true']:not([data-allow-renouvellement='true']),
        [data-licence-expiree='true'] [data-action-supprimer='true']:not([data-allow-renouvellement='true']),
        [data-licence-expiree='true'] form button[type='submit']:not([data-allow-renouvellement='true']),
        [data-licence-expiree='true'] button[data-delete='true']:not([data-allow-renouvellement='true']),
        [data-licence-expiree='true'] button[aria-label*='Supprimer' i]:not([data-allow-renouvellement='true']),
        [data-licence-expiree='true'] button[title*='Supprimer' i]:not([data-allow-renouvellement='true']) {
          opacity: 0.4 !important;
          filter: grayscale(100%) !important;
          pointer-events: none !important;
          cursor: not-allowed !important;
        }

        [data-licence-expiree='true'] [data-lecture-seule-champs='true'] input:not([type='search']),
        [data-licence-expiree='true'] [data-lecture-seule-champs='true'] select,
        [data-licence-expiree='true'] [data-lecture-seule-champs='true'] textarea {
          background-color: rgba(148, 163, 184, 0.16) !important;
          color: #64748b !important;
          pointer-events: none !important;
        }
      `}</style>

      {licenceExpiree && (
        <div className="bg-rose-950/95 text-rose-100 border-b border-rose-500/40 px-3 py-2 text-[10px] sm:text-xs font-bold flex flex-wrap items-center justify-between gap-2 shrink-0 z-30 w-full">
          <span>
            🔒 Licence expirée : consultation autorisée sur toutes les tables et fiches, mais la
            création, modification et suppression sont désactivées.
          </span>
          <button
            type="button"
            data-allow-renouvellement="true"
            onClick={() => {
              maintenirContinuitéSessionLocale();
              setVueDirigeantActive(false);
              setOngletNavigation('profil');
              setModuleActif(null);
            }}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-3 py-1 rounded-lg text-[10px] uppercase cursor-pointer shrink-0"
          >
            Renouveler la licence
          </button>
        </div>
      )}

      {afficherAlerteLicence && (
        <div className="bg-amber-950/95 text-amber-100 border-b border-amber-500/40 px-3 py-2 text-[10px] sm:text-xs font-bold flex flex-wrap items-center justify-between gap-2 shrink-0 z-30 w-full">
          <span>
            ⏱️ Rappel licence ({etatLicence.libelleJour}) : expiration prévue le{' '}
            {etatLicence.dateExpiration
              ? etatLicence.dateExpiration.toLocaleDateString('fr-FR')
              : 'N/A'}{' '}
            (seuil configuré : {etatLicence.seuilJours}j avant fin).
          </span>
          <button
            type="button"
            data-allow-renouvellement="true"
            onClick={() => {
              maintenirContinuitéSessionLocale();
              setVueDirigeantActive(false);
              setModuleActif('souscription');
            }}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-3 py-1 rounded-lg text-[10px] uppercase cursor-pointer shrink-0"
          >
            Renouveler
          </button>
        </div>
      )}

      {!isOnline && (
        <div className="bg-red-600 text-white px-3 py-1.5 text-[10px] sm:text-xs font-black flex items-center justify-between gap-2 shrink-0 shadow-lg z-30 w-full">
          <div className="flex items-center gap-1.5">
            <span className="text-sm">📡</span>
            <span>
              MODE HORS LIGNE : Connexion absente ou lente. Les informations saisies ne seront
              synchronisées qu&apos;après le retour de la connexion.
              {nbEnAttenteSync > 0 ? ` (${nbEnAttenteSync} en attente)` : ''}
            </span>
          </div>
          <span className="bg-black/30 px-2 py-0.5 rounded text-[9px] uppercase tracking-wider shrink-0">
            Hors ligne
          </span>
        </div>
      )}

      {/* 1. BARRE SUPÉRIEURE (HEADER) */}
      <div
        className={`top-0 z-20 ${bgHeaderNav} border-b px-3 py-2.5 shrink-0 flex items-center justify-between gap-2 w-full`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className={`relative w-8 h-8 flex items-center justify-center shrink-0 rounded-lg border p-1 ${logoBoxClass}`}
          >
            {afficherNoel && <ChapeauNoelSvg />}
            <img
              src={logoEntreprise || '/logo-4ts.png'}
              alt="4TS"
              className="w-full h-full object-contain rounded"
              onError={(e) => {
                e.target.style.display = 'none';
              }}
            />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xs sm:text-sm font-black tracking-tight uppercase leading-none whitespace-nowrap truncate">
              4TS : {infosEntreprise.nom_entreprise}
            </h1>
            <p
              className={`text-[9px] sm:text-[10px] font-mono mt-0.5 uppercase leading-none whitespace-nowrap truncate ${subTextClass}`}
            >
              {modeExplorerPublic ? 'EXPLORER GRATUIT' : moduleCourant} | 👤 {utilisateurConnecte}{' '}
              {estPartenaireConnecte ? ' [🤝 PARTENAIRE]' : ''}
              {estSuperAdmin ? ' [🛡️ SUPER-ADMIN]' : ''}
              {!modeExplorerPublic && baseActive === 'ANCIENNE' ? ' [📦 ARCHIVE]' : ''}
              {licenceExpiree
                ? ' [🔒 LECTURE SEULE]'
                : afficherAlerteLicence
                  ? ` [${etatLicence.libelleJour}]`
                  : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!modeExplorerPublic && <BoutonMiseAJour />}

          {!modeExplorerPublic && (
            <div className="flex items-center [&_button]:!h-7 [&_button]:!min-h-0 [&_button]:!px-2.5 [&_button]:!py-0 [&_button]:!rounded-md [&_button]:!text-[10px] [&_button]:!flex [&_button]:!items-center [&_button]:!justify-center">
              <WidgetNotificationsUtilisateur
                isDarkMode={isDarkMode}
                entrepriseId={entrepriseIdNotif}
                moduleCourant={moduleCourant}
                emailConnecte={emailConnecte}
                estAdministrateur={estAdministrateurGlobal}
              />
            </div>
          )}

          {estMoisDeDecembre && (
            <button
              type="button"
              onClick={basculerNoel}
              title={themeNoelActif ? 'Désactiver le thème Noël' : 'Activer le thème Noël'}
              className={`h-7 px-2 py-0 rounded-md text-xs font-black transition flex items-center justify-center border shadow-2xs cursor-pointer ${
                themeNoelActif
                  ? 'bg-red-600/25 text-red-200 border-red-400/60 hover:bg-red-600/40'
                  : 'bg-slate-700/60 text-slate-300 border-slate-500/40 hover:bg-slate-600'
              }`}
            >
              <span>🎄</span>
            </button>
          )}

          <button
            onClick={basculerTheme}
            title={isDarkMode ? 'Passer en mode Jour' : 'Passer en mode Nuit'}
            className={`h-7 px-2.5 py-0 rounded-md text-xs font-black transition flex items-center justify-center border shadow-2xs cursor-pointer ${
              isDarkMode
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 hover:bg-amber-500/30'
                : 'bg-slate-800 text-cyan-200 border-slate-700 hover:bg-slate-700'
            }`}
          >
            <span>{isDarkMode ? '☀️' : '🌙'}</span>
          </button>

          {modeExplorerPublic ? (
            moduleEffectif === 'billetterie' ? (
              <button
                onClick={() => {
                  setModuleActif(null);
                  setOngletNavigation('explorer');
                }}
                className={`${
                  isDarkMode
                    ? 'bg-sky-900/65 text-cyan-200 border-cyan-500/40 hover:bg-sky-800'
                    : 'bg-slate-200 text-slate-800 border-slate-300 hover:bg-slate-300'
                } h-7 font-bold px-2.5 py-0 rounded-md text-[10px] transition border shadow-2xs flex items-center gap-1 cursor-pointer whitespace-nowrap`}
              >
                ← Explorer
              </button>
            ) : (
              <button
                onClick={quitterVersConnexion}
                className={`${
                  isDarkMode
                    ? 'bg-orange-600/80 text-white border-orange-400/50 hover:bg-orange-500'
                    : 'bg-orange-600 text-white border-orange-500 hover:bg-orange-500'
                } h-7 font-bold px-2.5 py-0 rounded-md text-[10px] transition border shadow-2xs flex items-center gap-1 cursor-pointer whitespace-nowrap`}
              >
                Se connecter
              </button>
            )
          ) : (
            (moduleEffectif || ongletEffectif !== 'accueil') && (
              <button
                onClick={() => {
                  maintenirContinuitéSessionLocale();
                  if (
                    !estPartenaireConnecte &&
                    ['journal', 'grand_livre', 'controle', 'plan_comptable', 'caisses'].includes(
                      moduleEffectif
                    )
                  ) {
                    setModuleActif(null);
                    setOngletNavigation('rapports');
                  } else {
                    allerAccueilModule();
                  }
                }}
                className={`${
                  isDarkMode
                    ? 'bg-sky-900/65 text-cyan-200 border-cyan-500/40 hover:bg-sky-800'
                    : 'bg-slate-200 text-slate-800 border-slate-300 hover:bg-slate-300'
                } h-7 font-bold px-2.5 py-0 rounded-md text-[10px] transition border shadow-2xs flex items-center gap-1 cursor-pointer whitespace-nowrap`}
              >
                {!estPartenaireConnecte &&
                ['journal', 'grand_livre', 'controle', 'plan_comptable', 'caisses'].includes(
                  moduleEffectif
                )
                  ? '← Comptabilité'
                  : '← Accueil'}
              </button>
            )
          )}
        </div>
      </div>

      {/* 2. ZONE CENTRALE */}
      <div className="p-2.5 sm:p-4 space-y-4 flex-1 overflow-y-auto overflow-x-hidden w-full max-w-full flex flex-col items-stretch min-h-0">
        {modeExplorerPublic && moduleEffectif === 'billetterie' ? (
          <div
            className={`${
              isDarkMode
                ? 'bg-[#0b1329] border-cyan-900/60 text-slate-100'
                : 'bg-white border-blue-600/30 text-slate-900'
            } rounded-xl shadow-sm p-2.5 sm:p-4 border w-full max-w-full flex-1 flex flex-col min-h-0 overflow-x-hidden`}
          >
            {rendreModuleActif()}
          </div>
        ) : modeExplorerPublic || (ongletEffectif === 'explorer' && !moduleEffectif) ? (
          <div className="w-full flex-1">
            <MenuExplorer
              entrepriseId={entrepriseIdEffectifDirigeant}
              modeClientScan={modeExplorerPublic}
              isDarkMode={isDarkMode}
              onOuvrirBilletterie={() => setModuleActif('billetterie')}
            />
          </div>
        ) : afficherDashboardDirigeant ? (
          <div className="w-full flex-1">
            <DashboardDirigeant
              entrepriseId={entrepriseIdEffectifDirigeant}
              modulesSouscrits={modulesSouscrits}
              licenceExpiree={estSuperAdmin ? false : licenceExpiree}
              onOuvrirModules={allerAccueilModule}
            />
          </div>
        ) : ongletEffectif === 'rapports' && !moduleEffectif && !estModeElectorat && !estPartenaireConnecte ? (
          <div className="space-y-4 w-full [perspective:1000px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5 border-slate-700/40 px-0.5">
              <div>
                <h2
                  className={`text-xs sm:text-sm font-black uppercase tracking-wider flex items-center gap-2 ${
                    isDarkMode ? 'text-cyan-300' : 'text-[#0d2347]'
                  }`}
                >
                  <span>📊</span> COMPTABILITÉ &amp; TRÉSORERIE
                </h2>
                <p className={`text-[10px] sm:text-[11px] font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  Sélectionnez un module comptable pour ouvrir son espace de travail.
                </p>
              </div>
              <span
                className={`text-[9px] font-black uppercase px-2.5 py-1 rounded-full border ${
                  isDarkMode
                    ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                    : 'bg-[#0d2347]/10 text-[#0d2347] border-[#0d2347]/25'
                }`}
              >
                3 Modules 3D
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 w-full">
              {CARTES_3D_COMPTABILITE.filter((carte) => autoriserLecture(carte.clePermission)).map(
                (carte) => {
                  const surface3D = isDarkMode ? carte.darkStyle : carte.lightStyle;
                  const badgeStyle = isDarkMode ? carte.badgeDark : carte.badgeLight;
                  const iconBoxStyle = isDarkMode ? carte.iconBoxDark : carte.iconBoxLight;

                  return (
                    <div
                      key={carte.moduleId}
                      role="button"
                      tabIndex={0}
                      onClick={() => tenterAccesModule(carte.moduleId, carte.nomAffichage)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          tenterAccesModule(carte.moduleId, carte.nomAffichage);
                        }
                      }}
                      className={`group relative overflow-hidden rounded-2xl border bg-gradient-to-br p-4 sm:p-5 cursor-pointer transition-all duration-200 hover:-translate-y-1 active:translate-y-[5px] active:shadow-none flex flex-col justify-between gap-4 select-none ${surface3D}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`w-12 h-12 rounded-xl border flex items-center justify-center text-2xl shrink-0 transition-transform duration-200 group-hover:scale-105 ${iconBoxStyle}`}
                        >
                          <span>{carte.icone}</span>
                        </div>
                        <span
                          className={`text-[9px] font-black uppercase px-2.5 py-0.5 rounded-full border tracking-wide shrink-0 ${badgeStyle}`}
                        >
                          {carte.badge}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <h3
                          className={`font-black text-sm sm:text-[15px] tracking-tight ${
                            isDarkMode ? 'text-white' : 'text-[#0d2347]'
                          }`}
                        >
                          {carte.titre}
                        </h3>
                        <p
                          className={`text-[11px] leading-snug font-medium ${
                            isDarkMode ? 'text-slate-300/85' : 'text-slate-600'
                          }`}
                        >
                          {carte.description}
                        </p>
                      </div>

                      <div
                        className={`flex items-center justify-between pt-2 border-t text-[10px] font-black uppercase tracking-wider ${
                          isDarkMode
                            ? 'border-white/10 text-cyan-300/90'
                            : 'border-slate-900/10 text-[#0d2347]'
                        }`}
                      >
                        <span>Ouvrir le module</span>
                        <span className="transition-transform duration-200 group-hover:translate-x-1">
                          ➔
                        </span>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </div>
        ) : ongletEffectif === 'profil' && !moduleEffectif ? (
          <div className="space-y-3 w-full">
            {estAdministrateurGlobal && (
              <div
                className={`${
                  isDarkMode ? 'bg-[#0b1329] border-cyan-900/60' : 'bg-white border-blue-600/30'
                } p-3 rounded-xl border shadow-2xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 w-full`}
              >
                <div>
                  <h3 className={`font-black uppercase text-xs ${isDarkMode ? 'text-cyan-400' : 'text-blue-700'}`}>
                    🛡️ ESPACE ADMINISTRATION
                  </h3>
                  <p className={`text-[10px] ${isDarkMode ? 'text-cyan-200/70' : 'text-slate-500'}`}>
                    Outils d&apos;administration de la plateforme.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      maintenirContinuitéSessionLocale();
                      setModuleActif(null);
                      setOngletNavigation('accueil');
                      setVueDirigeantActive(true);
                    }}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-black px-3.5 py-2 rounded-xl text-xs transition shadow-md flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>📈</span> Dashboard Directeur
                  </button>
                  {estSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        maintenirContinuitéSessionLocale();
                        setVueDirigeantActive(false);
                        setModuleActif(
                          moduleActif === 'super_admin_panel' ? null : 'super_admin_panel'
                        );
                      }}
                      className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black px-4 py-2 rounded-xl text-xs transition shadow-md border border-amber-400/50 flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>🛡️</span>{' '}
                      {moduleActif === 'super_admin_panel'
                        ? 'Fermer le Panneau'
                        : 'Ouvrir Super-Admin'}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div
              data-allow-renouvellement="true"
              className={`${
                isDarkMode
                  ? 'bg-[#0b1329] border-cyan-900/60 text-slate-100'
                  : 'bg-white border-blue-600/30 text-slate-900'
              } rounded-xl shadow-sm p-3 sm:p-4 border w-full flex-1`}
            >
              <MonProfil entrepriseId={entrepriseId} isDarkMode={isDarkMode} />
            </div>
          </div>
        ) : moduleEffectif === 'super_admin_panel' && estSuperAdmin ? (
          <div className="w-full flex-1">{rendreModuleActif()}</div>
        ) : moduleEffectif === 'souscription' ? (
          <div
            data-allow-renouvellement="true"
            className={`${
              isDarkMode
                ? 'bg-[#0b1329] border-cyan-900/60 text-slate-100'
                : 'bg-white border-blue-600/30 text-slate-900'
            } rounded-xl shadow-sm p-3 sm:p-6 border w-full flex-1`}
          >
            {rendreModuleActif()}
          </div>
        ) : !moduleEffectif && moduleCourant === 'TONTINE' ? (
          <div className="space-y-2.5 w-full [perspective:1000px]">
            <h2 className={`text-[10px] sm:text-xs font-black uppercase tracking-wider px-0.5 ${isDarkMode ? 'text-cyan-400/80' : 'text-slate-600'}`}>
              ACCUEIL - MODULE TONTINE
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 w-full">
              {autoriserLecture('tontine_cycles') && (
                <div onClick={() => setModuleActif('tontine_cycles')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                  <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🔄</span>
                  <span className="font-bold text-xs leading-tight">Cycles & Sessions</span>
                </div>
              )}
              {autoriserLecture('tontine_participants') && (
                <div onClick={() => setModuleActif('tontine_participants')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                  <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">👥</span>
                  <span className="font-bold text-xs leading-tight">Gestion des Participants</span>
                </div>
              )}
              {autoriserLecture('tontine_cotisations') && (
                <div onClick={() => setModuleActif('tontine_cotisations')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                  <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">💰</span>
                  <span className="font-bold text-xs leading-tight">Suivi des Cotisations</span>
                </div>
              )}
              {autoriserLecture('tontine_emprunts') && (
                <div onClick={() => setModuleActif('tontine_emprunts')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                  <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">💳</span>
                  <span className="font-bold text-xs leading-tight">Gestion des Emprunts</span>
                </div>
              )}
              {autoriserLecture('tontine_elections') && (
                <div onClick={() => setModuleActif('tontine_elections')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                  <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏛️</span>
                  <span className="font-bold text-xs leading-tight">Élections du Bureau</span>
                </div>
              )}
              {autoriserLecture('roles_utilisateurs') && (
                <div onClick={() => tenterAccesModule('roles', 'Gestion des Rôles')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                  <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🛡️</span>
                  <span className="font-bold text-xs leading-tight">Gestion des Rôles</span>
                </div>
              )}
            </div>
          </div>
        ) : !moduleEffectif && moduleCourant === 'LIVRAISON' ? (
          <div className="space-y-2.5 w-full [perspective:1000px]">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className={`text-[10px] sm:text-xs font-black uppercase tracking-wider ${isDarkMode ? 'text-cyan-400/80' : 'text-slate-600'}`}>
                ACCUEIL - MODULE LIVRAISON
              </h2>
              {estAdministrateurGlobal && (
                <button
                  type="button"
                  onClick={() => setVueDirigeantActive(true)}
                  className="rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-black px-2.5 py-1 text-[10px] uppercase cursor-pointer shadow-[0_3px_0_rgba(124,45,18,0.9)] active:translate-y-[2px]"
                >
                  Dashboard Directeur
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 w-full">
              {autoriserLecture('commandes_livraison') && (
                <div onClick={() => tenterAccesModule('commandes_livraison', 'Commandes & Livraisons')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">📦</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Commandes & Livraisons</span>
                </div>
              )}
              {autoriserLecture('articles_stock') && (
                <div onClick={() => tenterAccesModule('articles', 'Stock Articles')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">📦</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Stock Articles</span>
                </div>
              )}
              {autoriserLecture('grille_tarifaire') && (
                <div onClick={() => tenterAccesModule('grille_tarifaire', 'Grille Tarifaire')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🗺️</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Grille Tarifaire</span>
                </div>
              )}
              {autoriserLecture('emplacements_stock') && (
                <div onClick={() => tenterAccesModule('emplacements', 'Emplacements Livreurs')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">📍</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Emplacements Livreurs</span>
                </div>
              )}
              {autoriserLecture('depots_stock') && (
                <div onClick={() => tenterAccesModule('depots', 'Dépôts de stock')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏢</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Dépôts de stock</span>
                </div>
              )}
              {autoriserLecture('familles_articles') && (
                <div onClick={() => tenterAccesModule('familles', "Familles d'Articles")} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🗂️</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Familles d&apos;Articles</span>
                </div>
              )}
              {autoriserLecture('challenges_commerciaux') && (
                <div onClick={() => tenterAccesModule('challenges_commerciaux', 'Challenges Commerciaux')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏆</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Challenges Commerciaux</span>
                </div>
              )}
              {autoriserLecture('mouvements_stock') && (
                <div onClick={() => tenterAccesModule('mouvements', 'Approvisionnement et Mouvement de stock')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🔄</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Approvisionnement et Mouvement de stock</span>
                </div>
              )}
              {autoriserLecture('roles_utilisateurs') && (
                <div onClick={() => tenterAccesModule('roles', 'Gestion des Rôles')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🛡️</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Gestion des Rôles</span>
                </div>
              )}
              {autoriserLecture('fournisseurs') && (
                <div onClick={() => tenterAccesModule('fournisseurs', 'Gestion Partenaire')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🤝</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Gestion Partenaire</span>
                </div>
              )}
              {autoriserLecture('roles_utilisateurs') && (
                <div onClick={() => tenterAccesModule('utilisateurs', 'Gestion du Personnel')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🔑</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Gestion du Personnel</span>
                </div>
              )}
              {autoriserLecture('taxes_ristournes') && (
                <div onClick={() => tenterAccesModule('taxes_ristournes', 'Taxes & Promos')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏷️</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Taxes & Promos</span>
                </div>
              )}
            </div>
          </div>
        ) : !moduleEffectif && moduleCourant === 'ELECTORAT' ? (
          <div className="space-y-2.5 w-full [perspective:1000px]">
            <h2 className={`text-[10px] sm:text-xs font-black uppercase tracking-wider px-0.5 ${isDarkMode ? 'text-cyan-400/80' : 'text-slate-600'}`}>
              ACCUEIL - MODULE ELECTORAT (SURVEILLANCE DES SCRUTINS)
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 w-full">
              <div onClick={() => setModuleActif('electorat_scrutins')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🗳️</span>
                <span className="font-bold text-xs leading-tight">Organisation des Élections</span>
              </div>
              <div onClick={() => setModuleActif('electorat_bureaux')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">📍</span>
                <span className="font-bold text-xs leading-tight">Bureaux de Vote</span>
              </div>
              <div onClick={() => setModuleActif('electorat_partis')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏳️</span>
                <span className="font-bold text-xs leading-tight">Listes & Partis</span>
              </div>
              {autoriserLecture('roles_utilisateurs') && (
                <div onClick={() => tenterAccesModule('utilisateurs', 'Gestion des Scrutateurs')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                  <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🔑</span>
                  <span className="font-bold text-xs leading-tight">Gestion des Scrutateurs</span>
                </div>
              )}
              <div onClick={() => setModuleActif('electorat_terrain')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">📱</span>
                <span className="font-bold text-xs leading-tight">Saisie Terrain & Scan PV</span>
              </div>
              {autoriserLecture('roles_utilisateurs') && (
                <div onClick={() => tenterAccesModule('roles', 'Gestion des Rôles')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                  <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🛡️</span>
                  <span className="font-bold text-xs leading-tight">Gestion des Rôles</span>
                </div>
              )}
              <div onClick={() => setModuleActif('electorat_qg')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏛️</span>
                <span className="font-bold text-xs leading-tight">War Room QG & Compilation</span>
              </div>
              <div onClick={() => setModuleActif('electorat_cartographie')} className={`${cardClass} p-4 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-2 group select-none`}>
                <span className="text-3xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🗺️</span>
                <span className="font-bold text-xs leading-tight">Cartographie Cameroun</span>
              </div>
            </div>
          </div>
        ) : !moduleEffectif ? (
          <div className="space-y-2.5 w-full [perspective:1000px]">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className={`text-[10px] sm:text-xs font-black uppercase tracking-wider ${isDarkMode ? 'text-cyan-400/80' : 'text-slate-600'}`}>
                ACCUEIL - BOUTIQUE {baseActive === 'ANCIENNE' ? ' (MODE ARCHIVE)' : ''}
              </h2>
              {estAdministrateurGlobal && (
                <button
                  type="button"
                  onClick={() => setVueDirigeantActive(true)}
                  className="rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-black px-2.5 py-1 text-[10px] uppercase cursor-pointer shadow-[0_3px_0_rgba(124,45,18,0.9)] active:translate-y-[2px]"
                >
                  Dashboard Directeur
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 w-full">
              {autoriserLecture('commandes_clients_qr') && (
                <div onClick={() => setModuleActif('commandes_clients_qr')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group border-2 border-orange-500/75 hover:border-orange-400 shadow-[0_5px_0_rgba(154,52,18,0.85),0_10px_18px_rgba(249,115,22,0.2)] active:shadow-[0_2px_0_rgba(154,52,18,0.85)] relative select-none`}>
                  {nombreCommandesEnAttente > 0 && (
                    <span className="absolute -top-2 -right-2 bg-red-600 text-white font-black text-[10px] px-2 py-0.5 rounded-full shadow-lg ring-2 ring-white animate-bounce z-10">
                      {nombreCommandesEnAttente}
                    </span>
                  )}
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">📱</span>
                  <span className="font-black text-[11px] sm:text-xs leading-tight text-orange-500">Commandes QR Code</span>
                </div>
              )}
              {autoriserLecture('caisse') && (
                <div onClick={() => tenterAccesModule('ventes', 'Caisse & Ventes')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🛒</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Caisse & Ventes</span>
                </div>
              )}
              {autoriserLecture('articles_stock') && (
                <div onClick={() => tenterAccesModule('articles', 'Articles & Stock')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">📦</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Stock Articles</span>
                </div>
              )}
              {autoriserLecture('tarifs_articles_caisses') && (
                <div onClick={() => tenterAccesModule('tarifs_caisses', 'Tarifs par Caisse')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group border-2 border-emerald-500/70 hover:border-emerald-400 shadow-[0_5px_0_rgba(6,95,70,0.85),0_10px_18px_rgba(16,185,129,0.18)] active:shadow-[0_2px_0_rgba(6,95,70,0.85)] select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏷️</span>
                  <span className="font-black text-[11px] sm:text-xs leading-tight text-emerald-500">Tarifs par Caisse</span>
                </div>
              )}
              {autoriserLecture('gestion_tables') && (
                <div onClick={() => tenterAccesModule('gestion_tables', 'Gestion des Tables')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group border-2 border-amber-500/70 hover:border-amber-400 shadow-[0_5px_0_rgba(146,64,14,0.85),0_10px_18px_rgba(245,158,11,0.18)] active:shadow-[0_2px_0_rgba(146,64,14,0.85)] select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🪑</span>
                  <span className="font-black text-[11px] sm:text-xs leading-tight text-amber-500">Gestion des Tables</span>
                </div>
              )}
              {autoriserLecture('mouvements_stock') && (
                <div onClick={() => tenterAccesModule('mouvements', 'Approvisionnement et Mouvement de stock')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🔄</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Approvisionnement et Mouvement de stock</span>
                </div>
              )}
              {autoriserLecture('gestion_production') && (
                <div onClick={() => tenterAccesModule('production', 'Gestion de la Production')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏭</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Production</span>
                </div>
              )}
              {autoriserLecture('emplacements_stock') && (
                <div onClick={() => tenterAccesModule('emplacements', 'Emplacements Stock')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">📍</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Emplacements Stock</span>
                </div>
              )}
              {autoriserLecture('depots_stock') && (
                <div onClick={() => tenterAccesModule('depots', 'Dépôts & Magasins')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏢</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Dépôts de stock</span>
                </div>
              )}
              {autoriserLecture('familles_articles') && (
                <div onClick={() => tenterAccesModule('familles', 'Familles & Catégories')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🗂️</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Familles d&apos;Articles</span>
                </div>
              )}
              {autoriserLecture('categories_clients') && (
                <div onClick={() => tenterAccesModule('categories', 'Catégories Clients')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏷️</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Catégories Clients</span>
                </div>
              )}
              {autoriserLecture('clients') && (
                <div onClick={() => tenterAccesModule('clients', 'Fichier Clients')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">👥</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Gestion des Clients</span>
                </div>
              )}
              {autoriserLecture('roles_utilisateurs') && (
                <div onClick={() => tenterAccesModule('roles', 'Gestion des Rôles')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🛡️</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Gestion des Rôles</span>
                </div>
              )}
              {autoriserLecture('fournisseurs') && (
                <div onClick={() => tenterAccesModule('fournisseurs', 'Fournisseurs')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🤝</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Gestion des Fournisseurs</span>
                </div>
              )}
              {autoriserLecture('roles_utilisateurs') && (
                <div onClick={() => tenterAccesModule('utilisateurs', 'Gestion du Personnel')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🔑</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Gestion du Personnel</span>
                </div>
              )}
              {autoriserLecture('taxes_ristournes') && (
                <div onClick={() => tenterAccesModule('taxes_ristournes', 'Taxes & Promos')} className={`${cardClass} p-3 rounded-xl cursor-pointer transition-all duration-150 flex flex-col items-center text-center space-y-1.5 group select-none`}>
                  <span className="text-2xl group-hover:scale-110 transition drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">🏷️</span>
                  <span className="font-bold text-[11px] sm:text-xs leading-tight">Taxes & Promos</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div
            data-lecture-seule-champs={licenceExpiree ? 'true' : 'false'}
            className={`${
              isDarkMode
                ? 'bg-[#0b1329] border-cyan-900/60 text-slate-100'
                : 'bg-white border-blue-600/30 text-slate-900'
            } rounded-xl shadow-sm p-2.5 sm:p-4 border w-full max-w-full flex-1 flex flex-col min-h-0 overflow-x-hidden`}
          >
            {rendreModuleActif()}
          </div>
        )}
      </div>

      {/* MODALE GUIDE PARTENAIRE (OUVERTE DEPUIS LA BARRE DU BAS) */}
      {guideOuvert && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-5">
          <div className="bg-white text-slate-900 rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-sky-700 px-5 py-4 text-white flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-sky-200">
                  4TS Suite Manager • Module Livraison
                </p>
                <h4 className="font-black text-sm sm:text-base uppercase">
                  📘 Guide complet d&apos;utilisation partenaire
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setGuideOuvert(false)}
                className="text-white/80 hover:text-white font-black text-base px-2.5 py-1 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 flex-1 min-h-0">
              <div className="border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50 p-3 overflow-y-auto space-y-1.5">
                {GUIDE_PARTENAIRE_LIVRAISON.map((chap) => {
                  const actif = chap.id === chapitreGuideCourant.id;
                  return (
                    <button
                      key={chap.id}
                      type="button"
                      onClick={() => setChapitreGuideActif(chap.id)}
                      className={`w-full text-left px-3 py-2 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                        actif
                          ? 'bg-orange-600 text-white shadow-xs'
                          : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      {chap.titre}
                    </button>
                  );
                })}
              </div>

              <div className="md:col-span-2 p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
                <h5 className="font-black text-slate-900 text-sm uppercase">
                  {chapitreGuideCourant.titre}
                </h5>
                <p className="text-slate-700 font-medium bg-sky-50 border border-sky-200 rounded-xl p-3.5">
                  {chapitreGuideCourant.resume}
                </p>
                <ol className="list-decimal list-inside space-y-2.5 text-slate-800 font-medium">
                  {chapitreGuideCourant.etapes.map((etape, i) => (
                    <li key={i} className="leading-relaxed">
                      {etape}
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="border-t border-slate-200 px-5 py-3 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setGuideOuvert(false)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-black px-5 py-2 rounded-xl text-xs uppercase cursor-pointer"
              >
                Fermer le guide
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. BARRE DE NAVIGATION INFÉRIEURE */}
      <div
        className={`bottom-0 left-0 right-0 z-30 ${bgHeaderNav} border-t py-2.5 px-6 flex justify-around items-center shadow-2xl shrink-0 w-full`}
      >
        {!modeExplorerPublic && (
          <button
            onClick={allerAccueilModule}
            className={`flex flex-col items-center space-y-0.5 transition cursor-pointer ${
              ongletEffectif === 'accueil' && !moduleEffectif && !afficherDashboardDirigeant
                ? isDarkMode
                  ? 'text-cyan-400 font-extrabold scale-105'
                  : 'text-blue-600 font-extrabold scale-105'
                : isDarkMode
                  ? 'text-cyan-200/60 hover:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="text-lg">🏠</span>
            <span className="text-[10px]">Accueil</span>
          </button>
        )}

        {!modeExplorerPublic && estPartenaireConnecte && (
          <button
            type="button"
            onClick={() => {
              maintenirContinuitéSessionLocale();
              setChapitreGuideActif(GUIDE_PARTENAIRE_LIVRAISON[0].id);
              setGuideOuvert(true);
            }}
            className={`flex flex-col items-center space-y-0.5 transition cursor-pointer ${
              guideOuvert
                ? isDarkMode
                  ? 'text-cyan-400 font-extrabold scale-105'
                  : 'text-blue-600 font-extrabold scale-105'
                : isDarkMode
                  ? 'text-cyan-200/60 hover:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="text-lg">📘</span>
            <span className="text-[10px]">Guide</span>
          </button>
        )}

        {!modeExplorerPublic && !estPartenaireConnecte && !estModeTontine && !estModeElectorat && (
          <button
            onClick={() => {
              maintenirContinuitéSessionLocale();
              setVueDirigeantActive(false);
              setOngletNavigation('rapports');
              setModuleActif(null);
            }}
            className={`flex flex-col items-center space-y-0.5 transition cursor-pointer ${
              ongletEffectif === 'rapports' && !moduleEffectif
                ? isDarkMode
                  ? 'text-cyan-400 font-extrabold scale-105'
                  : 'text-blue-600 font-extrabold scale-105'
                : isDarkMode
                  ? 'text-cyan-200/60 hover:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="text-lg">📊</span>
            <span className="text-[10px]">Comptabilité</span>
          </button>
        )}

        <button
          onClick={() => {
            maintenirContinuitéSessionLocale();
            setVueDirigeantActive(false);
            setOngletNavigation('explorer');
            setModuleActif(null);
          }}
          className={`flex flex-col items-center space-y-0.5 transition cursor-pointer ${
            ongletEffectif === 'explorer' && !moduleEffectif
              ? isDarkMode
                ? 'text-cyan-400 font-extrabold scale-105'
                : 'text-blue-600 font-extrabold scale-105'
              : isDarkMode
                ? 'text-cyan-200/60 hover:text-slate-100'
                : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <span className="text-lg">🧭</span>
          <span className="text-[10px]">Explorer</span>
        </button>

        {!modeExplorerPublic && (
          <button
            onClick={() => {
              maintenirContinuitéSessionLocale();
              setVueDirigeantActive(false);
              setOngletNavigation('profil');
              setModuleActif(null);
            }}
            className={`flex flex-col items-center space-y-0.5 transition cursor-pointer ${
              ongletEffectif === 'profil' && !moduleEffectif
                ? isDarkMode
                  ? 'text-cyan-400 font-extrabold scale-105'
                  : 'text-blue-600 font-extrabold scale-105'
                : isDarkMode
                  ? 'text-cyan-200/60 hover:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="text-lg">👤</span>
            <span className="text-[10px]">Mon Profil</span>
          </button>
        )}
      </div>
    </div>
  );

  if (estSuperAdmin) {
    return (
      <div
        className={`w-full h-screen min-h-screen ${
          isDarkMode ? 'bg-[#02050b]' : 'bg-slate-200'
        } flex justify-center items-center overflow-hidden`}
      >
        <div className="hidden md:flex w-full h-full max-w-full flex-col">
          <SimulateurCadre>{contenuApp}</SimulateurCadre>
        </div>
        <div className="flex md:hidden w-full h-full flex-col">{contenuApp}</div>
      </div>
    );
  }

  return (
    <div
      className={`w-full h-screen min-h-screen ${
        isDarkMode ? 'bg-[#02050b]' : 'bg-slate-200'
      } flex flex-col overflow-hidden`}
    >
      {contenuApp}
    </div>
  );
}

export default function DashboardPrincipal() {
  return (
    <Suspense
      fallback={
        <div className="h-screen bg-slate-900 text-white flex items-center justify-center">
          Chargement...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}