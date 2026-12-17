'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

const CLE_CONFIG_ALERTE_LICENCE = '4ts_config_alerte_licence';

const CONFIG_ALERTE_DEFAUT = {
  mode: 'regle_de_trois',
  joursFixesAlerte: 7,
  paliersJours: {
    1: 7,
    2: 30,
    3: 45,
    6: 60,
    12: 90
  }
};

function normaliserConfigAlerte(raw) {
  let parsed = raw;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (e) {
      parsed = {};
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ...CONFIG_ALERTE_DEFAUT, paliersJours: { ...CONFIG_ALERTE_DEFAUT.paliersJours } };
  }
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

function ajouterMoisDate(dateBase, moisAAjouter) {
  const d = new Date(dateBase);
  if (Number.isNaN(d.getTime())) return new Date();
  d.setMonth(d.getMonth() + (Number(moisAAjouter) || 0));
  return d;
}

function obtenirDateExpirationObjet(entreprise) {
  if (!entreprise) return null;
  if (entreprise.date_expiration) {
    const d = new Date(entreprise.date_expiration);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const base = entreprise.created_at ? new Date(entreprise.created_at) : new Date();
  const dateBaseValide = Number.isNaN(base.getTime()) ? new Date() : base;
  const mois = Number(entreprise.duree_abonnement_mois) || 1;
  return ajouterMoisDate(dateBaseValide, mois);
}

const TARIFS_DEFAUT = {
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
};

export default function EspaceSouscription({
  entrepriseId: propEntrepriseId,
  ouvrirAjoutModule = false,
}) {
  const getEntrepriseIdEffectif = () => {
    if (propEntrepriseId && propEntrepriseId !== '4TS-TEST') return propEntrepriseId;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entUrl = params.get('entreprise');
      if (entUrl) return entUrl;
      const entLocal = localStorage.getItem('entrepriseId') || localStorage.getItem('entreprise_id');
      if (entLocal) return entLocal;
    }
    return propEntrepriseId || '4TS-TEST';
  };

  const entrepriseIdEffectif = getEntrepriseIdEffectif();
  const cleCacheSouscription = `4ts_cache_souscription_${String(entrepriseIdEffectif || '').trim()}`;

  const lireCacheSouscription = () => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(cleCacheSouscription);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  };

  const ecrireCacheSouscription = (payload) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(cleCacheSouscription, JSON.stringify(payload));
    } catch (e) {}
  };

  const cacheInitial = lireCacheSouscription();

  const [entreprise, setEntreprise] = useState(cacheInitial?.entreprise || null);
  // Affichage instantané : pas d'écran bloquant si une donnée est déjà présente ou dès le premier rendu
  const [chargement, setChargement] = useState(!cacheInitial?.entreprise);
  const [changementModuleEnCours, setChangementModuleEnCours] = useState(false);
  const [historiqueActivations, setHistoriqueActivations] = useState(cacheInitial?.historique || []);
  const [ligneHistoriqueSelectionnee, setLigneHistoriqueSelectionnee] = useState(null);

  const [configAlerte, setConfigAlerte] = useState(() => {
    if (cacheInitial?.configAlerte) return normaliserConfigAlerte(cacheInitial.configAlerte);
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(CLE_CONFIG_ALERTE_LICENCE);
      if (saved) return normaliserConfigAlerte(saved);
    }
    return normaliserConfigAlerte(CONFIG_ALERTE_DEFAUT);
  });

  const [tarifsPlateforme, setTarifsPlateforme] = useState(cacheInitial?.tarifs || TARIFS_DEFAUT);

  const [nombreUtilisateursChoisi, setNombreUtilisateursChoisi] = useState(0);
  const [nombreMoisChoisi, setNombreMoisChoisi] = useState(0);
  const [snapshotInitialChoix] = useState({ users: 0, mois: 0 });

  const [modeAjoutModule, setModeAjoutModule] = useState(Boolean(ouvrirAjoutModule));
  const [nouveauxModulesChoisis, setNouveauxModulesChoisis] = useState({
    Boutique: false,
    Logistique: false,
    Livraison: false,
    Tontine: false,
    Electorat: false,
  });
  const [activationEnCours, setActivationEnCours] = useState(false);

  const [modaleInfo, setModaleInfo] = useState({
    ouverte: false,
    titre: '',
    message: '',
    type: 'info',
    onConfirmer: null
  });

  useEffect(() => {
    setModeAjoutModule(Boolean(ouvrirAjoutModule));
  }, [ouvrirAjoutModule]);

  const LISTE_MODULES_PRINCIPAUX = ['BOUTIQUE', 'LIVRAISON', 'LOGISTIQUE', 'TONTINE', 'ELECTORAT'];

  const cleHistoriqueLocal = (idEnt) => `4ts_historique_abonnements_${String(idEnt || '').trim()}`;

  const lireHistoriqueLocal = (idEnt) => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(cleHistoriqueLocal(idEnt));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  };

  const enregistrerHistoriqueLocal = (idEnt, ligne) => {
    if (typeof window === 'undefined') return [];
    try {
      const actuels = lireHistoriqueLocal(idEnt);
      const maj = [ligne, ...actuels];
      localStorage.setItem(cleHistoriqueLocal(idEnt), JSON.stringify(maj));
      return maj;
    } catch (e) {
      return [];
    }
  };

  const construireListeHistorique = (entData, identifiantCible, distantes = []) => {
    const locales = lireHistoriqueLocal(identifiantCible);
    const fusion = [...distantes, ...locales];
    const dedup = [];
    const vus = new Set();
    for (const item of fusion) {
      const cle = item.id || `${item.date_activation}_${item.module}_${item.date_expiration}`;
      if (!vus.has(cle)) {
        vus.add(cle);
        dedup.push(item);
      }
    }

    if (dedup.length === 0 && entData) {
      const dateDebut = entData.created_at || new Date().toISOString();
      const dateFin = obtenirDateExpirationObjet(entData)?.toISOString() || new Date().toISOString();
      dedup.push({
        id: `init_${identifiantCible}`,
        date_activation: dateDebut,
        module: String(entData.module_actif || 'BOUTIQUE').toUpperCase(),
        date_expiration: dateFin,
        mois_ajoutes: entData.duree_abonnement_mois ?? null,
        users_ajoutes: entData.limite_utilisateurs ?? null,
        montant: null,
        type_operation: 'INITIALISATION',
        created_at: dateDebut,
      });
    }
    return dedup;
  };

  const chargerHistoriqueActivations = async (entData, identifiantCible) => {
    const immediat = construireListeHistorique(entData, identifiantCible, []);
    setHistoriqueActivations(immediat);

    try {
      const { data: histRows, error } = await supabase
        .from('historique_abonnements')
        .select('*')
        .eq('id_entreprise', identifiantCible)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(histRows)) {
        const distantes = histRows.map((row) => ({
          id: row.id || `${row.created_at}_${row.module}`,
          date_activation: row.date_activation || row.created_at,
          module: String(row.module || 'BOUTIQUE').toUpperCase(),
          date_expiration: row.date_expiration,
          mois_ajoutes: row.mois_ajoutes !== undefined && row.mois_ajoutes !== null ? Number(row.mois_ajoutes) : null,
          users_ajoutes: row.users_ajoutes !== undefined && row.users_ajoutes !== null ? Number(row.users_ajoutes) : null,
          montant: row.montant ?? null,
          type_operation: row.type_operation || 'REABONNEMENT',
          created_at: row.created_at,
        }));
        const complet = construireListeHistorique(entData, identifiantCible, distantes);
        setHistoriqueActivations(complet);
        ecrireCacheSouscription({
          entreprise: entData,
          historique: complet,
          tarifs: tarifsPlateforme,
          configAlerte,
        });
      }
    } catch (e) {
      // Repli gracieux sur localStorage
    }
  };

  const enregistrerLigneHistorique = async (identifiantCible, moduleCode, dateDebutIso, dateFinIso, details = {}) => {
    const moisVal = details.mois_ajoutes !== undefined && details.mois_ajoutes !== null ? Number(details.mois_ajoutes) : null;
    const usersVal = details.users_ajoutes !== undefined && details.users_ajoutes !== null ? Number(details.users_ajoutes) : null;

    const ligneLocale = {
      id: `loc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date_activation: dateDebutIso,
      module: String(moduleCode || 'BOUTIQUE').toUpperCase(),
      date_expiration: dateFinIso,
      mois_ajoutes: moisVal,
      users_ajoutes: usersVal,
      montant: details.montant ?? null,
      type_operation: details.type_operation || 'REABONNEMENT',
      created_at: dateDebutIso,
    };

    const majLocale = enregistrerHistoriqueLocal(identifiantCible, ligneLocale);
    setHistoriqueActivations((prev) => {
      const sansDoublon = [ligneLocale, ...prev].filter(
        (item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx
      );
      return sansDoublon.length >= majLocale.length ? sansDoublon : majLocale;
    });

    try {
      await supabase.from('historique_abonnements').insert([
        {
          id_entreprise: identifiantCible,
          module: String(moduleCode || 'BOUTIQUE').toUpperCase(),
          date_activation: dateDebutIso,
          date_expiration: dateFinIso,
          mois_ajoutes: moisVal,
          users_ajoutes: usersVal,
          montant: details.montant ?? null,
          type_operation: details.type_operation || 'REABONNEMENT',
          created_at: dateDebutIso,
        },
      ]);
    } catch (e) {
      // Conserve l'entrée locale
    }
  };

  const chargerInfosEntrepriseEtTarifs = async () => {
    if (!entreprise) {
      setChargement(true);
    }
    try {
      const { data, error } = await supabase
        .from('entreprises')
        .select('*')
        .or(`id_entreprise.eq.${entrepriseIdEffectif},code_entreprise.eq.${entrepriseIdEffectif}`)
        .maybeSingle();

      if (error) throw error;
      let entCourante = entreprise;
      if (data) {
        entCourante = data;
        setEntreprise(data);
        const idCible = data.id_entreprise || data.code_entreprise || entrepriseIdEffectif;
        await chargerHistoriqueActivations(data, idCible);
      } else {
        await chargerHistoriqueActivations(null, entrepriseIdEffectif);
      }

      const [tarifsRes, alerteRes] = await Promise.all([
        supabase
          .from('configuration_globale')
          .select('valeur')
          .eq('cle', '4ts_tarifs_plateforme')
          .maybeSingle(),
        supabase
          .from('configuration_globale')
          .select('valeur')
          .eq('cle', CLE_CONFIG_ALERTE_LICENCE)
          .maybeSingle()
      ]);

      let tarifsMaj = tarifsPlateforme;
      const configTarifs = tarifsRes?.data;
      if (configTarifs && configTarifs.valeur) {
        const parsedTarifs = typeof configTarifs.valeur === 'string'
          ? JSON.parse(configTarifs.valeur)
          : configTarifs.valeur;

        tarifsMaj = {
          Boutique: parsedTarifs.Boutique || { installation: 25000, mensuelPerUser: 5000 },
          Logistique: parsedTarifs.Logistique || { installation: 20000, mensuelPerUser: 4000 },
          Livraison: parsedTarifs.Livraison || { installation: 25000, mensuelPerUser: 5000 },
          Tontine: parsedTarifs.Tontine || { installation: 25000, mensuelPerUser: 2500 },
          Electorat: parsedTarifs.Electorat || { installation: 30000, mensuelPerUser: 5000 },
          remisesDuree: Array.isArray(parsedTarifs.remisesDuree) ? parsedTarifs.remisesDuree : [
            { seuil: 3, taux: 5 }, { seuil: 6, taux: 10 }, { seuil: 12, taux: 15 }
          ],
          remisesUsers: Array.isArray(parsedTarifs.remisesUsers) ? parsedTarifs.remisesUsers : [
            { seuil: 10, taux: 5 }, { seuil: 20, taux: 10 }, { seuil: 50, taux: 15 }
          ]
        };
        setTarifsPlateforme(tarifsMaj);
      }

      let cfgMaj = configAlerte;
      if (alerteRes?.data && alerteRes.data.valeur !== undefined && alerteRes.data.valeur !== null) {
        cfgMaj = normaliserConfigAlerte(alerteRes.data.valeur);
        setConfigAlerte(cfgMaj);
        if (typeof window !== 'undefined') {
          localStorage.setItem(CLE_CONFIG_ALERTE_LICENCE, JSON.stringify(cfgMaj));
        }
      }

      ecrireCacheSouscription({
        entreprise: entCourante,
        historique: construireListeHistorique(entCourante, entrepriseIdEffectif, []),
        tarifs: tarifsMaj,
        configAlerte: cfgMaj,
      });
    } catch (err) {
      console.error('Erreur chargement entreprise ou tarifs :', err.message);
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => {
    chargerInfosEntrepriseEtTarifs();
  }, [entrepriseIdEffectif]);

  const moduleActifCourant = (
    typeof window !== 'undefined' ? (localStorage.getItem('module_actif') || localStorage.getItem('moduleActif')) : null
  ) || (entreprise?.module_actif || entreprise?.module_courant || 'BOUTIQUE').toUpperCase();

  const configModuleCourant = tarifsPlateforme[moduleActifCourant.charAt(0) + moduleActifCourant.slice(1).toLowerCase()] || tarifsPlateforme['Boutique'] || { installation: 25000, mensuelPerUser: 5000 };
  const prixUnitaireMoisCourant = Number(configModuleCourant.mensuelPerUser) || 5000;

  const basculerModuleActif = async (nouveauModule) => {
    if (!entreprise) return;
    setChangementModuleEnCours(true);

    try {
      const moduleUpper = nouveauModule.toUpperCase();
      const identifiantCible = entreprise.id_entreprise || entreprise.code_entreprise || entrepriseIdEffectif;

      if (typeof window !== 'undefined') {
        localStorage.setItem('module_actif', moduleUpper);
        localStorage.setItem('moduleActif', moduleUpper);
      }

      await supabase
        .from('entreprises')
        .update({ module_actif: moduleUpper })
        .eq('id_entreprise', identifiantCible);

      setEntreprise(prev => ({ ...prev, module_actif: moduleUpper }));

      setModaleInfo({
        ouverte: true,
        titre: 'Module basculé',
        message: `Affichage basculé vers le module : ${moduleUpper} 🚀`,
        type: 'succes',
        onConfirmer: () => {
          window.location.href = `/dashboard?entreprise=${identifiantCible}`;
        }
      });
    } catch (err) {
      setModaleInfo({
        ouverte: true,
        titre: 'Erreur',
        message: 'Erreur lors du changement de module : ' + err.message,
        type: 'erreur',
        onConfirmer: null
      });
    } finally {
      setChangementModuleEnCours(false);
    }
  };

  const calculerTauxReductionGlobal = (mois, users) => {
    let tauxDuree = 0;
    const paliersDuree = [...(tarifsPlateforme.remisesDuree || [])].sort((a, b) => b.seuil - a.seuil);
    for (const palier of paliersDuree) {
      if (mois >= Number(palier.seuil)) {
        tauxDuree = Number(palier.taux) / 100;
        break;
      }
    }

    let tauxUsers = 0;
    const paliersUsers = [...(tarifsPlateforme.remisesUsers || [])].sort((a, b) => b.seuil - a.seuil);
    for (const palier of paliersUsers) {
      if (users >= Number(palier.seuil)) {
        tauxUsers = Number(palier.taux) / 100;
        break;
      }
    }

    return tauxDuree + tauxUsers;
  };

  const usersCourants = parseInt(nombreUtilisateursChoisi, 10) || 0;
  const moisCourants = parseInt(nombreMoisChoisi, 10) || 0;

  const aNouvelleInformation =
    (usersCourants !== snapshotInitialChoix.users || moisCourants !== snapshotInitialChoix.mois) &&
    (usersCourants > 0 || moisCourants > 0);

  const tauxReductionGlobal = calculerTauxReductionGlobal(moisCourants, usersCourants);

  const calculerMontantTotal = () => {
    if (!aNouvelleInformation) return 0;
    const usersFactures = usersCourants > 0 ? usersCourants : Math.max(1, parseInt(entreprise?.limite_utilisateurs || 1, 10));
    const moisFactures = moisCourants > 0 ? moisCourants : 1;
    const brut = usersFactures * moisFactures * prixUnitaireMoisCourant;
    return Math.round(brut * (1 - tauxReductionGlobal));
  };

  const montantTotalCalculé = calculerMontantTotal();

  const calculerDetailsNouveauxModules = () => {
    let fraisInstallationTotal = 0;
    let abonnementUtilisateurTotal = 0;
    const usersBase = Math.max(1, usersCourants);
    const moisBase = Math.max(1, moisCourants);

    Object.keys(nouveauxModulesChoisis).forEach((mod) => {
      if (nouveauxModulesChoisis[mod]) {
        const tarifKey = Object.keys(tarifsPlateforme).find(k => k.toUpperCase() === mod.toUpperCase()) || 'Boutique';
        const tarif = tarifsPlateforme[tarifKey] || { installation: 25000, mensuelPerUser: 5000 };

        fraisInstallationTotal += Number(tarif.installation) || 0;
        abonnementUtilisateurTotal += (Number(tarif.mensuelPerUser) || 5000) * usersBase * moisBase;
      }
    });

    return {
      fraisInstallation: fraisInstallationTotal,
      abonnementUtilisateur: abonnementUtilisateurTotal,
      totalGeneral: fraisInstallationTotal + abonnementUtilisateurTotal
    };
  };

  const detailsNouveauxModules = calculerDetailsNouveauxModules();

  const declencherValidationActivation = () => {
    const modulesSelectionnes = Object.keys(nouveauxModulesChoisis).filter(m => nouveauxModulesChoisis[m]);
    if (modulesSelectionnes.length === 0) {
      setModaleInfo({
        ouverte: true,
        titre: 'Sélection requise',
        message: 'Veuillez sélectionner au moins un module à activer.',
        type: 'erreur',
        onConfirmer: null
      });
      return;
    }

    setModaleInfo({
      ouverte: true,
      titre: 'Confirmation d’activation',
      message: `Voulez-vous activer directement les nouveaux modules [${modulesSelectionnes.join(', ')}] ?`,
      type: 'confirmation',
      onConfirmer: validerActivationNouveauxModules
    });
  };

  const validerActivationNouveauxModules = async () => {
    const modulesSelectionnes = Object.keys(nouveauxModulesChoisis).filter(m => nouveauxModulesChoisis[m]);
    setActivationEnCours(true);
    try {
      const donneesBrutesEspaces = entreprise?.espaces_souscrits || ['BOUTIQUE'];
      let espacesActuels = ['BOUTIQUE'];

      if (Array.isArray(donneesBrutesEspaces)) {
        espacesActuels = donneesBrutesEspaces.map(m => String(m).trim().toUpperCase());
      } else if (typeof donneesBrutesEspaces === 'string') {
        espacesActuels = donneesBrutesEspaces.split(',').map(m => m.trim().toUpperCase());
      }

      const nouveauxUpper = modulesSelectionnes.map(m => m.toUpperCase());
      const fusionEspaces = Array.from(new Set([...espacesActuels, ...nouveauxUpper]));

      const identifiantCible = entreprise?.id_entreprise || entreprise?.code_entreprise || entrepriseIdEffectif;

      const { error } = await supabase
        .from('entreprises')
        .update({
          espaces_souscrits: fusionEspaces,
          statut_licence: 'ACTIF',
        })
        .eq('id_entreprise', identifiantCible)
        .select();

      if (error) throw error;

      const maintenantIso = new Date().toISOString();
      const dateExpCouranteIso = obtenirDateExpirationObjet(entreprise)?.toISOString() || ajouterMoisDate(maintenantIso, 1).toISOString();
      for (const modAjout of nouveauxUpper) {
        await enregistrerLigneHistorique(identifiantCible, modAjout, maintenantIso, dateExpCouranteIso, {
          mois_ajoutes: moisCourants > 0 ? moisCourants : 0,
          users_ajoutes: usersCourants > 0 ? usersCourants : 0,
          montant: detailsNouveauxModules.totalGeneral,
          type_operation: 'EXTENSION_MODULE',
        });
      }

      setModaleInfo({
        ouverte: true,
        titre: 'Succès 🚀',
        message: `Modules activés avec succès : ${fusionEspaces.join(', ')}`,
        type: 'succes',
        onConfirmer: () => {
          setModeAjoutModule(false);
          chargerInfosEntrepriseEtTarifs();
          window.location.reload();
        }
      });
    } catch (err) {
      setModaleInfo({
        ouverte: true,
        titre: 'Erreur critique',
        message: "Erreur lors de l'activation : " + err.message,
        type: 'erreur',
        onConfirmer: null
      });
    } finally {
      setActivationEnCours(false);
    }
  };

  const obtenirDateCreation = () => {
    if (!entreprise?.created_at) return 'N/A';
    const d = new Date(entreprise.created_at);
    return Number.isNaN(d.getTime()) ? 'N/A' : d.toLocaleDateString('fr-FR');
  };

  const obtenirDateExpiration = () => {
    const dateExp = obtenirDateExpirationObjet(entreprise);
    return dateExp ? dateExp.toLocaleDateString('fr-FR') : new Date().toLocaleDateString('fr-FR');
  };

  const formaterDateCourte = (val) => {
    if (!val) return 'N/A';
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleDateString('fr-FR');
  };

  const declencherSouscriptionSurMesure = () => {
    if (!aNouvelleInformation) {
      setModaleInfo({
        ouverte: true,
        titre: 'Aucune nouvelle information',
        message: 'Ajoutez au moins 1 utilisateur ou 1 mois supplémentaire avant de valider l’abonnement.',
        type: 'erreur',
        onConfirmer: null
      });
      return;
    }

    setModaleInfo({
      ouverte: true,
      titre: 'Confirmation d’abonnement',
      message: `Valider l'abonnement pour +${usersCourants} utilisateur(s) et +${moisCourants} mois pour un montant de ${montantTotalCalculé.toLocaleString()} F ?`,
      type: 'confirmation',
      onConfirmer: souscrireSurMesure
    });
  };

  const souscrireSurMesure = async () => {
    const usersAjoutes = parseInt(nombreUtilisateursChoisi, 10) || 0;
    const moisAjoutes = parseInt(nombreMoisChoisi, 10) || 0;

    if (!aNouvelleInformation) {
      return;
    }

    const ancienTotalUtilisateurs = parseInt(entreprise?.limite_utilisateurs || 1, 10);
    const nouveauTotalCumule = ancienTotalUtilisateurs + usersAjoutes;

    try {
      const identifiantCible = entreprise?.id_entreprise || entreprise?.code_entreprise || entrepriseIdEffectif;

      let modeContournementActif = false;
      const { data: configCinet } = await supabase
        .from('configuration_globale')
        .select('valeur')
        .eq('cle', '4ts_contournement_cinetpay')
        .maybeSingle();

      if (configCinet) {
        modeContournementActif = String(configCinet.valeur) === 'true' || configCinet.valeur === true;
      }

      if (modeContournementActif) {
        const nouvelleDureeMois = (Number(entreprise?.duree_abonnement_mois) || 1) + moisAjoutes;
        const dateActivationObj = new Date();
        const baseExpirationActuelle = obtenirDateExpirationObjet(entreprise) || dateActivationObj;
        const pointDepartNouvellePeriode = baseExpirationActuelle > dateActivationObj ? baseExpirationActuelle : dateActivationObj;
        const nouvelleDateExpirationObj = moisAjoutes > 0
          ? ajouterMoisDate(pointDepartNouvellePeriode, moisAjoutes)
          : pointDepartNouvellePeriode;

        const payloadComplet = {
          statut_licence: 'ACTIF',
          duree_abonnement_mois: nouvelleDureeMois,
          limite_utilisateurs: nouveauTotalCumule,
          date_expiration: nouvelleDateExpirationObj.toISOString(),
        };

        let { error } = await supabase
          .from('entreprises')
          .update(payloadComplet)
          .eq('id_entreprise', identifiantCible);

        if (
          error &&
          (String(error.message || '').toLowerCase().includes('date_expiration') ||
            String(error.message || '').toLowerCase().includes('schema cache'))
        ) {
          const payloadSansDateExp = {
            statut_licence: 'ACTIF',
            duree_abonnement_mois: nouvelleDureeMois,
            limite_utilisateurs: nouveauTotalCumule,
          };
          const retryRes = await supabase
            .from('entreprises')
            .update(payloadSansDateExp)
            .eq('id_entreprise', identifiantCible);
          error = retryRes.error;
        }

        if (error) throw error;

        await enregistrerLigneHistorique(
          identifiantCible,
          moduleActifCourant,
          dateActivationObj.toISOString(),
          nouvelleDateExpirationObj.toISOString(),
          {
            mois_ajoutes: moisAjoutes,
            users_ajoutes: usersAjoutes,
            montant: montantTotalCalculé,
            type_operation: 'REABONNEMENT',
          }
        );

        setModaleInfo({
          ouverte: true,
          titre: '🎉 Abonnement Validé',
          message: `Réabonnement enregistré (+${moisAjoutes} mois, +${usersAjoutes} user(s)) ! Nouvelle limite : ${nouveauTotalCumule} utilisateurs (expire le ${nouvelleDateExpirationObj.toLocaleDateString('fr-FR')}).`,
          type: 'succes',
          onConfirmer: () => {
            chargerInfosEntrepriseEtTarifs();
            window.location.reload();
          }
        });
      } else {
        setModaleInfo({
          ouverte: true,
          titre: 'Redirection CinetPay',
          message: `Redirection vers la passerelle de paiement pour un montant de ${montantTotalCalculé.toLocaleString()} XAF...`,
          type: 'info',
          onConfirmer: null
        });
      }
    } catch (err) {
      setModaleInfo({
        ouverte: true,
        titre: 'Erreur',
        message: 'Erreur lors de la mise à jour : ' + err.message,
        type: 'erreur',
        onConfirmer: null
      });
    }
  };

  const obtenirStyleStatut = (statut) => {
    const s = (statut || 'ACTIF').toUpperCase();
    if (s.includes('ACTIF') || s.includes('ACTIVE')) {
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    } else if (s.includes('ALERTE') || s.includes('REABONNEMENT')) {
      return 'bg-amber-100 text-amber-800 border-amber-200';
    } else if (s.includes('EXPIRE') || s.includes('INACTIF')) {
      return 'bg-rose-100 text-rose-800 border-rose-200';
    }
    return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  };

  const donneesBrutesEspaces = entreprise?.espaces_souscrits;
  let espacesSouscrits = ['BOUTIQUE'];

  if (donneesBrutesEspaces) {
    if (Array.isArray(donneesBrutesEspaces)) {
      espacesSouscrits = donneesBrutesEspaces.map(m => String(m).trim().toUpperCase());
    } else if (typeof donneesBrutesEspaces === 'string') {
      espacesSouscrits = donneesBrutesEspaces.split(',').map(m => m.trim().toUpperCase());
    }
  }

  const statutLicenceActif = entreprise?.statut_licence || 'ACTIF';
  const dureeMoisActif = entreprise?.duree_abonnement_mois || 1;
  const limiteUsersActif = entreprise?.limite_utilisateurs || 1;

  const dateExpObj = obtenirDateExpirationObjet(entreprise);
  const joursRestantsLicence = dateExpObj
    ? Math.ceil((dateExpObj.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : 30;
  const seuilAlerteJours = calculerSeuilAlerteJours(dureeMoisActif, configAlerte);
  const alerteExpirationActive =
    entreprise != null &&
    String(statutLicenceActif).toUpperCase() !== 'EXPIRE' &&
    joursRestantsLicence >= 0 &&
    joursRestantsLicence <= seuilAlerteJours;

  const lignesHistoriqueFiltrees = historiqueActivations.filter(
    (h) => String(h.module || 'BOUTIQUE').toUpperCase() === moduleActifCourant
  );
  const lignesHistoriqueAAfficher = lignesHistoriqueFiltrees.length > 0 ? lignesHistoriqueFiltrees : historiqueActivations;

  if (chargement && !entreprise) {
    return <div className="p-4 text-center text-slate-500 font-bold text-xs">Synchronisation en cours...</div>;
  }

  return (
    <div className="space-y-3 font-sans text-xs pb-16 relative">
      {/* EN-TÊTE */}
      <div className="flex flex-wrap justify-between items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
        <div className="space-y-0.5">
          <h3 className="font-extrabold text-slate-900 uppercase text-xs flex items-center gap-1.5">
            <span>💳</span> ESPACE DE SOUSCRIPTION & PARAMÈTRES — <span className="text-orange-600">[{moduleActifCourant}]</span>
          </h3>
          <p className="text-[9.5px] text-slate-500 font-bold">
            Date de création de l&apos;entreprise : <span className="text-slate-800 font-mono">{obtenirDateCreation()}</span>
          </p>
        </div>
        <span className="bg-orange-100 text-orange-900 px-2 py-0.5 rounded font-black text-[10px] border border-orange-200">
          {entreprise?.nom_entreprise || 'Mon Entreprise'} ({entrepriseIdEffectif})
        </span>
      </div>

      {alerteExpirationActive && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 p-2.5 rounded-xl text-[10px] font-bold flex flex-col sm:flex-row justify-between items-start sm:items-center gap-1.5 shadow-2xs">
          <span>
            ⚠️ Alerte renouvellement : votre licence ({dureeMoisActif} mois) expire dans{' '}
            <strong>{joursRestantsLicence} jour(s)</strong> (le {obtenirDateExpiration()}).
          </span>
          <span className="text-[9px] bg-amber-100 border border-amber-300 px-2 py-0.5 rounded font-black shrink-0">
            Seuil : {seuilAlerteJours}j avant fin
          </span>
        </div>
      )}

      {/* SECTION MODULES */}
      <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-2">
        <div className="flex justify-between items-center border-b pb-1">
          <h4 className="font-black text-slate-800 uppercase text-[10px]">🧩 MODULES À SOUSCRIRE</h4>

          <button
            type="button"
            onClick={() => setModeAjoutModule(!modeAjoutModule)}
            className="bg-orange-600 hover:bg-orange-500 text-white font-black text-[10px] px-2.5 py-1 rounded-lg shadow-2xs transition flex items-center gap-1 uppercase cursor-pointer"
          >
            <span>{modeAjoutModule ? '✖ Fermer' : '➕ Souscrire à un nouveau module'}</span>
          </button>
        </div>

        {modeAjoutModule && (
          <div className="bg-orange-50/80 border-2 border-orange-400 p-3 rounded-xl space-y-2.5 animate-fadeIn">
            <h5 className="font-black text-orange-900 uppercase text-[10px]">🛒 Extension de modules (Tarifs Super Admin)</h5>
            <p className="text-[9.5px] text-slate-700 leading-tight">
              Cochez les modules à activer pour votre entreprise :
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {LISTE_MODULES_PRINCIPAUX.map((mod) => {
                const estDejaSouscrit = espacesSouscrits.includes(mod);
                if (estDejaSouscrit) return null;

                const modKey = mod.charAt(0) + mod.slice(1).toLowerCase();
                const tarifMod = tarifsPlateforme[modKey] || { installation: 25000, mensuelPerUser: 5000 };

                return (
                  <label
                    key={mod}
                    className={`flex flex-col p-2 rounded-lg border cursor-pointer transition gap-1 ${
                      nouveauxModulesChoisis[modKey] ? 'bg-orange-600 text-white border-orange-600 font-bold' : 'bg-white text-slate-800 border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black">{mod}</span>
                      <input
                        type="checkbox"
                        checked={!!nouveauxModulesChoisis[modKey]}
                        onChange={(e) => setNouveauxModulesChoisis({ ...nouveauxModulesChoisis, [modKey]: e.target.checked })}
                        className="accent-orange-700 w-4 h-4 cursor-pointer"
                      />
                    </div>
                    <div className={`text-[8.5px] ${nouveauxModulesChoisis[modKey] ? 'text-orange-100' : 'text-slate-500'}`}>
                      Installation : {Number(tarifMod.installation).toLocaleString()} F<br />
                      User/Mois : {Number(tarifMod.mensuelPerUser).toLocaleString()} F
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="bg-white border border-orange-200 p-2.5 rounded-xl space-y-1 text-[10px] text-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-600">Frais d&apos;installation :</span>
                <span className="font-bold">{detailsNouveauxModules.fraisInstallation.toLocaleString()} FCFA</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Abonnement utilisateurs :</span>
                <span className="font-bold">{detailsNouveauxModules.abonnementUtilisateur.toLocaleString()} FCFA</span>
              </div>
              <div className="border-t pt-1 flex justify-between font-black text-xs text-orange-600">
                <span>TOTAL SIMULÉ :</span>
                <span>{detailsNouveauxModules.totalGeneral.toLocaleString()} FCFA</span>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={activationEnCours}
                onClick={declencherValidationActivation}
                className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white font-black px-4 py-2 rounded-lg text-[10px] shadow-2xs transition uppercase cursor-pointer"
              >
                {activationEnCours ? 'Enregistrement...' : 'Enregistrer dans la base & Activer 🚀'}
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-1.5">
            <span className="block font-black text-[9px] text-slate-500 uppercase">Modules trouvés en base :</span>
            <div className="flex flex-wrap gap-1">
              {LISTE_MODULES_PRINCIPAUX.map((mod) => {
                const estSouscrit = espacesSouscrits.includes(mod);
                return (
                  <span
                    key={mod}
                    className={`px-2 py-0.5 rounded font-black text-[9.5px] border ${
                      estSouscrit
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                    }`}
                  >
                    {mod}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-1.5 flex flex-col justify-between">
            <div className="flex justify-between items-center">
              <span className="block font-black text-[9px] text-slate-500 uppercase">Module Actif :</span>
              <span className="bg-orange-100 text-orange-900 border border-orange-300 px-2 py-0.5 rounded-md font-black text-[10px] shadow-2xs">
                ⚡ {moduleActifCourant} ({prixUnitaireMoisCourant} F/mois/user)
              </span>
            </div>

            <div className="pt-1 border-t border-slate-200 space-y-1">
              <span className="block font-black text-[8.5px] text-slate-600 uppercase">Changer vers :</span>
              <div className="flex flex-wrap gap-1">
                {LISTE_MODULES_PRINCIPAUX.map((mod) => {
                  const estActif = moduleActifCourant === mod;
                  const estSouscrit = espacesSouscrits.includes(mod);

                  if (!estSouscrit) return null;

                  return (
                    <button
                      key={mod}
                      type="button"
                      disabled={estActif || changementModuleEnCours}
                      onClick={() => basculerModuleActif(mod)}
                      className={`px-2 py-1 rounded font-black text-[9px] transition uppercase border cursor-pointer ${
                        estActif
                          ? 'bg-orange-600 text-white border-orange-600 cursor-default shadow-xs'
                          : 'bg-white hover:bg-orange-50 text-slate-700 border-slate-300 shadow-2xs'
                      }`}
                    >
                      {estActif ? `✓ ${mod}` : mod}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 1 : STATUT DE LICENCE */}
      <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-2">
        <h4 className="font-black text-slate-800 uppercase text-[10px] border-b pb-1">📊 STATUT DE VOTRE LICENCE — [{moduleActifCourant}]</h4>

        <div className="grid grid-cols-3 gap-1.5">
          <div className="bg-slate-50 border border-slate-200 p-2 rounded-xl flex flex-col items-center text-center">
            <span className="text-[9px] font-black uppercase text-slate-500">Licence</span>
            <span className={`mt-1 px-2 py-0.5 rounded font-black text-[11px] border ${obtenirStyleStatut(statutLicenceActif)}`}>
              {statutLicenceActif}
            </span>
          </div>

          <div className="bg-slate-50 border border-slate-200 p-2 rounded-xl flex flex-col items-center text-center">
            <span className="text-[9px] font-black uppercase text-slate-500">Durée</span>
            <span className="mt-1 font-black text-slate-900 text-xs truncate">
              {dureeMoisActif} Mois
            </span>
          </div>

          <div className="bg-slate-50 border border-slate-200 p-2 rounded-xl flex flex-col items-center text-center">
            <span className="text-[9px] font-black uppercase text-slate-500">Limite User</span>
            <span className="mt-1 font-black text-orange-600 text-xs truncate">
              {limiteUsersActif}
            </span>
          </div>
        </div>
      </div>

      {/* SECTION 2 : PERSONNALISATION DE LA SOUSCRIPTION / RÉABONNEMENT */}
      <div className="bg-white p-3 rounded-xl border-2 border-orange-500/50 shadow-md space-y-2.5">
        <h4 className="font-black text-[10px] text-orange-700 uppercase border-b pb-1">⚙️ PERSONNALISER ABONNEMENT — [{moduleActifCourant}]</h4>
        <div className="text-[9.5px] text-slate-600 leading-tight space-y-1">
          <p>Saisissez ou ajustez un ajout d&apos;utilisateurs et/ou de mois pour activer la validation.</p>
          <div className="bg-orange-50 border border-orange-200 p-1.5 rounded text-[9px] text-orange-900 font-bold">
            Grille de réductions active : {tarifsPlateforme.remisesDuree?.map(p => `${p.seuil}M (-${p.taux}%)`).join(', ')}
          </div>
        </div>

        <div className="grid grid-cols-[1.3fr_0.7fr] gap-2">
          <div className="bg-slate-50 p-2 rounded-xl border border-slate-200 space-y-1">
            <label className="block font-black text-[9px] text-slate-700 uppercase truncate">
              👥 USERS SUPPLÉMENTAIRES : <span className="text-orange-600">{usersCourants}</span>
            </label>
            <div className="flex items-center justify-between bg-white border border-slate-300 rounded-lg p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setNombreUtilisateursChoisi(prev => Math.max(0, (parseInt(prev, 10) || 0) - 1))}
                className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-black px-2.5 py-0.5 rounded-md text-xs transition cursor-pointer"
              >
                -
              </button>
              <span className="font-black text-xs text-slate-900">{usersCourants}</span>
              <button
                type="button"
                onClick={() => setNombreUtilisateursChoisi(prev => (parseInt(prev, 10) || 0) + 1)}
                className="bg-orange-600 hover:bg-orange-500 text-white font-black px-2.5 py-0.5 rounded-md text-xs transition cursor-pointer"
              >
                +
              </button>
            </div>
          </div>

          <div className="bg-slate-50 p-2 rounded-xl border border-slate-200 space-y-1">
            <label className="block font-black text-[9px] text-slate-700 uppercase flex justify-between items-center truncate">
              <span>📅 MOIS À AJOUTER : <span className="text-orange-600">{moisCourants}</span></span>
              {tauxReductionGlobal > 0 && (
                <span className="text-[8px] bg-emerald-100 text-emerald-800 px-1 py-0.2 rounded font-black">
                  -{Math.round(tauxReductionGlobal * 100)}%
                </span>
              )}
            </label>
            <div className="flex items-center justify-between bg-white border border-slate-300 rounded-lg p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setNombreMoisChoisi(prev => Math.max(0, (parseInt(prev, 10) || 0) - 1))}
                className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-black px-2.5 py-0.5 rounded-md text-xs transition cursor-pointer"
              >
                -
              </button>
              <span className="font-black text-xs text-slate-900">{moisCourants}</span>
              <button
                type="button"
                onClick={() => setNombreMoisChoisi(prev => (parseInt(prev, 10) || 0) + 1)}
                className="bg-orange-600 hover:bg-orange-500 text-white font-black px-2.5 py-0.5 rounded-md text-xs transition cursor-pointer"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_1.4fr] gap-2 items-center pt-1">
          <div className="bg-orange-50 border border-orange-200 p-2 rounded-xl text-center flex flex-col justify-center">
            <span className="text-[8.5px] font-black text-orange-900 uppercase">Montant Total Calculé</span>
            <span className="text-xs font-black text-orange-700 font-mono">{montantTotalCalculé.toLocaleString()} F</span>
          </div>

          <button
            type="button"
            disabled={!aNouvelleInformation}
            onClick={declencherSouscriptionSurMesure}
            className={`w-full font-black py-2.5 px-2 rounded-xl transition shadow-xs text-xs uppercase tracking-wide truncate ${
              aNouvelleInformation
                ? 'bg-orange-600 hover:bg-orange-500 text-white cursor-pointer'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            Valider l&apos;abonnement 🚀
          </button>
        </div>
      </div>

      {/* SECTION 3 : HISTORIQUE DES RÉABONNEMENTS / ACTIVATIONS */}
      <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-2">
        <div className="flex justify-between items-center border-b pb-1">
          <h4 className="font-black text-slate-800 uppercase text-[10px]">📜 Historique des Activations — [{moduleActifCourant}]</h4>
          <span className="text-[8.5px] text-slate-400 font-bold">Cliquez sur une ligne pour les détails</span>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
          <table className="w-full text-left text-xs table-fixed">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-800 uppercase text-[9px] font-black">
                <th className="p-2.5 w-[40%]">Date</th>
                <th className="p-2.5 w-[30%]">Module</th>
                <th className="p-2.5 w-[30%]">Expire le</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[10px]">
              {lignesHistoriqueAAfficher.map((ligne) => (
                <tr
                  key={ligne.id}
                  onClick={() => setLigneHistoriqueSelectionnee(ligne)}
                  className="hover:bg-orange-50/70 transition cursor-pointer"
                  title="Cliquer pour voir le détail de cette activation"
                >
                  <td className="p-2.5 font-mono text-slate-600">{formaterDateCourte(ligne.date_activation || ligne.created_at)}</td>
                  <td className="p-2.5 font-black text-orange-600">{ligne.module || moduleActifCourant}</td>
                  <td className="p-2.5 font-black text-emerald-700 font-mono">{formaterDateCourte(ligne.date_expiration)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {ligneHistoriqueSelectionnee && (
        <div
          onClick={() => setLigneHistoriqueSelectionnee(null)}
          className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl text-slate-900"
          >
            <div className="flex justify-between items-start border-b border-slate-100 pb-2.5">
              <div>
                <h4 className="font-black text-xs uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <span>🧾</span> Détails de l&apos;activation
                </h4>
                <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                  Du {formaterDateCourte(ligneHistoriqueSelectionnee.date_activation || ligneHistoriqueSelectionnee.created_at)} ·{' '}
                  <strong className="text-orange-600">{ligneHistoriqueSelectionnee.module || moduleActifCourant}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLigneHistoriqueSelectionnee(null)}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-2.5">
                <span className="block text-[8.5px] font-black uppercase text-orange-800">
                  Mois souscrits
                </span>
                <span className="mt-1 block text-sm font-black text-slate-900 font-mono">
                  {ligneHistoriqueSelectionnee.mois_ajoutes !== undefined && ligneHistoriqueSelectionnee.mois_ajoutes !== null
                    ? `${ligneHistoriqueSelectionnee.mois_ajoutes} Mois`
                    : 'Non renseigné'}
                </span>
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                <span className="block text-[8.5px] font-black uppercase text-emerald-800">
                  Utilisateurs ajoutés
                </span>
                <span className="mt-1 block text-sm font-black text-slate-900 font-mono">
                  {ligneHistoriqueSelectionnee.users_ajoutes !== undefined && ligneHistoriqueSelectionnee.users_ajoutes !== null
                    ? `+${ligneHistoriqueSelectionnee.users_ajoutes} User(s)`
                    : 'Non renseigné'}
                </span>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500 font-bold">Date d&apos;activation :</span>
                <span className="font-mono font-black text-slate-800">
                  {formaterDateCourte(ligneHistoriqueSelectionnee.date_activation || ligneHistoriqueSelectionnee.created_at)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-bold">Expire le :</span>
                <span className="font-mono font-black text-emerald-700">
                  {formaterDateCourte(ligneHistoriqueSelectionnee.date_expiration)}
                </span>
              </div>
              {ligneHistoriqueSelectionnee.montant != null && (
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">Montant :</span>
                  <span className="font-mono font-black text-orange-600">
                    {Number(ligneHistoriqueSelectionnee.montant).toLocaleString()} F
                  </span>
                </div>
              )}
              {ligneHistoriqueSelectionnee.type_operation && (
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">Type d&apos;opération :</span>
                  <span className="font-black text-slate-700 uppercase text-[10px]">
                    {ligneHistoriqueSelectionnee.type_operation}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setLigneHistoriqueSelectionnee(null)}
              className="w-full bg-[#0a1931] hover:bg-[#132d5c] text-white font-black py-2.5 rounded-xl text-xs shadow-md transition cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {modaleInfo.ouverte && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-5 space-y-4 text-center shadow-2xl">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto text-xl font-black ${
              modaleInfo.type === 'confirmation' ? 'bg-amber-500/20 text-amber-600 border border-amber-500/30' :
              modaleInfo.type === 'succes' ? 'bg-emerald-500/20 text-emerald-600 border border-emerald-500/30' :
              modaleInfo.type === 'erreur' ? 'bg-rose-500/20 text-rose-600 border border-rose-500/30' :
              'bg-blue-500/20 text-blue-600 border border-blue-500/30'
            }`}>
              {modaleInfo.type === 'confirmation' ? '❓' :
               modaleInfo.type === 'succes' ? '✓' :
               modaleInfo.type === 'erreur' ? '⚠️' : 'ℹ️'}
            </div>

            <div className="space-y-1">
              <h4 className="font-black text-sm uppercase tracking-wider text-slate-900">
                {modaleInfo.titre}
              </h4>
              <p className="text-xs font-medium leading-relaxed text-slate-600">
                {modaleInfo.message}
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              {modaleInfo.type === 'confirmation' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setModaleInfo({ ...modaleInfo, ouverte: false })}
                    className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2.5 rounded-xl text-xs transition cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const action = modaleInfo.onConfirmer;
                      setModaleInfo({ ...modaleInfo, ouverte: false });
                      if (action) action();
                    }}
                    className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-black py-2.5 rounded-xl text-xs shadow-md transition cursor-pointer"
                  >
                    Confirmer
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const action = modaleInfo.onConfirmer;
                    setModaleInfo({ ...modaleInfo, ouverte: false });
                    if (action) action();
                  }}
                  className="w-full bg-[#0a1931] hover:bg-[#132d5c] text-white font-black py-2.5 rounded-xl text-xs shadow-md transition cursor-pointer"
                >
                  Compris 👍
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}