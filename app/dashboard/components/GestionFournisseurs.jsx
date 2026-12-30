'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { usePermissions } from '@/lib/usePermissions';
import { localSync } from '../../lib/localSync';

const LISTE_PAYS = [
  { code: 'cmr', indicatif: '+237', longueur: 9 },
  { code: 'fra', indicatif: '+33', longueur: 9 },
  { code: 'civ', indicatif: '+225', longueur: 10 },
  { code: 'sen', indicatif: '+221', longueur: 9 },
  { code: 'gab', indicatif: '+241', longueur: 7 },
  { code: 'cog', indicatif: '+242', longueur: 9 },
  { code: 'rdc', indicatif: '+243', longueur: 9 },
  { code: 'mli', indicatif: '+223', longueur: 8 },
  { code: 'bfa', indicatif: '+226', longueur: 8 },
  { code: 'tgo', indicatif: '+228', longueur: 8 },
  { code: 'ben', indicatif: '+229', longueur: 8 },
  { code: 'nga', indicatif: '+234', longueur: 10 },
  { code: 'mar', indicatif: '+212', longueur: 9 },
  { code: 'tun', indicatif: '+216', longueur: 8 },
  { code: 'dza', indicatif: '+213', longueur: 9 },
];

const MATRICE_DEFAUT_PARTENAIRE = {
  preset_code: 'PARTENAIRE_SAISIE',
  voir_stocks: true,
  voir_liste_articles: true,
  voir_stats_articles: false,
  voir_rapports_stock: true,
  voir_livraisons: true,
  voir_rapports_livraison: true,
  voir_approvisionnements: true,
  voir_achats: false,
  creer_commande_livraison: true,
  modifier_statut_commande: false,
  assigner_livreur: false,
  cloturer_livraison: false,
  acces_actions_superviseur: false,
};

const PRESETS_MATRICE_PARTENAIRE = {
  PARTENAIRE_LECTURE: {
    preset_code: 'PARTENAIRE_LECTURE',
    voir_stocks: true,
    voir_liste_articles: true,
    voir_stats_articles: false,
    voir_rapports_stock: true,
    voir_livraisons: true,
    voir_rapports_livraison: true,
    voir_approvisionnements: false,
    voir_achats: false,
    creer_commande_livraison: false,
    modifier_statut_commande: false,
    assigner_livreur: false,
    cloturer_livraison: false,
    acces_actions_superviseur: false,
  },
  PARTENAIRE_SAISIE: { ...MATRICE_DEFAUT_PARTENAIRE },
  PARTENAIRE_SUPERVISEUR: {
    preset_code: 'PARTENAIRE_SUPERVISEUR',
    voir_stocks: true,
    voir_liste_articles: true,
    voir_stats_articles: true,
    voir_rapports_stock: true,
    voir_livraisons: true,
    voir_rapports_livraison: true,
    voir_approvisionnements: true,
    voir_achats: true,
    creer_commande_livraison: true,
    modifier_statut_commande: true,
    assigner_livreur: true,
    cloturer_livraison: true,
    acces_actions_superviseur: true,
  },
};

const CHAMPS_MATRICE_PARTENAIRE = [
  { key: 'voir_stocks', label: 'Voir les stocks', groupe: 'consultation' },
  { key: 'voir_liste_articles', label: 'Liste des articles', groupe: 'consultation' },
  { key: 'voir_stats_articles', label: 'Stats articles', groupe: 'consultation' },
  { key: 'voir_rapports_stock', label: 'Rapports de stock', groupe: 'consultation' },
  { key: 'voir_livraisons', label: 'Voir les livraisons', groupe: 'consultation' },
  { key: 'voir_rapports_livraison', label: 'Rapports de livraison', groupe: 'consultation' },
  { key: 'voir_approvisionnements', label: 'Approvisionnements', groupe: 'consultation' },
  { key: 'voir_achats', label: 'Achats liés', groupe: 'consultation' },
  { key: 'creer_commande_livraison', label: 'Créer une commande', groupe: 'actions' },
  { key: 'modifier_statut_commande', label: 'Modifier statut commande', groupe: 'actions' },
  { key: 'assigner_livreur', label: 'Assigner un livreur', groupe: 'actions' },
  { key: 'cloturer_livraison', label: 'Clôturer livraison', groupe: 'actions' },
  { key: 'acces_actions_superviseur', label: 'Actions superviseur', groupe: 'actions' },
];

const FORMULAIRE_VIDE = {
  nom_fournisseur: '',
  statut_stockage: 'AVEC_STOCKAGE',
  pays: 'cmr',
  telephone: '',
  email: '',
  adresse: '',
  taxes_ristournes_associees: [],
  acces_actif: false,
  identifiant_connexion: '',
  mot_de_passe_prov: '',
  afficher_mdp: true,
  doit_changer_mot_de_passe: false,
  matrice: { ...MATRICE_DEFAUT_PARTENAIRE },
};

const CLE_COFFRE_OFFLINE = '4ts_auth_offline_vault_v1';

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

const normaliserMatrice = (raw) => {
  const src = raw && typeof raw === 'object' ? raw : {};
  const presetCode = String(src.preset_code || MATRICE_DEFAUT_PARTENAIRE.preset_code)
    .trim()
    .toUpperCase();

  return {
    preset_code: presetCode || MATRICE_DEFAUT_PARTENAIRE.preset_code,
    voir_stocks:
      typeof src.voir_stocks === 'boolean' ? src.voir_stocks : MATRICE_DEFAUT_PARTENAIRE.voir_stocks,
    voir_liste_articles:
      typeof src.voir_liste_articles === 'boolean'
        ? src.voir_liste_articles
        : MATRICE_DEFAUT_PARTENAIRE.voir_liste_articles,
    voir_stats_articles:
      typeof src.voir_stats_articles === 'boolean'
        ? src.voir_stats_articles
        : MATRICE_DEFAUT_PARTENAIRE.voir_stats_articles,
    voir_rapports_stock:
      typeof src.voir_rapports_stock === 'boolean'
        ? src.voir_rapports_stock
        : MATRICE_DEFAUT_PARTENAIRE.voir_rapports_stock,
    voir_livraisons:
      typeof src.voir_livraisons === 'boolean'
        ? src.voir_livraisons
        : MATRICE_DEFAUT_PARTENAIRE.voir_livraisons,
    voir_rapports_livraison:
      typeof src.voir_rapports_livraison === 'boolean'
        ? src.voir_rapports_livraison
        : MATRICE_DEFAUT_PARTENAIRE.voir_rapports_livraison,
    voir_approvisionnements:
      typeof src.voir_approvisionnements === 'boolean'
        ? src.voir_approvisionnements
        : MATRICE_DEFAUT_PARTENAIRE.voir_approvisionnements,
    voir_achats:
      typeof src.voir_achats === 'boolean'
        ? src.voir_achats
        : MATRICE_DEFAUT_PARTENAIRE.voir_achats,
    creer_commande_livraison:
      typeof src.creer_commande_livraison === 'boolean'
        ? src.creer_commande_livraison
        : MATRICE_DEFAUT_PARTENAIRE.creer_commande_livraison,
    modifier_statut_commande:
      typeof src.modifier_statut_commande === 'boolean'
        ? src.modifier_statut_commande
        : MATRICE_DEFAUT_PARTENAIRE.modifier_statut_commande,
    assigner_livreur:
      typeof src.assigner_livreur === 'boolean'
        ? src.assigner_livreur
        : MATRICE_DEFAUT_PARTENAIRE.assigner_livreur,
    cloturer_livraison:
      typeof src.cloturer_livraison === 'boolean'
        ? src.cloturer_livraison
        : MATRICE_DEFAUT_PARTENAIRE.cloturer_livraison,
    acces_actions_superviseur:
      typeof src.acces_actions_superviseur === 'boolean'
        ? src.acces_actions_superviseur
        : MATRICE_DEFAUT_PARTENAIRE.acces_actions_superviseur,
  };
};

const normaliserSnapshotFormulaire = (form) =>
  JSON.stringify({
    nom_fournisseur: String(form?.nom_fournisseur || '').trim().toUpperCase(),
    statut_stockage: form?.statut_stockage || 'AVEC_STOCKAGE',
    pays: form?.pays || 'cmr',
    telephone: String(form?.telephone || '').replace(/[^0-9]/g, ''),
    email: String(form?.email || '').trim().toLowerCase(),
    adresse: String(form?.adresse || '').trim().toUpperCase(),
    taxes_ristournes_associees: [...(form?.taxes_ristournes_associees || [])].sort(),
    acces_actif: Boolean(form?.acces_actif),
    identifiant_connexion: String(form?.identifiant_connexion || '').trim().toLowerCase(),
    mot_de_passe_prov: String(form?.mot_de_passe_prov || '').trim(),
    doit_changer_mot_de_passe: Boolean(form?.doit_changer_mot_de_passe),
    matrice: normaliserMatrice(form?.matrice),
  });

const nettoyerIdentifiantSansIndicatif = (valeur, paysCode = 'cmr') => {
  const brut = String(valeur || '').trim();
  if (!brut) return '';
  if (brut.includes('@')) return brut.toLowerCase();

  const paysObj = LISTE_PAYS.find((p) => p.code === paysCode);
  if (paysObj && brut.startsWith(paysObj.indicatif)) {
    return brut.slice(paysObj.indicatif.length).replace(/[^0-9]/g, '');
  }
  const paysMatch = LISTE_PAYS.find((p) => brut.startsWith(p.indicatif));
  if (paysMatch) {
    return brut.slice(paysMatch.indicatif.length).replace(/[^0-9]/g, '');
  }
  if (brut.startsWith('+')) {
    return brut.replace(/^\+\d{1,3}/, '').replace(/[^0-9]/g, '');
  }
  return brut.replace(/[^0-9]/g, '') || brut;
};

const genererMotDePasseParDefaut = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffixe = '';
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(6);
    window.crypto.getRandomValues(arr);
    for (let i = 0; i < arr.length; i += 1) {
      suffixe += chars[arr[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 6; i += 1) {
      suffixe += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `4TS@${suffixe}`;
};

const construireIndiceMotDePasse = (motDePasseClair) => {
  const clean = String(motDePasseClair || '').trim();
  if (!clean) return null;
  if (clean.toUpperCase().startsWith('4TS@')) return '4TS@••••••';
  return `${clean.slice(0, 2)}••••`;
};

const estOrigineLocale = (urlStr) =>
  /^(https?:\/\/)?(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?/i.test(String(urlStr || '').trim());

const construireLienPortailPartenaire = (entrepriseId, lienOverride = '') => {
  const overrideClean = String(lienOverride || '').trim();
  const envBase =
    typeof process !== 'undefined'
      ? String(process.env.NEXT_PUBLIC_PORTAIL_PARTENAIRE_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim()
      : '';
  const originCourant =
    typeof window !== 'undefined' && window.location?.origin
      ? String(window.location.origin).trim()
      : 'https://app.4ts-suite.com';

  let baseChoisie = overrideClean || envBase || originCourant;
  if (!overrideClean && !envBase && estOrigineLocale(baseChoisie)) {
    baseChoisie = 'https://app.4ts-suite.com';
  }

  const base = baseChoisie
    .replace(/\/partenaire\/login\/?$/i, '')
    .replace(/\/+$/, '');

  const params = new URLSearchParams({
    entreprise: String(entrepriseId || ''),
    module: 'LIVRAISON',
  });
  return `${base}/?${params.toString()}`;
};

const purgerCachePartenaireLocal = (entrepriseId, identifiantFinal) => {
  if (typeof window === 'undefined') return;
  const idLower = String(identifiantFinal || '').trim().toLowerCase();
  const entStr = String(entrepriseId || '').trim();
  try {
    const rawCoffre = JSON.parse(localStorage.getItem(CLE_COFFRE_OFFLINE) || '[]');
    if (Array.isArray(rawCoffre)) {
      const nettoye = rawCoffre.filter((entry) => {
        const memeEnt = String(entry?.entrepriseId || '').trim() === entStr;
        const memeId =
          idLower &&
          (String(entry?.identifiantSaisi || '').trim().toLowerCase() === idLower ||
            String(entry?.telephone || '').replace(/[^0-9]/g, '') === idLower ||
            String(entry?.email || '').trim().toLowerCase() === idLower);
        return !(memeEnt && memeId);
      });
      localStorage.setItem(CLE_COFFRE_OFFLINE, JSON.stringify(nettoye));
    }
  } catch {}
};

const cleRegistreMdpPartenaire = (entrepriseId) =>
  `4ts_mdp_partenaires_${String(entrepriseId || '').trim()}`;

const lireMdpPartenaireLocal = (entrepriseId, idFournisseur) => {
  if (typeof window === 'undefined' || !idFournisseur) return '';
  try {
    const raw = localStorage.getItem(cleRegistreMdpPartenaire(entrepriseId));
    const parsed = raw ? JSON.parse(raw) : {};
    return String(parsed[String(idFournisseur)] || '').trim();
  } catch {
    return '';
  }
};

const enregistrerMdpPartenaireLocal = (entrepriseId, idFournisseur, mdp) => {
  if (typeof window === 'undefined' || !idFournisseur || !mdp) return;
  try {
    const cle = cleRegistreMdpPartenaire(entrepriseId);
    const raw = localStorage.getItem(cle);
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[String(idFournisseur)] = String(mdp).trim();
    localStorage.setItem(cle, JSON.stringify(parsed));
  } catch {}
};

function lireSessionPartenaireLocale(entrepriseId) {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('partenaire_livraison_session');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.id_fournisseur) return null;
    if (entrepriseId && parsed.id_entreprise && String(parsed.id_entreprise) !== String(entrepriseId)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export default function GestionFournisseurs({
  entrepriseId = '4TS-TEST',
  lienPortailPartenaire = '',
}) {
  const obtenirModuleActuel = () => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('module_actif') || 'BOUTIQUE').toUpperCase();
    }
    return 'BOUTIQUE';
  };

  const moduleActuel = obtenirModuleActuel();
  const cleCacheFournisseurs = `fournisseurs_${entrepriseId}_${moduleActuel}`;
  const estModeLivraison = moduleActuel === 'LIVRAISON';
  const libelleEntite = estModeLivraison ? 'PARTENAIRES' : 'FOURNISSEURS';

  const [utilisateurConnecte, setUtilisateurConnecte] = useState('');
  const [emailConnecte, setEmailConnecte] = useState('');
  const [sessionPartenaire, setSessionPartenaire] = useState(() =>
    lireSessionPartenaireLocale(entrepriseId)
  );
  const nomInputRef = useRef(null);

  const [isOnline, setIsOnline] = useState(typeof window !== 'undefined' ? navigator.onLine : true);
  const [pendingActionsCount, setPendingActionsCount] = useState(0);

  const [modalConfirmationOuverte, setModalConfirmationOuverte] = useState(false);
  const [modalSuppressionOuverte, setModalSuppressionOuverte] = useState(false);
  const [modalSuccesMessage, setModalSuccesMessage] = useState(null);
  const [identifiantsPartage, setIdentifiantsPartage] = useState(null);
  const [etatCopie, setEtatCopie] = useState(null);
  const [etatCopieFiche, setEtatCopieFiche] = useState(null);

  const [guideOuvert, setGuideOuvert] = useState(false);
  const [chapitreGuideActif, setChapitreGuideActif] = useState(GUIDE_PARTENAIRE_LIVRAISON[0].id);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const partSess = lireSessionPartenaireLocale(entrepriseId);
      setSessionPartenaire(partSess);

      const userLocal =
        localStorage.getItem('utilisateurConnecte') || localStorage.getItem('utilisateur_connecte');
      const emailLocal =
        localStorage.getItem('emailConnecte') || localStorage.getItem('email_connecte');
      if (userLocal) {
        try {
          const parsed = JSON.parse(userLocal);
          setUtilisateurConnecte((parsed.nom_complet || parsed.nom || userLocal).toUpperCase());
          if (parsed.email) setEmailConnecte(parsed.email);
        } catch {
          setUtilisateurConnecte(userLocal.toUpperCase());
        }
      }
      if (emailLocal) setEmailConnecte(emailLocal);
    }
  }, [entrepriseId]);

  const estPartenaireConnecte = Boolean(estModeLivraison && sessionPartenaire?.id_fournisseur);
  const idFournisseurConnecte = estPartenaireConnecte
    ? String(sessionPartenaire.id_fournisseur)
    : '';

  const emailActuel = emailConnecte || '';
  const estSuperAdmin = emailActuel.toLowerCase().trim() === 'stephs7352@gmail.com';

  const { verifierPermission, verifierCreation, verifierModification, verifierSuppression } =
    usePermissions(entrepriseId, utilisateurConnecte, emailConnecte, moduleActuel);

  const permissions = {
    lecture: verifierPermission('fournisseurs', estSuperAdmin) || estPartenaireConnecte,
    creation: !estPartenaireConnecte && verifierCreation('fournisseurs', estSuperAdmin),
    modification: !estPartenaireConnecte && verifierModification('fournisseurs', estSuperAdmin),
    suppression: !estPartenaireConnecte && verifierSuppression('fournisseurs', estSuperAdmin),
  };

  const [partenaires, setPartenaires] = useState(() => {
    if (typeof window !== 'undefined') {
      return localSync.recupererDonneesLocales(cleCacheFournisseurs) || [];
    }
    return [];
  });

  const [accesParPartenaire, setAccesParPartenaire] = useState({});
  const [matricesParPartenaire, setMatricesParPartenaire] = useState({});
  const [taxesDisponibles, setTaxesDisponibles] = useState([]);
  const [chargement, setChargement] = useState(false);

  const [ongletActif] = useState('repertoire');
  const [limitePartenaires] = useState(20);
  const [enTrainDeSauvegarder, setEnTrainDeSauvegarder] = useState(false);

  const [triCol, setTriCol] = useState('nom_fournisseur');
  const [triOrdre, setTriOrdre] = useState('asc');

  const [afficherForm, setAfficherForm] = useState(false);
  const [partenaireEnEdition, setPartenaireEnEdition] = useState(null);
  const [snapshotInitialFormulaire, setSnapshotInitialFormulaire] = useState('');
  const [recherche, setRecherche] = useState('');

  const [nouveauPartenaire, setNouveauPartenaire] = useState({ ...FORMULAIRE_VIDE });

  const accesExistantEnEdition = partenaireEnEdition
    ? accesParPartenaire[String(partenaireEnEdition.id)] || null
    : null;
  const motDePasseDejaDefini = Boolean(
    accesExistantEnEdition &&
      (accesExistantEnEdition.mot_de_passe || accesExistantEnEdition.mot_de_passe_hash)
  );

  const aChangementsEnCours = !partenaireEnEdition
    ? true
    : normaliserSnapshotFormulaire(nouveauPartenaire) !== snapshotInitialFormulaire;

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      verifierEtSynchroniserFileAttente();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    mettreAJourCompteurFileAttente();
    chargerPermissionsEtDonnees();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [entrepriseId, moduleActuel, idFournisseurConnecte]);

  const mettreAJourCompteurFileAttente = () => {
    try {
      const queue = JSON.parse(
        localStorage.getItem(`4ts_fournisseurs_queue_${entrepriseId}_${moduleActuel}`) || '[]'
      );
      setPendingActionsCount(queue.length);
    } catch {
      setPendingActionsCount(0);
    }
  };

  const ajouterActionHorsLigne = (typeAction, payload) => {
    try {
      const queue = JSON.parse(
        localStorage.getItem(`4ts_fournisseurs_queue_${entrepriseId}_${moduleActuel}`) || '[]'
      );
      queue.push({
        id: Date.now(),
        type: typeAction,
        payload,
        timestamp: new Date().toISOString(),
      });
      localStorage.setItem(
        `4ts_fournisseurs_queue_${entrepriseId}_${moduleActuel}`,
        JSON.stringify(queue)
      );
      mettreAJourCompteurFileAttente();
    } catch (err) {
      console.error('Erreur mise en cache hors ligne fournisseurs :', err);
    }
  };

  const verifierEtSynchroniserFileAttente = async () => {
    if (!navigator.onLine) return;
    try {
      const queue = JSON.parse(
        localStorage.getItem(`4ts_fournisseurs_queue_${entrepriseId}_${moduleActuel}`) || '[]'
      );
      if (queue.length === 0) return;

      const resteQueue = [];

      for (const action of queue) {
        try {
          if (action.type === 'INSERT_FOURNISSEUR') {
            const { error } = await supabase.from('fournisseurs').insert([action.payload]);
            if (error) throw error;
          } else if (action.type === 'UPDATE_FOURNISSEUR') {
            const { error } = await supabase
              .from('fournisseurs')
              .update(action.payload.data)
              .eq('id', action.payload.id);
            if (error) throw error;
          } else if (action.type === 'DELETE_FOURNISSEUR') {
            const { error } = await supabase
              .from('fournisseurs')
              .delete()
              .eq('id', action.payload.id);
            if (error) throw error;
          }
        } catch {
          resteQueue.push(action);
        }
      }

      localStorage.setItem(
        `4ts_fournisseurs_queue_${entrepriseId}_${moduleActuel}`,
        JSON.stringify(resteQueue)
      );
      mettreAJourCompteurFileAttente();
      if (resteQueue.length === 0) {
        chargerPermissionsEtDonnees(true);
      }
    } catch (err) {
      console.error('Erreur globale synchronisation fournisseurs :', err);
    }
  };

  const chargerPermissionsEtDonnees = async (silencieux = false) => {
    const donneesLocales = localSync.recupererDonneesLocales(cleCacheFournisseurs);
    if (donneesLocales && donneesLocales.length > 0) {
      setPartenaires(donneesLocales);
      setChargement(false);
    } else if (!silencieux) {
      setChargement(true);
    }

    try {
      let listPartenaires = [];
      if (!navigator.onLine) {
        listPartenaires = donneesLocales || [];
      } else {
        let reqPartenaires = supabase
          .from('fournisseurs')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel)
          .order('created_at', { ascending: false });

        if (estPartenaireConnecte && idFournisseurConnecte) {
          reqPartenaires = reqPartenaires.eq('id', idFournisseurConnecte);
        }

        const { data: dataPartenaires, error: errPartenaires } = await reqPartenaires;
        if (errPartenaires) throw errPartenaires;
        listPartenaires = dataPartenaires || [];

        if (moduleActuel === 'LIVRAISON') {
          let reqAcces = supabase
            .from('partenaire_livraison_acces')
            .select('*')
            .eq('id_entreprise', entrepriseId)
            .eq('module', 'LIVRAISON');
          let reqMatrices = supabase
            .from('partenaire_livraison_matrices')
            .select('*')
            .eq('id_entreprise', entrepriseId);

          if (estPartenaireConnecte && idFournisseurConnecte) {
            reqAcces = reqAcces.eq('id_fournisseur', idFournisseurConnecte);
            reqMatrices = reqMatrices.eq('id_fournisseur', idFournisseurConnecte);
          }

          const [resAcces, resMatrices] = await Promise.all([reqAcces, reqMatrices]);

          if (!resAcces.error && Array.isArray(resAcces.data)) {
            const mapA = {};
            resAcces.data.forEach((row) => {
              mapA[String(row.id_fournisseur)] = row;
              if (row.mot_de_passe) {
                enregistrerMdpPartenaireLocal(entrepriseId, row.id_fournisseur, row.mot_de_passe);
              }
            });
            setAccesParPartenaire(mapA);
          }

          if (!resMatrices.error && Array.isArray(resMatrices.data)) {
            const mapM = {};
            resMatrices.data.forEach((row) => {
              mapM[String(row.id_fournisseur)] = normaliserMatrice(row);
            });
            setMatricesParPartenaire(mapM);
          }
        }
      }

      if (estPartenaireConnecte && idFournisseurConnecte) {
        listPartenaires = listPartenaires.filter(
          (p) => String(p.id) === idFournisseurConnecte
        );
      }

      setPartenaires(listPartenaires);
      if (!estPartenaireConnecte) {
        localSync.sauvegarderDonneesLocales(cleCacheFournisseurs, listPartenaires);
      }

      if (moduleActuel === 'BOUTIQUE' && navigator.onLine) {
        const { data: dataTaxes } = await supabase
          .from('types_taxes_ristournes')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', 'BOUTIQUE')
          .eq('sens', 'DEDUCTIBLE')
          .eq('actif', true);

        setTaxesDisponibles(dataTaxes || []);
      }
    } catch (err) {
      console.error('Erreur chargement données Supabase :', err.message);
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => {
    chargerPermissionsEtDonnees();
    localSync.synchroniserVersCloud(supabase);
  }, [entrepriseId, moduleActuel, idFournisseurConnecte]);

  const toggleTaxeSelection = (codeTaxe) => {
    const courantes = nouveauPartenaire.taxes_ristournes_associees || [];
    if (courantes.includes(codeTaxe)) {
      setNouveauPartenaire({
        ...nouveauPartenaire,
        taxes_ristournes_associees: courantes.filter((t) => t !== codeTaxe),
      });
    } else {
      setNouveauPartenaire({
        ...nouveauPartenaire,
        taxes_ristournes_associees: [...courantes, codeTaxe],
      });
    }
  };

  const toggleMatriceChamp = (champKey) => {
    setNouveauPartenaire((prev) => {
      const courante = normaliserMatrice(prev.matrice);
      return {
        ...prev,
        matrice: {
          ...courante,
          [champKey]: !courante[champKey],
        },
      };
    });
  };

  const appliquerPresetMatrice = (presetCode) => {
    const cible = PRESETS_MATRICE_PARTENAIRE[presetCode] || MATRICE_DEFAUT_PARTENAIRE;
    setNouveauPartenaire((prev) => ({
      ...prev,
      matrice: { ...cible },
    }));
  };

  const basculerAccesPartenaire = (actif) => {
    setNouveauPartenaire((prev) => {
      const telLocal = nettoyerIdentifiantSansIndicatif(prev.telephone, prev.pays);
      const identifiantCourant = nettoyerIdentifiantSansIndicatif(
        prev.identifiant_connexion,
        prev.pays
      );
      const identifiantAuto =
        identifiantCourant || (prev.email || '').trim().toLowerCase() || telLocal;

      const mdpExistant = partenaireEnEdition
        ? String(
            accesParPartenaire[String(partenaireEnEdition.id)]?.mot_de_passe ||
              lireMdpPartenaireLocal(entrepriseId, partenaireEnEdition.id) ||
              ''
          ).trim()
        : '';

      const mdpAuto = actif
        ? (prev.mot_de_passe_prov || '').trim() || mdpExistant || genererMotDePasseParDefaut()
        : prev.mot_de_passe_prov;

      return {
        ...prev,
        acces_actif: actif,
        identifiant_connexion: identifiantAuto,
        mot_de_passe_prov: mdpAuto,
      };
    });
  };

  const gererSoumissionFormulaire = (e) => {
    e.preventDefault();
    if (enTrainDeSauvegarder || estPartenaireConnecte) return;

    if (partenaireEnEdition && !aChangementsEnCours) {
      return;
    }

    if (partenaireEnEdition && !permissions.modification) {
      alert('⛔ Action non autorisée : Modification interdite par votre profil.');
      return;
    }
    if (!partenaireEnEdition && !permissions.creation) {
      alert('⛔ Action non autorisée : Création interdite par votre profil.');
      return;
    }

    const paysObj = LISTE_PAYS.find((p) => p.code === nouveauPartenaire.pays) || LISTE_PAYS[0];
    const chiffresPur = (nouveauPartenaire.telephone || '').replace(/[^0-9]/g, '');

    if (chiffresPur.length > 0 && chiffresPur.length !== paysObj.longueur) {
      alert(
        `⚠️ Numéro invalide pour ${paysObj.code}. Le numéro doit comporter exactement ${paysObj.longueur} chiffres.`
      );
      return;
    }

    if (estModeLivraison && nouveauPartenaire.acces_actif) {
      const identifiantNet = nettoyerIdentifiantSansIndicatif(
        nouveauPartenaire.identifiant_connexion,
        nouveauPartenaire.pays
      );
      const mdpSaisi = (nouveauPartenaire.mot_de_passe_prov || '').trim();
      const mdpExistant = partenaireEnEdition
        ? String(
            accesParPartenaire[String(partenaireEnEdition.id)]?.mot_de_passe ||
              lireMdpPartenaireLocal(entrepriseId, partenaireEnEdition.id) ||
              ''
          ).trim()
        : '';

      const mdpFinal = motDePasseDejaDefini
        ? mdpExistant || mdpSaisi
        : mdpSaisi || genererMotDePasseParDefaut();

      if (!motDePasseDejaDefini && mdpFinal) {
        if (mdpFinal.length < 6) {
          alert('⚠️ Le mot de passe partenaire doit contenir au moins 6 caractères.');
          return;
        }
        if (!mdpFinal.toUpperCase().includes('4TS')) {
          alert('⚠️ Le mot de passe partenaire doit contenir le préfixe 4TS (ex. 4TS@...).');
          return;
        }
      }
      setNouveauPartenaire((prev) => ({
        ...prev,
        identifiant_connexion: identifiantNet,
        mot_de_passe_prov: mdpFinal,
      }));
    }

    setModalConfirmationOuverte(true);
  };

  const synchroniserAccesEtMatriceLivraison = async (
    idFournisseur,
    numeroLocalSansIndicatif,
    mdpClairUtilise
  ) => {
    if (
      !estModeLivraison ||
      !navigator.onLine ||
      !idFournisseur ||
      String(idFournisseur).startsWith('temp_')
    ) {
      return;
    }

    const idStr = String(idFournisseur);
    const accesExistant = accesParPartenaire[idStr];
    const identifiantFinal =
      nettoyerIdentifiantSansIndicatif(
        nouveauPartenaire.identifiant_connexion,
        nouveauPartenaire.pays
      ) ||
      (nouveauPartenaire.email || '').trim().toLowerCase() ||
      numeroLocalSansIndicatif ||
      `partenaire-${idStr}`;

    if (nouveauPartenaire.acces_actif) {
      const mdpDejaEnBase = String(accesExistant?.mot_de_passe || '').trim();
      const mdpClair =
        mdpDejaEnBase ||
        String(mdpClairUtilise || nouveauPartenaire.mot_de_passe_prov || '').trim() ||
        genererMotDePasseParDefaut();

      const payloadAcces = {
        id_entreprise: entrepriseId,
        id_fournisseur: idStr,
        module: 'LIVRAISON',
        identifiant_connexion: identifiantFinal,
        actif: true,
        doit_changer_mot_de_passe: Boolean(nouveauPartenaire.doit_changer_mot_de_passe),
        updated_at: new Date().toISOString(),
        ...(!mdpDejaEnBase
          ? {
              mot_de_passe: mdpClair,
              mot_de_passe_hash: mdpClair,
              mot_de_passe_indice: construireIndiceMotDePasse(mdpClair),
            }
          : {}),
      };

      const { error: errAcces } = await supabase
        .from('partenaire_livraison_acces')
        .upsert([payloadAcces], { onConflict: 'id_entreprise,id_fournisseur' });

      if (errAcces) throw errAcces;

      enregistrerMdpPartenaireLocal(entrepriseId, idStr, mdpClair);
      purgerCachePartenaireLocal(entrepriseId, identifiantFinal);
    } else if (accesExistant) {
      await supabase
        .from('partenaire_livraison_acces')
        .update({ actif: false, updated_at: new Date().toISOString() })
        .eq('id_entreprise', entrepriseId)
        .eq('id_fournisseur', idStr);
    }

    const matriceNormalisee = normaliserMatrice(nouveauPartenaire.matrice);
    const { error: errMat } = await supabase.from('partenaire_livraison_matrices').upsert(
      [
        {
          id_entreprise: entrepriseId,
          id_fournisseur: idStr,
          ...matriceNormalisee,
          updated_by: emailActuel || utilisateurConnecte || 'ADMIN',
          updated_at: new Date().toISOString(),
        },
      ],
      { onConflict: 'id_entreprise,id_fournisseur' }
    );
    if (errMat) throw errMat;
  };

  const confirmerEnregistrement = async () => {
    setModalConfirmationOuverte(false);
    if (enTrainDeSauvegarder || estPartenaireConnecte) return;

    const paysObj = LISTE_PAYS.find((p) => p.code === nouveauPartenaire.pays) || LISTE_PAYS[0];
    const chiffresPur = (nouveauPartenaire.telephone || '').replace(/[^0-9]/g, '');
    const numeroComplet = chiffresPur ? `${paysObj.indicatif}${chiffresPur}` : '';
    const whatsappDigits = chiffresPur
      ? `${paysObj.indicatif.replace(/[^0-9]/g, '')}${chiffresPur}`
      : '';
    const nomPartenaireClean = (nouveauPartenaire.nom_fournisseur || '').trim().toUpperCase();

    const identifiantAffichage =
      nettoyerIdentifiantSansIndicatif(
        nouveauPartenaire.identifiant_connexion,
        nouveauPartenaire.pays
      ) ||
      (nouveauPartenaire.email || '').trim().toLowerCase() ||
      chiffresPur;

    const accesExistant = partenaireEnEdition
      ? accesParPartenaire[String(partenaireEnEdition.id)] || null
      : null;

    const mdpExistant = String(
      accesExistant?.mot_de_passe ||
        (partenaireEnEdition ? lireMdpPartenaireLocal(entrepriseId, partenaireEnEdition.id) : '') ||
        ''
    ).trim();

    const mdpSaisi = (nouveauPartenaire.mot_de_passe_prov || '').trim();
    const mdpPartenaireFinal =
      estModeLivraison && nouveauPartenaire.acces_actif
        ? mdpExistant || mdpSaisi || genererMotDePasseParDefaut()
        : '';

    const lienPortail = construireLienPortailPartenaire(entrepriseId, lienPortailPartenaire);

    setEnTrainDeSauvegarder(true);
    setEtatCopie(null);
    try {
      let idDepotAssocie = partenaireEnEdition ? partenaireEnEdition.id_depot : null;

      if (
        estModeLivraison &&
        nouveauPartenaire.statut_stockage === 'AVEC_STOCKAGE' &&
        navigator.onLine
      ) {
        if (!idDepotAssocie) {
          const nomDepot = nomPartenaireClean;

          const { data: depotExistant } = await supabase
            .from('depots_stock')
            .select('id')
            .eq('id_entreprise', entrepriseId)
            .eq('module', moduleActuel)
            .eq('nom_depot', nomDepot)
            .maybeSingle();

          if (depotExistant) {
            idDepotAssocie = depotExistant.id;
          } else {
            const { data: nouveauDepot, error: errDepot } = await supabase
              .from('depots_stock')
              .insert([
                {
                  id_entreprise: entrepriseId,
                  nom_depot: nomDepot,
                  adresse_localisation: nouveauPartenaire.adresse || 'ADRESSE PARTENAIRE',
                  responsable_depot: nomPartenaireClean,
                  module: moduleActuel,
                  est_depot_par_defaut: false,
                },
              ])
              .select('id')
              .single();

            if (!errDepot && nouveauDepot) {
              idDepotAssocie = nouveauDepot.id;
            } else if (errDepot) {
              console.error('Erreur création dépôt stock :', errDepot.message);
            }
          }
        }
      } else {
        idDepotAssocie = null;
      }

      const payload = {
        id_entreprise: entrepriseId,
        module: moduleActuel,
        nom_fournisseur: nomPartenaireClean,
        statut_stockage: estModeLivraison ? nouveauPartenaire.statut_stockage : 'AVEC_STOCKAGE',
        id_depot: idDepotAssocie,
        pays: nouveauPartenaire.pays,
        telephone: numeroComplet,
        email: (nouveauPartenaire.email || '').trim().toLowerCase(),
        adresse: (nouveauPartenaire.adresse || '').trim().toUpperCase(),
        taxes_ristournes_associees: estModeLivraison
          ? []
          : nouveauPartenaire.taxes_ristournes_associees || [],
      };

      const infosPartage =
        estModeLivraison && nouveauPartenaire.acces_actif
          ? {
              nom: nomPartenaireClean,
              identifiant: identifiantAffichage,
              motDePasse: mdpPartenaireFinal,
              lienPortail,
              whatsappDigits,
              changementFacultatif: !nouveauPartenaire.doit_changer_mot_de_passe,
            }
          : null;

      if (partenaireEnEdition) {
        payload.id = partenaireEnEdition.id;

        if (!navigator.onLine) {
          ajouterActionHorsLigne('UPDATE_FOURNISSEUR', {
            id: partenaireEnEdition.id,
            data: payload,
          });
          const listeMaj = partenaires.map((p) =>
            p.id === partenaireEnEdition.id ? { ...p, ...payload } : p
          );
          setPartenaires(listeMaj);
          localSync.sauvegarderDonneesLocales(cleCacheFournisseurs, listeMaj);
          setModalSuccesMessage('📴 Mode Hors Ligne : Fournisseur mis à jour localement.');
          annulerForm();
          setEnTrainDeSauvegarder(false);
          return;
        }

        const { error } = await supabase
          .from('fournisseurs')
          .update(payload)
          .eq('id', partenaireEnEdition.id);

        if (error) throw error;

        await synchroniserAccesEtMatriceLivraison(
          partenaireEnEdition.id,
          chiffresPur,
          mdpPartenaireFinal
        );

        const listeMaj = partenaires.map((p) =>
          p.id === partenaireEnEdition.id ? { ...p, ...payload } : p
        );
        setPartenaires(listeMaj);
        localSync.sauvegarderDonneesLocales(cleCacheFournisseurs, listeMaj);

        if (infosPartage) setIdentifiantsPartage(infosPartage);
        setModalSuccesMessage('✅ Mise à jour réussie !');
      } else {
        const idTemp = 'temp_' + Date.now();
        const nouvelObjet = { ...payload, id: idTemp, created_at: new Date().toISOString() };

        if (!navigator.onLine) {
          ajouterActionHorsLigne('INSERT_FOURNISSEUR', nouvelObjet);
          const listeMaj = [nouvelObjet, ...partenaires];
          setPartenaires(listeMaj);
          localSync.sauvegarderDonneesLocales(cleCacheFournisseurs, listeMaj);
          setModalSuccesMessage('📴 Mode Hors Ligne : Fournisseur enregistré localement.');
          annulerForm();
          setEnTrainDeSauvegarder(false);
          return;
        }

        const { data: insertedRows, error } = await supabase
          .from('fournisseurs')
          .insert([payload])
          .select('id')
          .single();
        if (error) throw error;

        const idCree = insertedRows?.id;
        if (idCree) {
          await synchroniserAccesEtMatriceLivraison(idCree, chiffresPur, mdpPartenaireFinal);
        }

        const listeMaj = [
          insertedRows ? { ...payload, ...insertedRows } : nouvelObjet,
          ...partenaires,
        ];
        setPartenaires(listeMaj);
        localSync.sauvegarderDonneesLocales(cleCacheFournisseurs, listeMaj);

        if (infosPartage) setIdentifiantsPartage(infosPartage);
        setModalSuccesMessage(
          '✅ Enregistrement réussi avec création du dépôt de stockage associé !'
        );
      }

      localStorage.removeItem(cleCacheFournisseurs);
      annulerForm();
      await chargerPermissionsEtDonnees(true);
    } catch (err) {
      alert('❌ Erreur : ' + err.message);
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const ouvrirEdition = (partenaire) => {
    if (enTrainDeSauvegarder || estPartenaireConnecte) return;
    if (!permissions.modification) {
      alert('⛔ Action non autorisée : Modification interdite par votre profil.');
      return;
    }
    setPartenaireEnEdition(partenaire);
    setEtatCopieFiche(null);

    const paysTrouve =
      LISTE_PAYS.find(
        (p) => partenaire.telephone && partenaire.telephone.startsWith(p.indicatif)
      ) || LISTE_PAYS[0];
    const paysCode = partenaire.pays || paysTrouve.code;
    const telLocal = nettoyerIdentifiantSansIndicatif(partenaire.telephone, paysCode);

    const accesExistant = accesParPartenaire[String(partenaire.id)] || null;
    const matriceExistante = normaliserMatrice(matricesParPartenaire[String(partenaire.id)]);
    const identifiantNet = accesExistant?.identifiant_connexion
      ? nettoyerIdentifiantSansIndicatif(accesExistant.identifiant_connexion, paysCode)
      : (partenaire.email || '').toLowerCase() || telLocal;

    const mdpConnu = String(
      accesExistant?.mot_de_passe || lireMdpPartenaireLocal(entrepriseId, partenaire.id) || ''
    ).trim();

    const etatInitial = {
      nom_fournisseur: partenaire.nom_fournisseur || partenaire.nom || '',
      statut_stockage: partenaire.statut_stockage || 'AVEC_STOCKAGE',
      pays: paysCode,
      telephone: telLocal,
      email: (partenaire.email || '').toLowerCase(),
      adresse: partenaire.adresse || '',
      taxes_ristournes_associees: partenaire.taxes_ristournes_associees || [],
      acces_actif: Boolean(accesExistant?.actif),
      identifiant_connexion: identifiantNet,
      mot_de_passe_prov: mdpConnu || (accesExistant?.actif ? '' : genererMotDePasseParDefaut()),
      afficher_mdp: true,
      doit_changer_mot_de_passe: Boolean(accesExistant?.doit_changer_mot_de_passe),
      matrice: matriceExistante,
    };

    setNouveauPartenaire(etatInitial);
    setSnapshotInitialFormulaire(normaliserSnapshotFormulaire(etatInitial));
    setAfficherForm(true);

    setTimeout(() => {
      if (nomInputRef.current) {
        nomInputRef.current.focus();
        nomInputRef.current.select();
      }
    }, 50);
  };

  const annulerForm = () => {
    if (enTrainDeSauvegarder) return;
    setPartenaireEnEdition(null);
    setSnapshotInitialFormulaire('');
    setEtatCopieFiche(null);
    setNouveauPartenaire({ ...FORMULAIRE_VIDE });
    setAfficherForm(false);
  };

  const verifierAvantSuppression = async () => {
    if (enTrainDeSauvegarder || !partenaireEnEdition || estPartenaireConnecte) return;
    if (!permissions.suppression) {
      alert('⛔ Action non autorisée : Suppression interdite par votre profil.');
      return;
    }

    if (!navigator.onLine) {
      alert('⚠️ Impossible de supprimer un fournisseur en mode hors ligne.');
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      const partenaireIdStr = String(partenaireEnEdition.id);
      const partenaireNomStr = String(
        partenaireEnEdition.nom_fournisseur || partenaireEnEdition.nom || ''
      )
        .trim()
        .toUpperCase();

      const [resAppro, resBC] = await Promise.all([
        supabase
          .from('approvisionnements')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel),
        supabase
          .from('bons_commande_fournisseurs')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel),
      ]);

      const approDb = resAppro.data || [];
      const bcDb = resBC.data || [];

      const approRattaches = approDb.filter((app) => {
        const idFournApp = String(app.id_fournisseur || '');
        const nomFournApp = String(app.nom_fournisseur || app.fournisseur || '')
          .trim()
          .toUpperCase();
        return (
          idFournApp === partenaireIdStr ||
          (partenaireNomStr !== '' && nomFournApp === partenaireNomStr)
        );
      });

      const bcRattaches = bcDb.filter((bc) => {
        const idFournBc = String(bc.id_fournisseur || '');
        const nomFournBc = String(bc.nom_fournisseur || bc.fournisseur || '')
          .trim()
          .toUpperCase();
        return (
          idFournBc === partenaireIdStr ||
          (partenaireNomStr !== '' && nomFournBc === partenaireNomStr)
        );
      });

      const totalOperations = approRattaches.length + bcRattaches.length;

      if (totalOperations > 0) {
        alert(
          `❌ SUPPRESSION BLOQUÉE : Cet élément ("${partenaireNomStr}") possède déjà ${totalOperations} opération(s).`
        );
        setEnTrainDeSauvegarder(false);
        return;
      }

      setEnTrainDeSauvegarder(false);
      setModalSuppressionOuverte(true);
    } catch (err) {
      alert('❌ Erreur : ' + err.message);
      setEnTrainDeSauvegarder(false);
    }
  };

  const confirmerSuppression = async () => {
    setModalSuppressionOuverte(false);
    if (enTrainDeSauvegarder || !partenaireEnEdition || estPartenaireConnecte) return;

    setEnTrainDeSauvegarder(true);
    try {
      if (partenaireEnEdition.id_depot) {
        await supabase.from('depots_stock').delete().eq('id', partenaireEnEdition.id_depot);
      }

      const { error } = await supabase
        .from('fournisseurs')
        .delete()
        .eq('id', partenaireEnEdition.id);
      if (error) throw error;

      const accesExistant = accesParPartenaire[String(partenaireEnEdition.id)];
      if (accesExistant?.identifiant_connexion) {
        purgerCachePartenaireLocal(entrepriseId, accesExistant.identifiant_connexion);
      }

      const listeMaj = partenaires.filter((p) => p.id !== partenaireEnEdition.id);
      setPartenaires(listeMaj);
      localSync.sauvegarderDonneesLocales(cleCacheFournisseurs, listeMaj);

      localStorage.removeItem(cleCacheFournisseurs);
      setModalSuccesMessage('✅ Suppression effectuée avec succès.');
      annulerForm();
      await chargerPermissionsEtDonnees(true);
    } catch (err) {
      alert('❌ Erreur : ' + err.message);
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const gererSaisieTelephone = (e) => {
    const chiffres = e.target.value.replace(/[^0-9]/g, '');
    setNouveauPartenaire((prev) => {
      const ancienTelLocal = nettoyerIdentifiantSansIndicatif(prev.telephone, prev.pays);
      const ancienIdentifiantLocal = nettoyerIdentifiantSansIndicatif(
        prev.identifiant_connexion,
        prev.pays
      );
      const doitSuivreTel = !ancienIdentifiantLocal || ancienIdentifiantLocal === ancienTelLocal;
      return {
        ...prev,
        telephone: chiffres,
        identifiant_connexion: doitSuivreTel ? chiffres : prev.identifiant_connexion,
      };
    });
  };

  const gererTri = (colonne) => {
    if (enTrainDeSauvegarder) return;
    if (triCol === colonne) {
      setTriOrdre(triOrdre === 'asc' ? 'desc' : 'asc');
    } else {
      setTriCol(colonne);
      setTriOrdre('asc');
    }
  };

  const partenairesFiltres = partenaires
    .filter((f) => {
      if (estPartenaireConnecte && String(f.id) !== idFournisseurConnecte) {
        return false;
      }
      const nom = (f.nom_fournisseur || f.nom || '').toLowerCase();
      const tel = (f.telephone || '').toLowerCase();
      const query = recherche.toLowerCase();
      return nom.includes(query) || tel.includes(query);
    })
    .sort((a, b) => {
      let valA = '';
      let valB = '';

      if (triCol === 'nom_fournisseur') {
        valA = a.nom_fournisseur || a.nom || '';
        valB = b.nom_fournisseur || b.nom || '';
      }

      if (valA < valB) return triOrdre === 'asc' ? -1 : 1;
      if (valA > valB) return triOrdre === 'asc' ? 1 : -1;
      return 0;
    });

  const partenairesAffiches = partenairesFiltres.slice(0, limitePartenaires);
  const paysActuelObj = LISTE_PAYS.find((p) => p.code === nouveauPartenaire.pays) || LISTE_PAYS[0];

  const composerMessagePartenaire = (infos) => {
    const lignes = [
      `Bonjour ${infos.nom}, voici vos accès 4TS Suite Manager (Livraison) :`,
      infos.lienPortail,
      `Identifiant : ${infos.identifiant}`,
    ];
    if (infos.motDePasse) {
      lignes.push(`Mot de passe : ${infos.motDePasse}`);
      lignes.push(
        infos.changementFacultatif
          ? 'Changement de mot de passe : facultatif.'
          : 'Merci de changer votre mot de passe à la première connexion.'
      );
    } else {
      lignes.push('Mot de passe : utilisez votre mot de passe actuel.');
    }
    lignes.push(
      'Astuce : une fois la page ouverte, installez l’application sur votre écran d’accueil.'
    );
    return lignes.join('\n');
  };

  const construireInfosPartageFiche = () => {
    const paysObj = LISTE_PAYS.find((p) => p.code === nouveauPartenaire.pays) || LISTE_PAYS[0];
    const chiffresPur = (nouveauPartenaire.telephone || '').replace(/[^0-9]/g, '');
    const whatsappDigits = chiffresPur
      ? `${paysObj.indicatif.replace(/[^0-9]/g, '')}${chiffresPur}`
      : '';
    const accesExistant = partenaireEnEdition
      ? accesParPartenaire[String(partenaireEnEdition.id)] || null
      : null;
    const identifiant =
      nettoyerIdentifiantSansIndicatif(
        nouveauPartenaire.identifiant_connexion,
        nouveauPartenaire.pays
      ) ||
      accesExistant?.identifiant_connexion ||
      (nouveauPartenaire.email || '').trim().toLowerCase() ||
      chiffresPur;
    const mdpConnu =
      (nouveauPartenaire.mot_de_passe_prov || '').trim() ||
      String(accesExistant?.mot_de_passe || '').trim() ||
      (partenaireEnEdition ? lireMdpPartenaireLocal(entrepriseId, partenaireEnEdition.id) : '');
    return {
      nom: (
        nouveauPartenaire.nom_fournisseur ||
        partenaireEnEdition?.nom_fournisseur ||
        'PARTENAIRE'
      )
        .trim()
        .toUpperCase(),
      identifiant,
      motDePasse: mdpConnu,
      lienPortail: construireLienPortailPartenaire(entrepriseId, lienPortailPartenaire),
      whatsappDigits,
      changementFacultatif: !nouveauPartenaire.doit_changer_mot_de_passe,
    };
  };

  const copierLienEtIdentifiants = async () => {
    if (!identifiantsPartage) return;
    const texte = composerMessagePartenaire(identifiantsPartage);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(texte);
        setEtatCopie('tout');
      }
    } catch {
      setEtatCopie(null);
    }
  };

  const copierLienSeul = async () => {
    if (!identifiantsPartage?.lienPortail) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(identifiantsPartage.lienPortail);
        setEtatCopie('lien');
      }
    } catch {
      setEtatCopie(null);
    }
  };

  const envoyerWhatsAppPartenaire = () => {
    if (!identifiantsPartage) return;
    const texte = encodeURIComponent(composerMessagePartenaire(identifiantsPartage));
    const url = identifiantsPartage.whatsappDigits
      ? `https://wa.me/${identifiantsPartage.whatsappDigits}?text=${texte}`
      : `https://wa.me/?text=${texte}`;
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const envoyerWhatsAppDepuisFiche = () => {
    const infos = construireInfosPartageFiche();
    const texte = encodeURIComponent(composerMessagePartenaire(infos));
    const url = infos.whatsappDigits
      ? `https://wa.me/${infos.whatsappDigits}?text=${texte}`
      : `https://wa.me/?text=${texte}`;
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const copierDepuisFiche = async (mode) => {
    const infos = construireInfosPartageFiche();
    const texte = mode === 'lien' ? infos.lienPortail : composerMessagePartenaire(infos);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(texte);
        setEtatCopieFiche(mode);
      }
    } catch {
      setEtatCopieFiche(null);
    }
  };

  const chapitreCourant =
    GUIDE_PARTENAIRE_LIVRAISON.find((c) => c.id === chapitreGuideActif) ||
    GUIDE_PARTENAIRE_LIVRAISON[0];

  const infosPartageFiche =
    estModeLivraison && afficherForm && nouveauPartenaire.acces_actif
      ? construireInfosPartageFiche()
      : null;

  const matriceCourante = normaliserMatrice(nouveauPartenaire.matrice);
  const champsConsultation = CHAMPS_MATRICE_PARTENAIRE.filter((c) => c.groupe === 'consultation');
  const champsActions = CHAMPS_MATRICE_PARTENAIRE.filter((c) => c.groupe === 'actions');

  return (
    <div className="space-y-3 text-[11px] font-sans max-w-6xl mx-auto p-1 sm:p-3">
      <div
        className={`flex justify-between items-center px-3 py-1 rounded-lg text-[10px] font-bold ${
          isOnline
            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
            : 'bg-rose-950 text-rose-300 border border-rose-800'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <span>{isOnline ? '🟢' : '🔴'}</span>
          <span>{isOnline ? 'En ligne' : 'Hors ligne'}</span>
          {estPartenaireConnecte && (
            <span className="ml-2 text-sky-300">• Espace partenaire isolé</span>
          )}
        </div>
        {pendingActionsCount > 0 && !estPartenaireConnecte && (
          <button
            type="button"
            onClick={verifierEtSynchroniserFileAttente}
            className="bg-amber-600 hover:bg-amber-500 text-white px-2 py-0.5 rounded font-black uppercase text-[9px] cursor-pointer flex items-center gap-1"
          >
            <span>🔄</span> <span>({pendingActionsCount})</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap justify-between items-center gap-2 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-2">
          <h3 className="font-extrabold text-slate-900 uppercase text-xs sm:text-sm flex items-center gap-1.5">
            <span>🏢</span> GESTION DES {libelleEntite} ({partenairesAffiches.length} /{' '}
            {partenairesFiltres.length})
          </h3>
          {utilisateurConnecte && (
            <span className="text-[9px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-bold border border-slate-200 hidden sm:inline-block">
              Utilisateur : {utilisateurConnecte}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {estModeLivraison && (
            <button
              type="button"
              onClick={() => {
                setChapitreGuideActif(GUIDE_PARTENAIRE_LIVRAISON[0].id);
                setGuideOuvert(true);
              }}
              className="bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 font-extrabold px-3 py-1.5 rounded-lg transition text-xs cursor-pointer"
            >
              📘 Guide Partenaire
            </button>
          )}
          {permissions.creation && (
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => {
                if (enTrainDeSauvegarder) return;
                if (afficherForm) {
                  annulerForm();
                } else {
                  const etatInitial = {
                    ...FORMULAIRE_VIDE,
                    mot_de_passe_prov: genererMotDePasseParDefaut(),
                    matrice: { ...MATRICE_DEFAUT_PARTENAIRE },
                  };
                  setNouveauPartenaire(etatInitial);
                  setSnapshotInitialFormulaire('');
                  setPartenaireEnEdition(null);
                  setAfficherForm(true);

                  setTimeout(() => {
                    if (nomInputRef.current) {
                      nomInputRef.current.focus();
                      nomInputRef.current.select();
                    }
                  }, 50);
                }
              }}
              className="bg-orange-600 hover:bg-orange-500 disabled:bg-orange-400 text-white font-bold px-3 py-1.5 rounded-lg transition shadow-2xs text-xs uppercase cursor-pointer"
            >
              {afficherForm ? '✖ Fermer' : '+ Nouveau'}
            </button>
          )}
        </div>
      </div>

      {ongletActif === 'repertoire' && (
        <>
          {afficherForm && permissions.creation ? (
            <form
              onSubmit={gererSoumissionFormulaire}
              className="bg-white border-2 border-orange-500/50 p-3 sm:p-5 rounded-2xl space-y-4 shadow-md"
            >
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <h4 className="font-extrabold text-orange-600 uppercase text-xs">
                  {partenaireEnEdition
                    ? `✏️ Fiche du ${estModeLivraison ? 'partenaire' : 'fournisseur'}`
                    : `➕ Nouveau ${estModeLivraison ? 'partenaire' : 'fournisseur'}`}
                </h4>
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={annulerForm}
                  className="text-slate-400 hover:text-slate-700 font-bold text-xs p-1 cursor-pointer"
                >
                  ✖
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase">
                    Nom / Raison Sociale *
                  </label>
                  <input
                    ref={nomInputRef}
                    autoFocus
                    type="text"
                    required
                    disabled={enTrainDeSauvegarder}
                    value={nouveauPartenaire.nom_fournisseur}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setNouveauPartenaire({
                        ...nouveauPartenaire,
                        nom_fournisseur: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="EX: SARL FESCO"
                    className="w-full bg-white border border-slate-300 rounded-xl p-2 font-extrabold uppercase text-slate-900 text-xs shadow-xs focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase">
                    Adresse
                  </label>
                  <input
                    type="text"
                    disabled={enTrainDeSauvegarder}
                    value={nouveauPartenaire.adresse}
                    onChange={(e) =>
                      setNouveauPartenaire({
                        ...nouveauPartenaire,
                        adresse: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="EX: YAOUNDÉ"
                    className="w-full bg-white border border-slate-300 rounded-xl p-2 font-extrabold uppercase text-slate-900 text-xs shadow-xs focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase">
                    Pays *
                  </label>
                  <select
                    disabled={enTrainDeSauvegarder}
                    value={nouveauPartenaire.pays}
                    onChange={(e) =>
                      setNouveauPartenaire({ ...nouveauPartenaire, pays: e.target.value })
                    }
                    className="w-full bg-white border border-slate-300 rounded-xl p-2 font-extrabold text-slate-900 text-xs shadow-xs focus:ring-2 focus:ring-orange-500 focus:outline-none cursor-pointer"
                  >
                    {LISTE_PAYS.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase">
                    Téléphone *
                  </label>
                  <div className="flex items-center bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
                    <span className="bg-slate-100 px-3 py-2 text-xs font-black text-slate-800 border-r border-slate-300 shrink-0">
                      {paysActuelObj.indicatif}
                    </span>
                    <input
                      type="text"
                      required
                      disabled={enTrainDeSauvegarder}
                      maxLength={paysActuelObj.longueur}
                      value={nouveauPartenaire.telephone}
                      onFocus={(e) => e.target.select()}
                      onChange={gererSaisieTelephone}
                      placeholder="6XXXXXXXX"
                      className="w-full p-2 font-mono text-xs font-extrabold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {estModeLivraison && (
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <label className="flex items-center gap-3 cursor-pointer p-2.5 bg-orange-50/50 border border-orange-200 rounded-xl hover:bg-orange-50 transition">
                    <input
                      type="checkbox"
                      disabled={enTrainDeSauvegarder}
                      checked={nouveauPartenaire.statut_stockage === 'AVEC_STOCKAGE'}
                      onChange={(e) =>
                        setNouveauPartenaire({
                          ...nouveauPartenaire,
                          statut_stockage: e.target.checked ? 'AVEC_STOCKAGE' : 'SANS_STOCKAGE',
                        })
                      }
                      className="w-4 h-4 text-orange-600 rounded border-slate-300 focus:ring-orange-500 cursor-pointer"
                    />
                    <div>
                      <span className="font-extrabold text-slate-900 text-xs uppercase block">
                        📦 AVEC STOCKAGE
                      </span>
                      <span className="text-[9px] text-slate-600 font-medium">
                        Cochez cette case pour gérer le stock de ce partenaire et générer
                        automatiquement son dépôt attitré.
                      </span>
                    </div>
                  </label>

                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={enTrainDeSauvegarder}
                        checked={Boolean(nouveauPartenaire.acces_actif)}
                        onChange={(e) => basculerAccesPartenaire(e.target.checked)}
                        className="w-4 h-4 text-orange-600 rounded border-slate-300 focus:ring-orange-500 cursor-pointer"
                      />
                      <div>
                        <span className="font-extrabold text-slate-900 text-xs uppercase block">
                          🔐 Activer l&apos;accès à l&apos;application partenaire
                        </span>
                        <span className="text-[9px] text-slate-600 font-medium">
                          Le mot de passe initial 4TS@ est généré une seule fois. Seul le partenaire
                          pourra le modifier depuis son espace.
                        </span>
                      </div>
                    </label>

                    {nouveauPartenaire.acces_actif && (
                      <div className="space-y-3 pt-2 border-t border-slate-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase">
                              Identifiant de connexion (sans indicatif) *
                            </label>
                            <input
                              type="text"
                              required={nouveauPartenaire.acces_actif}
                              disabled={enTrainDeSauvegarder}
                              value={nouveauPartenaire.identifiant_connexion}
                              onChange={(e) =>
                                setNouveauPartenaire({
                                  ...nouveauPartenaire,
                                  identifiant_connexion: nettoyerIdentifiantSansIndicatif(
                                    e.target.value,
                                    nouveauPartenaire.pays
                                  ),
                                })
                              }
                              placeholder="6XXXXXXXX ou email"
                              className="w-full bg-white border border-slate-300 rounded-xl p-2 font-mono font-bold text-slate-900 text-xs"
                            />
                          </div>

                          <div>
                            <label className="block font-black mb-1 text-[10px] text-slate-700 uppercase">
                              {motDePasseDejaDefini
                                ? 'Mot de passe (verrouillé — modifiable par le partenaire)'
                                : 'Mot de passe initial (4TS@...) *'}
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type={nouveauPartenaire.afficher_mdp ? 'text' : 'password'}
                                required={nouveauPartenaire.acces_actif && !motDePasseDejaDefini}
                                disabled={enTrainDeSauvegarder || motDePasseDejaDefini}
                                readOnly={motDePasseDejaDefini}
                                value={nouveauPartenaire.mot_de_passe_prov}
                                onChange={(e) => {
                                  if (motDePasseDejaDefini) return;
                                  setNouveauPartenaire({
                                    ...nouveauPartenaire,
                                    mot_de_passe_prov: e.target.value,
                                  });
                                }}
                                placeholder={
                                  motDePasseDejaDefini ? 'Défini à la création' : '4TS@XXXXXX'
                                }
                                className={`w-full border border-slate-300 rounded-xl p-2 font-mono font-extrabold text-xs ${
                                  motDePasseDejaDefini
                                    ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                                    : 'bg-white text-slate-900'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setNouveauPartenaire((prev) => ({
                                    ...prev,
                                    afficher_mdp: !prev.afficher_mdp,
                                  }))
                                }
                                className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold cursor-pointer"
                                title="Afficher / masquer"
                              >
                                {nouveauPartenaire.afficher_mdp ? '🙈' : '👁'}
                              </button>
                            </div>
                          </div>
                        </div>

                        <label className="flex items-center gap-2 cursor-pointer text-[10px] font-bold text-slate-700">
                          <input
                            type="checkbox"
                            disabled={enTrainDeSauvegarder}
                            checked={Boolean(nouveauPartenaire.doit_changer_mot_de_passe)}
                            onChange={(e) =>
                              setNouveauPartenaire((prev) => ({
                                ...prev,
                                doit_changer_mot_de_passe: e.target.checked,
                              }))
                            }
                            className="w-3.5 h-3.5 text-orange-600 rounded border-slate-300 cursor-pointer"
                          />
                          <span>
                            Demander le changement du mot de passe à la première connexion
                            (facultatif)
                          </span>
                        </label>

                        <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-black text-[10px] uppercase text-slate-900">
                              🧭 Matrice des droits partenaire (Livraison)
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                { code: 'PARTENAIRE_LECTURE', label: 'Lecture' },
                                { code: 'PARTENAIRE_SAISIE', label: 'Saisie' },
                                { code: 'PARTENAIRE_SUPERVISEUR', label: 'Superviseur' },
                              ].map((preset) => (
                                <button
                                  key={preset.code}
                                  type="button"
                                  onClick={() => appliquerPresetMatrice(preset.code)}
                                  className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase border cursor-pointer ${
                                    matriceCourante.preset_code === preset.code
                                      ? 'bg-slate-900 text-white border-slate-900'
                                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-2">
                            <span className="block text-[9px] font-black uppercase text-slate-500">
                              Consultation &amp; Rapports
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              {champsConsultation.map((champ) => (
                                <label
                                  key={champ.key}
                                  className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer text-[10px] font-bold text-slate-800"
                                >
                                  <input
                                    type="checkbox"
                                    disabled={enTrainDeSauvegarder}
                                    checked={Boolean(matriceCourante[champ.key])}
                                    onChange={() => toggleMatriceChamp(champ.key)}
                                    className="w-3.5 h-3.5 text-orange-600 rounded border-slate-300 cursor-pointer"
                                  />
                                  <span>{champ.label}</span>
                                </label>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-2 pt-2 border-t border-slate-100">
                            <span className="block text-[9px] font-black uppercase text-slate-500">
                              Actions &amp; Supervision
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              {champsActions.map((champ) => (
                                <label
                                  key={champ.key}
                                  className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer text-[10px] font-bold text-slate-800"
                                >
                                  <input
                                    type="checkbox"
                                    disabled={enTrainDeSauvegarder}
                                    checked={Boolean(matriceCourante[champ.key])}
                                    onChange={() => toggleMatriceChamp(champ.key)}
                                    className="w-3.5 h-3.5 text-orange-600 rounded border-slate-300 cursor-pointer"
                                  />
                                  <span>{champ.label}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                        </div>

                        {infosPartageFiche && (
                          <div className="p-3 rounded-xl bg-sky-50/80 border border-sky-200 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-black text-[10px] uppercase text-sky-950">
                                📲 Envoi direct du lien &amp; accès (sans modification)
                              </span>
                              <span className="font-mono text-[10px] text-sky-800 break-all">
                                {infosPartageFiche.lienPortail}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={envoyerWhatsAppDepuisFiche}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[10px] uppercase cursor-pointer"
                              >
                                💬 Envoyer WhatsApp
                              </button>
                              <button
                                type="button"
                                onClick={() => copierDepuisFiche('tout')}
                                className="px-3 py-1.5 rounded-lg bg-sky-100 hover:bg-sky-200 text-sky-950 border border-sky-300 font-black text-[10px] uppercase cursor-pointer"
                              >
                                {etatCopieFiche === 'tout' ? '✅ Accès copiés' : '📋 Copier accès'}
                              </button>
                              <button
                                type="button"
                                onClick={() => copierDepuisFiche('lien')}
                                className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-black text-[10px] uppercase cursor-pointer"
                              >
                                {etatCopieFiche === 'lien' ? '✅ Lien copié' : '🔗 Copier le lien'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {!estModeLivraison && moduleActuel === 'BOUTIQUE' && (
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <label className="block font-black text-[10px] uppercase text-slate-800">
                    Association des Taxes & Ristournes Déductibles (Achats) :
                  </label>
                  {taxesDisponibles.length === 0 ? (
                    <p className="text-[10px] text-slate-500 italic">
                      Aucune taxe ou ristourne déductible n&apos;est configurée dans le module
                      Boutique.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {taxesDisponibles.map((taxe) => {
                        const estCoche = (
                          nouveauPartenaire.taxes_ristournes_associees || []
                        ).includes(taxe.code_taxe);
                        return (
                          <button
                            key={taxe.id}
                            type="button"
                            onClick={() => toggleTaxeSelection(taxe.code_taxe)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border flex items-center gap-1.5 cursor-pointer ${
                              estCoche
                                ? 'bg-orange-600 text-white border-orange-700 shadow-2xs'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            <span>{estCoche ? '✅' : '➕'}</span>
                            <span>
                              {taxe.nom_taxe} ({taxe.code_taxe})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex justify-between items-center">
                {partenaireEnEdition && permissions.suppression && (
                  <button
                    type="button"
                    disabled={enTrainDeSauvegarder}
                    onClick={verifierAvantSuppression}
                    className="bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white font-black px-3 py-2 rounded-xl text-xs transition border border-rose-200 cursor-pointer"
                  >
                    🗑️ Supprimer
                  </button>
                )}
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    disabled={enTrainDeSauvegarder}
                    onClick={annulerForm}
                    className="bg-slate-200 text-slate-800 font-black px-4 py-2 rounded-xl text-xs cursor-pointer"
                  >
                    Annuler
                  </button>
                  {permissions.modification && (
                    <button
                      type="submit"
                      disabled={
                        enTrainDeSauvegarder ||
                        (Boolean(partenaireEnEdition) && !aChangementsEnCours)
                      }
                      className="bg-orange-600 hover:bg-orange-500 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-black px-5 py-2 rounded-xl text-xs shadow-xs uppercase tracking-wide cursor-pointer transition"
                    >
                      {enTrainDeSauvegarder ? 'Enregistrement...' : 'Enregistrer'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              {!estPartenaireConnecte && (
                <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-2xs">
                  <input
                    type="text"
                    disabled={enTrainDeSauvegarder}
                    value={recherche}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setRecherche(e.target.value.toUpperCase())}
                    placeholder={`🔍 RECHERCHER UN ${estModeLivraison ? 'PARTENAIRE' : 'FOURNISSEUR'}...`}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 font-extrabold uppercase text-slate-900 text-xs shadow-xs focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-2xl bg-white shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-800 border-b border-slate-200 uppercase text-[10px] font-black select-none">
                    <tr>
                      <th
                        onClick={() => gererTri('nom_fournisseur')}
                        className="p-3 cursor-pointer hover:bg-slate-200 transition"
                      >
                        Nom / Raison Sociale
                      </th>
                      <th className="p-3">Téléphone</th>
                      <th className="p-3">Adresse</th>
                      {estModeLivraison && <th className="p-3 text-center">Gestion Stock</th>}
                      {estModeLivraison && <th className="p-3 text-center">Accès App</th>}
                      {!estModeLivraison && (
                        <th className="p-3">Taxes & Ristournes Associées</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[11px] font-bold text-slate-900">
                    {partenairesAffiches.length === 0 ? (
                      <tr>
                        <td
                          colSpan={estModeLivraison ? 5 : 4}
                          className="p-6 text-center text-slate-500 font-normal"
                        >
                          {chargement ? 'Chargement...' : 'Aucun élément trouvé.'}
                        </td>
                      </tr>
                    ) : (
                      partenairesAffiches.map((f) => {
                        const nomP = f.nom_fournisseur || f.nom || '';
                        const telP = f.telephone || '-';
                        const adresseP = f.adresse || '-';
                        const statutStock = f.statut_stockage || 'AVEC_STOCKAGE';
                        const taxesAssociees = f.taxes_ristournes_associees || [];
                        const accesInfo = accesParPartenaire[String(f.id)];

                        return (
                          <tr
                            key={f.id}
                            onClick={() => permissions.modification && ouvrirEdition(f)}
                            className={`transition select-none ${
                              permissions.modification
                                ? 'hover:bg-orange-50/70 cursor-pointer'
                                : 'cursor-default'
                            }`}
                          >
                            <td className="p-3 font-black uppercase text-slate-900">{nomP}</td>
                            <td className="p-3 font-mono font-bold text-slate-700">{telP}</td>
                            <td className="p-3 font-bold uppercase text-slate-600">{adresseP}</td>
                            {estModeLivraison && (
                              <td className="p-3 text-center">
                                {statutStock === 'AVEC_STOCKAGE' ? (
                                  <span className="bg-emerald-100 text-emerald-900 border border-emerald-200 px-2 py-0.5 rounded-full text-[9px] font-black">
                                    📦 AVEC STOCKAGE
                                  </span>
                                ) : (
                                  <span className="bg-slate-100 text-slate-600 border border-slate-200 px-2 py-0.5 rounded-full text-[9px] font-bold">
                                    🚫 SANS STOCKAGE
                                  </span>
                                )}
                              </td>
                            )}
                            {estModeLivraison && (
                              <td className="p-3 text-center">
                                {accesInfo?.actif ? (
                                  <span className="bg-sky-100 text-sky-900 border border-sky-200 px-2 py-0.5 rounded-full text-[9px] font-black">
                                    🔐 ACTIF
                                  </span>
                                ) : (
                                  <span className="bg-slate-100 text-slate-500 border border-slate-200 px-2 py-0.5 rounded-full text-[9px] font-bold">
                                    — INACTIF
                                  </span>
                                )}
                              </td>
                            )}
                            {!estModeLivraison && (
                              <td className="p-3">
                                <div className="flex flex-wrap gap-1">
                                  {taxesAssociees.length > 0 ? (
                                    taxesAssociees.map((code, idx) => (
                                      <span
                                        key={idx}
                                        className="bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-md text-[9px] font-mono font-black"
                                      >
                                        {code}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-slate-400 font-normal italic text-[10px]">
                                      Aucune taxe liée
                                    </span>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {guideOuvert && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-5">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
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
                  const actif = chap.id === chapitreCourant.id;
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
                  {chapitreCourant.titre}
                </h5>
                <p className="text-slate-700 font-medium bg-sky-50 border border-sky-200 rounded-xl p-3.5">
                  {chapitreCourant.resume}
                </p>
                <ol className="list-decimal list-inside space-y-2.5 text-slate-800 font-medium">
                  {chapitreCourant.etapes.map((etape, i) => (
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

      {modalConfirmationOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden space-y-4 p-5">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-2">
                <span>⚠️</span> CONFIRMATION
              </h4>
              <button
                type="button"
                onClick={() => setModalConfirmationOuverte(false)}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-slate-700 font-medium">
              <p className="font-extrabold text-slate-900">
                Voulez-vous valider cet enregistrement ?
              </p>
              <div className="pt-2 border-t border-slate-200 space-y-1">
                <p>
                  <strong>Nom :</strong>{' '}
                  <span className="text-orange-600 uppercase font-black">
                    {nouveauPartenaire.nom_fournisseur}
                  </span>
                </p>
                <p>
                  <strong>Téléphone :</strong>{' '}
                  <span className="font-mono">
                    {paysActuelObj.indicatif} {nouveauPartenaire.telephone}
                  </span>
                </p>
                {estModeLivraison && nouveauPartenaire.acces_actif && (
                  <>
                    <p>
                      <strong>Identifiant :</strong>{' '}
                      <span className="font-mono">
                        {nettoyerIdentifiantSansIndicatif(
                          nouveauPartenaire.identifiant_connexion,
                          nouveauPartenaire.pays
                        ) || nouveauPartenaire.identifiant_connexion}
                      </span>
                    </p>
                    <p>
                      <strong>Mot de passe :</strong>{' '}
                      <span className="font-mono font-black text-sky-700">
                        {nouveauPartenaire.mot_de_passe_prov || '(inchangé)'}
                      </span>
                    </p>
                    <p>
                      <strong>Profil matrice :</strong>{' '}
                      <span className="font-mono">{matriceCourante.preset_code}</span>
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalConfirmationOuverte(false)}
                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2.5 rounded-xl text-xs uppercase transition cursor-pointer"
              >
                Non, Annuler
              </button>
              <button
                type="button"
                onClick={confirmerEnregistrement}
                className="flex-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2.5 rounded-xl text-xs uppercase transition shadow-md cursor-pointer"
              >
                Oui, Valider ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {modalSuppressionOuverte && partenaireEnEdition && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden space-y-4 p-5">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h4 className="font-black text-rose-600 uppercase text-xs flex items-center gap-2">
                <span>🗑️</span> CONFIRMATION DE LA SUPPRESSION
              </h4>
              <button
                type="button"
                onClick={() => setModalSuppressionOuverte(false)}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 text-xs bg-rose-50/50 p-3.5 rounded-xl border border-rose-200 text-slate-700 font-medium">
              <p className="font-extrabold text-slate-900">
                Voulez-vous vraiment supprimer définitivement ce partenaire ?
              </p>
              <div className="pt-2 border-t border-rose-200 space-y-1">
                <p>
                  <strong>Nom :</strong>{' '}
                  <span className="text-rose-600 uppercase font-black">
                    {partenaireEnEdition.nom_fournisseur || partenaireEnEdition.nom}
                  </span>
                </p>
                <p>
                  <strong>Téléphone :</strong>{' '}
                  <span className="font-mono">{partenaireEnEdition.telephone || '-'}</span>
                </p>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalSuppressionOuverte(false)}
                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2.5 rounded-xl text-xs uppercase transition cursor-pointer"
              >
                Non, Annuler
              </button>
              <button
                type="button"
                onClick={confirmerSuppression}
                className="flex-2 bg-rose-600 hover:bg-rose-500 text-white font-black py-2.5 rounded-xl text-xs uppercase transition shadow-md cursor-pointer"
              >
                Oui, Supprimer 🗑️
              </button>
            </div>
          </div>
        </div>
      )}

      {modalSuccesMessage && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-orange-600 px-6 py-5 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-2xl font-black text-emerald-300">
                  ✓
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-orange-200">
                    4TS Suite Manager
                  </p>
                  <h4 className="font-black text-sm uppercase tracking-wide">
                    Confirmation du compte
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalSuccesMessage(null);
                  setIdentifiantsPartage(null);
                  setEtatCopie(null);
                }}
                className="text-white/70 hover:text-white font-black text-base px-2 py-1 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs font-bold text-slate-700 text-center">
                {modalSuccesMessage}
              </p>

              {identifiantsPartage && (
                <div className="rounded-2xl border border-sky-200 bg-gradient-to-b from-sky-50 to-white p-4 space-y-3 text-xs shadow-inner">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black uppercase text-sky-950 text-[11px]">
                      🔐 Accès partenaire prêt
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                      {identifiantsPartage.changementFacultatif
                        ? 'Changement facultatif'
                        : 'Changement demandé'}
                    </span>
                  </div>

                  <div className="space-y-2 border-t border-sky-100 pt-3">
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500 font-bold">Partenaire</span>
                      <span className="font-black text-slate-900 uppercase">
                        {identifiantsPartage.nom}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500 font-bold">Identifiant</span>
                      <span className="font-mono font-black text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                        {identifiantsPartage.identifiant}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500 font-bold">Mot de passe</span>
                      <span className="font-mono font-black text-orange-700 bg-orange-50 px-2.5 py-1 rounded-lg border border-orange-200">
                        {identifiantsPartage.motDePasse || '(inchangé)'}
                      </span>
                    </div>
                    <div className="space-y-1 pt-1">
                      <span className="text-slate-500 font-bold block">
                        Lien portail partenaire (cliquable)
                      </span>
                      <a
                        href={identifiantsPartage.lienPortail}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[10px] text-sky-700 underline hover:text-sky-900 bg-white px-2.5 py-1.5 rounded-lg border border-sky-200 break-all block"
                      >
                        {identifiantsPartage.lienPortail}
                      </a>
                    </div>
                    {estOrigineLocale(identifiantsPartage.lienPortail) && (
                      <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 font-semibold">
                        ⚠️ Lien local détecté : définissez{' '}
                        <code>NEXT_PUBLIC_PORTAIL_PARTENAIRE_URL</code> (HTTPS) pour que WhatsApp
                        le rende toujours cliquable sur mobile.
                      </p>
                    )}
                    <p className="text-[10px] text-slate-500 font-medium">
                      📲 L&apos;application partenaire est installable (PWA) dès l&apos;ouverture du
                      lien en HTTPS.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={copierLienEtIdentifiants}
                      className="py-2 px-3 rounded-xl border border-sky-300 bg-sky-100/80 hover:bg-sky-200/80 text-sky-950 font-black text-[10px] uppercase transition cursor-pointer"
                    >
                      {etatCopie === 'tout' ? '✅ Lien & accès copiés' : '📋 Copier lien & accès'}
                    </button>
                    <button
                      type="button"
                      onClick={copierLienSeul}
                      className="py-2 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-black text-[10px] uppercase transition cursor-pointer"
                    >
                      {etatCopie === 'lien' ? '✅ Lien copié' : '🔗 Copier le lien'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={envoyerWhatsAppPartenaire}
                    className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] uppercase transition shadow-sm cursor-pointer"
                  >
                    💬 Envoyer par WhatsApp
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setModalSuccesMessage(null);
                  setIdentifiantsPartage(null);
                  setEtatCopie(null);
                }}
                className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-3 rounded-2xl text-xs uppercase tracking-wide transition shadow-lg cursor-pointer"
              >
                Terminer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}