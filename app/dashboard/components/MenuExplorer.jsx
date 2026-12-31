'use client';

import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { supabase } from '@/lib/supabase';
import GestionCartographieCameroun from './GestionCartographieCameroun';

const AstucesModal = dynamic(() => import('./AstucesModal'), { ssr: false });

class AstucesErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.warn('Erreur chargement AstucesModal :', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-4 rounded-2xl space-y-3 text-center">
          <p className="font-black uppercase text-xs">⚠️ Module Astuces indisponible</p>
          <p className="text-[11px] font-medium">
            Vérifiez que le fichier <code className="font-mono">app/data/astuces.js</code> existe et est exporté.
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onRetour?.();
            }}
            className="bg-slate-900 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase"
          >
            ← Retour au menu secret
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const SUPER_ADMIN_EMAIL = 'stephs7352@gmail.com';

const LIENS_PAR_DEFAUT = {
  facebook: 'https://www.facebook.com',
  tiktok: 'https://www.tiktok.com',
  youtube: 'https://www.youtube.com',
  instagram: 'https://instagram.com',
  whatsapp: '+237600000000',
  telephone: '+237600000000'
};

const SERVICE_BILLETTERIE_ACTIF = {
  id: 'billetterie',
  titre: 'Billetterie & Pass',
  icone: '🎟️',
  badge: 'ACTIF',
  accroche: 'Tickets QR, événements, voyages & encaissement express.',
  href: '/billetterie',
  description:
    'Vendez, validez et suivez vos billets en temps réel avec contrôle d’accès rapide et traçabilité complète.'
};

const SERVICES_EN_PRODUCTION = [
  {
    id: 'evenements-vip',
    titre: 'Événements & VIP',
    icone: '🎪',
    badge: 'BIENTÔT',
    accroche: 'Concerts, galas, places numérotées & packs groupes.',
    href: null,
    description:
      'Espace prévu pour la gestion de scènes, quotas VIP, invitations partenaires et billetterie multi-tarifs.'
  },
  {
    id: 'reservations-flash',
    titre: 'Réservations Flash',
    icone: '📅',
    badge: 'BIENTÔT',
    accroche: 'Créneaux, tables, navettes & confirmations instantanées.',
    href: null,
    description:
      'Réservation horodatée pour vos clients avec gestion des disponibilités et rappels automatisés.'
  },
  {
    id: 'services-plus',
    titre: 'Services 4TS+',
    icone: '⚡',
    badge: 'ÉVOLUTIF',
    accroche: 'Nouveaux modules métiers prêts à être branchés.',
    href: null,
    description:
      'Bande évolutive conçue pour accueillir vos prochains services exclusifs sans alourdir le menu principal.'
  }
];

const MODULES_CATALOGUE = [
  {
    id: 'boutique',
    nom: 'Module Boutique & Caisse',
    icone: '🛍️',
    statut: 'DISPONIBLE',
    resume: 'Gestion de la boutique, approvisionnement, vente, production, caisse et comptabilité.',
    pointsForts: [
      'Gestion complète de la boutique et du catalogue articles',
      'Approvisionnement fournisseurs & suivi des entrées',
      'Ventes, encaissements & tickets de caisse',
      'Production / nomenclature & caisse quotidienne',
      'Comptabilité intégrée et suivi des charges'
    ],
    tutorielTexte: `1. Ouvrez Boutique / Caisse et vérifiez vos stocks.\n2. Enregistrez vos approvisionnements ou ordres de production.\n3. Encaissez vos ventes et suivez la comptabilité.`
  },
  {
    id: 'livraison',
    nom: 'Module Livraison & Flotte',
    icone: '🛵',
    statut: 'DISPONIBLE',
    resume: 'Stockage, dispatching, suivi temps réel, rapports, clôture, salaires/commissions et rapports de stock.',
    pointsForts: [
      'Stockage des produits et suivi de stock continu',
      'Dispatching des articles entre les livreurs',
      'Suivi des commandes en temps réel',
      'Production des rapports automatiques & rapports de stock',
      'Clôture des livraisons, calcul automatique des salaires et commissions'
    ],
    tutorielTexte: `1. Stockez les produits et répartissez-les entre les livreurs.\n2. Suivez les commandes en route en temps réel.\n3. Clôturez les tournées pour générer rapports, salaires et commissions.`
  },
  {
    id: 'tontine',
    nom: 'Module Tontine & Épargne',
    icone: '🤝',
    statut: 'DISPONIBLE',
    resume: 'Gestion complète de tout ce qui est tontine et épargne.',
    pointsForts: [
      'Création et suivi des caisses de tontine et d’épargne',
      'Enregistrement des cotisations et tours de rôle',
      'Historique des membres, versements et soldes'
    ],
    tutorielTexte: `1. Sélectionnez votre groupe de tontine ou d’épargne.\n2. Enregistrez les cotisations et validez les tours.\n3. Consultez l’état des soldes et bilans.`
  },
  {
    id: 'electorat',
    nom: 'Module Électorat',
    icone: '🗳️',
    statut: 'DISPONIBLE',
    resume: 'Organisation des élections, partis, bureaux de vote, scrutateurs, rapports/PV et War Room QG.',
    pointsForts: [
      'Organisation globale des scrutins et élections',
      'Création des partis politiques, bureaux de vote et scrutateurs',
      'Saisie des rapports d’élection et des procès-verbaux (PV)',
      'Pilotage centralisé et gestion de la War Room QG'
    ],
    tutorielTexte: `1. Configurez les partis politiques, bureaux de vote et scrutateurs.\n2. Saisissez les rapports d’élection et PV terrain.\n3. Consolidez les résultats en direct dans la War Room QG.`
  },
  {
    id: 'logistique',
    nom: 'Module Logistique',
    icone: '🚛',
    statut: 'EN_DEVELOPPEMENT',
    resume: 'Viendra gérer les parcs logistiques, transits et infrastructures dédiées.',
    pointsForts: [
      'Gestion des parcs logistiques et zones de stationnement',
      'Coordination inter-villes et entrepôts'
    ],
    tutorielTexte: `Ce module viendra gérer les parcs logistiques. Déploiement progressif à venir.`
  },
  {
    id: 'immobilier',
    nom: 'Module Immobilier',
    icone: '🏢',
    statut: 'EN_DEVELOPPEMENT',
    resume: 'Viendra gérer des logements dans les immeubles et appartements.',
    pointsForts: [
      'Gestion des logements, immeubles et appartements',
      'Suivi locatif, baux et disponibilités à venir'
    ],
    tutorielTexte: `Ce module viendra gérer les logements dans les immeubles et appartements. Sortie prochaine.`
  }
];

const CARTES_GUIDE_FORMATION_3D = [
  {
    id: 'creer-article',
    module: 'Boutique & Caisse',
    table: 'Table : articles / catalogue',
    titre: 'Comment créer un article',
    icone: '🏷️',
    badge: 'Étape 1',
    contenu:
      'Ouvrez le module Boutique, cliquez sur « + Nouveau », renseignez la désignation, la famille, le prix d’achat, le prix de vente et le seuil d’alerte, puis enregistrez pour qu’il apparaisse en caisse et en stock.'
  },
  {
    id: 'appro-production-caisse',
    module: 'Boutique & Caisse',
    table: 'Tables : approvisionnements, productions, caisse & comptabilité',
    titre: 'Approvisionnement, production & clôture caisse',
    icone: '🧾',
    badge: 'Flux Métier',
    contenu:
      'Validez vos bons d’approvisionnement pour incrémenter le stock, lancez vos nomenclatures de production si vous fabriquez, encaissez les tickets puis clôturez la caisse pour alimenter la comptabilité.'
  },
  {
    id: 'livraison-dispatch',
    module: 'Livraison & Flotte',
    table: 'Tables : stock_livraison, tournées, commissions',
    titre: 'Dispatcher, suivre & clôturer une livraison',
    icone: '🛵',
    badge: 'Terrain',
    contenu:
      'Affectez les articles aux livreurs depuis le stock, suivez les commandes en temps réel, puis clôturez la tournée : le système génère les rapports automatiques, les rapports de stock et calcule salaires et commissions.'
  },
  {
    id: 'tontine-epargne',
    module: 'Tontine & Épargne',
    table: 'Tables : caisses, membres, cotisations',
    titre: 'Piloter une tontine et l’épargne',
    icone: '🤝',
    badge: 'Communauté',
    contenu:
      'Créez la caisse, rattachez les membres, saisissez chaque cotisation ou dépôt d’épargne avec sa date et vérifiez l’ordre des levées pour garder une transparence totale.'
  },
  {
    id: 'electorat-war-room',
    module: 'Électorat',
    table: 'Tables : partis, bureaux_vote, scrutateurs, pv_elections',
    titre: 'Organiser un scrutin & saisir les PV',
    icone: '🗳️',
    badge: 'War Room QG',
    contenu:
      'Enregistrez les partis politiques, ouvrez les bureaux de vote et assignez les scrutateurs. À la fermeture, saisissez les rapports et PV pour consolider les tendances en direct dans la War Room QG.'
  },
  {
    id: 'modules-bientot',
    module: 'Logistique & Immobilier',
    table: 'Tables prévues : parcs_logistiques, immeubles_appartements',
    titre: 'Ce qui arrive : Parcs logistiques & Immobilier',
    icone: '🏗️',
    badge: 'Bientôt',
    contenu:
      'Le module Logistique couvrira l’organisation des parcs logistiques, tandis que le module Immobilier centralisera la gestion des logements au sein des immeubles et appartements.'
  }
];

export default function MenuExplorer({
  entrepriseId = '4TS-290136',
  modeClientScan = false,
  onOuvrirBilletterie = null,
  onSelectionnerServiceHub = null
}) {
  const [banniereIndex, setBanniereIndex] = useState(0);
  const [moduleSelectionne, setModuleSelectionne] = useState(null);
  const [serviceHubSelectionne, setServiceHubSelectionne] = useState(null);
  const [modalAnnonceOuvert, setModalAnnonceOuvert] = useState(false);
  const [annonceEnEdition, setAnnonceEnEdition] = useState(null);
  const [menuOptionsAnnonceOuvert, setMenuOptionsAnnonceOuvert] = useState(false);
  const [enregistrementEnCours, setEnregistrementEnCours] = useState(false);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);
  const [modalCguOuvert, setModalCguOuvert] = useState(false);
  const [modalAdminReseauxOuvert, setModalAdminReseauxOuvert] = useState(false);
  const [modalChatbotOuvert, setModalChatbotOuvert] = useState(false);
  const [estEnPause, setEstEnPause] = useState(false);

  // État du guide de formation interactif en cartes 3D (fond blanc)
  const [carteGuideIndex, setCarteGuideIndex] = useState(0);
  const [directionSwipeGuide, setDirectionSwipeGuide] = useState(0); // -1 gauche, 1 droite, 0 repos
  const [dragOffsetGuide, setDragOffsetGuide] = useState(0);
  const guideDragStartX = useRef(null);

  const [modalAlerteMessage, setModalAlerteMessage] = useState(null);
  const [modalConfirmationSuppression, setModalConfirmationSuppression] = useState(null);

  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  const [modeChat, setModeChat] = useState('ACCUEIL');
  const [etapeSondage, setEtapeSondage] = useState(0);
  const [resultatsSondage, setResultatsSondage] = useState({});
  const [etapeDivertissement, setEtapeDivertissement] = useState(0);
  const [resultatsDivertissement, setResultatsDivertissement] = useState({});

  const numerosUrgencesCameroun = [
    { titre: '🚨 Gendarmerie Nationale', numero: '113', description: 'Intervention et sécurité publique' },
    { titre: '🚒 Sapeurs-Pompiers (Secours)', numero: '118', description: 'Incendies, accidents et urgences vitales' },
    { titre: '🚑 SAMU (Urgences Médicales)', numero: '119', description: 'Assistance médicale d’urgence' },
    { titre: '👮 Police Secours', numero: '117', description: 'Sécurité et ordre public' }
  ];

  const [saisieMessage, setSaisieMessage] = useState('');
  const [messagesSupport, setMessagesSupport] = useState([
    { expediteur: 'bot', texte: '👋 Bonjour ! Posez votre question sur nos services (Tarifs, Boutique, Livraison, Billetterie, Tontine, Électorat). Nous vous répondons instantanément.' }
  ]);
  const chatFinRef = useRef(null);

  const questionsSondage = [
    { id: 'pays', question: '🌍 1/5. Dans quel pays vous situez-vous ?', type: 'CHOIX', options: ['Cameroun', 'Côte d’Ivoire', 'Sénégal', 'France', 'Autre'] },
    { id: 'ville', question: '🏙️ 2/5. Dans quelle ville résidez-vous ?', type: 'LIBRE' },
    { id: 'activite', question: '💼 3/5. Quel est votre type d’activité ?', type: 'CHOIX', options: ['Commerce', 'Livraison & Logistique', 'Services', 'Autre'] },
    { id: 'module_prefere', question: '⭐ 4/5. Quel module préférez-vous ?', type: 'CHOIX', options: ['Boutique & Caisse', 'Livraison & Flotte', 'Billetterie & Pass', 'Tontine & Épargne', 'Électorat'] },
    { id: 'amelioration_libre', question: '💡 5/5. Une suggestion d’amélioration ?', type: 'LIBRE' }
  ];

  const questionsDivertissement = [
    { id: 'genre_tranche', question: '👤 1/4. Quelle est votre tranche d’âge ?', type: 'CHOIX', options: ['Moins de 25 ans', '25 - 40 ans', '41 - 60 ans', 'Plus de 60 ans'] },
    { id: 'musique', question: '🎵 2/4. Quel est votre style de musique favori ?', type: 'LIBRE' },
    { id: 'couleur', question: '🎨 3/4. Quelle est votre couleur préférée ?', type: 'CHOIX', options: ['🔴 Rouge & Noir', '🔵 Bleu', '🟢 Vert', '🟡 Jaune'] },
    { id: 'plat', question: '🍲 4/4. Quel est votre plat favori ?', type: 'LIBRE' }
  ];

  const balayerCarteGuide = (direction) => {
    const total = CARTES_GUIDE_FORMATION_3D.length;
    setDirectionSwipeGuide(direction);
    setDragOffsetGuide(0);
    setTimeout(() => {
      setCarteGuideIndex((prev) => (prev + direction + total) % total);
      setDirectionSwipeGuide(0);
    }, 180);
  };

  const handleGuidePointerDown = (e) => {
    guideDragStartX.current = e.clientX ?? e.touches?.[0]?.clientX ?? null;
  };

  const handleGuidePointerMove = (e) => {
    if (guideDragStartX.current === null) return;
    const currentX = e.clientX ?? e.touches?.[0]?.clientX ?? guideDragStartX.current;
    setDragOffsetGuide(currentX - guideDragStartX.current);
  };

  const handleGuidePointerUp = () => {
    if (guideDragStartX.current === null) return;
    const delta = dragOffsetGuide;
    guideDragStartX.current = null;
    if (delta < -55) {
      balayerCarteGuide(1);
    } else if (delta > 55) {
      balayerCarteGuide(-1);
    } else {
      setDragOffsetGuide(0);
    }
  };

  useEffect(() => {
    if (modalChatbotOuvert && modeChat === 'SUPPORT') {
      chatFinRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messagesSupport, modalChatbotOuvert, modeChat]);

  const retournerAccueilChat = () => setModeChat('ACCUEIL');
  const lancerModeAstuces = () => setModeChat('ASTUCES');

  const lancerModeSondage = () => {
    setModeChat('SONDAGE');
    setEtapeSondage(0);
    setResultatsSondage({});
  };

  const lancerModeDivertissement = () => {
    setModeChat('DIVERTISSEMENT');
    setEtapeDivertissement(0);
    setResultatsDivertissement({});
  };

  const lancerModeSupport = () => setModeChat('SUPPORT');
  const lancerModeNumerosUtiles = () => setModeChat('NUMEROS_UTILES');
  const lancerModeCartographie = () => setModeChat('CARTOGRAPHIE');

  const ouvrirCadeauSecretSurRubrique = (rubriqueId = 'ACCUEIL') => {
    setModalChatbotOuvert(true);
    if (rubriqueId === 'SONDAGE') return lancerModeSondage();
    if (rubriqueId === 'DIVERTISSEMENT') return lancerModeDivertissement();
    if (rubriqueId === 'ASTUCES') return lancerModeAstuces();
    if (rubriqueId === 'SUPPORT') return lancerModeSupport();
    if (rubriqueId === 'NUMEROS_UTILES') return lancerModeNumerosUtiles();
    if (rubriqueId === 'CARTOGRAPHIE') return lancerModeCartographie();
    setModeChat('ACCUEIL');
  };

  const soumettreReponseSondage = (valeur) => {
    const qCourante = questionsSondage[etapeSondage];
    setResultatsSondage((prev) => ({ ...prev, [qCourante.id]: valeur }));
    if (etapeSondage + 1 < questionsSondage.length) {
      setEtapeSondage(etapeSondage + 1);
    } else {
      setModeChat('SONDAGE_VALIDE');
    }
  };

  const soumettreReponseDivertissement = (valeur) => {
    const dCourante = questionsDivertissement[etapeDivertissement];
    setResultatsDivertissement((prev) => ({ ...prev, [dCourante.id]: valeur }));
    if (etapeDivertissement + 1 < questionsDivertissement.length) {
      setEtapeDivertissement(etapeDivertissement + 1);
    } else {
      setModeChat('DIVERTISSEMENT_VALIDE');
    }
  };

  const soumettreMessageSupport = (e) => {
    e.preventDefault();
    if (!saisieMessage.trim()) return;
    const texteSaisi = saisieMessage;
    setSaisieMessage('');
    setMessagesSupport((prev) => [...prev, { expediteur: 'client', texte: texteSaisi }]);
    setTimeout(() => {
      let reponseBot = "Contactez notre service client par WhatsApp ou via le bouton d'appel en haut de page.";
      const texteMin = texteSaisi.toLowerCase();
      if (texteMin.includes('billet') || texteMin.includes('pass') || texteMin.includes('ticket')) {
        reponseBot = "🎟️ **Billetterie & Pass :** Retrouvez notre hub dédié juste sous la bannière pour accéder à la billetterie et aux prochains services.";
      } else if (texteMin.includes('module') || texteMin.includes('service')) {
        reponseBot = "📦 **Nos modules :**\n1. Boutique & Caisse (✅)\n2. Livraison & Flotte (✅)\n3. Tontine & Épargne (✅)\n4. Électorat (✅)\n5. Logistique / Parcs logistiques (Bientôt)\n6. Immobilier / Logements (Bientôt)";
      } else if (texteMin.includes('prix') || texteMin.includes('tarif')) {
        reponseBot = "💰 Les options de diffusion publicitaire débutent à 300 XAF/jour.";
      }
      setMessagesSupport((prev) => [...prev, { expediteur: 'bot', texte: reponseBot }]);
    }, 800);
  };

  const ouvrirBilletterieOfficielle = () => {
    if (typeof onOuvrirBilletterie === 'function') {
      onOuvrirBilletterie();
      return;
    }
    if (typeof onSelectionnerServiceHub === 'function') {
      onSelectionnerServiceHub(SERVICE_BILLETTERIE_ACTIF);
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.assign('/billetterie');
    }
  };

  const declencherServiceHub = (service) => {
    if (!service) return;
    if (typeof onSelectionnerServiceHub === 'function') {
      onSelectionnerServiceHub(service);
      return;
    }
    if (service.id === 'billetterie') {
      ouvrirBilletterieOfficielle();
      return;
    }
    if (service.href && typeof window !== 'undefined') {
      window.location.assign(service.href);
      return;
    }
    setServiceHubSelectionne(service);
  };

  const [emailConnecte, setEmailConnecte] = useState('');
  const [roleUtilisateurConnecte, setRoleUtilisateurConnecte] = useState('');
  const [entrepriseActiveId, setEntrepriseActiveId] = useState(entrepriseId || '4TS-290136');

  useEffect(() => {
    if (entrepriseId) {
      setEntrepriseActiveId(entrepriseId);
    }
  }, [entrepriseId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (modeClientScan) {
      setEmailConnecte('');
      setRoleUtilisateurConnecte('CLIENT_QR');
      return;
    }

    const emailLocal = String(localStorage.getItem('emailConnecte') || '').trim();
    let emailDetecte = emailLocal;

    let roleDetecte = String(
      localStorage.getItem('roleConnecte') ||
      localStorage.getItem('role_connecte') ||
      localStorage.getItem('nom_role') ||
      ''
    ).trim().toUpperCase();

    const rawUser = localStorage.getItem('utilisateur_connecte');
    if (rawUser) {
      try {
        const parsedUser = JSON.parse(rawUser);
        const roleObj = String(parsedUser?.nom_role || parsedUser?.role || '')
          .trim()
          .toUpperCase();
        if (roleObj) roleDetecte = roleObj;
        if (!emailDetecte && parsedUser?.email) {
          emailDetecte = String(parsedUser.email).trim();
        }
      } catch (e) {}
    }

    setEmailConnecte(emailDetecte);
    setRoleUtilisateurConnecte(roleDetecte);
  }, [entrepriseId, modeClientScan]);

  useEffect(() => {
    if (modeClientScan) return;
    let actif = true;
    async function verifierRoleUtilisateurBase() {
      const emailNorm = String(emailConnecte || '').trim().toLowerCase();
      if (!emailNorm || emailNorm === SUPER_ADMIN_EMAIL || !entrepriseActiveId) return;

      try {
        const { data, error } = await supabase
          .from('utilisateurs')
          .select('nom_role, role')
          .eq('id_entreprise', entrepriseActiveId)
          .ilike('email', emailNorm)
          .maybeSingle();

        if (!actif || error || !data) return;
        const roleBase = String(data.nom_role || data.role || '').trim().toUpperCase();
        if (roleBase) {
          setRoleUtilisateurConnecte((prev) => prev || roleBase);
        }
      } catch (e) {}
    }

    verifierRoleUtilisateurBase();
    return () => {
      actif = false;
    };
  }, [emailConnecte, entrepriseActiveId, modeClientScan]);

  const emailActuel = String(emailConnecte || '').toLowerCase().trim();
  const roleActuelNorm = String(roleUtilisateurConnecte || '').toUpperCase().trim();
  const estSuperAdmin = !modeClientScan && emailActuel === SUPER_ADMIN_EMAIL;
  const estAdministrateurRole = !modeClientScan && roleActuelNorm === 'ADMINISTRATEUR';
  const peutGererAnnonces = estSuperAdmin || estAdministrateurRole;

  useEffect(() => {
    if (!estSuperAdmin && modalAdminReseauxOuvert) {
      setModalAdminReseauxOuvert(false);
    }
  }, [estSuperAdmin, modalAdminReseauxOuvert]);

  const [liensReseauxSociaux, setLiensReseauxSociaux] = useState(LIENS_PAR_DEFAUT);

  useEffect(() => {
    let actif = true;

    async function chargerLiensSecurises() {
      let liensLocaux = null;
      if (typeof window !== 'undefined') {
        const liensSauves =
          localStorage.getItem(`4ts_reseaux_sociaux_officiels_${entrepriseActiveId}`) ||
          localStorage.getItem('4ts_reseaux_sociaux_officiels');
        if (liensSauves) {
          try {
            const parsed = JSON.parse(liensSauves);
            if (parsed && typeof parsed === 'object') {
              liensLocaux = parsed;
              if (actif) {
                setLiensReseauxSociaux((prev) => ({ ...prev, ...parsed }));
              }
            }
          } catch (e) {}
        }
      }

      try {
        const { data, error } = await supabase
          .from('entreprises')
          .select('liens_reseaux')
          .eq('id_entreprise', entrepriseActiveId)
          .maybeSingle();

        if (!actif || error || !data?.liens_reseaux || typeof data.liens_reseaux !== 'object') {
          return;
        }

        const nettoyesDistants = Object.fromEntries(
          Object.entries(data.liens_reseaux).filter(([, val]) => typeof val === 'string' && val.trim() !== '')
        );

        const fusion = {
          ...LIENS_PAR_DEFAUT,
          ...nettoyesDistants,
          ...(liensLocaux || {})
        };

        setLiensReseauxSociaux(fusion);
      } catch (e) {
        console.warn("Chargement distant des liens réseaux indisponible, conservation des valeurs figées.");
      }
    }

    chargerLiensSecurises();
    return () => {
      actif = false;
    };
  }, [entrepriseActiveId]);

  const [fbInput, setFbInput] = useState('');
  const [tkInput, setTkInput] = useState('');
  const [ytInput, setYtInput] = useState('');
  const [instaInput, setInstaInput] = useState('');
  const [waInput, setWaInput] = useState('');
  const [telInput, setTelInput] = useState('');

  useEffect(() => {
    if (modalAdminReseauxOuvert && estSuperAdmin) {
      setFbInput(liensReseauxSociaux.facebook || '');
      setTkInput(liensReseauxSociaux.tiktok || '');
      setYtInput(liensReseauxSociaux.youtube || '');
      setInstaInput(liensReseauxSociaux.instagram || '');
      setWaInput(liensReseauxSociaux.whatsapp || '');
      setTelInput(liensReseauxSociaux.telephone || liensReseauxSociaux.whatsapp || '+237600000000');
    }
  }, [modalAdminReseauxOuvert, estSuperAdmin, liensReseauxSociaux]);

  const sauvegarderLiensReseaux = async (e) => {
    e.preventDefault();
    if (!estSuperAdmin) return;

    const whatsappPropre = waInput.trim() || LIENS_PAR_DEFAUT.whatsapp;
    const telephonePropre = telInput.trim() || whatsappPropre;

    const nouveauxLiens = {
      facebook: fbInput.trim() || LIENS_PAR_DEFAUT.facebook,
      tiktok: tkInput.trim() || LIENS_PAR_DEFAUT.tiktok,
      youtube: ytInput.trim() || LIENS_PAR_DEFAUT.youtube,
      instagram: instaInput.trim() || LIENS_PAR_DEFAUT.instagram,
      whatsapp: whatsappPropre,
      telephone: telephonePropre
    };

    setLiensReseauxSociaux(nouveauxLiens);
    setModalAdminReseauxOuvert(false);

    if (typeof window !== 'undefined') {
      localStorage.setItem(`4ts_reseaux_sociaux_officiels_${entrepriseActiveId}`, JSON.stringify(nouveauxLiens));
      localStorage.setItem('4ts_reseaux_sociaux_officiels', JSON.stringify(nouveauxLiens));
    }

    setModalAlerteMessage({
      titre: "SUCCÈS DE LA SYNCHRONISATION",
      texte: "✅ Contacts et liens réseaux figés et enregistrés avec succès !",
      succes: true
    });

    try {
      const { error } = await supabase
        .from('entreprises')
        .update({ liens_reseaux: nouveauxLiens })
        .eq('id_entreprise', entrepriseActiveId);

      if (error) throw error;
    } catch (err) {
      console.warn("Erreur sauvegarde Supabase liens :", err);
      setModalAlerteMessage({
        titre: "AVERTISSEMENT DE STOCKAGE",
        texte: "⚠️ Vos liens restent figés sur cet appareil. Vérifiez la colonne 'liens_reseaux' ou les droits RLS sur la table entreprises dans Supabase pour la synchronisation distante.",
        succes: false
      });
    }
  };

  const whatsappNumeroHref = (liensReseauxSociaux.whatsapp || LIENS_PAR_DEFAUT.whatsapp).replace(/[^0-9]/g, '');
  const telephoneAppelHref = (liensReseauxSociaux.telephone || liensReseauxSociaux.whatsapp || LIENS_PAR_DEFAUT.telephone).trim();
  const lienFacebookHref = liensReseauxSociaux.facebook || LIENS_PAR_DEFAUT.facebook;
  const lienTiktokHref = liensReseauxSociaux.tiktok || LIENS_PAR_DEFAUT.tiktok;
  const lienYoutubeHref = liensReseauxSociaux.youtube || LIENS_PAR_DEFAUT.youtube;

  const [titreAnnonce, setTitreAnnonce] = useState('');
  const [descAnnonce, setDescAnnonce] = useState('');
  const [badgeAnnonce, setBadgeAnnonce] = useState('PROMO OFFICIELLE');
  const [whatsappAnnonce, setWhatsappAnnonce] = useState('');
  const [facebookAnnonce, setFacebookAnnonce] = useState('');
  const [tiktokAnnonce, setTiktokAnnonce] = useState('');
  const [youtubeAnnonce, setYoutubeAnnonce] = useState('');
  const [dureeOption, setDureeOption] = useState('24');
  const [visuelPreview, setVisuelPreview] = useState(null);

  const reinitialiserFormulaireAnnonce = () => {
    setAnnonceEnEdition(null);
    setTitreAnnonce('');
    setDescAnnonce('');
    setBadgeAnnonce('PROMO OFFICIELLE');
    setWhatsappAnnonce('');
    setFacebookAnnonce('');
    setTiktokAnnonce('');
    setYoutubeAnnonce('');
    setDureeOption('24');
    setVisuelPreview(null);
  };

  const ouvrirCreationAnnonce = () => {
    setMenuOptionsAnnonceOuvert(false);
    reinitialiserFormulaireAnnonce();
    setBadgeAnnonce('ANNONCE SPONSORISÉE');
    setModalAnnonceOuvert(true);
  };

  const ouvrirModificationAnnonce = (annonce) => {
    setMenuOptionsAnnonceOuvert(false);
    if (!annonce) return;

    const estProprietaire = Boolean(
      annonce.entreprise_id &&
      String(annonce.entreprise_id).trim() === String(entrepriseActiveId || '').trim()
    );

    if (!estSuperAdmin && !estProprietaire) {
      setModalAlerteMessage({
        titre: 'MODIFICATION NON AUTORISÉE',
        texte: '🔒 Vous ne pouvez modifier que les annonces publiées par votre propre entreprise.',
        succes: false
      });
      return;
    }

    setAnnonceEnEdition(annonce);
    setTitreAnnonce(annonce.titre || '');
    setDescAnnonce(annonce.description || '');
    setBadgeAnnonce(annonce.badge || 'PROMO OFFICIELLE');
    setWhatsappAnnonce(annonce.whatsapp || '');
    setFacebookAnnonce(annonce.facebook || '');
    setTiktokAnnonce(annonce.tiktok || '');
    setYoutubeAnnonce(annonce.youtube || '');
    setDureeOption('24');
    setVisuelPreview(annonce.visuel || null);
    setModalAnnonceOuvert(true);
  };

  const executerSuppressionAnnonce = async (annonce) => {
    if (!annonce || !annonce.id) return;

    const anciennesBannieres = [...bannières];
    const ancienIndex = banniereIndex;

    setSuppressionEnCours(true);
    setBannières((prev) => {
      const restantes = prev.filter((item) => String(item.id) !== String(annonce.id));
      if (restantes.length === 0) {
        setBanniereIndex(0);
        return [banniereParDefaut];
      }
      setBanniereIndex((idxActuel) => Math.min(idxActuel, restantes.length - 1));
      return restantes;
    });

    setModalAlerteMessage({
      titre: 'ANNONCE SUPPRIMÉE',
      texte: '🗑️ Votre annonce a été supprimée.',
      succes: true
    });

    try {
      let requeteDelete = supabase.from('bannieres').delete().eq('id', annonce.id);
      if (!estSuperAdmin && annonce.entreprise_id) {
        requeteDelete = requeteDelete.eq('entreprise_id', annonce.entreprise_id);
      }

      const { data: deletedRows, error } = await requeteDelete.select();
      if (error) throw error;

      if (!Array.isArray(deletedRows) || deletedRows.length === 0) {
        throw new Error(
          "Aucune ligne supprimée dans Supabase (vérifiez les droits d'accès RLS sur DELETE de la table « bannieres »)."
        );
      }
    } catch (err) {
      console.warn("Erreur suppression annonce", err);
      setBannières(anciennesBannieres);
      setBanniereIndex(ancienIndex);

      const estRls =
        (typeof err?.message === 'string' && err.message.toLowerCase().includes('row-level security')) ||
        err?.code === '42501';

      const detailMessage = estRls
        ? "Accès refusé par la sécurité Supabase (RLS) sur la table « bannieres » pour la suppression."
        : err?.message || "Impossible de supprimer l'annonce pour le moment.";

      setModalAlerteMessage({
        titre: 'ERREUR DE SUPPRESSION',
        texte: `⚠️ ${detailMessage}`,
        succes: false
      });
    } finally {
      setSuppressionEnCours(false);
    }
  };

  const supprimerAnnonceProprietaire = (annonce) => {
    setMenuOptionsAnnonceOuvert(false);
    if (!annonce || !annonce.id) return;

    const estProprietaire = Boolean(
      annonce.entreprise_id &&
      String(annonce.entreprise_id).trim() === String(entrepriseActiveId || '').trim()
    );

    if (!estSuperAdmin && !estProprietaire) {
      setModalAlerteMessage({
        titre: 'SUPPRESSION NON AUTORISÉE',
        texte: '🔒 Vous ne pouvez supprimer que les annonces publiées par votre propre entreprise.',
        succes: false
      });
      return;
    }

    setEstEnPause(true);
    setModalConfirmationSuppression({
      annonce,
      titre: annonce.titre || 'Cette annonce'
    });
  };

  const calculerTarifAnnonce = () => {
    const heures = parseInt(dureeOption);
    const tarifBaseParJour = 300;
    let jours = heures / 24;
    if (jours < 1) jours = 1;
    const totalBrut = jours * tarifBaseParJour;
    let reduction = 0;
    if (jours >= 30) reduction = 0.10;
    else if (jours >= 7) reduction = 0.05;
    const totalFinal = Math.round(totalBrut * (1 - reduction));
    return { jours, totalBrut, reductionPercent: reduction * 100, totalFinal };
  };

  const infoTarif = calculerTarifAnnonce();

  const gererChangementVisuel = (e) => {
    const fichier = e.target.files?.[0];
    if (fichier) {
      const lecteur = new FileReader();
      lecteur.onloadend = () => setVisuelPreview(lecteur.result);
      lecteur.readAsDataURL(fichier);
    }
  };

  const banniereParDefaut = {
    id: 'default-ecosysteme',
    type: 'ECOSYSTEME',
    entreprise_id: null,
    titre: '🚀 4TS SUITE MANAGER : VOTRE ÉCOSYSTÈME GLOBAL',
    description: 'Pilotez l’ensemble de vos activités grâce à une suite complète : Module Boutique, Module Livraison, Module Tontine, Module Électorat et bientôt Logistique & Immobilier.',
    couleur: 'from-slate-900 via-red-950 to-slate-950',
    badge: 'PROMO OFFICIELLE'
  };

  const [bannières, setBannières] = useState([banniereParDefaut]);

  const chargerBannièresSupabase = async (annoncePrioritaireId = null) => {
    try {
      const { data, error } = await supabase
        .from('bannieres')
        .select('*')
        .eq('is_active', true)
        .order('id', { ascending: false });

      if (error) {
        console.warn("Erreur chargement Supabase", error);
        return { ok: false, error, items: [] };
      }

      const maintenant = Date.now();
      const annoncesActives = (data || []).filter(
        (item) => !item.expire_at || Number(item.expire_at) > maintenant
      );

      if (annoncesActives.length > 0) {
        setBannières(annoncesActives);
        if (annoncePrioritaireId) {
          const indexTrouve = annoncesActives.findIndex((b) => String(b.id) === String(annoncePrioritaireId));
          setBanniereIndex(indexTrouve >= 0 ? indexTrouve : 0);
        } else {
          setBanniereIndex((prev) => Math.min(prev, annoncesActives.length - 1));
        }
      } else {
        setBannières([banniereParDefaut]);
        setBanniereIndex(0);
      }

      return { ok: true, count: annoncesActives.length, items: annoncesActives };
    } catch (err) {
      console.warn("Erreur chargement Supabase", err);
      return { ok: false, error: err, items: [] };
    }
  };

  useEffect(() => {
    chargerBannièresSupabase();
  }, []);

  useEffect(() => {
    if (estEnPause || menuOptionsAnnonceOuvert || modalConfirmationSuppression || modalAnnonceOuvert || bannières.length <= 1) return;
    const interval = setInterval(() => {
      setBanniereIndex((prev) => (prev + 1) % bannières.length);
    }, 4000);
    return () => clearInterval(interval);
  }, [bannières.length, estEnPause, menuOptionsAnnonceOuvert, modalConfirmationSuppression, modalAnnonceOuvert]);

  useEffect(() => {
    setMenuOptionsAnnonceOuvert(false);
  }, [banniereIndex]);

  const handleTouchStart = (e) => {
    setEstEnPause(true);
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e) => {
    touchEndX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    setEstEnPause(false);
    const distance = touchStartX.current - touchEndX.current;
    const minSwipeDistance = 50;

    if (Math.abs(distance) > minSwipeDistance) {
      if (distance > 0) {
        setBanniereIndex((prev) => (prev + 1) % bannières.length);
      } else {
        setBanniereIndex((prev) => (prev - 1 + bannières.length) % bannières.length);
      }
    }
  };

  const soumettreAnnonce = async (e) => {
    e.preventDefault();
    if (enregistrementEnCours) return;

    const titreNet = titreAnnonce.trim().toUpperCase();
    const descNet = descAnnonce.trim();

    if (!titreNet || !descNet) {
      setModalAlerteMessage({
        titre: 'CHAMPS REQUIS',
        texte: 'Veuillez remplir au moins le titre et la description de l’annonce.',
        succes: false
      });
      return;
    }

    const estModification = Boolean(annonceEnEdition && annonceEnEdition.id);
    const estProprietaireEdition = Boolean(
      annonceEnEdition &&
      annonceEnEdition.entreprise_id &&
      String(annonceEnEdition.entreprise_id).trim() === String(entrepriseActiveId || '').trim()
    );

    if (estModification && !estSuperAdmin && !estProprietaireEdition) {
      setModalAlerteMessage({
        titre: 'ACCÈS REFUSÉ',
        texte: '🔒 Cette annonce appartient à une autre entreprise : modification interdite.',
        succes: false
      });
      return;
    }

    const expirationMS = parseInt(dureeOption, 10) * 3600 * 1000;
    const expireAt = Date.now() + expirationMS;
    const anciennesBannieres = [...bannières];
    const ancienIndex = banniereIndex;

    setEnregistrementEnCours(true);

    try {
      if (estModification) {
        const expireAtMisAJour = annonceEnEdition.expire_at ?? expireAt;

        const miseAJourAnnonceDB = {
          titre: titreNet,
          description: descNet,
          badge: (badgeAnnonce || annonceEnEdition.badge || 'PROMO OFFICIELLE').trim(),
          visuel: visuelPreview || null,
          whatsapp: whatsappAnnonce.trim() || null,
          facebook: facebookAnnonce.trim() || null,
          tiktok: tiktokAnnonce.trim() || null,
          youtube: youtubeAnnonce.trim() || null,
          expire_at: expireAtMisAJour,
          is_active: true
        };

        setBannières((prev) =>
          prev.map((item) =>
            String(item.id) === String(annonceEnEdition.id)
              ? { ...item, ...miseAJourAnnonceDB }
              : item
          )
        );
        const indexCible = bannières.findIndex((item) => String(item.id) === String(annonceEnEdition.id));
        if (indexCible >= 0) {
          setBanniereIndex(indexCible);
        }

        const idCible = annonceEnEdition.id;
        setModalAnnonceOuvert(false);
        reinitialiserFormulaireAnnonce();

        setModalAlerteMessage({
          titre: 'ANNONCE MODIFIÉE AVEC SUCCÈS',
          texte: '✅ Votre annonce a été mise à jour instantanément.',
          succes: true
        });

        let requeteUpdate = supabase
          .from('bannieres')
          .update(miseAJourAnnonceDB)
          .eq('id', idCible);

        if (!estSuperAdmin && annonceEnEdition.entreprise_id) {
          requeteUpdate = requeteUpdate.eq('entreprise_id', annonceEnEdition.entreprise_id);
        }

        const { data: updatedData, error } = await requeteUpdate.select();
        if (error) throw error;

        if (Array.isArray(updatedData) && updatedData.length > 0) {
          const ligneConfirmee = updatedData[0];
          setBannières((prev) =>
            prev.map((item) =>
              String(item.id) === String(idCible) ? { ...item, ...ligneConfirmee } : item
            )
          );
        }
        return;
      }

      const nouvelleAnnonceDB = {
        type: 'ANNONCE_PERSO',
        entreprise_id: entrepriseActiveId,
        titre: titreNet,
        description: descNet,
        badge: (badgeAnnonce || 'ANNONCE SPONSORISÉE').trim(),
        couleur: 'from-amber-950 via-slate-900 to-red-950',
        visuel: visuelPreview || null,
        whatsapp: whatsappAnnonce.trim() || null,
        facebook: facebookAnnonce.trim() || null,
        tiktok: tiktokAnnonce.trim() || null,
        youtube: youtubeAnnonce.trim() || null,
        expire_at: expireAt,
        is_active: true
      };

      const tempId = `temp-${Date.now()}`;
      const annonceTemporaire = { id: tempId, ...nouvelleAnnonceDB };

      setBannières((prev) => [annonceTemporaire, ...prev]);
      setBanniereIndex(0);
      setModalAnnonceOuvert(false);
      reinitialiserFormulaireAnnonce();

      setModalAlerteMessage({
        titre: 'ANNONCE DIFFUSÉE AVEC SUCCÈS',
        texte: `✅ Annonce publiée instantanément ! Montant réglé : ${infoTarif.totalFinal} XAF.`,
        succes: true
      });

      const { data: insertedData, error } = await supabase
        .from('bannieres')
        .insert([nouvelleAnnonceDB])
        .select();

      if (error) throw error;

      const annonceInseree = Array.isArray(insertedData) ? insertedData[0] : insertedData;
      if (annonceInseree && annonceInseree.id) {
        setBannières((prev) =>
          prev.map((item) => (item.id === tempId ? annonceInseree : item))
        );
      }
    } catch (err) {
      console.warn("Erreur enregistrement annonce", err);
      setBannières(anciennesBannieres);
      setBanniereIndex(ancienIndex);

      const estRls =
        (typeof err?.message === 'string' && err.message.toLowerCase().includes('row-level security')) ||
        err?.code === '42501';

      let detailMessage = '';
      if (estRls) {
        detailMessage = "Accès refusé par la sécurité Supabase (RLS) sur la table « bannieres ». Vérifiez la politique d'insertion/modification dans Supabase ou votre session utilisateur.";
      } else if (err?.message) {
        detailMessage = err.message;
      } else if (err?.details) {
        detailMessage = err.details;
      } else {
        const serialized = JSON.stringify(err || {});
        detailMessage = serialized && serialized !== '{}'
          ? serialized
          : "Erreur réseau ou réponse Supabase vide ({}). Vérifiez la connexion à Supabase et la structure de la table « bannieres » (colonnes et RLS).";
      }

      setModalAlerteMessage({
        titre: 'ERREUR DE DIFFUSION',
        texte: `⚠️ Impossible d'enregistrer l'annonce : ${detailMessage}`,
        succes: false
      });
    } finally {
      setEnregistrementEnCours(false);
    }
  };

  const banniereActuelle = bannières[banniereIndex] || bannières[0];
  const estBanniereParDefaut = Boolean(
    banniereActuelle && banniereActuelle.id === 'default-ecosysteme'
  );
  const estAnnonceEntreprise = Boolean(
    banniereActuelle &&
    banniereActuelle.type === 'ANNONCE_PERSO' &&
    banniereActuelle.entreprise_id
  );
  const estProprietaireAnnonce = Boolean(
    estAnnonceEntreprise &&
    String(banniereActuelle.entreprise_id).trim() === String(entrepriseActiveId || '').trim()
  );
  const peutAfficherBoutonOptionAnnonce = Boolean(
    !modeClientScan &&
    banniereActuelle &&
    !estBanniereParDefaut &&
    (estSuperAdmin || (peutGererAnnonces && estProprietaireAnnonce))
  );

  const carteGuideCourante = CARTES_GUIDE_FORMATION_3D[carteGuideIndex];
  const carteGuideSuivante =
    CARTES_GUIDE_FORMATION_3D[(carteGuideIndex + 1) % CARTES_GUIDE_FORMATION_3D.length];

  return (
    <div className="space-y-4 font-sans text-xs pb-16">

      {/* ================= 1A. BANDE DÉDIÉE : NOUS CONTACTER ================= */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-950 border border-blue-900/60 rounded-2xl p-4 sm:p-5 shadow-xl text-white flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="w-11 h-11 rounded-2xl bg-blue-600/30 border border-blue-400/40 flex items-center justify-center text-xl shrink-0 shadow-inner">
            🎧
          </div>
          <div>
            <h4 className="font-black uppercase text-xs sm:text-sm tracking-wide text-cyan-300">Nous Contacter</h4>
            <p className="text-[10px] text-slate-300 font-medium">Service client disponible pour tous par WhatsApp, appel ou Chatbot.</p>
          </div>
        </div>

        <div className="flex items-center justify-center sm:justify-end gap-2.5 w-full sm:w-auto flex-wrap shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-blue-900/50">
          <a
            href={`https://wa.me/${whatsappNumeroHref}`}
            target="_blank"
            rel="noopener noreferrer"
            title="WhatsApp"
            className="w-10 h-10 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl flex items-center justify-center shadow-[0_3px_0_#065f46] active:translate-y-[2px] transition transform hover:scale-105 shrink-0"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
              <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01C17.18 3.03 14.69 2 12.04 2zM12.04 20.12c-1.42 0-2.8-.38-4.02-1.11l-.29-.17-3.03.8.81-2.95-.19-.31c-.79-1.25-1.21-2.71-1.21-4.22 0-4.41 3.59-8 8-8s8 3.59 8 8c0 2.14-.83 4.15-2.34 5.66-1.51 1.51-3.52 2.34-5.63 2.34zm4.41-5.96c-.24-.12-1.42-.7-1.64-.78-.22-.08-.38-.12-.54.12-.16.24-.62.78-.76.94-.14.16-.28.18-.52.06-.24-.12-1.01-.37-1.93-1.19-.71-.63-1.19-1.42-1.33-1.66-.14-.24-.01-.37.1-.49.1-.1.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.54-1.31-.74-1.8-.2-.48-.4-.42-.54-.42h-.46c-.16 0-.42.06-.64.3-.22.24-.84.82-.84 2s.86 2.31.98 2.47c.12.16 1.69 2.58 4.1 3.62.58.25 1.03.4 1.38.51.58.18 1.11.16 1.53.1.47-.07 1.42-.58 1.62-1.14.2-.56.2-1.04.14-1.14-.06-.1-.22-.16-.46-.28z"/>
            </svg>
          </a>

          <a
            href={`tel:${telephoneAppelHref}`}
            title="Appeler"
            className="w-10 h-10 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl flex items-center justify-center shadow-[0_3px_0_#065f46] active:translate-y-[2px] transition transform hover:scale-105 shrink-0"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
              <path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/>
            </svg>
          </a>

          <button
            type="button"
            onClick={() => ouvrirCadeauSecretSurRubrique('SUPPORT')}
            className="h-10 px-3.5 rounded-xl bg-cyan-950/90 hover:bg-cyan-900 text-cyan-200 border border-cyan-400/40 font-black text-[10px] uppercase tracking-wider shadow-md transition flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <span>💬</span>
            <span>Chatbot</span>
          </button>
        </div>
      </div>

      {/* ================= 1B. CARTE 3D ÉPURÉE : COFFRE BONUS GRATUIT ================= */}
      <div className="w-full [perspective:1100px]">
        <div
          role="button"
          tabIndex={0}
          onClick={() => ouvrirCadeauSecretSurRubrique('ACCUEIL')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              ouvrirCadeauSecretSurRubrique('ACCUEIL');
            }
          }}
          className="group relative w-full overflow-hidden rounded-2xl border border-amber-400/60 hover:border-amber-300 bg-gradient-to-r from-[#2c1228] via-[#1c1338] to-[#0d1630] p-4 sm:p-5 text-white shadow-[0_6px_0_rgba(120,53,15,0.85),0_14px_26px_rgba(245,158,11,0.16)] hover:-translate-y-0.5 active:translate-y-[3px] active:shadow-[0_2px_0_rgba(120,53,15,0.85)] transition-all duration-200 cursor-pointer select-none flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 sm:w-13 sm:h-13 rounded-2xl bg-gradient-to-tr from-amber-400 via-orange-500 to-rose-500 text-slate-950 flex items-center justify-center text-2xl shrink-0 shadow-[0_4px_0_rgba(124,45,18,0.85)] group-hover:scale-105 transition">
              🎁
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bg-amber-300 text-slate-950 text-[8.5px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Accès libre
                </span>
                <h3 className="text-sm sm:text-base font-black uppercase tracking-wide text-amber-200">
                  Coffre bonus gratuit
                </h3>
              </div>
              <p className="text-[11px] text-slate-200 font-medium leading-snug">
                À l&apos;intérieur : jeux, quiz, astuces beauté, cartes 237, sondages et numéros d&apos;urgence.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              ouvrirCadeauSecretSurRubrique('ACCUEIL');
            }}
            className="self-start sm:self-center shrink-0 bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400 hover:brightness-110 text-slate-950 font-black px-4 py-2.5 rounded-xl text-[10.5px] uppercase tracking-wider shadow-[0_4px_0_rgba(124,45,18,0.85)] active:translate-y-[2px] flex items-center gap-1.5 cursor-pointer transition"
          >
            <span>Ouvrir</span>
            <span>→</span>
          </button>
        </div>
      </div>

      {/* ================= 2. BANNIÈRE DÉFILANTE PRINCIPALE (TAILLE FIXE VERROUILLÉE) ================= */}
      <div
        onMouseEnter={() => setEstEnPause(true)}
        onMouseLeave={() => setEstEnPause(false)}
        onMouseDown={() => setEstEnPause(true)}
        onMouseUp={() => setEstEnPause(false)}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative w-full h-[215px] sm:h-[225px] overflow-hidden rounded-2xl shadow-xl border border-slate-800 bg-slate-950 text-white p-5 sm:p-6 transition-colors duration-700 select-none cursor-grab active:cursor-grabbing shrink-0"
      >
        <div className={`absolute inset-0 w-full h-full bg-gradient-to-r ${banniereActuelle?.couleur || 'from-slate-900 via-red-950 to-slate-950'} opacity-90 transition-all duration-700`}></div>

        {banniereActuelle?.visuel && (
          <div className="absolute inset-0 w-full h-full z-0 opacity-35 pointer-events-none overflow-hidden">
            <img
              src={banniereActuelle.visuel}
              alt="Visuel Annonce"
              className="w-full h-full object-cover object-center"
            />
          </div>
        )}

        <div className="relative z-10 flex flex-col justify-between h-full w-full overflow-hidden">
          <div className="flex justify-between items-center gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="bg-red-600 text-white text-[9px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider shadow-md truncate">
                {banniereActuelle?.badge || 'INFO'} {(estEnPause || menuOptionsAnnonceOuvert || modalConfirmationSuppression) && '⏸️'}
              </span>

              {peutAfficherBoutonOptionAnnonce && (
                <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={suppressionEnCours}
                    onClick={() => {
                      setEstEnPause(true);
                      setMenuOptionsAnnonceOuvert((prev) => !prev);
                    }}
                    className="bg-slate-900/90 hover:bg-slate-800 text-amber-300 border border-amber-400/50 font-black px-2.5 py-1 rounded-full text-[9px] uppercase shadow-md transition flex items-center gap-1"
                  >
                    <span>⋮</span>
                    <span>{suppressionEnCours ? 'Suppression...' : 'Options'}</span>
                  </button>

                  {menuOptionsAnnonceOuvert && (
                    <div className="absolute left-0 mt-1.5 w-44 bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 py-1 z-30 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => ouvrirModificationAnnonce(banniereActuelle)}
                        className="w-full text-left px-3 py-2 hover:bg-amber-50 text-slate-900 flex items-center gap-2 transition"
                      >
                        <span>✏️</span>
                        <span>Modifier l'annonce</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => supprimerAnnonceProprietaire(banniereActuelle)}
                        className="w-full text-left px-3 py-2 hover:bg-red-50 text-red-600 flex items-center gap-2 border-t border-slate-100 transition"
                      >
                        <span>🗑️</span>
                        <span>Supprimer l'annonce</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-1.5 shrink-0">
              {bannières.map((_, idx) => (
                <button
                  key={idx}
                  onClick={(e) => { e.stopPropagation(); setBanniereIndex(idx); }}
                  className={`h-2 rounded-full transition-all duration-300 ${idx === banniereIndex ? 'w-6 bg-white' : 'w-2 bg-white/40'}`}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1.5 overflow-hidden my-auto py-1">
            <h2 className="text-sm sm:text-base font-black uppercase tracking-wide drop-shadow-md line-clamp-1">
              {banniereActuelle?.titre}
            </h2>
            <p className="text-[11px] text-slate-200 font-medium max-w-2xl leading-relaxed line-clamp-2">
              {banniereActuelle?.description}
            </p>

            {(banniereActuelle?.whatsapp || banniereActuelle?.facebook || banniereActuelle?.tiktok || banniereActuelle?.youtube) && (
              <div className="pt-1 flex items-center gap-2 flex-nowrap overflow-x-auto no-scrollbar">
                {banniereActuelle?.whatsapp && (
                  <a href={`https://wa.me/${banniereActuelle.whatsapp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="bg-emerald-600 text-white px-2.5 py-1 rounded-xl font-black text-[9.5px] shrink-0">💬 WhatsApp</a>
                )}
                {banniereActuelle?.facebook && (
                  <a href={banniereActuelle.facebook} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="bg-blue-600 text-white px-2.5 py-1 rounded-xl font-black text-[9.5px] shrink-0">f Facebook</a>
                )}
                {banniereActuelle?.tiktok && (
                  <a href={banniereActuelle.tiktok} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="bg-slate-900 text-white px-2.5 py-1 rounded-xl font-black text-[9.5px] shrink-0">tk TikTok</a>
                )}
                {banniereActuelle?.youtube && (
                  <a href={banniereActuelle.youtube} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="bg-red-600 text-white px-2.5 py-1 rounded-xl font-black text-[9.5px] shrink-0">▶ YouTube</a>
                )}
              </div>
            )}
          </div>

          <div className="pt-1 flex items-center justify-between gap-2 shrink-0">
            <span className="text-[9px] text-slate-300 font-bold italic truncate">💡 Glissez vers la gauche/droite ou maintenez pour faire pause.</span>
            {!modeClientScan && peutGererAnnonces && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); ouvrirCreationAnnonce(); }}
                className="bg-white hover:bg-slate-100 text-slate-950 font-black px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-lg sm:rounded-xl text-[9px] sm:text-[10px] uppercase shadow-lg transition shrink-0 whitespace-nowrap"
              >
                ✨ Diffuser mon annonce
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ================= 2B. BANDE HUB BILLETTERIE (1 CARTE ACTIVE + 1 CARTE EN PRODUCTION) ================= */}
      <div className="relative overflow-hidden rounded-2xl border border-indigo-400/35 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-4 sm:p-5 text-white shadow-xl space-y-3.5">
        <div className="pointer-events-none absolute -right-14 -top-14 h-40 w-40 rounded-full bg-amber-400/15 blur-2xl" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 via-orange-500 to-rose-500 flex items-center justify-center text-2xl shadow-lg shrink-0 ring-2 ring-amber-300/50">
              🎟️
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bg-amber-400 text-slate-950 text-[8.5px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Nouveau Hub
                </span>
                <span className="text-[9px] text-indigo-200 font-bold uppercase tracking-wide">
                  Billetterie active &amp; {SERVICES_EN_PRODUCTION.length} services en préparation
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-black uppercase tracking-wide text-white">
                Billetterie &amp; Services Exclusifs 4TS
              </h3>
              <p className="text-[10.5px] text-slate-200 font-medium leading-snug">
                Réservez vos billets dès maintenant et consultez la liste des modules en cours de déploiement.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={ouvrirBilletterieOfficielle}
            className="bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black px-4 py-3 rounded-xl text-[10.5px] uppercase shadow-lg transition transform hover:scale-[1.03] flex items-center justify-center gap-2 shrink-0 cursor-pointer"
          >
            <span>🎟️</span>
            <span>Ouvrir la Billetterie</span>
            <span>→</span>
          </button>
        </div>

        <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => declencherServiceHub(SERVICE_BILLETTERIE_ACTIF)}
            className="text-left rounded-xl p-3.5 border bg-white/12 hover:bg-white/20 border-amber-300/60 shadow-md transition flex flex-col justify-between gap-2 cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-2xl shrink-0">{SERVICE_BILLETTERIE_ACTIF.icone}</span>
                <div className="font-black text-xs uppercase text-white group-hover:text-amber-300 transition truncate">
                  {SERVICE_BILLETTERIE_ACTIF.titre}
                </div>
              </div>
              <span className="text-[8.5px] font-black px-2 py-0.5 rounded-full uppercase bg-emerald-400 text-slate-950 shrink-0">
                {SERVICE_BILLETTERIE_ACTIF.badge}
              </span>
            </div>
            <p className="text-[10px] text-slate-200 leading-snug">
              {SERVICE_BILLETTERIE_ACTIF.accroche}
            </p>
          </button>

          <div className="rounded-xl p-3.5 border bg-white/5 border-white/15 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-black text-[10.5px] uppercase tracking-wide text-indigo-200 flex items-center gap-1.5">
                <span>🛠️</span>
                <span>En production / Bientôt disponibles</span>
              </div>
              <span className="text-[8px] font-black px-2 py-0.5 rounded-full uppercase bg-indigo-900/90 text-indigo-200 border border-indigo-400/30">
                {SERVICES_EN_PRODUCTION.length} modules
              </span>
            </div>

            <div className="divide-y divide-white/10">
              {SERVICES_EN_PRODUCTION.map((service) => (
                <button
                  key={service.id}
                  type="button"
                  onClick={() => declencherServiceHub(service)}
                  className="w-full py-1.5 first:pt-0 last:pb-0 text-left flex items-center justify-between gap-2 hover:text-amber-300 transition cursor-pointer group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm shrink-0">{service.icone}</span>
                    <span className="text-[10.5px] font-bold text-white group-hover:text-amber-300 truncate">
                      {service.titre}
                    </span>
                  </div>
                  <span className="text-[8px] font-black uppercase text-indigo-300 shrink-0">
                    {service.badge} →
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ================= 3. CENTRE DE FORMATION ================= */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-lg">🎓</span>
            <div>
              <h3 className="font-black text-slate-900 uppercase text-xs">CENTRE DE FORMATION - GUIDE DES MODULES</h3>
              <p className="text-[9px] text-slate-500 font-bold">Accédez à nos plateformes officielles.</p>
            </div>
          </div>

          {estSuperAdmin && (
            <button
              type="button"
              onClick={() => setModalAdminReseauxOuvert(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white font-black px-3 py-1.5 rounded-xl text-[9.5px] uppercase shadow-md transition flex items-center gap-1.5"
            >
              <span>⚙️</span> Configurer Liens
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <a href={lienFacebookHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-blue-50 transition overflow-hidden">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black shrink-0">f</div>
            <div className="min-w-0">
              <h4 className="font-black text-slate-900 uppercase text-[10px] truncate">Facebook</h4>
              <p className="text-[8px] text-slate-500 font-bold truncate">Publications</p>
            </div>
          </a>
          <a href={lienTiktokHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition overflow-hidden">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black shrink-0">tk</div>
            <div className="min-w-0">
              <h4 className="font-black text-slate-900 uppercase text-[10px] truncate">TikTok</h4>
              <p className="text-[8px] text-slate-500 font-bold truncate">Tutos express</p>
            </div>
          </a>
          <a href={lienYoutubeHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-red-50 transition overflow-hidden">
            <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center font-black shrink-0">▶</div>
            <div className="min-w-0">
              <h4 className="font-black text-slate-900 uppercase text-[10px] truncate">YouTube</h4>
              <p className="text-[8px] text-slate-500 font-bold truncate">Formations</p>
            </div>
          </a>
        </div>
      </div>

      {/* ================= 3B. BANDE 3D FOND BLANC : GUIDE D'UTILISATION & FORMATION ================= */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_8px_0_#e2e8f0,0_18px_32px_rgba(15,23,42,0.08)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-amber-300 flex items-center justify-center text-xl shadow-[0_3px_0_#cbd5e1] shrink-0">
              📘
            </div>
            <div>
              <h3 className="font-black text-slate-900 uppercase text-xs sm:text-sm">
                Guide d&apos;utilisation &amp; Formation
              </h3>
              <p className="text-[10px] text-slate-500 font-bold">
                Balayez les cartes en 3D pour découvrir chaque table et procédure (ex. créer un article).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 self-start sm:self-center shrink-0">
            <button
              type="button"
              onClick={() => balayerCarteGuide(-1)}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 font-black text-[10px] uppercase shadow-[0_3px_0_#cbd5e1] active:translate-y-[2px] cursor-pointer transition"
            >
              ← Préc.
            </button>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-black text-[10px]">
              {carteGuideIndex + 1} / {CARTES_GUIDE_FORMATION_3D.length}
            </span>
            <button
              type="button"
              onClick={() => balayerCarteGuide(1)}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-[10px] uppercase shadow-[0_3px_0_#475569] active:translate-y-[2px] cursor-pointer transition"
            >
              Balayer →
            </button>
          </div>
        </div>

        <div className="relative [perspective:1200px] min-h-[195px] sm:min-h-[175px] select-none">
          {/* Carte arrière empilée pour l'effet 3D */}
          <div
            aria-hidden="true"
            className="absolute inset-x-3 top-2.5 bottom-0 rounded-2xl bg-slate-50 border border-slate-200 shadow-sm pointer-events-none transition-transform duration-300"
            style={{
              transform: 'translateY(8px) scale(0.96) rotateX(3deg)'
            }}
          >
            <div className="p-4 opacity-55 flex items-center justify-between text-[10px] font-bold text-slate-500">
              <span>{carteGuideSuivante.icone} {carteGuideSuivante.titre}</span>
              <span className="uppercase text-[8.5px]">{carteGuideSuivante.badge}</span>
            </div>
          </div>

          {/* Carte active balayable en 3D */}
          <div
            onMouseDown={handleGuidePointerDown}
            onMouseMove={handleGuidePointerMove}
            onMouseUp={handleGuidePointerUp}
            onMouseLeave={handleGuidePointerUp}
            onTouchStart={handleGuidePointerDown}
            onTouchMove={handleGuidePointerMove}
            onTouchEnd={handleGuidePointerUp}
            className="relative z-10 rounded-2xl bg-white border-2 border-slate-200 hover:border-slate-300 p-4 sm:p-5 shadow-[0_7px_0_#cbd5e1,0_16px_28px_rgba(15,23,42,0.12)] cursor-grab active:cursor-grabbing transition-all duration-200 space-y-3"
            style={{
              transform:
                directionSwipeGuide !== 0
                  ? `translateX(${directionSwipeGuide * 120}%) rotateY(${directionSwipeGuide * -24}deg) rotateZ(${directionSwipeGuide * 8}deg)`
                  : `translateX(${dragOffsetGuide}px) rotateY(${dragOffsetGuide * 0.08}deg) rotateZ(${dragOffsetGuide * 0.025}deg)`,
              opacity: directionSwipeGuide !== 0 ? 0 : 1
            }}
          >
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-xl shadow-[0_3px_0_#fde68a] shrink-0">
                  {carteGuideCourante.icone}
                </div>
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[8.5px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-900 text-amber-300">
                      {carteGuideCourante.module}
                    </span>
                    <span className="text-[8.5px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                      {carteGuideCourante.badge}
                    </span>
                  </div>
                  <h4 className="font-black text-slate-900 text-xs sm:text-sm uppercase mt-1">
                    {carteGuideCourante.titre}
                  </h4>
                </div>
              </div>
              <span className="text-[9px] font-mono font-bold text-slate-500 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg">
                {carteGuideCourante.table}
              </span>
            </div>

            <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
              {carteGuideCourante.contenu}
            </p>

            <div className="pt-1 flex items-center justify-between gap-2 text-[9.5px] text-slate-500 font-bold">
              <span>↔ Glissez gauche/droite pour passer à la fiche suivante</span>
              <div className="flex items-center gap-1">
                {CARTES_GUIDE_FORMATION_3D.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCarteGuideIndex(idx)}
                    aria-label={`Carte ${idx + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === carteGuideIndex ? 'w-5 bg-slate-900' : 'w-2 bg-slate-300'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ================= 4. DÉCOUVREZ NOS MODULES ================= */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-lg">📚</span>
            <h3 className="font-black text-slate-900 uppercase text-xs">DÉCOUVREZ NOS MODULES</h3>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {MODULES_CATALOGUE.map((mod) => {
            const estVerrouille = mod.statut === 'EN_DEVELOPPEMENT';
            return (
              <div
                key={mod.id}
                onClick={() => setModuleSelectionne(mod)}
                className={`p-3.5 rounded-xl border transition flex flex-col justify-between shadow-2xs relative overflow-hidden cursor-pointer ${
                  estVerrouille
                    ? 'bg-slate-50 border-slate-200 hover:border-amber-400'
                    : 'bg-white border-slate-200 hover:border-orange-500 hover:bg-orange-50/30 group'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-2xl">{mod.icone}</span>
                    {estVerrouille ? (
                      <span className="bg-amber-500 text-white text-[8px] font-black px-2 py-0.5 rounded-full uppercase shadow-xs">
                        🔒 Bientôt
                      </span>
                    ) : (
                      <span className="text-[8.5px] bg-emerald-100 text-emerald-800 font-black px-2 py-0.5 rounded-full uppercase group-hover:bg-orange-600 group-hover:text-white transition">
                        Disponible • Aperçu →
                      </span>
                    )}
                  </div>
                  <h4 className="font-black text-slate-900 uppercase text-xs">{mod.nom}</h4>
                  <p className="text-[9.5px] text-slate-600 leading-relaxed font-medium">{mod.resume}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ================= 5. PIED DE PAGE : CGU ================= */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <span className="text-base">🛡️</span>
          <div>
            <h4 className="font-black text-slate-900 uppercase text-xs">Politique &amp; Conditions Générales d’Utilisation</h4>
            <p className="text-[9px] text-slate-500 font-bold">Consultez les règles d’utilisation de 4TS.</p>
          </div>
        </div>
        <button
          onClick={() => setModalCguOuvert(true)}
          className="bg-slate-900 hover:bg-slate-800 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase shadow-md transition"
        >
          📖 Lire les CGU
        </button>
      </div>

      {/* ================= MODALE APERÇU SERVICE HUB (FUTURS SERVICES) ================= */}
      {serviceHubSelectionne && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">{serviceHubSelectionne.icone}</span>
                <div>
                  <h4 className="font-black text-slate-900 uppercase text-xs">{serviceHubSelectionne.titre}</h4>
                  <span className="text-[9px] font-black text-indigo-600 uppercase">{serviceHubSelectionne.badge}</span>
                </div>
              </div>
              <button type="button" onClick={() => setServiceHubSelectionne(null)} className="text-slate-400 font-bold">✕</button>
            </div>
            <p className="text-[11px] text-slate-700 leading-relaxed font-medium">
              {serviceHubSelectionne.description}
            </p>
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setServiceHubSelectionne(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase shadow-md"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODALE : CRÉATION / MODIFICATION D'ANNONCE ================= */}
      {!modeClientScan && modalAnnonceOuvert && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-4 p-5 max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                <span>📢</span> {annonceEnEdition ? "MODIFIER L'ANNONCE PUBLICITAIRE" : "CRÉER ET DIFFUSER UNE ANNONCE PUBLICITAIRE"}
              </h4>
              <button type="button" onClick={() => { setModalAnnonceOuvert(false); reinitialiserFormulaireAnnonce(); }} className="text-slate-400 font-bold">✕</button>
            </div>

            <form onSubmit={soumettreAnnonce} className="space-y-3 text-[10px] overflow-y-auto pr-1">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Titre de l'annonce *</label>
                <input
                  type="text"
                  value={titreAnnonce}
                  onChange={(e) => setTitreAnnonce(e.target.value.toUpperCase())}
                  placeholder="EX: PROMO EXCEPTIONNELLE..."
                  required
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-[10px]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Badge de l'annonce</label>
                <input
                  type="text"
                  value={badgeAnnonce}
                  onChange={(e) => setBadgeAnnonce(e.target.value.toUpperCase())}
                  placeholder="EX: PROMO OFFICIELLE"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 uppercase text-[10px]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Description détaillée *</label>
                <textarea
                  value={descAnnonce}
                  onChange={(e) => setDescAnnonce(e.target.value)}
                  placeholder="Présentez votre offre..."
                  rows="2"
                  required
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-medium text-slate-900 text-[10px]"
                ></textarea>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Lien WhatsApp</label>
                  <input type="text" value={whatsappAnnonce} onChange={(e) => setWhatsappAnnonce(e.target.value)} placeholder="+237..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Lien Facebook</label>
                  <input type="url" value={facebookAnnonce} onChange={(e) => setFacebookAnnonce(e.target.value)} placeholder="https://facebook.com/..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Lien TikTok</label>
                  <input type="url" value={tiktokAnnonce} onChange={(e) => setTiktokAnnonce(e.target.value)} placeholder="https://tiktok.com/@..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Lien YouTube</label>
                  <input type="url" value={youtubeAnnonce} onChange={(e) => setYoutubeAnnonce(e.target.value)} placeholder="https://youtube.com/..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-slate-700">Visuel de l'annonce (Photo)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={gererChangementVisuel}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-1.5 text-[9px] font-bold text-slate-900 file:mr-2 file:py-1 file:px-2 file:rounded-lg file:border-0 file:text-[9px] file:font-black file:bg-slate-800 file:text-white"
                />
                {visuelPreview && (
                  <div className="flex items-center justify-between bg-slate-100 border border-slate-200 rounded-xl p-2 gap-2">
                    <img src={visuelPreview} alt="Aperçu visuel" className="h-12 w-20 object-cover rounded-lg shrink-0" />
                    <button
                      type="button"
                      onClick={() => setVisuelPreview(null)}
                      className="text-red-600 hover:underline font-bold text-[9px] shrink-0"
                    >
                      Retirer le visuel
                    </button>
                  </div>
                )}
              </div>

              {!annonceEnEdition && (
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="block font-bold text-slate-700">⏱️ Durée de diffusion &amp; Tarifs :</label>
                  <select
                    value={dureeOption}
                    onChange={(e) => setDureeOption(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]"
                  >
                    <option value="24">1 Jour (300 XAF)</option>
                    <option value="72">3 Jours (900 XAF)</option>
                    <option value="168">1 Semaine (Remise 5% → 1 995 XAF)</option>
                    <option value="720">1 Mois (Remise 10% → 8 100 XAF)</option>
                  </select>

                  <div className="flex justify-between items-center text-[10px] font-black pt-1 border-t border-slate-200">
                    <span className="text-slate-600">Montant total :</span>
                    <span className="text-emerald-700 text-xs">{infoTarif.totalFinal} XAF {infoTarif.reductionPercent > 0 && `(-${infoTarif.reductionPercent}%)`}</span>
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => { setModalAnnonceOuvert(false); reinitialiserFormulaireAnnonce(); }} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-xl font-bold">Annuler</button>
                <button
                  type="submit"
                  disabled={enregistrementEnCours}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase shadow-md transition"
                >
                  {enregistrementEnCours
                    ? '⚡ Enregistrement...'
                    : annonceEnEdition
                      ? '💾 Enregistrer les modifications'
                      : '🚀 Payer et Diffuser'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODALE CADEAUX SECRETS ================= */}
      {modalChatbotOuvert && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col h-[92vh] sm:h-[88vh]">

            <div className="bg-slate-900 text-white p-4 flex justify-between items-center shrink-0 shadow-md">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-red-600 flex items-center justify-center text-xl shadow-lg">
                  🎁
                </div>
                <div>
                  <h4 className="font-black uppercase text-xs sm:text-sm tracking-wide text-amber-300">Cadeaux &amp; Astuces Secrètes</h4>
                  <p className="text-[9px] text-slate-300 font-bold">Espace exclusif 4TS Suite Manager</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {modeChat !== 'ACCUEIL' && (
                  <button
                    onClick={retournerAccueilChat}
                    className="bg-slate-800 hover:bg-orange-600 text-white font-black text-[10px] px-3 py-2 rounded-xl uppercase transition shadow-md border border-slate-700 flex items-center gap-1"
                  >
                    <span>← Retour</span>
                  </button>
                )}
                <button onClick={() => setModalChatbotOuvert(false)} className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-red-600 text-slate-300 hover:text-white font-bold flex items-center justify-center transition">✕</button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 text-xs">

              {modeChat === 'ACCUEIL' && (
                <div className="space-y-6 max-w-md mx-auto text-center pt-2">
                  <div className="bg-gradient-to-br from-amber-50 to-orange-50 border border-orange-200/60 p-4 rounded-2xl shadow-xs space-y-1.5">
                    <span className="text-2xl">✨</span>
                    <h3 className="font-black text-slate-900 uppercase text-sm">Bienvenue dans votre espace secret !</h3>
                    <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
                      Sélectionnez une rubrique ci-dessous pour découvrir nos astuces, participer aux sondages et quiz, consulter la cartographie ou les numéros d&apos;urgence :
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={lancerModeAstuces}
                      className="p-4 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-2 group"
                    >
                      <span className="text-3xl">💡</span>
                      <span className="font-black uppercase text-xs group-hover:text-amber-400">Astuces Pro</span>
                      <span className="text-[9px] text-slate-500 group-hover:text-slate-300">Conseils exclusifs</span>
                    </button>

                    <button
                      onClick={lancerModeSondage}
                      className="p-4 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-2 group"
                    >
                      <span className="text-3xl">📊</span>
                      <span className="font-black uppercase text-xs group-hover:text-amber-400">Sondage</span>
                      <span className="text-[9px] text-slate-500 group-hover:text-slate-300">Donnez votre avis</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      onClick={lancerModeDivertissement}
                      className="p-3 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-1.5 group"
                    >
                      <span className="text-2xl">🎮</span>
                      <span className="font-black uppercase text-[10px] group-hover:text-amber-400 leading-tight">Quiz &amp; Jeux</span>
                      <span className="text-[8px] text-slate-500 group-hover:text-slate-300">Détente</span>
                    </button>

                    <button
                      onClick={lancerModeSupport}
                      className="p-3 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-1.5 group"
                    >
                      <span className="text-2xl">❓</span>
                      <span className="font-black uppercase text-[10px] group-hover:text-amber-400 leading-tight">Support Client</span>
                      <span className="text-[8px] text-slate-500 group-hover:text-slate-300">Assistance</span>
                    </button>

                    <button
                      onClick={lancerModeNumerosUtiles}
                      className="p-3 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-1.5 group"
                    >
                      <span className="text-2xl">📞</span>
                      <span className="font-black uppercase text-[10px] group-hover:text-amber-400 leading-tight">Numéros Utiles</span>
                      <span className="text-[8px] text-slate-500 group-hover:text-slate-300">Cameroun</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={lancerModeCartographie}
                    className="w-full p-3.5 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-[1.02] flex items-center justify-between gap-3 group cursor-pointer"
                  >
                    <div className="flex items-center gap-3 text-left">
                      <span className="text-2xl">🗺️</span>
                      <div>
                        <div className="font-black uppercase text-xs group-hover:text-amber-400">
                          Cartographie du Cameroun
                        </div>
                        <div className="text-[9px] text-slate-500 group-hover:text-slate-300">
                          Accès gratuit en consultation
                        </div>
                      </div>
                    </div>
                    <span className="text-[9px] font-black uppercase px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 group-hover:bg-amber-400 group-hover:text-slate-950 shrink-0">
                      Consulter
                    </span>
                  </button>
                </div>
              )}

              {modeChat === 'CARTOGRAPHIE' && (
                <div className="space-y-3">
                  <div className="bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2.5 rounded-xl text-[10px] font-bold flex items-center justify-between">
                    <span>🗺️ Cartographie du Cameroun (Accès gratuit)</span>
                    <span className="uppercase text-[9px] bg-amber-200/80 px-2 py-0.5 rounded">
                      Consultation
                    </span>
                  </div>
                  <GestionCartographieCameroun
                    entrepriseId={entrepriseActiveId}
                    userEmail=""
                    lectureSeule={true}
                  />
                </div>
              )}

              {modeChat === 'NUMEROS_UTILES' && (
                <div className="space-y-4 max-w-md mx-auto pt-2">
                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-1 mb-3">
                    <h3 className="font-black text-slate-900 uppercase text-xs flex items-center gap-2">
                      <span>🇨🇲</span> Numéros d&apos;Urgence &amp; Utiles au Cameroun
                    </h3>
                    <p className="text-[10px] text-slate-600 font-medium">Appelez directement en cas de besoin urgent :</p>
                  </div>

                  <div className="space-y-3">
                    {numerosUrgencesCameroun.map((item, idx) => (
                      <div key={idx} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <h4 className="font-black text-slate-900 text-xs uppercase">{item.titre}</h4>
                          <p className="text-[10px] text-slate-600 font-medium truncate">{item.description}</p>
                        </div>
                        <a
                          href={`tel:${item.numero}`}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-4 py-2.5 rounded-xl text-xs uppercase shadow-md transition shrink-0 flex items-center gap-1.5"
                        >
                          <span>📞</span> <span>{item.numero}</span>
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {modeChat === 'SONDAGE' && (
                <div className="space-y-4 max-w-md mx-auto pt-2">
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div className="flex justify-between items-center text-[10px] text-slate-500 font-bold uppercase border-b pb-2">
                      <span>Étape {etapeSondage + 1} sur {questionsSondage.length}</span>
                      <span>📊 Sondage Exclusif</span>
                    </div>

                    <h3 className="font-black text-slate-900 text-sm leading-snug">
                      {questionsSondage[etapeSondage].question}
                    </h3>

                    {questionsSondage[etapeSondage].type === 'CHOIX' ? (
                      <div className="space-y-2 pt-2">
                        {questionsSondage[etapeSondage].options.map((opt, i) => (
                          <button
                            key={i}
                            onClick={() => soumettreReponseSondage(opt)}
                            className="w-full text-left p-3.5 bg-slate-50 hover:bg-slate-900 hover:text-white border border-slate-200 rounded-xl font-bold text-slate-900 transition shadow-xs flex items-center justify-between group"
                          >
                            <span className="group-hover:text-white">{opt}</span>
                            <span className="text-orange-500 font-black group-hover:text-amber-400">➔</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const inputVal = e.target.elements.reponseLibre.value;
                          if (inputVal.trim()) soumettreReponseSondage(inputVal);
                        }}
                        className="space-y-3 pt-2"
                      >
                        <input
                          type="text"
                          name="reponseLibre"
                          placeholder="Tapez votre réponse ici..."
                          required
                          autoFocus
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                        />
                        <button
                          type="submit"
                          className="w-full bg-slate-900 hover:bg-orange-600 text-white font-black py-3 rounded-xl uppercase text-xs shadow-md transition"
                        >
                          Valider et continuer ➔
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}

              {modeChat === 'SONDAGE_VALIDE' && (
                <div className="space-y-4 max-w-sm mx-auto text-center pt-10">
                  <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto text-3xl shadow-md">🎉</div>
                  <h3 className="font-black text-slate-900 uppercase text-base">Sondage validé avec succès !</h3>
                  <p className="text-xs text-slate-700 font-medium leading-relaxed">Merci pour votre participation active. Vos réponses nous aident à perfectionner continuellement notre écosystème.</p>
                  <button
                    onClick={retournerAccueilChat}
                    className="w-full bg-slate-900 hover:bg-orange-600 text-white font-black py-3 rounded-xl uppercase text-xs shadow-md transition mt-4"
                  >
                    Retourner au menu secret 🎁
                  </button>
                </div>
              )}

              {modeChat === 'DIVERTISSEMENT' && (
                <div className="space-y-4 max-w-md mx-auto pt-2">
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div className="flex justify-between items-center text-[10px] text-slate-500 font-bold uppercase border-b pb-2">
                      <span>Question {etapeDivertissement + 1} sur {questionsDivertissement.length}</span>
                      <span>🎮 Quiz &amp; Détente</span>
                    </div>

                    <h3 className="font-black text-slate-900 text-sm leading-snug">
                      {questionsDivertissement[etapeDivertissement].question}
                    </h3>

                    {questionsDivertissement[etapeDivertissement].type === 'CHOIX' ? (
                      <div className="space-y-2 pt-2">
                        {questionsDivertissement[etapeDivertissement].options.map((opt, i) => (
                          <button
                            key={i}
                            onClick={() => soumettreReponseDivertissement(opt)}
                            className="w-full text-left p-3.5 bg-slate-50 hover:bg-slate-900 hover:text-white border border-slate-200 rounded-xl font-bold text-slate-900 transition shadow-xs flex items-center justify-between group"
                          >
                            <span className="group-hover:text-white">{opt}</span>
                            <span className="text-amber-500 font-black group-hover:text-amber-400">➔</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const inputVal = e.target.elements.reponseQuiz.value;
                          if (inputVal.trim()) soumettreReponseDivertissement(inputVal);
                        }}
                        className="space-y-3 pt-2"
                      >
                        <input
                          type="text"
                          name="reponseQuiz"
                          placeholder="Votre réponse..."
                          required
                          autoFocus
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                        />
                        <button
                          type="submit"
                          className="w-full bg-slate-900 hover:bg-orange-600 text-white font-black py-3 rounded-xl uppercase text-xs shadow-md transition"
                        >
                          Étape suivante ➔
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}

              {modeChat === 'DIVERTISSEMENT_VALIDE' && (
                <div className="space-y-4 max-w-sm mx-auto text-center pt-10">
                  <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto text-3xl shadow-md">🌟</div>
                  <h3 className="font-black text-slate-900 uppercase text-base">Quiz terminé avec brio !</h3>
                  <p className="text-xs text-slate-700 font-medium leading-relaxed">Félicitations pour avoir complété ce quiz exclusif. Vous débloquez l&apos;accès à nos astuces professionnelles !</p>
                  <button
                    onClick={lancerModeAstuces}
                    className="w-full bg-amber-600 hover:bg-amber-700 text-white font-black py-3 rounded-xl uppercase text-xs shadow-md transition mt-4"
                  >
                    Découvrir les Astuces Pro 💡
                  </button>
                </div>
              )}

              {modeChat === 'ASTUCES' && (
                <AstucesErrorBoundary onRetour={retournerAccueilChat}>
                  <AstucesModal
                    embedded
                    entrepriseId={entrepriseActiveId}
                    onRetour={retournerAccueilChat}
                  />
                </AstucesErrorBoundary>
              )}

              {modeChat === 'SUPPORT' && (
                <div className="flex flex-col h-full space-y-3">
                  <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                    {messagesSupport.map((msg, idx) => (
                      <div key={idx} className={`flex flex-col ${msg.expediteur === 'client' ? 'items-end' : 'items-start'}`}>
                        <div className={`p-3.5 rounded-2xl whitespace-pre-line max-w-[90%] leading-relaxed ${msg.expediteur === 'client' ? 'bg-slate-900 text-white font-medium shadow-md' : 'bg-white text-slate-800 border border-slate-200 shadow-xs'}`}>
                          {msg.texte}
                        </div>
                      </div>
                    ))}
                    <div ref={chatFinRef} />
                  </div>

                  <form onSubmit={soumettreMessageSupport} className="pt-2 border-t border-slate-200 flex gap-2 shrink-0">
                    <input
                      type="text"
                      value={saisieMessage}
                      onChange={(e) => setSaisieMessage(e.target.value)}
                      placeholder="Posez votre question au support..."
                      className="flex-1 bg-white border border-slate-300 rounded-xl px-3.5 py-3 text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500 shadow-inner"
                    />
                    <button type="submit" className="bg-slate-900 hover:bg-slate-800 text-white font-black px-5 py-3 rounded-xl text-xs uppercase shadow-md transition">
                      Envoyer
                    </button>
                  </form>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {/* ================= MODALE CONFIGURATION DES CONTACTS (SUPER ADMIN UNIQUEMENT) ================= */}
      {estSuperAdmin && modalAdminReseauxOuvert && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs">⚙️ CONFIGURATION DES CONTACTS &amp; RÉSEAUX</h4>
              <button type="button" onClick={() => setModalAdminReseauxOuvert(false)} className="text-slate-400 font-bold">✕</button>
            </div>

            <form onSubmit={sauvegarderLiensReseaux} className="space-y-3 text-[10px] overflow-y-auto pr-1">
              <div>
                <label className="block font-bold text-slate-700 mb-1">WhatsApp</label>
                <input type="text" value={waInput} onChange={(e) => setWaInput(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" required />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Téléphone</label>
                <input type="text" value={telInput} onChange={(e) => setTelInput(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" required />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Lien Facebook</label>
                <input type="url" value={fbInput} onChange={(e) => setFbInput(e.target.value)} placeholder="https://www.facebook.com/..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Lien TikTok</label>
                <input type="url" value={tkInput} onChange={(e) => setTkInput(e.target.value)} placeholder="https://www.tiktok.com/@..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Lien YouTube</label>
                <input type="url" value={ytInput} onChange={(e) => setYtInput(e.target.value)} placeholder="https://www.youtube.com/..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalAdminReseauxOuvert(false)} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl font-bold">Annuler</button>
                <button type="submit" className="bg-amber-600 hover:bg-amber-700 text-white font-black px-4 py-2 rounded-xl uppercase shadow-md">Enregistrer &amp; Figer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= JOLIE MODALE DE CONFIRMATION DE SUPPRESSION ================= */}
      {modalConfirmationSuppression && (
        <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in zoom-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="w-11 h-11 rounded-xl bg-red-100 text-red-600 flex items-center justify-center text-xl shrink-0 shadow-xs">
                🗑️
              </div>
              <div>
                <h4 className="font-black text-slate-900 uppercase text-xs">CONFIRMER LA SUPPRESSION</h4>
                <p className="text-[9.5px] text-slate-500 font-bold truncate max-w-[260px]">
                  {modalConfirmationSuppression.titre}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
              Voulez-vous vraiment supprimer définitivement cette annonce ? Cette action est irréversible.
            </p>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                disabled={suppressionEnCours}
                onClick={() => {
                  setModalConfirmationSuppression(null);
                  setEstEnPause(false);
                }}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-black px-4 py-2.5 rounded-xl text-[10px] uppercase transition"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={suppressionEnCours}
                onClick={async () => {
                  const cible = modalConfirmationSuppression.annonce;
                  setModalConfirmationSuppression(null);
                  setEstEnPause(false);
                  await executerSuppressionAnnonce(cible);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-black px-4 py-2.5 rounded-xl text-[10px] uppercase shadow-md transition flex items-center gap-1.5"
              >
                <span>🗑️</span>
                <span>{suppressionEnCours ? 'Suppression...' : 'Supprimer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= JOLIE MODALE DE NOTIFICATION ================= */}
      {modalAlerteMessage && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 ${modalAlerteMessage.succes ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-600'}`}>
                {modalAlerteMessage.succes ? '🎉' : '💡'}
              </div>
              <h4 className="font-black text-slate-900 uppercase text-xs">{modalAlerteMessage.titre}</h4>
            </div>

            <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
              {modalAlerteMessage.texte}
            </p>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setModalAlerteMessage(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-black px-5 py-2.5 rounded-xl text-[10px] uppercase shadow-md transition"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Aperçu / Guide Modules */}
      {moduleSelectionne && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-5 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">{moduleSelectionne.icone}</span>
                <div>
                  <h4 className="font-black text-slate-900 uppercase text-xs">{moduleSelectionne.nom}</h4>
                  <span className={`text-[8.5px] font-black uppercase px-2 py-0.5 rounded-full ${
                    moduleSelectionne.statut === 'DISPONIBLE'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}>
                    {moduleSelectionne.statut === 'DISPONIBLE' ? 'Disponible' : 'Bientôt disponible'}
                  </span>
                </div>
              </div>
              <button onClick={() => setModuleSelectionne(null)} className="text-slate-400 font-bold">✕</button>
            </div>

            <div className="space-y-3 text-[10.5px]">
              <p className="text-slate-700 font-semibold leading-relaxed">
                {moduleSelectionne.resume}
              </p>

              {Array.isArray(moduleSelectionne.pointsForts) && moduleSelectionne.pointsForts.length > 0 && (
                <ul className="space-y-1.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-slate-800 font-medium">
                  {moduleSelectionne.pointsForts.map((point, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-emerald-600 font-black shrink-0">•</span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="bg-amber-50/70 p-3 rounded-xl border border-amber-200/80">
                <p className="font-bold text-slate-700 whitespace-pre-line leading-relaxed text-[10px]">
                  {moduleSelectionne.tutorielTexte}
                </p>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button onClick={() => setModuleSelectionne(null)} className="bg-slate-900 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase shadow-md">Fermer</button>
            </div>
          </div>
        </div>
      )}

      {/* Modale CGU */}
      {modalCguOuvert && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden space-y-4 p-5 max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h4 className="font-black text-slate-900 uppercase text-xs">🛡️ CONDITIONS GÉNÉRALES D’UTILISATION</h4>
              <button onClick={() => setModalCguOuvert(false)} className="text-slate-400 font-bold">✕</button>
            </div>
            <div className="space-y-3 text-[10px] text-slate-700 overflow-y-auto pr-2 leading-relaxed font-medium">
              <p>4TS Suite Manager est une solution logicielle modulaire conçue pour la gestion commerciale, la comptabilité, le suivi des stocks, la caisse boutique, la logistique, la tontine, l’électorat, l’immobilier et la gestion des flottes de livraison.</p>
            </div>
            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button onClick={() => setModalCguOuvert(false)} className="bg-slate-900 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase shadow-md">Fermer</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}