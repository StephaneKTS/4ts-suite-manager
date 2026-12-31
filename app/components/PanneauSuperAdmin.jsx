'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { preparerRechargementSession } from '../lib/sessionGuard';
import CentreNotificationSuperAdmin from './CentreNotificationSuperAdmin';

const LISTE_MODULES_DISPONIBLES = ['BOUTIQUE', 'LIVRAISON', 'LOGISTIQUE', 'TONTINE', 'ELECTORAT'];

const CLE_CONFIG_ALERTE_LICENCE = '4ts_config_alerte_licence';

const CONFIG_ALERTE_DEFAUT = {
  mode: 'regle_de_trois', // 'regle_de_trois' | 'jours_fixes'
  joursFixesAlerte: 7,
  paliersJours: {
    1: 7,
    2: 30,
    3: 45,
    6: 60,
    12: 90
  }
};

const CARTES_3D_SUPER_ADMIN = [
  {
    id: 'paiements',
    icone: '💳',
    titre: 'Paiements',
    sousTitre: 'CinetPay & contournement',
    badge: 'Passerelle',
    accentDark: 'from-cyan-950/90 to-slate-900 border-cyan-500/40 shadow-[0_6px_0_rgba(8,145,178,0.45)] hover:border-cyan-400',
    accentLight: 'from-white to-cyan-50/70 border-cyan-900/25 shadow-[0_6px_0_rgba(13,35,71,0.18)] hover:border-cyan-700/50',
    badgeClass: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30'
  },
  {
    id: 'tarifs',
    icone: '🏷️',
    titre: 'Tarifs',
    sousTitre: 'Grilles & paliers remises',
    badge: 'Facturation',
    accentDark: 'from-amber-950/80 to-slate-900 border-amber-500/40 shadow-[0_6px_0_rgba(217,119,6,0.42)] hover:border-amber-400',
    accentLight: 'from-white to-amber-50/70 border-amber-900/25 shadow-[0_6px_0_rgba(13,35,71,0.18)] hover:border-amber-700/50',
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30'
  },
  {
    id: 'entreprises',
    icone: '🏢',
    titre: 'Entreprises',
    sousTitre: 'Comptes, accès & licences',
    badge: 'Écosystème',
    accentDark: 'from-emerald-950/80 to-slate-900 border-emerald-500/40 shadow-[0_6px_0_rgba(5,150,105,0.42)] hover:border-emerald-400',
    accentLight: 'from-white to-emerald-50/70 border-emerald-900/25 shadow-[0_6px_0_rgba(13,35,71,0.18)] hover:border-emerald-700/50',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
  },
  {
    id: 'notifications',
    icone: '📢',
    titre: 'Notifications',
    sousTitre: 'Diffusion globale & alertes',
    badge: 'Broadcast',
    accentDark: 'from-indigo-950/85 to-slate-900 border-indigo-500/40 shadow-[0_6px_0_rgba(79,70,229,0.42)] hover:border-indigo-400',
    accentLight: 'from-white to-indigo-50/70 border-indigo-900/25 shadow-[0_6px_0_rgba(13,35,71,0.18)] hover:border-indigo-700/50',
    badgeClass: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
  },
  {
    id: 'modules',
    icone: '🧩',
    titre: 'Modules',
    sousTitre: 'Visibilité & souscriptions',
    badge: 'Espaces',
    accentDark: 'from-violet-950/80 to-slate-900 border-violet-500/40 shadow-[0_6px_0_rgba(124,58,237,0.42)] hover:border-violet-400',
    accentLight: 'from-white to-violet-50/70 border-violet-900/25 shadow-[0_6px_0_rgba(13,35,71,0.18)] hover:border-violet-700/50',
    badgeClass: 'bg-violet-500/15 text-violet-400 border-violet-500/30'
  },
  {
    id: 'maintenance',
    icone: '⚙️',
    titre: 'Maintenance',
    sousTitre: 'Purges, cache & journaux',
    badge: 'Système',
    accentDark: 'from-slate-800 to-slate-900 border-slate-500/50 shadow-[0_6px_0_rgba(51,65,85,0.65)] hover:border-slate-300',
    accentLight: 'from-white to-slate-100 border-slate-400/50 shadow-[0_6px_0_rgba(13,35,71,0.18)] hover:border-slate-600',
    badgeClass: 'bg-slate-500/20 text-slate-300 border-slate-500/30'
  },
  {
    id: 'tableaux',
    icone: '📋',
    titre: 'Tableaux Dynamiques',
    sousTitre: 'Structures & exports live',
    badge: 'Données',
    accentDark: 'from-sky-950/80 to-slate-900 border-sky-500/40 shadow-[0_6px_0_rgba(2,132,199,0.42)] hover:border-sky-400',
    accentLight: 'from-white to-sky-50/70 border-sky-900/25 shadow-[0_6px_0_rgba(13,35,71,0.18)] hover:border-sky-700/50',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30'
  },
  {
    id: 'compteur_alerte',
    icone: '⏱️',
    titre: 'Compteur Licences',
    sousTitre: 'Seuils & règle de trois',
    badge: 'Expiration',
    accentDark: 'from-rose-950/75 to-slate-900 border-rose-500/40 shadow-[0_6px_0_rgba(225,29,72,0.4)] hover:border-rose-400',
    accentLight: 'from-white to-rose-50/70 border-rose-900/25 shadow-[0_6px_0_rgba(13,35,71,0.18)] hover:border-rose-700/50',
    badgeClass: 'bg-rose-500/15 text-rose-400 border-rose-500/30'
  }
];

function normaliserConfigAlerte(raw) {
  let parsed = raw;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (e) {
      parsed = {};
    }
  }
  if (!parsed || typeof parsed !== 'object') return { ...CONFIG_ALERTE_DEFAUT, paliersJours: { ...CONFIG_ALERTE_DEFAUT.paliersJours } };
  return {
    mode: parsed.mode === 'jours_fixes' ? 'jours_fixes' : 'regle_de_trois',
    joursFixesAlerte: Math.max(1, Number(parsed.joursFixesAlerte) || 7),
    paliersJours: {
      ...CONFIG_ALERTE_DEFAUT.paliersJours,
      ...(parsed.paliersJours || {})
    }
  };
}

function calculerSeuilAlerteJours(dureeMois, config = CONFIG_ALERTE_DEFAUT) {
  const mois = Math.max(1, Number(dureeMois) || 1);
  const cfg = normaliserConfigAlerte(config);

  if (cfg.mode === 'jours_fixes') {
    return Math.max(1, Number(cfg.joursFixesAlerte) || 7);
  }

  const paliers = cfg.paliersJours || CONFIG_ALERTE_DEFAUT.paliersJours;
  if (paliers[mois] != null && Number(paliers[mois]) > 0) {
    return Number(paliers[mois]);
  }

  const points = Object.keys(paliers)
    .map((k) => ({ mois: Number(k), jours: Number(paliers[k]) }))
    .filter((p) => p.mois > 0 && p.jours >= 0)
    .sort((a, b) => a.mois - b.mois);

  if (points.length === 0) return 7;
  if (mois <= points[0].mois) {
    return Math.max(1, Math.round((mois / points[0].mois) * points[0].jours));
  }

  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    if (mois >= p1.mois && mois <= p2.mois) {
      const ratio = (mois - p1.mois) / (p2.mois - p1.mois);
      return Math.max(1, Math.round(p1.jours + ratio * (p2.jours - p1.jours)));
    }
  }

  const dernier = points[points.length - 1];
  return Math.max(1, Math.round((mois / dernier.mois) * dernier.jours));
}

function formaterDateExpirationEntreprise(ent) {
  if (!ent || !ent.created_at) return 'N/A';
  const dateInsc = new Date(ent.created_at);
  if (Number.isNaN(dateInsc.getTime())) return 'N/A';
  const dureeMois = Math.max(1, Number(ent.duree_abonnement_mois) || 1);
  const dateExp = new Date(dateInsc);
  dateExp.setMonth(dateExp.getMonth() + dureeMois);
  return dateExp.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function estRoleSuperAdmin(valeur) {
  const norm = String(valeur || '').trim().toUpperCase();
  return (
    norm === 'SUPER_ADMIN' ||
    norm === 'SUPER ADMINISTRATEUR' ||
    norm === 'SUPER-ADMIN' ||
    norm.includes('SUPER_ADMIN') ||
    norm.includes('SUPER ADMINISTRATEUR')
  );
}

export default function PanneauSuperAdmin({ isDarkMode = false }) {
  const router = useRouter();
  const [modalActive, setModalActive] = useState(null);

  const [modeContournement, setModeContournement] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('4ts_contournement_cinetpay');
      if (saved !== null) {
        return saved === 'true';
      }
    }
    return false;
  });

  const [configAlerte, setConfigAlerte] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedAlerte = localStorage.getItem(CLE_CONFIG_ALERTE_LICENCE);
      if (savedAlerte) return normaliserConfigAlerte(savedAlerte);
    }
    return normaliserConfigAlerte(CONFIG_ALERTE_DEFAUT);
  });
  const [configAlerteInitialJson, setConfigAlerteInitialJson] = useState(() =>
    JSON.stringify(
      typeof window !== 'undefined' && localStorage.getItem(CLE_CONFIG_ALERTE_LICENCE)
        ? normaliserConfigAlerte(localStorage.getItem(CLE_CONFIG_ALERTE_LICENCE))
        : normaliserConfigAlerte(CONFIG_ALERTE_DEFAUT)
    )
  );
  const [chargementConfigAlerte, setChargementConfigAlerte] = useState(false);

  const [chargementTarifs, setChargementTarifs] = useState(false);

  const [listeTableaux, setListeTableaux] = useState([]);
  const [chargementTableaux, setChargementTableaux] = useState(false);
  const [chargementCreationTableau, setChargementCreationTableau] = useState(false);

  const [sousVueTableau, setSousVueTableau] = useState('creer');
  const [tableauEnEditionId, setTableauEnEditionId] = useState(null);
  const [nouveauTableauTitre, setNouveauTableauTitre] = useState('');
  const [avecNumerotationAutomatique, setAvecNumerotationAutomatique] = useState(true);
  const [colonnesTableau, setColonnesTableau] = useState([
    { id: 1, nom: 'Nom et Prénom', type: 'texte' }
  ]);

  const [modalRemplissageOuverte, setModalRemplissageOuverte] = useState(false);
  const [tableauEnCoursRemplissage, setTableauEnCoursRemplissage] = useState(null);
  const [nouvelleLigneDonnees, setNouvelleLigneDonnees] = useState({});
  const [modalSaisieLigneOuverte, setModalSaisieLigneOuverte] = useState(false);
  const [indexLigneEnEdition, setIndexLigneEnEdition] = useState(null);

  const [listeModulesSupabase, setListeModulesSupabase] = useState([]);
  const [chargementModules, setChargementModules] = useState(false);
  const [initialisationModulesEnCours, setInitialisationModulesEnCours] = useState(false);
  const [comptageSouscriptionsModules, setComptageSouscriptionsModules] = useState({});

  const [confirmModuleModal, setConfirmModuleModal] = useState({
    ouverte: false,
    idModule: null,
    nomModule: '',
    champ: '',
    valeurActuelle: true
  });

  const [listeEntreprises, setListeEntreprises] = useState([]);
  const [chargementEntreprises, setChargementEntreprises] = useState(false);
  const [utilisateursParEntreprise, setUtilisateursParEntreprise] = useState({});

  const [entrepriseCibleAcces, setEntrepriseCibleAcces] = useState(null);

  const [utilisateursEntrepriseSelectionnee, setUtilisateursEntrepriseSelectionnee] = useState([]);
  const [rolesEntrepriseSelectionnee, setRolesEntrepriseSelectionnee] = useState([]);
  const [chargementUtilisateursEnt, setChargementUtilisateursEnt] = useState(false);
  const [modalPersonnelOuverte, setModalPersonnelOuverte] = useState(false);
  const [nettoyageQuotaEnCours, setNettoyageQuotaEnCours] = useState(false);

  const [entrepriseSelectionnee, setEntrepriseSelectionnee] = useState(null);
  const [donneesEdition, setDonneesEdition] = useState(null);
  const [initialEditionJson, setInitialEditionJson] = useState('');
  const [chargementActionEntreprise, setChargementActionEntreprise] = useState(false);

  // Sécurisation renforcée de la suppression d'entreprise (anti-autofill + auth Super Admin)
  const [confirmSuppressionModal, setConfirmSuppressionModal] = useState(false);
  const [emailSuperAdminSuppression, setEmailSuperAdminSuppression] = useState('');
  const [motDePasseSuperAdminSuppression, setMotDePasseSuperAdminSuppression] = useState('');
  const [afficherMdpSuppression, setAfficherMdpSuppression] = useState(false);
  const [erreurSuppressionAuth, setErreurSuppressionAuth] = useState('');
  const [verificationSuppressionEnCours, setVerificationSuppressionEnCours] = useState(false);
  const [champEmailDebloque, setChampEmailDebloque] = useState(false);
  const [champMdpDebloque, setChampMdpDebloque] = useState(false);
  const [nonceAntiAutofill, setNonceAntiAutofill] = useState('init');

  const [tarifsConfig, setTarifsConfig] = useState({
    Boutique: { installation: 25000, mensuelPerUser: 5000 },
    Logistique: { installation: 20000, mensuelPerUser: 4000 },
    Livraison: { installation: 25000, mensuelPerUser: 5000 },
    Tontine: { installation: 25000, mensuelPerUser: 2500 },
    Electorat: { installation: 30000, mensuelPerUser: 5000 },
    remisesDuree: [
      { seuil: 3, taux: 5 },
      { seuil: 6, taux: 10 },
      { seuil: 12, taux: 15 }
    ],
    remisesUsers: [
      { seuil: 10, taux: 5 },
      { seuil: 20, taux: 10 },
      { seuil: 50, taux: 15 }
    ]
  });

  const [tarifsInitiauxJson, setTarifsInitiauxJson] = useState(
    JSON.stringify({
      Boutique: { installation: 25000, mensuelPerUser: 5000 },
      Logistique: { installation: 20000, mensuelPerUser: 4000 },
      Livraison: { installation: 25000, mensuelPerUser: 5000 },
      Tontine: { installation: 25000, mensuelPerUser: 2500 },
      Electorat: { installation: 30000, mensuelPerUser: 5000 },
      remisesDuree: [
        { seuil: 3, taux: 5 },
        { seuil: 6, taux: 10 },
        { seuil: 12, taux: 15 }
      ],
      remisesUsers: [
        { seuil: 10, taux: 5 },
        { seuil: 20, taux: 10 },
        { seuil: 50, taux: 15 }
      ]
    })
  );

  const [modalInfo, setModalInfo] = useState({
    ouverte: false,
    titre: '',
    message: '',
    type: 'succes'
  });

  const [confirmModal, setConfirmModal] = useState({
    ouverte: false,
    nouveauStatutCible: false
  });

  const [confirmTarifsModal, setConfirmTarifsModal] = useState(false);

  const afficherMessageModal = (titre, message, type = 'succes') => {
    setModalInfo({ ouverte: true, titre, message, type });
  };

  const ouvrirModaleSuppressionEntreprise = () => {
    setEmailSuperAdminSuppression('');
    setMotDePasseSuperAdminSuppression('');
    setAfficherMdpSuppression(false);
    setErreurSuppressionAuth('');
    setChampEmailDebloque(false);
    setChampMdpDebloque(false);
    setNonceAntiAutofill(`${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    setConfirmSuppressionModal(true);
  };

  const fermerModaleSuppressionEntreprise = () => {
    setConfirmSuppressionModal(false);
    setEmailSuperAdminSuppression('');
    setMotDePasseSuperAdminSuppression('');
    setAfficherMdpSuppression(false);
    setErreurSuppressionAuth('');
    setVerificationSuppressionEnCours(false);
    setChampEmailDebloque(false);
    setChampMdpDebloque(false);
  };

  useEffect(() => {
    const chargerDonneesSuperAdmin = async () => {
      try {
        const [configRes, alerteRes, tarifsRes, entreprisesRes, usersRes, modulesRes] = await Promise.all([
          supabase.from('configuration_globale').select('valeur').eq('cle', '4ts_contournement_cinetpay').maybeSingle(),
          supabase.from('configuration_globale').select('valeur').eq('cle', CLE_CONFIG_ALERTE_LICENCE).maybeSingle(),
          supabase.from('configuration_globale').select('valeur').eq('cle', '4ts_tarifs_plateforme').maybeSingle(),
          supabase.from('entreprises').select('*').order('created_at', { ascending: false }),
          supabase.from('utilisateurs').select('id_entreprise'),
          supabase.from('espaces_modules').select('*').order('id', { ascending: true })
        ]);

        if (configRes.data && configRes.data.valeur !== undefined && configRes.data.valeur !== null) {
          let val = configRes.data.valeur;
          if (typeof val === 'string') {
            try { val = JSON.parse(val); } catch (e) {}
          }
          const actif = val === true || val === 'true' || String(val).toLowerCase() === 'true';
          setModeContournement(actif);
          if (typeof window !== 'undefined') {
            localStorage.setItem('4ts_contournement_cinetpay', String(actif));
          }
        }

        if (alerteRes.data && alerteRes.data.valeur !== undefined && alerteRes.data.valeur !== null) {
          const cfgNorm = normaliserConfigAlerte(alerteRes.data.valeur);
          setConfigAlerte(cfgNorm);
          setConfigAlerteInitialJson(JSON.stringify(cfgNorm));
          if (typeof window !== 'undefined') {
            localStorage.setItem(CLE_CONFIG_ALERTE_LICENCE, JSON.stringify(cfgNorm));
          }
        }

        if (tarifsRes.data && tarifsRes.data.valeur) {
          const parsedTarifs = typeof tarifsRes.data.valeur === 'string' ? JSON.parse(tarifsRes.data.valeur) : tarifsRes.data.valeur;

          if (!parsedTarifs.Electorat) {
            parsedTarifs.Electorat = { installation: 30000, mensuelPerUser: 5000 };
          }

          if (parsedTarifs.remisesDuree && !Array.isArray(parsedTarifs.remisesDuree)) {
            parsedTarifs.remisesDuree = [
              { seuil: 3, taux: parsedTarifs.remisesDuree.mois3 || 5 },
              { seuil: 6, taux: parsedTarifs.remisesDuree.mois6 || 10 },
              { seuil: 12, taux: parsedTarifs.remisesDuree.mois12 || 15 }
            ];
          }
          if (parsedTarifs.remisesUsers && !Array.isArray(parsedTarifs.remisesUsers)) {
            parsedTarifs.remisesUsers = [
              { seuil: 10, taux: parsedTarifs.remisesUsers.users10 || 5 },
              { seuil: 20, taux: parsedTarifs.remisesUsers.users20 || 10 },
              { seuil: 50, taux: parsedTarifs.remisesUsers.users50 || 15 }
            ];
          }

          setTarifsConfig(parsedTarifs);
          setTarifsInitiauxJson(JSON.stringify(parsedTarifs));
        }

        let entreprisesData = [];
        if (entreprisesRes.data) {
          entreprisesData = entreprisesRes.data;
          setListeEntreprises(entreprisesData);
        }

        if (usersRes.data) {
          const counts = {};
          usersRes.data.forEach((u) => {
            const idEnt = u.id_entreprise;
            if (idEnt) {
              counts[idEnt] = (counts[idEnt] || 0) + 1;
            }
          });
          setUtilisateursParEntreprise(counts);
        }

        if (modulesRes.data) {
          const comptage = {};
          LISTE_MODULES_DISPONIBLES.forEach(m => { comptage[m] = 0; });

          entreprisesData.forEach(ent => {
            let espaces = ent.espaces_souscrits;
            if (!espaces && ent.module_actif) espaces = [ent.module_actif];

            if (typeof espaces === 'string') {
              espaces = espaces.split(',').map(s => s.trim().toUpperCase());
            } else if (Array.isArray(espaces)) {
              espaces = espaces.map(s => String(s).trim().toUpperCase());
            } else {
              espaces = ['BOUTIQUE'];
            }

            espaces.forEach(esp => {
              const match = LISTE_MODULES_DISPONIBLES.find(m => esp.includes(m));
              if (match) {
                comptage[match] = (comptage[match] || 0) + 1;
              }
            });
          });

          setComptageSouscriptionsModules(comptage);

          const modulesFiltres = modulesRes.data.filter((mod) => {
            const codeUpper = (mod.code_espace || '').toUpperCase();
            return LISTE_MODULES_DISPONIBLES.some((m) => codeUpper.includes(m));
          });
          setListeModulesSupabase(modulesFiltres);
        }
      } catch (err) {
        console.warn("Erreur chargement initial superadmin :", err);
      }
    };

    chargerDonneesSuperAdmin();
  }, []);

  useEffect(() => {
    let canalRealtime = null;

    try {
      const nomCanalUnique = `tableaux_dynamiques_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      canalRealtime = supabase
        .channel(nomCanalUnique)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'tableaux_dynamiques' },
          () => {
            chargerTableauxSupabase();
          }
        )
        .subscribe();
    } catch (err) {
      console.warn("Erreur initialisation Realtime :", err);
    }

    return () => {
      if (canalRealtime) {
        try {
          supabase.removeChannel(canalRealtime);
        } catch (e) {}
      }
    };
  }, []);

  useEffect(() => {
    if (modalActive === 'tableaux') {
      chargerTableauxSupabase();
    }
  }, [modalActive]);

  const modificationsConfigAlerte = JSON.stringify(configAlerte) !== configAlerteInitialJson;

  const enregistrerConfigAlerte = async () => {
    if (!modificationsConfigAlerte) return;
    setChargementConfigAlerte(true);
    try {
      const cfgPropre = normaliserConfigAlerte(configAlerte);
      const { error } = await supabase
        .from('configuration_globale')
        .upsert([{ cle: CLE_CONFIG_ALERTE_LICENCE, valeur: cfgPropre }], { onConflict: 'cle' });

      if (error) throw error;

      if (typeof window !== 'undefined') {
        localStorage.setItem(CLE_CONFIG_ALERTE_LICENCE, JSON.stringify(cfgPropre));
      }

      setConfigAlerte(cfgPropre);
      setConfigAlerteInitialJson(JSON.stringify(cfgPropre));
      afficherMessageModal(
        "Compteur d'alerte mis à jour",
        "La règle d'alerte d'expiration des licences a été enregistrée sans toucher à la base des entreprises.",
        "succes"
      );
    } catch (err) {
      afficherMessageModal("Erreur", "Impossible d'enregistrer le compteur d'alerte : " + err.message, "erreur");
    } finally {
      setChargementConfigAlerte(false);
    }
  };

  const reinitialiserPaliersAlerte = () => {
    const defaut = normaliserConfigAlerte(CONFIG_ALERTE_DEFAUT);
    setConfigAlerte(defaut);
  };

  const nettoyerQuotaUtilisateursEntreprise = async (idEnt, limiteMax) => {
    if (!idEnt) return;
    const limite = Math.max(1, Number(limiteMax) || 1);
    setNettoyageQuotaEnCours(true);
    try {
      const { data: users, error } = await supabase
        .from('utilisateurs')
        .select('id, role, nom_role, acces, acces_application, statut, created_at')
        .eq('id_entreprise', idEnt)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const actifs = (users || []).filter(
        (u) => u.acces !== false && u.acces_application !== false && u.statut !== 'bloque'
      );

      if (actifs.length <= limite) {
        afficherMessageModal(
          "Quota respecté",
          `Aucun dépassement détecté (${actifs.length} actif(s) pour une limite de ${limite}). Aucun compte n'a été modifié.`,
          "succes"
        );
        return;
      }

      const tries = [...actifs].sort((a, b) => {
        const roleA = String(a.nom_role || a.role || '').toUpperCase();
        const roleB = String(b.nom_role || b.role || '').toUpperCase();
        const estAdminA = roleA.includes('ADMIN') ? 0 : 1;
        const estAdminB = roleB.includes('ADMIN') ? 0 : 1;
        return estAdminA - estAdminB;
      });

      const aDesactiver = tries.slice(limite).map((u) => u.id);

      const { error: errUpdate } = await supabase
        .from('utilisateurs')
        .update({ acces: false, acces_application: false })
        .in('id', aDesactiver);

      if (errUpdate) throw errUpdate;

      setUtilisateursEntrepriseSelectionnee((prev) =>
        prev.map((u) =>
          aDesactiver.includes(u.id) ? { ...u, acces: false, acces_application: false } : u
        )
      );

      afficherMessageModal(
        "Quota nettoyé",
        `${aDesactiver.length} utilisateur(s) excédentaire(s) ont été désactivés (conservés en base) pour respecter la limite de ${limite} licence(s).`,
        "succes"
      );
    } catch (err) {
      afficherMessageModal("Erreur", "Impossible de nettoyer le quota : " + err.message, "erreur");
    } finally {
      setNettoyageQuotaEnCours(false);
    }
  };

  const chargerTableauxSupabase = async () => {
    setChargementTableaux(true);
    try {
      const { data, error } = await supabase
        .from('tableaux_dynamiques')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error("Erreur Supabase tableaux_dynamiques :", error.message);
        return;
      }

      if (data) {
        const tableauxFormates = data.map(item => ({
          id: item.id,
          titre: item.titre,
          colonnes: typeof item.colonnes === 'string' ? JSON.parse(item.colonnes) : (item.colonnes || []),
          lignes: typeof item.lignes === 'string' ? JSON.parse(item.lignes) : (item.lignes || [])
        }));
        setListeTableaux(tableauxFormates);

        setTableauEnCoursRemplissage(prev => {
          if (!prev) return null;
          const trouve = tableauxFormates.find(t => t.id === prev.id);
          return trouve || prev;
        });
      }
    } catch (err) {
      console.error("Erreur inattendue chargement tableaux :", err);
    } finally {
      setChargementTableaux(false);
    }
  };

  const chargerModulesSupabase = async () => {
    if (listeModulesSupabase.length > 0) return;
    setChargementModules(true);
    try {
      const { data: modulesData, error: errModules } = await supabase
        .from('espaces_modules')
        .select('*')
        .order('id', { ascending: true });

      if (errModules) throw errModules;

      const modulesFiltres = (modulesData || []).filter((mod) => {
        const codeUpper = (mod.code_espace || '').toUpperCase();
        return LISTE_MODULES_DISPONIBLES.some((m) => codeUpper.includes(m));
      });

      setListeModulesSupabase(modulesFiltres);
    } catch (err) {
      console.error("Erreur chargement espaces_modules :", err);
    } finally {
      setChargementModules(false);
    }
  };

  const synchroniserModulesOfficiels = async () => {
    setInitialisationModulesEnCours(true);
    try {
      const { data: existants } = await supabase.from('espaces_modules').select('*');
      if (existants) {
        for (const item of existants) {
          const code = (item.code_espace || '').toUpperCase();
          const estValide = LISTE_MODULES_DISPONIBLES.some((m) => code.includes(m));
          if (!estValide) {
            await supabase.from('espaces_modules').delete().eq('id', item.id);
          }
        }
      }

      const definitionsModules = [
        {
          code_espace: 'ESPACE_BOUTIQUE',
          nom_espace: 'ESPACE BOUTIQUE',
          description: 'Gestion des ventes, caisses, articles et stocks par dépôt',
          visible: true,
          souscription_active: true
        },
        {
          code_espace: 'ESPACE_LIVRAISON',
          nom_espace: 'ESPACE LIVRAISON',
          description: 'Gestion des commandes, courses, livreurs et grilles tarifaires',
          visible: true,
          souscription_active: true
        },
        {
          code_espace: 'ESPACE_TONTINE',
          nom_espace: 'ESPACE TONTINE',
          description: 'Gestion des cycles, cotisations, emprunts et élections du bureau',
          visible: true,
          souscription_active: true
        },
        {
          code_espace: 'ESPACE_ELECTORAT',
          nom_espace: 'ESPACE ELECTORAT',
          description: 'Gestion des listes électorales, scrutins et dépouillements',
          visible: true,
          souscription_active: true
        },
        {
          code_espace: 'ESPACE_LOGISTIQUE',
          nom_espace: 'ESPACE LOGISTIQUE',
          description: 'Gestion de la flotte et du transport (En cours de développement)',
          visible: false,
          souscription_active: false
        }
      ];

      for (const def of definitionsModules) {
        const motCle = def.code_espace.replace('ESPACE_', '');
        const dejaPresent = (existants || []).some((e) =>
          (e.code_espace || '').toUpperCase().includes(motCle)
        );
        if (!dejaPresent) {
          await supabase.from('espaces_modules').insert([def]);
        }
      }

      const { data: refreshed } = await supabase.from('espaces_modules').select('*').order('id', { ascending: true });
      if (refreshed) {
        setListeModulesSupabase(refreshed.filter(mod => LISTE_MODULES_DISPONIBLES.some(m => (mod.code_espace || '').toUpperCase().includes(m))));
      }

      afficherMessageModal("Synchronisé", "La base de données a été alignée avec vos modules officiels.", "succes");
    } catch (err) {
      afficherMessageModal("Erreur", "Échec de la synchronisation : " + err.message, "erreur");
    } finally {
      setInitialisationModulesEnCours(false);
    }
  };

  const demanderConfirmationModule = (mod, champ, valeurActuelle) => {
    setConfirmModuleModal({
      ouverte: true,
      idModule: mod.id,
      nomModule: mod.nom_espace || mod.code_espace,
      champ: champ,
      valeurActuelle: valeurActuelle
    });
  };

  const executerModificationModule = async () => {
    const { idModule, champ, valeurActuelle } = confirmModuleModal;
    setConfirmModuleModal({ ouverte: false, idModule: null, nomModule: '', champ: '', valeurActuelle: true });

    try {
      const nouveauStatut = !valeurActuelle;

      const { error } = await supabase
        .from('espaces_modules')
        .update({ [champ]: nouveauStatut })
        .eq('id', idModule);

      if (error) throw error;

      setListeModulesSupabase(prev =>
        prev.map(m => (m.id === idModule ? { ...m, [champ]: nouveauStatut } : m))
      );
      afficherMessageModal("Succès", "Le statut du module a été mis à jour avec succès !", "succes");
    } catch (err) {
      afficherMessageModal("Erreur", "Impossible de mettre à jour le module : " + err.message, "erreur");
    }
  };

  const chargerListeEntreprises = async () => {
    if (listeEntreprises.length > 0) return;
    setChargementEntreprises(true);
    try {
      const { data, error } = await supabase
        .from('entreprises')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setListeEntreprises(data || []);
    } catch (err) {
      console.error("Erreur chargement entreprises :", err);
    } finally {
      setChargementEntreprises(false);
    }
  };

  const executerAccesEntreprise = () => {
    if (!entrepriseCibleAcces) return;
    const ent = entrepriseCibleAcces;
    const idEnt = ent.id_entreprise || ent.id;
    if (!idEnt) return;

    let moduleActifCible = ent.module_actif;
    if (!moduleActifCible && ent.espaces_souscrits) {
      const espaces = Array.isArray(ent.espaces_souscrits)
        ? ent.espaces_souscrits
        : String(ent.espaces_souscrits).split(',').map(s => s.trim());
      if (espaces.length > 0) moduleActifCible = espaces[0];
    }
    if (!moduleActifCible) moduleActifCible = 'LIVRAISON';

    if (typeof window !== 'undefined') {
      preparerRechargementSession();

      localStorage.setItem('entreprise_id', String(idEnt));
      localStorage.setItem('entrepriseId', String(idEnt));
      localStorage.setItem('id_entreprise', String(idEnt));
      localStorage.setItem('entreprise_active', JSON.stringify(ent));

      if (ent.nom_entreprise) {
        localStorage.setItem('nom_entreprise', ent.nom_entreprise);
        localStorage.setItem('utilisateurConnecte', ent.nom_entreprise);
      } else {
        localStorage.setItem('utilisateurConnecte', 'Super Administrateur (KTS)');
      }

      localStorage.setItem('module_actif', moduleActifCible);
      localStorage.setItem('moduleActif', moduleActifCible);
      localStorage.setItem('vue_active', 'accueil');
      localStorage.setItem('permissions_utilisateur', JSON.stringify({ _plein_acces: true }));

      window.dispatchEvent(new CustomEvent('entrepriseChangee', {
        detail: { entreprise: ent, idEntreprise: idEnt, moduleActif: moduleActifCible, vue: 'accueil' }
      }));
    }

    setEntrepriseCibleAcces(null);
    setModalActive(null);

    const cibleUrl = `/dashboard?entreprise=${encodeURIComponent(idEnt)}&vue=accueil`;
    if (typeof window !== 'undefined') {
      window.location.assign(cibleUrl);
    } else {
      router.push(cibleUrl);
    }
  };

  const ouvrirDetailsEntreprise = async (ent) => {
    setEntrepriseSelectionnee(ent);
    const copie = { ...ent };
    setDonneesEdition(copie);
    setInitialEditionJson(JSON.stringify(copie));

    const idEnt = ent.id_entreprise || ent.id;
    if (idEnt) {
      setChargementUtilisateursEnt(true);
      try {
        const [usersRes, rolesRes] = await Promise.all([
          supabase.from('utilisateurs').select('*').eq('id_entreprise', idEnt),
          supabase.from('roles').select('*').eq('id_entreprise', idEnt)
        ]);

        if (usersRes.data) setUtilisateursEntrepriseSelectionnee(usersRes.data);
        if (rolesRes.data) setRolesEntrepriseSelectionnee(rolesRes.data);
      } catch (errU) {
        console.warn("Erreur chargement utilisateurs/rôles de l'entreprise :", errU);
        setUtilisateursEntrepriseSelectionnee([]);
        setRolesEntrepriseSelectionnee([]);
      } finally {
        setChargementUtilisateursEnt(false);
      }
    }
  };

  const basculerAccesUtilisateur = async (userId, statutActuel) => {
    try {
      const nouveauStatutAcces = !statutActuel;

      const { error } = await supabase
        .from('utilisateurs')
        .update({ acces: nouveauStatutAcces, acces_application: nouveauStatutAcces })
        .eq('id', userId);

      if (error) throw error;

      setUtilisateursEntrepriseSelectionnee(prev =>
        prev.map(u => (u.id === userId ? { ...u, acces: nouveauStatutAcces, acces_application: nouveauStatutAcces } : u))
      );
      afficherMessageModal("Succès", "Statut d'accès de l'employé mis à jour avec succès !", "succes");
    } catch (err) {
      afficherMessageModal("Erreur", "Impossible de modifier l'accès : " + err.message, "erreur");
    }
  };

  const supprimerUtilisateurEntreprise = async (userId, nomEmploye) => {
    if (!window.confirm(`Voulez-vous vraiment supprimer définitivement ${nomEmploye || 'cet employé'} de cette entreprise ?`)) {
      return;
    }

    try {
      const { error } = await supabase
        .from('utilisateurs')
        .delete()
        .eq('id', userId);

      if (error) throw error;

      setUtilisateursEntrepriseSelectionnee(prev => prev.filter(u => u.id !== userId));

      if (entrepriseSelectionnee) {
        const idEnt = entrepriseSelectionnee.id_entreprise || entrepriseSelectionnee.id;
        setUtilisateursParEntreprise(prev => ({
          ...prev,
          [idEnt]: Math.max(0, (prev[idEnt] || 1) - 1)
        }));
      }

      afficherMessageModal("Supprimé", "L'employé a été supprimé de la base de données.", "succes");
    } catch (err) {
      afficherMessageModal("Erreur", "Impossible de supprimer l'employé : " + err.message, "erreur");
    }
  };

  const modifierLicences = (delta) => {
    if (!donneesEdition) return;
    const actuel = Number(donneesEdition.limite_utilisateurs) || 1;
    const nouveau = Math.max(1, actuel + delta);
    setDonneesEdition({ ...donneesEdition, limite_utilisateurs: nouveau });
  };

  const modifierMoisAbonnement = (delta) => {
    if (!donneesEdition) return;
    const actuelMois = Number(donneesEdition.duree_abonnement_mois) || 1;
    const nouveauMois = Math.max(1, actuelMois + delta);
    setDonneesEdition({ ...donneesEdition, duree_abonnement_mois: nouveauMois });
  };

  const basculerModuleEntreprise = (nomModule) => {
    if (!donneesEdition) return;
    let espacesActuels = donneesEdition.espaces_souscrits;

    if (!espacesActuels) {
      espacesActuels = [donneesEdition.module_actif || 'BOUTIQUE'];
    } else if (typeof espacesActuels === 'string') {
      espacesActuels = espacesActuels.split(',').map(m => m.trim().toUpperCase());
    } else if (Array.isArray(espacesActuels)) {
      espacesActuels = espacesActuels.map(m => String(m).trim().toUpperCase());
    }

    const modUpper = nomModule.toUpperCase();
    let nouveauxEspaces = [];

    if (espacesActuels.includes(modUpper)) {
      nouveauxEspaces = espacesActuels.filter(m => m !== modUpper);
    } else {
      nouveauxEspaces = [...espacesActuels, modUpper];
    }

    setDonneesEdition({ ...donneesEdition, espaces_souscrits: nouveauxEspaces });
  };

  const modificationsEntrepriseApportees = donneesEdition && initialEditionJson && JSON.stringify(donneesEdition) !== initialEditionJson;

  const enregistrerModificationsEntreprise = async () => {
    if (!modificationsEntrepriseApportees) return;
    setChargementActionEntreprise(true);
    try {
      const idEnt = donneesEdition.id_entreprise || donneesEdition.id;
      const primaryKeyCol = donneesEdition.id_entreprise ? 'id_entreprise' : 'id';

      const { error } = await supabase
        .from('entreprises')
        .update({
          nom_entreprise: donneesEdition.nom_entreprise,
          email: donneesEdition.email,
          telephone: donneesEdition.telephone,
          statut_licence: donneesEdition.statut_licence,
          limite_utilisateurs: Number(donneesEdition.limite_utilisateurs),
          duree_abonnement_mois: Number(donneesEdition.duree_abonnement_mois),
          espaces_souscrits: donneesEdition.espaces_souscrits
        })
        .eq(primaryKeyCol, idEnt);

      if (error) throw error;

      setListeEntreprises((prev) =>
        prev.map((item) =>
          (item.id_entreprise || item.id) === idEnt ? { ...item, ...donneesEdition } : item
        )
      );

      afficherMessageModal("Succès", "Les informations et les modules de l'entreprise ont été mis à jour avec succès !", "succes");
      setEntrepriseSelectionnee(null);
      setDonneesEdition(null);
      setUtilisateursEntrepriseSelectionnee([]);
      setRolesEntrepriseSelectionnee([]);
    } catch (err) {
      afficherMessageModal("Erreur", "Échec de la mise à jour : " + err.message, "erreur");
    } finally {
      setChargementActionEntreprise(false);
    }
  };

  const verifierIdentifiantsSuperAdminSuppression = async (emailSaisi, mdpSaisi) => {
    const emailNettoye = String(emailSaisi || '').trim().toLowerCase();
    const mdpNettoye = String(mdpSaisi || '');

    if (!emailNettoye || !emailNettoye.includes('@')) {
      return { ok: false, message: "Saisissez manuellement l'adresse e-mail du Super Administrateur." };
    }
    if (!mdpNettoye || mdpNettoye.length < 4) {
      return { ok: false, message: "Saisissez manuellement le mot de passe du Super Administrateur." };
    }

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: emailNettoye,
      password: mdpNettoye
    });

    if (authError || !authData?.user) {
      return { ok: false, message: "Identifiants Super Administrateur invalides. Suppression bloquée." };
    }

    const userMetaRole =
      authData.user.app_metadata?.role ||
      authData.user.app_metadata?.roles ||
      authData.user.user_metadata?.role ||
      '';

    let estSuperAdminConfirmé = estRoleSuperAdmin(userMetaRole);

    if (!estSuperAdminConfirmé) {
      const { data: profilUser } = await supabase
        .from('utilisateurs')
        .select('role, nom_role')
        .eq('email', emailNettoye)
        .limit(5);

      if (Array.isArray(profilUser) && profilUser.length > 0) {
        estSuperAdminConfirmé = profilUser.some(
          (row) => estRoleSuperAdmin(row.role) || estRoleSuperAdmin(row.nom_role)
        );
      }
    }

    if (!estSuperAdminConfirmé) {
      return {
        ok: false,
        message: "Ce compte n'a pas les privilèges de Super Administrateur. Suppression refusée."
      };
    }

    return { ok: true };
  };

  const executerSuppressionEntreprise = async (e) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    if (!entrepriseSelectionnee) return;

    setErreurSuppressionAuth('');
    setVerificationSuppressionEnCours(true);

    try {
      const verif = await verifierIdentifiantsSuperAdminSuppression(
        emailSuperAdminSuppression,
        motDePasseSuperAdminSuppression
      );

      if (!verif.ok) {
        setErreurSuppressionAuth(verif.message);
        setVerificationSuppressionEnCours(false);
        return;
      }

      fermerModaleSuppressionEntreprise();
      setChargementActionEntreprise(true);

      const idEnt = entrepriseSelectionnee.id_entreprise || entrepriseSelectionnee.id;
      const primaryKeyCol = entrepriseSelectionnee.id_entreprise ? 'id_entreprise' : 'id';

      await supabase.from('utilisateurs').delete().eq('id_entreprise', idEnt);

      const { data, error } = await supabase
        .from('entreprises')
        .delete()
        .eq(primaryKeyCol, idEnt)
        .select();

      if (error) throw error;

      if (!data || data.length === 0) {
        throw new Error("Aucune entreprise correspondante n'a été trouvée dans la base de données.");
      }

      afficherMessageModal("Supprimé", "L'entreprise et ses données associées ont été complètement supprimées de la base de données.", "succes");
      setEntrepriseSelectionnee(null);
      setDonneesEdition(null);
      setUtilisateursEntrepriseSelectionnee([]);
      setRolesEntrepriseSelectionnee([]);
      setListeEntreprises(prev => prev.filter(eItem => (eItem.id_entreprise || eItem.id) !== idEnt));
    } catch (err) {
      console.error("Erreur suppression entreprise :", err);
      afficherMessageModal("Erreur", "Impossible de supprimer l'entreprise : " + err.message, "erreur");
    } finally {
      setVerificationSuppressionEnCours(false);
      setChargementActionEntreprise(false);
    }
  };

  const demanderConfirmationBasculement = (e) => {
    const nouveauStatut = e.target.checked;
    setConfirmModal({ ouverte: true, nouveauStatutCible: nouveauStatut });
  };

  const confirmerBasculementContournement = async () => {
    const nouveauStatut = confirmModal.nouveauStatutCible;
    setConfirmModal({ ouverte: false, nouveauStatutCible: false });
    setModeContournement(nouveauStatut);

    if (typeof window !== 'undefined') {
      localStorage.setItem('4ts_contournement_cinetpay', String(nouveauStatut));
    }

    try {
      const { error } = await supabase
        .from('configuration_globale')
        .upsert([{ cle: '4ts_contournement_cinetpay', valeur: Boolean(nouveauStatut) }], { onConflict: 'cle' });

      if (error) throw error;

      afficherMessageModal(
        "Mise à jour réussie (Global)",
        nouveauStatut ? "Mode contournement CinetPay activé globalement !" : "Mode contournement CinetPay désactivé.",
        "succes"
      );
    } catch (err) {
      console.error("Erreur sauvegarde globale :", err);
      afficherMessageModal("Erreur", "Impossible d'enregistrer le paramètre : " + err.message, "erreur");
    }
  };

  const ajouterPalierDuree = () => {
    const liste = [...(tarifsConfig.remisesDuree || []), { seuil: 1, taux: 0 }];
    setTarifsConfig({ ...tarifsConfig, remisesDuree: liste });
  };

  const supprimerPalierDuree = (index) => {
    const liste = [...tarifsConfig.remisesDuree];
    liste.splice(index, 1);
    setTarifsConfig({ ...tarifsConfig, remisesDuree: liste });
  };

  const modifierPalierDuree = (index, champ, valeur) => {
    const liste = [...tarifsConfig.remisesDuree];
    liste[index][champ] = valeur === '' ? '' : Number(valeur);
    setTarifsConfig({ ...tarifsConfig, remisesDuree: liste });
  };

  const ajouterPalierUser = () => {
    const liste = [...(tarifsConfig.remisesUsers || []), { seuil: 1, taux: 0 }];
    setTarifsConfig({ ...tarifsConfig, remisesUsers: liste });
  };

  const supprimerPalierUser = (index) => {
    const liste = [...tarifsConfig.remisesUsers];
    liste.splice(index, 1);
    setTarifsConfig({ ...tarifsConfig, remisesUsers: liste });
  };

  const modifierPalierUser = (index, champ, valeur) => {
    const liste = [...tarifsConfig.remisesUsers];
    liste[index][champ] = valeur === '' ? '' : Number(valeur);
    setTarifsConfig({ ...tarifsConfig, remisesUsers: liste });
  };

  const modificationsApportees = JSON.stringify(tarifsConfig) !== tarifsInitiauxJson;

  const initierEnregistrementTarifs = (e) => {
    e.preventDefault();
    if (!modificationsApportees) return;
    setConfirmTarifsModal(true);
  };

  const executerEnregistrementTarifs = async () => {
    setConfirmTarifsModal(false);
    setChargementTarifs(true);

    try {
      const { error } = await supabase
        .from('configuration_globale')
        .upsert([{ cle: '4ts_tarifs_plateforme', valeur: tarifsConfig }], { onConflict: 'cle' });

      if (error) throw error;

      if (typeof window !== 'undefined') {
        localStorage.setItem('4ts_tarifs_plateforme', JSON.stringify(tarifsConfig));
      }

      setTarifsInitiauxJson(JSON.stringify(tarifsConfig));

      afficherMessageModal("Succès", "Les tarifs, frais et grilles de réductions personnalisées ont été mis à jour avec succès !", "succes");
    } catch (err) {
      afficherMessageModal("Erreur", "Échec de l'enregistrement des tarifs : " + err.message, "erreur");
    } finally {
      setChargementTarifs(false);
    }
  };

  const idEntEdition = entrepriseSelectionnee ? (entrepriseSelectionnee.id_entreprise || entrepriseSelectionnee.id) : null;
  const nbConsommesEdition = idEntEdition ? (utilisateursParEntreprise[idEntEdition] || 0) : 0;
  const limiteMaxEdition = donneesEdition ? (Number(donneesEdition.limite_utilisateurs) || 1) : 1;
  const licencesRestantesEdition = Math.max(0, limiteMaxEdition - nbConsommesEdition);
  const quotaDepasseEdition = nbConsommesEdition > limiteMaxEdition;

  let dateInscriptionFormatted = 'N/A';
  let dateExpirationFormatted = 'N/A';
  if (donneesEdition && donneesEdition.created_at) {
    const dateInsc = new Date(donneesEdition.created_at);
    dateInscriptionFormatted = dateInsc.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const dureeMois = Number(donneesEdition.duree_abonnement_mois) || 1;
    const dateExp = new Date(dateInsc);
    dateExp.setMonth(dateExp.getMonth() + dureeMois);
    dateExpirationFormatted = dateExp.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  let espacesActuelsListe = [];
  if (donneesEdition) {
    let ea = donneesEdition.espaces_souscrits;
    if (!ea) {
      ea = [donneesEdition.module_actif || 'BOUTIQUE'];
    } else if (typeof ea === 'string') {
      ea = ea.split(',').map(m => m.trim().toUpperCase());
    } else if (Array.isArray(ea)) {
      ea = ea.map(m => String(m).trim().toUpperCase());
    }
    espacesActuelsListe = ea;
  }

  const mainBg = isDarkMode ? 'text-slate-100' : 'text-slate-900';
  const cardBg = isDarkMode ? 'bg-slate-900 border-slate-700 text-slate-100 shadow-xl' : 'bg-white border-[#0d2347]/30 text-slate-900 shadow-xl';
  const innerCardBg = isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-slate-100 border-slate-300 text-slate-900';
  const inputBg = isDarkMode ? 'bg-slate-950 text-white border-slate-700' : 'bg-white text-slate-900 border-slate-300 font-bold';

  const titleColor = isDarkMode ? 'text-slate-200' : 'text-[#0d2347]';
  const subTitleColor = isDarkMode ? 'text-slate-400' : 'text-slate-600';

  const accentBtnBg = isDarkMode ? 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700' : 'bg-[#0d2347] hover:bg-[#133265] text-white';
  const secondaryBtnBg = isDarkMode ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700' : 'bg-slate-200 hover:bg-slate-300 text-[#0d2347] font-bold border border-slate-300';

  const gererClicCarteSuperAdmin = (idCarte) => {
    setModalActive(idCarte);
    if (idCarte === 'entreprises') {
      chargerListeEntreprises();
    } else if (idCarte === 'modules') {
      chargerModulesSupabase();
    } else if (idCarte === 'tableaux') {
      setSousVueTableau('creer');
    }
  };

  return (
    <div className={`w-full min-w-full space-y-4 px-2 sm:px-4 py-3 text-xs font-sans box-border overflow-x-hidden ${mainBg}`} style={{ width: '100%', maxWidth: '100%' }}>

      <div className={`flex flex-col sm:flex-row justify-between items-start sm:items-center border-b pb-3 gap-3 w-full ${isDarkMode ? 'border-slate-800' : 'border-slate-300'}`}>
        <div>
          <h2 className={`font-black uppercase text-xs sm:text-sm tracking-wide ${titleColor}`}>
            🛡️ PANNEAU SUPER ADMINISTRATEUR
          </h2>
          <p className={`text-[10px] sm:text-[11px] mt-0.5 font-medium ${subTitleColor}`}>
            Supervision globale, grilles tarifaires et passerelles de paiement.
          </p>
        </div>
        <button
          onClick={() => {
            preparerRechargementSession();
            window.location.reload();
          }}
          className={`${secondaryBtnBg} px-3 py-1.5 rounded-xl text-[10px] sm:text-[11px] transition cursor-pointer flex items-center gap-1.5 shrink-0`}
        >
          <span>🔄</span> Actualiser
        </button>
      </div>

      {/* Cartes 3D modulées du Panneau Super Administrateur */}
      <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 w-full [perspective:1000px]">
        {CARTES_3D_SUPER_ADMIN.map((carte) => {
          const surface3D = isDarkMode ? carte.accentDark : carte.accentLight;
          return (
            <button
              key={carte.id}
              type="button"
              onClick={() => gererClicCarteSuperAdmin(carte.id)}
              className={`group relative overflow-hidden rounded-2xl border bg-gradient-to-br p-4 text-left transition-all duration-200 cursor-pointer hover:-translate-y-1 active:translate-y-[5px] active:shadow-none ${surface3D}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl border transition-transform duration-200 group-hover:scale-105 ${isDarkMode ? 'bg-slate-950/70 border-white/10 shadow-inner' : 'bg-white border-slate-200 shadow-sm'}`}>
                  <span>{carte.icone}</span>
                </div>
                <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full border tracking-wide ${carte.badgeClass}`}>
                  {carte.badge}
                </span>
              </div>

              <div className="mt-3.5 space-y-0.5">
                <div className={`font-black uppercase text-xs sm:text-[13px] tracking-wide ${titleColor}`}>
                  {carte.titre}
                </div>
                <p className={`text-[10px] font-medium leading-snug ${subTitleColor}`}>
                  {carte.sousTitre}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {modalActive === 'compteur_alerte' && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-2xl rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[90vh] overflow-y-auto ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40 gap-2">
              <div>
                <h3 className={`font-black uppercase text-xs sm:text-sm flex items-center gap-1.5 ${titleColor}`}>
                  <span>⏱️</span> COMPTEUR D'ALERTE D'EXPIRATION DES LICENCES
                </h3>
                <p className={`text-[10px] mt-0.5 font-medium ${subTitleColor}`}>
                  Règle de trois active : 1M → {calculerSeuilAlerteJours(1, configAlerte)}j · 2M → {calculerSeuilAlerteJours(2, configAlerte)}j · 3M → {calculerSeuilAlerteJours(3, configAlerte)}j · 6M → {calculerSeuilAlerteJours(6, configAlerte)}j · 12M → {calculerSeuilAlerteJours(12, configAlerte)}j
                </p>
              </div>
              <button onClick={() => setModalActive(null)} className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer shrink-0 ${secondaryBtnBg}`}>
                Fermer ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className={`p-2.5 rounded-xl border ${innerCardBg}`}>
                <label className={`block text-[9px] uppercase font-bold mb-1 ${subTitleColor}`}>Mode de calcul</label>
                <select
                  value={configAlerte.mode}
                  onChange={(e) => setConfigAlerte({ ...configAlerte, mode: e.target.value })}
                  className={`w-full border rounded-lg p-1.5 text-xs ${inputBg}`}
                >
                  <option value="regle_de_trois">Règle de trois (par durée)</option>
                  <option value="jours_fixes">Compteur fixe (jours avant fin)</option>
                </select>
              </div>

              {configAlerte.mode === 'jours_fixes' ? (
                <div className={`p-2.5 rounded-xl border sm:col-span-2 ${innerCardBg}`}>
                  <label className={`block text-[9px] uppercase font-bold mb-1 ${subTitleColor}`}>
                    Déclencher l'alerte à partir de combien de jours restants ?
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={configAlerte.joursFixesAlerte}
                    onChange={(e) =>
                      setConfigAlerte({
                        ...configAlerte,
                        joursFixesAlerte: e.target.value === '' ? '' : Math.max(1, Number(e.target.value))
                      })
                    }
                    className={`w-full border rounded-lg p-1.5 text-xs ${inputBg}`}
                  />
                </div>
              ) : (
                <div className={`p-2.5 rounded-xl border sm:col-span-2 ${innerCardBg}`}>
                  <label className={`block text-[9px] uppercase font-bold mb-1.5 ${subTitleColor}`}>
                    Ajustement rapide des paliers (en jours avant expiration)
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[
                      { mois: 1, label: '1 Mois' },
                      { mois: 2, label: '2 Mois' },
                      { mois: 3, label: '3 Mois' },
                      { mois: 6, label: '6 Mois' },
                      { mois: 12, label: '1 An' }
                    ].map((p) => (
                      <div key={p.mois} className="text-center">
                        <span className="block text-[8.5px] font-bold mb-0.5">{p.label}</span>
                        <input
                          type="tel"
                          inputMode="numeric"
                          value={configAlerte.paliersJours?.[p.mois] ?? ''}
                          onChange={(e) => {
                            const val = e.target.value === '' ? '' : Math.max(1, Number(e.target.value));
                            setConfigAlerte({
                              ...configAlerte,
                              paliersJours: {
                                ...configAlerte.paliersJours,
                                [p.mois]: val
                              }
                            });
                          }}
                          className={`w-full border rounded p-1 text-[11px] text-center ${inputBg}`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-300/40">
              <button
                type="button"
                onClick={reinitialiserPaliersAlerte}
                className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase cursor-pointer ${secondaryBtnBg}`}
              >
                Réinitialiser paliers
              </button>
              <button
                type="button"
                disabled={!modificationsConfigAlerte || chargementConfigAlerte}
                onClick={enregistrerConfigAlerte}
                className={`px-4 py-1.5 rounded-xl text-[10px] font-black uppercase cursor-pointer ${
                  modificationsConfigAlerte ? accentBtnBg : 'bg-slate-400 text-slate-700 cursor-not-allowed'
                }`}
              >
                {chargementConfigAlerte ? 'Enregistrement...' : 'Enregistrer compteur 💾'}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalActive === 'paiements' && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-lg rounded-2xl shadow-2xl border p-5 space-y-4 ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40">
              <h3 className={`font-black uppercase text-xs sm:text-sm flex items-center gap-2 ${titleColor}`}>
                <span>💳</span> GESTION DE LA PASSERELLE DE PAIEMENT
              </h3>
              <button onClick={() => setModalActive(null)} className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}>
                Fermer ✕
              </button>
            </div>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-5 w-full py-2">
              <div className="space-y-2 flex-1 w-full pr-0 sm:pr-4">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-black uppercase text-xs tracking-wide">PASSERELLE CINETPAY (1.0 AURORE)</span>
                  <span className={`text-[10px] font-black px-3 py-0.5 rounded-full border ${isDarkMode ? 'bg-slate-800 text-slate-300 border-slate-700' : 'bg-[#0d2347]/10 text-[#0d2347] border-[#0d2347]/30'}`}>
                    MODE CONTOURNEMENT {modeContournement ? '(ACTIF)' : '(INACTIF)'}
                  </span>
                </div>
                <p className={`text-[11px] leading-relaxed w-full font-medium ${subTitleColor}`}>
                  Lorsque le contournement est actif, CinetPay est court-circuité globalement : les nouvelles entreprises sur le lien public sont créées et activées immédiatement sans exigence de paiement.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input type="checkbox" checked={modeContournement} onChange={demanderConfirmationBasculement} className="sr-only peer" />
                <div className={`w-12 h-6 bg-slate-600 rounded-full transition-colors relative ${modeContournement ? 'bg-emerald-500' : 'bg-slate-500'}`}>
                  <div className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform ${modeContournement ? 'translate-x-6' : 'translate-x-0'}`}></div>
                </div>
              </label>
            </div>
          </div>
        </div>
      )}

      {modalActive === 'tarifs' && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-2xl rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[90vh] overflow-y-auto ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40">
              <h3 className={`font-black uppercase text-xs sm:text-sm ${titleColor}`}>
                🏷️ Configuration des Tarifs, Frais et Paliers de Réductions
              </h3>
              <button onClick={() => setModalActive(null)} className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}>
                Fermer ✕
              </button>
            </div>

            <form onSubmit={initierEnregistrementTarifs} className="space-y-4">
              <div className="space-y-2.5">
                <h4 className={`font-black uppercase text-[10px] sm:text-[11px] ${titleColor}`}>1. Tarifs par Module</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {['Boutique', 'Logistique', 'Livraison', 'Tontine', 'Electorat'].map((mod) => (
                    <div key={mod} className={`p-3 rounded-xl border ${innerCardBg} space-y-2 shadow-2xs`}>
                      <h5 className={`font-black text-xs uppercase ${titleColor}`}>{mod}</h5>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className={`block text-[8.5px] uppercase font-bold mb-1 truncate ${subTitleColor}`}>Installation (XAF)</label>
                          <input
                            type="tel"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            onFocus={(e) => e.target.select()}
                            value={tarifsConfig[mod]?.installation ?? 0}
                            onChange={(e) => setTarifsConfig({
                              ...tarifsConfig,
                              [mod]: { ...tarifsConfig[mod], installation: e.target.value === '' ? '' : Number(e.target.value) }
                            })}
                            className={`w-full border rounded-lg p-2 text-xs font-bold text-center ${inputBg}`}
                          />
                        </div>
                        <div>
                          <label className={`block text-[8.5px] uppercase font-bold mb-1 truncate ${subTitleColor}`}>Mensuel / User (XAF)</label>
                          <input
                            type="tel"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            onFocus={(e) => e.target.select()}
                            value={tarifsConfig[mod]?.mensuelPerUser ?? 0}
                            onChange={(e) => setTarifsConfig({
                              ...tarifsConfig,
                              [mod]: { ...tarifsConfig[mod], mensuelPerUser: e.target.value === '' ? '' : Number(e.target.value) }
                            })}
                            className={`w-full border rounded-lg p-2 text-xs font-bold text-center ${inputBg}`}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-300/40">
                <div className="space-y-2.5">
                  <div className="flex justify-between items-center">
                    <h4 className={`font-black uppercase text-[10px] sm:text-[11px] ${titleColor}`}>2. Réductions par Durée (%)</h4>
                    <button type="button" onClick={ajouterPalierDuree} className="bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg transition cursor-pointer shadow-xs">
                      + Ajouter
                    </button>
                  </div>
                  <div className={`p-3 rounded-xl border ${innerCardBg} space-y-2.5`}>
                    {(tarifsConfig.remisesDuree || []).map((palier, index) => (
                      <div key={index} className={`flex items-center gap-2 p-2 rounded-lg border ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-200 border-slate-300'}`}>
                        <span className="text-[10px] font-bold shrink-0">Dès :</span>
                        <input type="tel" inputMode="numeric" value={palier.seuil} onChange={(e) => modifierPalierDuree(index, 'seuil', e.target.value)} className={`w-14 border rounded p-1 text-xs text-center font-bold ${inputBg}`} />
                        <span className="text-[10px] font-bold shrink-0">mois →</span>
                        <input type="tel" inputMode="numeric" value={palier.taux} onChange={(e) => modifierPalierDuree(index, 'taux', e.target.value)} className={`w-14 border rounded p-1 text-xs text-center font-bold ${inputBg}`} />
                        <span className="text-[10px] font-black shrink-0">%</span>
                        <button type="button" onClick={() => supprimerPalierDuree(index)} className="ml-auto bg-rose-600 hover:bg-rose-700 text-white p-1 rounded text-xs">✕</button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex justify-between items-center">
                    <h4 className={`font-black uppercase text-[10px] sm:text-[11px] ${titleColor}`}>3. Réductions par Utilisateurs (%)</h4>
                    <button type="button" onClick={ajouterPalierUser} className="bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg transition cursor-pointer shadow-xs">
                      + Ajouter
                    </button>
                  </div>
                  <div className={`p-3 rounded-xl border ${innerCardBg} space-y-2.5`}>
                    {(tarifsConfig.remisesUsers || []).map((palier, index) => (
                      <div key={index} className={`flex items-center gap-2 p-2 rounded-lg border ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-200 border-slate-300'}`}>
                        <span className="text-[10px] font-bold shrink-0">Dès :</span>
                        <input type="tel" inputMode="numeric" value={palier.seuil} onChange={(e) => modifierPalierUser(index, 'seuil', e.target.value)} className={`w-14 border rounded p-1 text-xs text-center font-bold ${inputBg}`} />
                        <span className="text-[10px] font-bold shrink-0">users →</span>
                        <input type="tel" inputMode="numeric" value={palier.taux} onChange={(e) => modifierPalierUser(index, 'taux', e.target.value)} className={`w-14 border rounded p-1 text-xs text-center font-bold ${inputBg}`} />
                        <span className="text-[10px] font-black shrink-0">%</span>
                        <button type="button" onClick={() => supprimerPalierUser(index)} className="ml-auto bg-rose-600 hover:bg-rose-700 text-white p-1 rounded text-xs">✕</button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t flex justify-end gap-2">
                <button type="button" onClick={() => setModalActive(null)} className={`px-4 py-2 rounded-xl text-xs font-bold ${secondaryBtnBg}`}>Annuler</button>
                <button type="submit" disabled={!modificationsApportees || chargementTarifs} className={`px-4 py-2 rounded-xl text-xs font-black uppercase ${modificationsApportees ? accentBtnBg : 'bg-slate-400 text-slate-700 cursor-not-allowed'}`}>
                  {chargementTarifs ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalActive === 'entreprises' && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-2 sm:p-4 animate-fadeIn">
          <div className={`w-full max-w-5xl h-[94vh] rounded-2xl shadow-2xl border p-4 sm:p-5 flex flex-col space-y-3 overflow-hidden ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40 shrink-0">
              <h3 className={`font-black uppercase text-xs sm:text-sm ${titleColor}`}>
                🏢 Liste globale des entreprises de l'écosystème ({listeEntreprises.length})
              </h3>
              <button onClick={() => setModalActive(null)} className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}>
                Fermer ✕
              </button>
            </div>

            {chargementEntreprises && listeEntreprises.length === 0 ? (
              <div className={`flex-1 flex items-center justify-center text-center font-bold ${subTitleColor}`}>Chargement des entreprises...</div>
            ) : listeEntreprises.length === 0 ? (
              <div className={`flex-1 flex items-center justify-center text-center font-bold ${subTitleColor}`}>Aucune entreprise enregistrée pour le moment.</div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
                {listeEntreprises.map((ent) => {
                  const idEnt = ent.id_entreprise || ent.id;
                  const nbConsommes = utilisateursParEntreprise[idEnt] || 0;
                  const limiteMax = Number(ent.limite_utilisateurs) || 1;
                  const dateExpStr = formaterDateExpirationEntreprise(ent);

                  return (
                    <div
                      key={idEnt}
                      className={`p-3 rounded-xl border transition flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'}`}
                    >
                      <div className="space-y-1 cursor-pointer flex-1 min-w-0" onClick={() => ouvrirDetailsEntreprise(ent)}>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${isDarkMode ? 'bg-slate-800 text-slate-300 border-slate-700' : 'bg-[#0d2347]/10 text-[#0d2347] border-[#0d2347]/30'}`}>
                            {idEnt}
                          </span>
                          <h4 className="font-black uppercase text-xs tracking-wide truncate">
                            {ent.nom_entreprise || 'Nom non défini'}
                          </h4>
                        </div>
                        <div className={`text-[10px] flex flex-wrap gap-x-4 gap-y-0.5 font-medium ${subTitleColor}`}>
                          <span>📧 {ent.email || 'N/A'}</span>
                          <span>📞 {ent.telephone || 'N/A'}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 w-full lg:w-auto justify-between lg:justify-end border-t lg:border-t-0 pt-2 lg:pt-0 border-slate-300/40 shrink-0">
                        <div className="text-right hidden sm:block">
                          <span className={`text-[9px] block uppercase font-bold ${subTitleColor}`}>Licences / Users</span>
                          <span className="text-xs font-mono font-black text-emerald-500">
                            {nbConsommes} / {limiteMax} actifs
                          </span>
                        </div>

                        <div className="text-right px-2.5 py-1 rounded-lg border border-slate-300/30 bg-slate-900/5 dark:bg-slate-800/60">
                          <span className={`text-[9px] block uppercase font-bold ${subTitleColor}`}>Expiration</span>
                          <span className="text-xs font-mono font-black text-amber-400">
                            {dateExpStr}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEntrepriseCibleAcces(ent);
                            }}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[10px] px-3 py-1.5 rounded-lg shadow-sm transition uppercase cursor-pointer flex items-center gap-1"
                            title="Accéder directement à cette entreprise"
                          >
                            <span>🚀</span> Accéder
                          </button>

                          <button
                            type="button"
                            onClick={() => ouvrirDetailsEntreprise(ent)}
                            className={`font-black text-[10px] px-3 py-1.5 rounded-lg shadow-sm transition uppercase cursor-pointer ${accentBtnBg}`}
                          >
                            Voir détails 🔍
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {entrepriseCibleAcces && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-sm rounded-2xl p-5 space-y-4 text-center shadow-2xl border ${cardBg}`}>
            <div className="space-y-1.5">
              <span className="text-2xl">🚀</span>
              <h4 className="font-black text-xs sm:text-sm uppercase tracking-wide text-emerald-500">
                Confirmation d'accès
              </h4>
              <p className="text-[11px] font-semibold leading-relaxed pt-1">
                Voulez-vous vraiment accéder à l'entreprise <strong className="uppercase text-cyan-400">"{entrepriseCibleAcces.nom_entreprise || entrepriseCibleAcces.id_entreprise}"</strong> ?
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEntrepriseCibleAcces(null)}
                className={`py-2 px-3 rounded-xl font-black text-xs uppercase ${secondaryBtnBg}`}
              >
                Annuler ✕
              </button>
              <button
                type="button"
                onClick={executerAccesEntreprise}
                className="py-2 px-3 rounded-xl font-black text-xs uppercase bg-emerald-600 hover:bg-emerald-500 text-white shadow-md transition"
              >
                Confirmer ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {modalActive === 'notifications' && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-xl rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[90vh] overflow-y-auto ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40">
              <h3 className={`font-black uppercase text-xs sm:text-sm ${titleColor}`}>
                📢 Centre de Diffusion des Notifications
              </h3>
              <button onClick={() => setModalActive(null)} className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}>
                Fermer ✕
              </button>
            </div>
            <CentreNotificationSuperAdmin />
          </div>
        </div>
      )}

      {modalActive === 'modules' && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-xl rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[90vh] overflow-y-auto ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40 gap-2">
              <h3 className={`font-black uppercase text-xs sm:text-sm ${titleColor}`}>
                🧩 Gestion Centralisée des Modules (Base de Données)
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={initialisationModulesEnCours}
                  onClick={synchroniserModulesOfficiels}
                  title="Aligner la base de données avec vos modules officiels"
                  className="bg-amber-600 hover:bg-amber-500 text-white font-bold px-2.5 py-1 rounded-lg text-[10px] uppercase cursor-pointer shadow-xs"
                >
                  {initialisationModulesEnCours ? 'Sync...' : '🔄 Aligner BD'}
                </button>
                <button onClick={() => setModalActive(null)} className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}>
                  Fermer ✕
                </button>
              </div>
            </div>

            {chargementModules && listeModulesSupabase.length === 0 ? (
              <div className={`py-12 text-center font-bold ${subTitleColor}`}>Chargement des modules et comptage des souscriptions...</div>
            ) : listeModulesSupabase.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className={`font-bold ${subTitleColor}`}>Aucun module enregistré dans la table `espaces_modules`.</p>
                <button
                  type="button"
                  disabled={initialisationModulesEnCours}
                  onClick={synchroniserModulesOfficiels}
                  className={`px-4 py-2 rounded-xl font-black text-xs uppercase cursor-pointer ${accentBtnBg}`}
                >
                  {initialisationModulesEnCours ? 'Initialisation...' : '➕ Initialiser les modules officiels'}
                </button>
              </div>
            ) : (
              <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
                {listeModulesSupabase.map((mod) => {
                  const estVisible = mod.visible !== false;
                  const estActifSouscription = mod.souscription_active !== false;

                  const codeUpper = (mod.code_espace || '').toUpperCase();
                  const nomCleMatching = LISTE_MODULES_DISPONIBLES.find(m => codeUpper.includes(m)) || codeUpper;

                  const nombreEntreprisesInscrites = comptageSouscriptionsModules[nomCleMatching] || 0;
                  const moduleEnProduction = nombreEntreprisesInscrites > 0;

                  return (
                    <div key={mod.id} className={`p-3.5 rounded-xl border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 ${innerCardBg}`}>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded ${isDarkMode ? 'bg-slate-900 text-cyan-400' : 'bg-[#0d2347]/15 text-[#0d2347]'}`}>
                            {mod.code_espace}
                          </span>
                          <h4 className="font-black uppercase text-xs">{mod.nom_espace}</h4>
                        </div>
                        <div className="flex items-center gap-2">
                          <p className="text-[10px] text-slate-400">{mod.description || 'Aucune description.'}</p>
                          <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${nombreEntreprisesInscrites > 0 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-500/20 text-slate-400'}`}>
                            🏢 {nombreEntreprisesInscrites} entreprise(s) inscrite(s)
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 w-full sm:w-auto justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-300/40">
                        {moduleEnProduction ? (
                          <span className="bg-amber-500/20 text-amber-400 border border-amber-500/30 px-3 py-1.5 rounded-lg text-[9.5px] font-black uppercase tracking-wide">
                            🔒 Verrouillé (En prod)
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => demanderConfirmationModule(mod, 'visible', estVisible)}
                              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer ${
                                estVisible ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-500 hover:bg-slate-600 text-white'
                              }`}
                              title="Rendre visible ou masquer le module"
                            >
                              {estVisible ? '👁️ Visible' : '🔒 Masqué'}
                            </button>

                            <button
                              type="button"
                              onClick={() => demanderConfirmationModule(mod, 'souscription_active', estActifSouscription)}
                              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition cursor-pointer ${
                                estActifSouscription ? 'bg-cyan-600 hover:bg-cyan-500 text-white' : 'bg-rose-600 hover:bg-rose-500 text-white'
                              }`}
                              title="Activer ou bloquer la souscription à ce module"
                            >
                              {estActifSouscription ? '✅ Souscriptible' : '⛔ Bloqué'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {confirmModuleModal.ouverte && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-sm rounded-2xl p-5 space-y-4 text-center shadow-2xl border ${cardBg}`}>
            <div className="space-y-1.5">
              <span className="text-2xl">⚠️</span>
              <h4 className="font-black text-xs sm:text-sm uppercase tracking-wide text-amber-500">
                Confirmation requise
              </h4>
              <p className="text-[11px] font-semibold leading-relaxed pt-1">
                Voulez-vous vraiment <span className="underline font-black">{confirmModuleModal.valeurActuelle ? (confirmModuleModal.champ === 'visible' ? 'masquer' : 'bloquer') : (confirmModuleModal.champ === 'visible' ? 'rendre visible' : 'rendre souscriptible')}</span> le module <strong className="uppercase text-cyan-400">"{confirmModuleModal.nomModule}"</strong> ?
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModuleModal({ ouverte: false, idModule: null, nomModule: '', champ: '', valeurActuelle: true })}
                className={`py-2 px-3 rounded-xl font-black text-xs uppercase ${secondaryBtnBg}`}
              >
                Annuler ✕
              </button>
              <button
                type="button"
                onClick={executerModificationModule}
                className="py-2 px-3 rounded-xl font-black text-xs uppercase bg-emerald-600 hover:bg-emerald-500 text-white shadow-md transition"
              >
                Confirmer ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {modalActive === 'maintenance' && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-md rounded-2xl shadow-2xl border p-6 space-y-4 text-center ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40">
              <h3 className={`font-black uppercase text-xs ${titleColor}`}>⚙️ Maintenance Système</h3>
              <button onClick={() => setModalActive(null)} className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}>Fermer ✕</button>
            </div>
            <p className={`py-8 text-xs font-bold ${subTitleColor}`}>Outils de maintenance, purges de cache et journaux système.</p>
          </div>
        </div>
      )}

      {modalActive === 'tableaux' && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-4xl rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[90vh] overflow-y-auto ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40">
              <h3 className={`font-black uppercase text-xs sm:text-sm ${titleColor}`}>
                📋 Gestionnaire de Tableaux Dynamiques
              </h3>
              <button onClick={() => { setModalActive(null); setTableauEnEditionId(null); }} className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}>
                Fermer ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pb-2 border-b border-slate-300/40">
              <button
                type="button"
                onClick={() => {
                  setSousVueTableau('creer');
                  setTableauEnEditionId(null);
                  setNouveauTableauTitre('');
                  setAvecNumerotationAutomatique(true);
                  setColonnesTableau([{ id: 1, nom: 'Nom et Prénom', type: 'texte' }]);
                }}
                className={`py-2 px-3 rounded-xl font-black text-xs uppercase transition cursor-pointer flex items-center justify-center gap-2 ${
                  sousVueTableau === 'creer' ? accentBtnBg : secondaryBtnBg
                }`}
              >
                <span>➕</span> {tableauEnEditionId ? 'Modifier la structure' : 'Créer un tableau'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSousVueTableau('liste');
                  chargerTableauxSupabase();
                }}
                className={`py-2 px-3 rounded-xl font-black text-xs uppercase transition cursor-pointer flex items-center justify-center gap-2 ${
                  sousVueTableau === 'liste' ? accentBtnBg : secondaryBtnBg
                }`}
              >
                <span>📂</span> Mes tableaux enregistrés ({listeTableaux.length})
              </button>
            </div>

            {sousVueTableau === 'creer' ? (
              <div className={`p-4 rounded-xl border space-y-3 ${innerCardBg}`}>
                <h4 className={`font-black uppercase text-xs ${titleColor}`}>
                  {tableauEnEditionId ? '✏️ Modifier la structure du tableau' : '➕ Créer un nouveau tableau personnalisé'}
                </h4>

                <div>
                  <label className="block text-[9px] uppercase font-bold mb-1">Nom du tableau</label>
                  <input
                    type="text"
                    value={nouveauTableauTitre}
                    onChange={(e) => setNouveauTableauTitre(e.target.value)}
                    placeholder="Ex: Liste des participants..."
                    className={`w-full border rounded-lg p-2 text-xs ${inputBg}`}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="checkAuto"
                    checked={avecNumerotationAutomatique}
                    onChange={(e) => setAvecNumerotationAutomatique(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer"
                  />
                  <label htmlFor="checkAuto" className="font-bold text-xs cursor-pointer">
                    Activer la première colonne en numérotation automatique croissante (1, 2, 3...)
                  </label>
                </div>

                <div className="space-y-2 pt-2">
                  <div className="flex justify-between items-center">
                    <span className="font-bold uppercase text-[10px]">Colonnes personnalisées :</span>
                    <button
                      type="button"
                      onClick={() => setColonnesTableau([...colonnesTableau, { id: Date.now(), nom: `Colonne ${colonnesTableau.length + 1}`, type: 'texte' }])}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1 rounded text-[10px]"
                    >
                      + Ajouter une colonne
                    </button>
                  </div>

                  <div className="space-y-2">
                    {colonnesTableau.map((col, idx) => (
                      <div key={col.id} className="flex items-center gap-2">
                        <span className="font-bold text-[10px] w-6">#{idx + 1}</span>
                        <input
                          type="text"
                          value={col.nom}
                          onChange={(e) => {
                            const copie = [...colonnesTableau];
                            copie[idx].nom = e.target.value;
                            setColonnesTableau(copie);
                          }}
                          placeholder={`Nom de la colonne ${idx + 1}`}
                          className={`w-full border rounded-lg p-1.5 text-xs ${inputBg}`}
                        />
                        {colonnesTableau.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setColonnesTableau(colonnesTableau.filter((_, i) => i !== idx))}
                            className="bg-rose-600 text-white px-2 py-1.5 rounded text-xs font-bold"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={chargementCreationTableau}
                  onClick={async () => {
                    if (!nouveauTableauTitre.trim()) {
                      afficherMessageModal("Erreur", "Veuillez donner un nom à votre tableau.", "erreur");
                      return;
                    }

                    let finalColonnes = [...colonnesTableau];
                    if (avecNumerotationAutomatique) {
                      finalColonnes.unshift({ id: 'auto_num', nom: 'N°', type: 'nombre', automatique: true });
                    }

                    setChargementCreationTableau(true);
                    try {
                      if (tableauEnEditionId) {
                        const { error } = await supabase
                          .from('tableaux_dynamiques')
                          .update({
                            titre: nouveauTableauTitre.trim(),
                            colonnes: finalColonnes
                          })
                          .eq('id', tableauEnEditionId);

                        if (error) throw error;

                        setTableauEnEditionId(null);
                        afficherMessageModal("Succès", "La structure du tableau a été mise à jour et synchronisée !", "succes");
                      } else {
                        const nouveauTabPayload = {
                          titre: nouveauTableauTitre.trim(),
                          colonnes: finalColonnes,
                          lignes: []
                        };

                        const { error } = await supabase
                          .from('tableaux_dynamiques')
                          .insert([nouveauTabPayload]);

                        if (error) throw error;

                        afficherMessageModal("Succès", "Votre tableau a été créé et synchronisé !", "succes");
                      }

                      setNouveauTableauTitre('');
                      setColonnesTableau([{ id: 1, nom: 'Nom et Prénom', type: 'texte' }]);
                      await chargerTableauxSupabase();
                      setSousVueTableau('liste');
                    } catch (err) {
                      afficherMessageModal("Erreur de synchronisation", "Impossible d'enregistrer sur Supabase : " + err.message, "erreur");
                    } finally {
                      setChargementCreationTableau(false);
                    }
                  }}
                  className={`w-full py-2.5 rounded-xl font-black uppercase text-xs shadow-md ${chargementCreationTableau ? 'opacity-50 cursor-not-allowed' : ''} ${accentBtnBg}`}
                >
                  {chargementCreationTableau ? 'Enregistrement en cours...' : (tableauEnEditionId ? 'Mettre à jour le Tableau 💾' : 'Enregistrer et Créer le Tableau 🚀')}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <h4 className={`font-black uppercase text-xs ${titleColor}`}>📂 Mes Tableaux Synchronisés ({listeTableaux.length})</h4>
                  <button
                    onClick={chargerTableauxSupabase}
                    className="bg-slate-700 hover:bg-slate-600 text-white px-2 py-1 rounded text-[10px] font-bold"
                  >
                    🔄 Rafraîchir
                  </button>
                </div>

                {chargementTableaux ? (
                  <p className={`text-xs font-medium py-6 text-center ${subTitleColor}`}>Chargement des tableaux...</p>
                ) : listeTableaux.length === 0 ? (
                  <p className={`text-xs font-medium italic py-6 text-center ${subTitleColor}`}>Aucun tableau trouvé.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {listeTableaux.map((tab) => (
                      <div key={tab.id} className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 ${innerCardBg}`}>
                        <div>
                          <h5 className="font-black text-xs uppercase tracking-wide">{tab.titre}</h5>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {tab.colonnes.length} colonne(s) | {tab.lignes.length} ligne(s)
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => {
                              setTableauEnCoursRemplissage(tab);
                              setModalRemplissageOuverte(true);
                            }}
                            className={`flex-1 py-1.5 px-2 rounded-lg font-black text-[10px] uppercase ${accentBtnBg}`}
                          >
                            Remplir / Consulter 📝
                          </button>

                          <button
                            onClick={() => {
                              setTableauEnEditionId(tab.id);
                              setNouveauTableauTitre(tab.titre);
                              const colsSansAuto = tab.colonnes.filter(c => !c.automatique);
                              const aAuto = tab.colonnes.some(c => c.automatique);
                              setAvecNumerotationAutomatique(aAuto);
                              setColonnesTableau(colsSansAuto.length > 0 ? colsSansAuto : [{ id: 1, nom: 'Nom', type: 'texte' }]);
                              setSousVueTableau('creer');
                            }}
                            className="bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1.5 rounded-lg text-xs font-bold"
                            title="Modifier la structure"
                          >
                            ✏️
                          </button>

                          <button
                            onClick={async () => {
                              if (window.confirm(`Voulez-vous vraiment supprimer le tableau "${tab.titre}" ?`)) {
                                try {
                                  const { error } = await supabase
                                    .from('tableaux_dynamiques')
                                    .delete()
                                    .eq('id', tab.id);

                                  if (error) throw error;
                                  await chargerTableauxSupabase();
                                  afficherMessageModal("Supprimé", "Le tableau a été supprimé avec succès.", "succes");
                                } catch (err) {
                                  afficherMessageModal("Erreur", "Impossible de supprimer : " + err.message, "erreur");
                                }
                              }
                            }}
                            className="bg-rose-600 hover:bg-rose-700 text-white p-1.5 rounded-lg text-xs"
                            title="Supprimer"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {modalRemplissageOuverte && tableauEnCoursRemplissage && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className={`w-full max-w-4xl rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[90vh] overflow-y-auto ${cardBg}`}>

            <div className="flex items-center justify-between border-b pb-3 border-slate-300/40">
              <div className="flex items-center gap-2.5">
                <span className="text-xl">📊</span>
                <div>
                  <h4 className={`font-black uppercase text-sm tracking-wide ${titleColor}`}>
                    {tableauEnCoursRemplissage.titre}
                  </h4>
                  <p className="text-[10px] font-bold text-emerald-500 uppercase tracking-wider">
                    Généré par 4TSuite Manager
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 print:hidden">
                <button
                  onClick={() => window.print()}
                  className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer flex items-center gap-1.5 ${secondaryBtnBg}`}
                >
                  <span>🖨️</span> Imprimer / Exporter
                </button>
                <button
                  onClick={() => { setModalRemplissageOuverte(false); setTableauEnCoursRemplissage(null); }}
                  className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}
                >
                  Fermer ✕
                </button>
              </div>
            </div>

            <div className="flex justify-between items-center print:hidden">
              <span className="text-[10px] font-bold uppercase text-slate-400">Données enregistrées ({tableauEnCoursRemplissage.lignes.length} lignes)</span>
              <button
                onClick={() => {
                  const initialData = {};
                  tableauEnCoursRemplissage.colonnes.forEach((col, idx) => {
                    if (col.automatique && idx === 0) {
                      initialData[col.nom] = (tableauEnCoursRemplissage.lignes.length + 1);
                    } else {
                      initialData[col.nom] = '';
                    }
                  });
                  setNouvelleLigneDonnees(initialData);
                  setIndexLigneEnEdition(null);
                  setModalSaisieLigneOuverte(true);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase shadow-sm ${accentBtnBg}`}
              >
                + Ajouter une ligne
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-300/40">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className={isDarkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-800'}>
                    {tableauEnCoursRemplissage.colonnes.map((col, idx) => (
                      <th key={idx} className="p-2.5 font-black uppercase border-b border-slate-300/40">
                        {col.nom} {col.automatique && '⚙️'}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tableauEnCoursRemplissage.lignes.length === 0 ? (
                    <tr>
                      <td colSpan={tableauEnCoursRemplissage.colonnes.length} className="text-center py-8 text-slate-400 font-bold">
                        Aucune donnée enregistrée.
                      </td>
                    </tr>
                  ) : (
                    tableauEnCoursRemplissage.lignes.map((ligne, lIndex) => (
                      <tr
                        key={lIndex}
                        onClick={() => {
                          setNouvelleLigneDonnees({ ...ligne });
                          setIndexLigneEnEdition(lIndex);
                          setModalSaisieLigneOuverte(true);
                        }}
                        className={`border-b cursor-pointer transition ${isDarkMode ? 'border-slate-800 hover:bg-slate-800/80' : 'border-slate-200 hover:bg-blue-50/50'}`}
                      >
                        {tableauEnCoursRemplissage.colonnes.map((col, cIndex) => (
                          <td key={cIndex} className="p-2.5 font-medium">
                            {ligne[col.nom] !== undefined ? String(ligne[col.nom]) : '-'}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {modalSaisieLigneOuverte && tableauEnCoursRemplissage && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10 sm:pt-16 overflow-y-auto">
          <div className={`w-full max-w-md rounded-2xl shadow-2xl border p-5 space-y-4 ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40">
              <h4 className={`font-black uppercase text-xs ${titleColor}`}>
                {indexLigneEnEdition !== null ? '✏️ Modifier ou supprimer la ligne' : '➕ Ajouter une information'}
              </h4>
              <button onClick={() => setModalSaisieLigneOuverte(false)} className={`text-xs font-bold px-2 py-0.5 rounded ${secondaryBtnBg}`}>✕</button>
            </div>

            <div className="space-y-3">
              {tableauEnCoursRemplissage.colonnes.map((col, idx) => (
                <div key={idx}>
                  <label className="block text-[9px] uppercase font-bold mb-1">{col.nom} {col.automatique && '(Auto)'}</label>
                  <input
                    type="text"
                    disabled={col.automatique}
                    value={nouvelleLigneDonnees[col.nom] !== undefined ? nouvelleLigneDonnees[col.nom] : ''}
                    onChange={(e) => {
                      setNouvelleLigneDonnees({
                        ...nouvelleLigneDonnees,
                        [col.nom]: e.target.value
                      });
                    }}
                    className={`w-full border rounded-lg p-2 text-xs ${col.automatique ? 'opacity-60 cursor-not-allowed' : ''} ${inputBg}`}
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setModalSaisieLigneOuverte(false)} className={`py-2 rounded-xl font-black text-xs uppercase ${secondaryBtnBg}`}>Annuler</button>
                <button
                  onClick={async () => {
                    let nouvellesLignes = [...tableauEnCoursRemplissage.lignes];
                    if (indexLigneEnEdition !== null) {
                      nouvellesLignes[indexLigneEnEdition] = nouvelleLigneDonnees;
                    } else {
                      nouvellesLignes.push(nouvelleLigneDonnees);
                    }

                    try {
                      const { error } = await supabase
                        .from('tableaux_dynamiques')
                        .update({ lignes: nouvellesLignes })
                        .eq('id', tableauEnCoursRemplissage.id);

                      if (error) throw error;

                      const tableauMisAJour = { ...tableauEnCoursRemplissage, lignes: nouvellesLignes };
                      setTableauEnCoursRemplissage(tableauMisAJour);
                      await chargerTableauxSupabase();

                      setModalSaisieLigneOuverte(false);
                      afficherMessageModal("Succès", indexLigneEnEdition !== null ? "Ligne modifiée !" : "Ligne ajoutée !", "succes");
                    } catch (err) {
                      afficherMessageModal("Erreur", "Impossible de synchroniser : " + err.message, "erreur");
                    }
                  }}
                  className={`py-2 rounded-xl font-black text-xs uppercase ${accentBtnBg}`}
                >
                  Enregistrer ✓
                </button>
              </div>

              {indexLigneEnEdition !== null && (
                <button
                  type="button"
                  onClick={async () => {
                    if (window.confirm("Voulez-vous vraiment supprimer cette ligne ?")) {
                      const nouvellesLignes = tableauEnCoursRemplissage.lignes.filter((_, idx) => idx !== indexLigneEnEdition);
                      const colonnesAuto = tableauEnCoursRemplissage.colonnes.filter(c => c.automatique);
                      const lignesMisesAJour = nouvellesLignes.map((lig, indexLig) => {
                        const copieLig = { ...lig };
                        colonnesAuto.forEach(ca => {
                          copieLig[ca.nom] = indexLig + 1;
                        });
                        return copieLig;
                      });

                      try {
                        const { error } = await supabase
                          .from('tableaux_dynamiques')
                          .update({ lignes: lignesMisesAJour })
                          .eq('id', tableauEnCoursRemplissage.id);

                        if (error) throw error;

                        const tableauMisAJour = { ...tableauEnCoursRemplissage, lignes: lignesMisesAJour };
                        setTableauEnCoursRemplissage(tableauMisAJour);
                        await chargerTableauxSupabase();

                        setModalSaisieLigneOuverte(false);
                        afficherMessageModal("Supprimé", "La ligne a été supprimée.", "succes");
                      } catch (err) {
                        afficherMessageModal("Erreur", "Impossible de supprimer : " + err.message, "erreur");
                      }
                    }
                  }}
                  className="w-full py-2 rounded-xl font-black text-xs uppercase bg-rose-600 hover:bg-rose-700 text-white transition shadow-sm"
                >
                  Supprimer cette ligne 🗑️
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {entrepriseSelectionnee && donneesEdition && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-lg rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[90vh] overflow-y-auto ${cardBg}`}>

            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40">
              <div>
                <span className={`font-mono text-[10px] font-bold ${titleColor}`}>{idEntEdition}</span>
                <input
                  type="text"
                  value={donneesEdition.nom_entreprise || ''}
                  onChange={(e) => setDonneesEdition({ ...donneesEdition, nom_entreprise: e.target.value })}
                  className={`w-full border rounded-lg px-2 py-1 text-sm sm:text-base font-black uppercase mt-1 ${inputBg}`}
                />
              </div>
              <button
                type="button"
                onClick={() => { setEntrepriseSelectionnee(null); setDonneesEdition(null); setUtilisateursEntrepriseSelectionnee([]); setRolesEntrepriseSelectionnee([]); }}
                className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}
              >
                Fermer ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className={`p-3 rounded-xl border space-y-2 ${innerCardBg}`}>
                <span className={`text-[9px] uppercase font-bold block ${subTitleColor}`}>Contact & Email</span>
                <div>
                  <label className="text-[9px] font-semibold text-slate-500">Email</label>
                  <input
                    type="email"
                    value={donneesEdition.email || ''}
                    onChange={(e) => setDonneesEdition({ ...donneesEdition, email: e.target.value })}
                    className={`w-full border rounded-md p-1.5 text-xs ${inputBg}`}
                  />
                </div>
                <div>
                  <label className="text-[9px] font-semibold text-slate-500">Téléphone</label>
                  <input
                    type="text"
                    value={donneesEdition.telephone || ''}
                    onChange={(e) => setDonneesEdition({ ...donneesEdition, telephone: e.target.value })}
                    className={`w-full border rounded-md p-1.5 text-xs ${inputBg}`}
                  />
                </div>
              </div>

              <div className={`p-3 rounded-xl border space-y-2 ${innerCardBg}`}>
                <span className={`text-[9px] uppercase font-bold block ${subTitleColor}`}>Statut & Durée (Mois)</span>
                <div>
                  <label className="text-[9px] font-semibold text-slate-500">Statut Licence</label>
                  <select
                    value={donneesEdition.statut_licence || 'ACTIF'}
                    onChange={(e) => setDonneesEdition({ ...donneesEdition, statut_licence: e.target.value })}
                    className={`w-full border rounded-md p-1.5 text-xs font-bold ${inputBg}`}
                  >
                    <option value="ACTIF">ACTIF</option>
                    <option value="EXPIRE">EXPIRE</option>
                    <option value="suspendu">SUSPENDU</option>
                  </select>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] font-bold text-slate-400">Mois :</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => modifierMoisAbonnement(-1)} className="bg-slate-700 hover:bg-slate-600 text-white font-black px-2.5 py-0.5 rounded text-xs">-</button>
                    <button type="button" onClick={() => modifierMoisAbonnement(1)} className="bg-emerald-600 hover:bg-emerald-500 text-white font-black px-2.5 py-0.5 rounded text-xs">+</button>
                    <span className="text-[10px] font-black pl-1">{donneesEdition.duree_abonnement_mois || 1} mois</span>
                  </div>
                </div>
              </div>
            </div>

            <div className={`p-3 rounded-xl border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-xs ${innerCardBg}`}>
              <span className={`text-[9px] uppercase font-bold ${subTitleColor}`}>📅 Dates Clés :</span>
              <div className="flex flex-wrap items-center gap-4 font-medium">
                <span>Inscription : <strong className="font-bold">{dateInscriptionFormatted}</strong></span>
                <span>⏳ Expiration : <strong className="text-emerald-500 font-bold">{dateExpirationFormatted}</strong></span>
                <span>🔔 Alerte : <strong className="text-amber-500 font-bold">{calculerSeuilAlerteJours(donneesEdition.duree_abonnement_mois || 1, configAlerte)}j avant</strong></span>
              </div>
            </div>

            <div className={`p-3.5 rounded-xl border space-y-2.5 ${innerCardBg}`}>
              <span className={`text-[9px] uppercase font-bold block ${subTitleColor}`}>🧩 Modules & Espaces</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {LISTE_MODULES_DISPONIBLES.map((mod) => {
                  const estActif = espacesActuelsListe.includes(mod);
                  return (
                    <div key={mod} className={`flex items-center justify-between p-2 rounded-lg border text-[10px] ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'}`}>
                      <span className="font-extrabold uppercase">{mod}</span>
                      <div className="flex items-center gap-1.5">
                        <span className={`text-[8.5px] px-1.5 py-0.5 rounded font-bold ${estActif ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                          {estActif ? 'Actif ✓' : 'Inactif ✕'}
                        </span>
                        <button
                          type="button"
                          onClick={() => basculerModuleEntreprise(mod)}
                          className={`px-2.5 py-1 rounded text-[9px] font-black uppercase transition cursor-pointer shadow-xs ${estActif ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white'}`}
                        >
                          {estActif ? 'Supprimer' : 'Activer'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={`p-4 rounded-xl border space-y-3 ${innerCardBg}`}>
              <div className="flex justify-between items-center border-b pb-2 gap-2">
                <h4 className={`font-black uppercase text-xs ${titleColor}`}>📊 Suivi des Licences</h4>
                <div className="flex items-center gap-1.5">
                  {quotaDepasseEdition && (
                    <button
                      type="button"
                      disabled={nettoyageQuotaEnCours}
                      onClick={() => nettoyerQuotaUtilisateursEntreprise(idEntEdition, limiteMaxEdition)}
                      className="bg-amber-600 hover:bg-amber-500 text-white px-2.5 py-1 rounded text-[10px] font-black uppercase cursor-pointer"
                    >
                      {nettoyageQuotaEnCours ? 'Nettoyage...' : '🧹 Nettoyer excédent'}
                    </button>
                  )}
                  <button type="button" onClick={() => modifierLicences(-1)} className="bg-slate-700 text-white px-2 py-0.5 rounded text-xs">-</button>
                  <button type="button" onClick={() => modifierLicences(1)} className="bg-emerald-600 text-white px-2 py-0.5 rounded text-xs">+</button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className={`p-2 rounded-lg border ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-300'}`}>
                  <span className="text-[9px] uppercase block text-slate-400">Total</span>
                  <span className="text-sm font-black font-mono">{limiteMaxEdition}</span>
                </div>
                <div className={`p-2 rounded-lg border ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-300'}`}>
                  <span className="text-[9px] uppercase block text-slate-400">Consommées</span>
                  <span className={`text-sm font-black font-mono ${quotaDepasseEdition ? 'text-rose-500' : 'text-emerald-500'}`}>{nbConsommesEdition}</span>
                </div>
                <div className={`p-2 rounded-lg border ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-300'}`}>
                  <span className="text-[9px] uppercase block text-slate-400">Restantes</span>
                  <span className="text-sm font-black font-mono text-cyan-400">{licencesRestantesEdition}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setModalPersonnelOuverte(true)}
                className={`w-full py-2 px-3 rounded-xl font-black text-xs uppercase transition cursor-pointer ${accentBtnBg}`}
              >
                <span>👥</span> Afficher le personnel ({utilisateursEntrepriseSelectionnee.length}) ➔
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={ouvrirModaleSuppressionEntreprise}
                disabled={chargementActionEntreprise}
                className="py-2 px-3 rounded-xl font-black text-xs uppercase bg-rose-600 hover:bg-rose-700 text-white transition shadow-md cursor-pointer"
              >
                Supprimer 🗑️
              </button>

              <button
                type="button"
                onClick={enregistrerModificationsEntreprise}
                disabled={!modificationsEntrepriseApportees || chargementActionEntreprise}
                className={`py-2 px-3 rounded-xl font-black text-xs uppercase shadow-md transition text-center ${modificationsEntrepriseApportees ? accentBtnBg : 'bg-slate-400 text-slate-700 cursor-not-allowed'}`}
              >
                {chargementActionEntreprise ? 'Enregistrement...' : 'Enregistrer 💾'}
              </button>
            </div>

          </div>
        </div>
      )}

      {modalPersonnelOuverte && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className={`w-full max-w-2xl rounded-2xl shadow-2xl border p-5 space-y-4 max-h-[85vh] overflow-y-auto ${cardBg}`}>
            <div className="flex justify-between items-center border-b pb-3 border-slate-300/40">
              <h3 className={`font-black uppercase text-xs sm:text-sm ${titleColor}`}>
                👥 Personnel de l'entreprise — {entrepriseSelectionnee?.nom_entreprise}
              </h3>
              <button onClick={() => setModalPersonnelOuverte(false)} className={`font-bold px-3 py-1 rounded-lg text-xs cursor-pointer ${secondaryBtnBg}`}>Fermer ✕</button>
            </div>

            {chargementUtilisateursEnt ? (
              <div className="text-center py-12 text-xs font-bold">Chargement...</div>
            ) : utilisateursEntrepriseSelectionnee.length === 0 ? (
              <div className="text-center py-12 text-xs font-medium">Aucun employé rattaché.</div>
            ) : (
              <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                {utilisateursEntrepriseSelectionnee.map((usr) => {
                  const userId = usr.id || usr.id_utilisateur;
                  const nomUser = usr.nom || usr.nom_complet || 'Nom inconnu';
                  const aAcces = usr.acces !== false && usr.acces_application !== false && usr.statut !== 'bloque';

                  const roleTrouve = rolesEntrepriseSelectionnee.find(
                    (r) => String(r.id) === String(usr.id_role) || String(r.id) === String(usr.role_id)
                  );
                  const intituleRole = roleTrouve ? roleTrouve.nom_role : (usr.nom_role || 'ADMINISTRATEUR');

                  return (
                    <div key={userId} className={`p-3 rounded-xl border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 ${innerCardBg}`}>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-black text-xs uppercase">{nomUser}</h4>
                          <span className="bg-orange-500/15 text-orange-400 border border-orange-500/30 px-2 py-0.5 rounded font-black text-[9.5px]">
                            🛡️ {intituleRole}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400">{usr.email || 'N/A'} | {usr.telephone || 'N/A'}</p>
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-300/40">
                        <button onClick={() => basculerAccesUtilisateur(userId, aAcces)} className={`px-2.5 py-1 rounded text-[10px] font-black uppercase ${aAcces ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white'}`}>
                          {aAcces ? 'Bloquer 🔒' : 'Activer 🔓'}
                        </button>
                        <button onClick={() => supprimerUtilisateurEntreprise(userId, nomUser)} className="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded text-[10px] font-black uppercase">
                          Supprimer 🗑️
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modale de suppression d'entreprise verrouillée par identifiants Super Admin (anti-autofill) */}
      {confirmSuppressionModal && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className={`w-full max-w-md rounded-2xl p-5 space-y-4 shadow-2xl border border-rose-500/40 ${cardBg}`}>
            <div className="text-center space-y-1">
              <span className="text-2xl">🔐</span>
              <h4 className="font-black text-sm uppercase text-rose-600">
                Suppression critique d'entreprise
              </h4>
              <p className="text-[11px] font-bold">
                Cible : <span className="uppercase text-rose-400">{entrepriseSelectionnee?.nom_entreprise || idEntEdition}</span>
              </p>
              <p className={`text-[10px] font-medium ${subTitleColor}`}>
                Saisie manuelle obligatoire de l'e-mail et du mot de passe Super Admin (remplissage automatique désactivé).
              </p>
            </div>

            <form
              onSubmit={executerSuppressionEntreprise}
              autoComplete="off"
              data-form-type="other"
              className="space-y-3"
            >
              {/* Piège anti-autofill invisible pour navigateurs/gestionnaires */}
              <input type="text" name="fake_sa_user" autoComplete="username" tabIndex={-1} className="hidden" aria-hidden="true" />
              <input type="password" name="fake_sa_pass" autoComplete="current-password" tabIndex={-1} className="hidden" aria-hidden="true" />

              <div className="text-left">
                <label className={`block text-[9.5px] uppercase font-black mb-1 ${titleColor}`}>
                  Adresse e-mail Super Administrateur
                </label>
                <input
                  type="email"
                  name={`sa_mail_${nonceAntiAutofill}`}
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  readOnly={!champEmailDebloque}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-bwignore="true"
                  value={emailSuperAdminSuppression}
                  onFocus={() => setChampEmailDebloque(true)}
                  onChange={(e) => {
                    setErreurSuppressionAuth('');
                    setEmailSuperAdminSuppression(e.target.value);
                  }}
                  placeholder="Saisir l'e-mail manuellement..."
                  className={`w-full border rounded-xl px-3 py-2 text-xs ${inputBg}`}
                />
              </div>

              <div className="text-left">
                <label className={`block text-[9.5px] uppercase font-black mb-1 ${titleColor}`}>
                  Mot de passe Super Administrateur
                </label>
                <div className="relative">
                  <input
                    type={afficherMdpSuppression ? 'text' : 'password'}
                    name={`sa_secret_${nonceAntiAutofill}`}
                    autoComplete="new-password"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    readOnly={!champMdpDebloque}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-bwignore="true"
                    value={motDePasseSuperAdminSuppression}
                    onFocus={() => setChampMdpDebloque(true)}
                    onPaste={(e) => e.preventDefault()}
                    onDrop={(e) => e.preventDefault()}
                    onChange={(e) => {
                      setErreurSuppressionAuth('');
                      setMotDePasseSuperAdminSuppression(e.target.value);
                    }}
                    placeholder="Saisir le mot de passe manuellement..."
                    className={`w-full border rounded-xl px-3 py-2 pr-14 text-xs ${inputBg}`}
                  />
                  <button
                    type="button"
                    onClick={() => setAfficherMdpSuppression((prev) => !prev)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-700 text-white cursor-pointer"
                  >
                    {afficherMdpSuppression ? 'Masquer' : 'Voir'}
                  </button>
                </div>
              </div>

              {erreurSuppressionAuth && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-[10.5px] font-bold text-center">
                  ⚠️ {erreurSuppressionAuth}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  disabled={verificationSuppressionEnCours}
                  onClick={fermerModaleSuppressionEntreprise}
                  className={`py-2 px-3 rounded-xl font-black text-xs uppercase cursor-pointer ${secondaryBtnBg}`}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={
                    verificationSuppressionEnCours ||
                    !emailSuperAdminSuppression.trim() ||
                    !motDePasseSuperAdminSuppression.trim()
                  }
                  className={`py-2 px-3 rounded-xl font-black text-xs uppercase text-white ${
                    verificationSuppressionEnCours ||
                    !emailSuperAdminSuppression.trim() ||
                    !motDePasseSuperAdminSuppression.trim()
                      ? 'bg-rose-950/60 text-rose-300/60 cursor-not-allowed'
                      : 'bg-rose-600 hover:bg-rose-700 cursor-pointer'
                  }`}
                >
                  {verificationSuppressionEnCours ? 'Vérification...' : 'Confirmer suppression'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmModal.ouverte && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className={`w-full max-w-sm rounded-2xl p-5 space-y-4 text-center shadow-2xl border ${cardBg}`}>
            <h4 className="font-black text-sm uppercase text-amber-500">Confirmation CinetPay</h4>
            <p className="text-[11px] font-semibold">
              Voulez-vous {confirmModal.nouveauStatutCible ? 'activer' : 'désactiver'} le mode contournement CinetPay global ?
            </p>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button onClick={() => setConfirmModal({ ouverte: false, nouveauStatutCible: false })} className={`py-2 px-3 rounded-xl font-black text-xs uppercase ${secondaryBtnBg}`}>Annuler</button>
              <button onClick={confirmerBasculementContournement} className="py-2 px-3 rounded-xl font-black text-xs uppercase bg-emerald-600 text-white">Confirmer</button>
            </div>
          </div>
        </div>
      )}

      {confirmTarifsModal && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className={`w-full max-w-sm rounded-2xl p-5 space-y-4 text-center shadow-2xl border ${cardBg}`}>
            <h4 className="font-black text-sm uppercase text-amber-500">Enregistrer les tarifs</h4>
            <p className="text-[11px] font-semibold">Confirmer la mise à jour de la grille tarifaire globale ?</p>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button onClick={() => setConfirmTarifsModal(false)} className={`py-2 px-3 rounded-xl font-black text-xs uppercase ${secondaryBtnBg}`}>Annuler</button>
              <button onClick={executerEnregistrementTarifs} className="py-2 px-3 rounded-xl font-black text-xs uppercase bg-emerald-600 text-white">Enregistrer</button>
            </div>
          </div>
        </div>
      )}

      {modalInfo.ouverte && (
        <div className="fixed inset-0 bg-slate-950/75 flex items-center justify-center z-50 p-4">
          <div className={`w-full max-w-sm rounded-2xl p-5 space-y-4 text-center shadow-2xl border ${cardBg}`}>
            <h4 className={`font-black text-sm uppercase ${modalInfo.type === 'erreur' ? 'text-rose-500' : 'text-emerald-500'}`}>{modalInfo.titre}</h4>
            <p className="text-[11px] font-semibold">{modalInfo.message}</p>
            <button onClick={() => setModalInfo({ ...modalInfo, ouverte: false })} className={`w-full py-2.5 rounded-xl font-black text-xs uppercase ${accentBtnBg}`}>Compris 👍</button>
          </div>
        </div>
      )}

    </div>
  );
}