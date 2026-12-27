'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const TIMEOUT_VENTES_MS = 12000;

const extraireObjetSnapshotCache = (brut) => {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) {
    return null;
  }
  if ('snapshot' in brut && brut.snapshot && typeof brut.snapshot === 'object') {
    return brut.snapshot;
  }
  return brut;
};

const extraireCaissesAutoriseesDepuisUser = (userObj) => {
  if (!userObj || typeof userObj !== 'object') return [];
  const ids = [];
  let raw = userObj.caisses_autorisees;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch (e) {
      raw = raw ? raw.split(',') : [];
    }
  }
  if (Array.isArray(raw)) {
    raw.forEach((val) => {
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        ids.push(String(val).trim());
      }
    });
  }
  const defautId = userObj.id_caisse_defaut ?? userObj.id_caisse;
  if (defautId !== null && defautId !== undefined && String(defautId).trim() !== '') {
    ids.push(String(defautId).trim());
  }
  return [...new Set(ids)];
};

const extraireDepotsAutorisesDepuisUser = (userObj) => {
  if (!userObj || typeof userObj !== 'object') return [];
  const ids = [];
  let raw =
    userObj.depots_autorises ??
    userObj.dépôts_autorisés ??
    userObj.ids_depots_autorises ??
    null;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch (e) {
      raw = raw ? raw.split(',') : [];
    }
  }
  if (Array.isArray(raw)) {
    raw.forEach((val) => {
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        ids.push(String(val).trim());
      }
    });
  }
  const defautId =
    userObj.id_depot_defaut ??
    userObj.id_dépôt_défaut ??
    userObj.id_depot ??
    userObj.id_dépôt;
  if (defautId !== null && defautId !== undefined && String(defautId).trim() !== '') {
    ids.push(String(defautId).trim());
  }
  return [...new Set(ids)];
};

const getDepotDefautIdDepuisUser = (userObj) => {
  if (!userObj || typeof userObj !== 'object') return '';
  const val =
    userObj.id_depot_defaut ??
    userObj.id_dépôt_défaut ??
    userObj.id_depot ??
    userObj.id_dépôt ??
    '';
  return val !== null && val !== undefined ? String(val).trim() : '';
};

const selectionnerToutLeContenu = (e) => {
  const el = e?.currentTarget || e?.target;
  if (!el || typeof el.select !== 'function') return;
  try {
    el.select();
  } catch (_) {}
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(() => {
      try {
        el.select();
      } catch (_) {}
    });
  }
};

const obtenirModuleActuelClient = () => {
  if (typeof window !== 'undefined') {
    return (
      localStorage.getItem('module_actif') ||
      localStorage.getItem('moduleActif') ||
      'BOUTIQUE'
    ).toUpperCase();
  }
  return 'BOUTIQUE';
};

const convertirTarifsMapEnListe = (tarifsObj) => {
  if (!tarifsObj || typeof tarifsObj !== 'object') return [];
  const liste = [];
  Object.entries(tarifsObj).forEach(([cle, val]) => {
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      const [idArtStr, idCaiStr] = cle.split('__');
      const numPrix = Number(val);
      if (idArtStr && idCaiStr && !isNaN(numPrix) && numPrix >= 0) {
        liste.push({
          id_article: Number(idArtStr),
          id_caisse: String(idCaiStr),
          prix_vente: numPrix,
          actif: true,
        });
      }
    }
  });
  return liste;
};

const lireSnapshotInitial = (entrepriseId) => {
  if (typeof window === 'undefined') {
    return {
      moduleActuel: 'BOUTIQUE',
      cacheKey: `4ts_cache_ventes_historiques_${entrepriseId}_BOUTIQUE`,
      cleCacheTarifsPartagee: `tarifs_articles_caisses_${entrepriseId}_BOUTIQUE`,
      cacheBrut: null,
      cacheTarifsPartage: null,
      caissierNom: 'UTILISATEUR',
      roleNom: '',
      caisseInitId: '',
      caisseInitNom: '-- Saisir une caisse --',
      codeCaisseInit: 'C01',
      depotInitId: '',
      depotInitNom: '-- Aucun dépôt --',
      caissesAutoriseesInitIds: [],
      caisseDefautUserInitId: '',
      depotsAutorisesInitIds: [],
      depotDefautUserInitId: '',
      numeroTicketInit: '',
    };
  }

  const moduleActuel = obtenirModuleActuelClient();
  const cacheKey = `4ts_cache_ventes_historiques_${entrepriseId}_${moduleActuel}`;
  const cleCacheTarifsPartagee = `tarifs_articles_caisses_${entrepriseId}_${moduleActuel}`;
  const cacheTarifsPartage = localSync.recupererDonneesLocales(cleCacheTarifsPartagee, {
    ignorerExpiration: true,
  });
  const rawCache = localSync.recupererDonneesLocales(cacheKey, {
    ignorerExpiration: true,
  });
  const cacheBrut = extraireObjetSnapshotCache(rawCache);

  let caissierNom = (localStorage.getItem('utilisateurConnecte') || 'UTILISATEUR').toUpperCase();
  let roleNom = '';
  let userObj = null;

  const utilisateurConnecteStr = localStorage.getItem('utilisateur_connecte');
  if (utilisateurConnecteStr) {
    try {
      const parsedUser = JSON.parse(utilisateurConnecteStr);
      userObj = parsedUser;
      caissierNom = (
        parsedUser.nom_complet ||
        parsedUser.nom_complet_utilisateur ||
        parsedUser.nom ||
        localStorage.getItem('utilisateurConnecte') ||
        parsedUser.email ||
        'UTILISATEUR'
      ).toUpperCase();
      roleNom = (parsedUser.nom_role || parsedUser.role || '').trim().toUpperCase();
    } catch (e) {}
  }

  const estAdminInit =
    roleNom === 'ADMINISTRATEUR' ||
    roleNom === 'SUPER ADMINISTRATEUR' ||
    roleNom === 'SUPER_ADMIN';

  const caissesAutoriseesInitIds = extraireCaissesAutoriseesDepuisUser(userObj);
  const caisseDefautUserInitId = String(
    userObj?.id_caisse_defaut ?? userObj?.id_caisse ?? caissesAutoriseesInitIds[0] ?? ''
  ).trim();

  const depotsAutorisesInitIds = extraireDepotsAutorisesDepuisUser(userObj);
  const depotDefautUserInitId = getDepotDefautIdDepuisUser(userObj);

  const caissesCache =
    Array.isArray(cacheBrut?.caissesList) && cacheBrut.caissesList.length > 0
      ? cacheBrut.caissesList
      : localSync.recupererDonneesLocales(`4ts_cache_caisses_${entrepriseId}_${moduleActuel}`, {
          ignorerExpiration: true,
        });
  const depotsCache =
    Array.isArray(cacheBrut?.depotsList) && cacheBrut.depotsList.length > 0
      ? cacheBrut.depotsList
      : localSync.recupererDonneesLocales(`4ts_cache_depots_${entrepriseId}_${moduleActuel}`, {
          ignorerExpiration: true,
        });
  const ventesCache = Array.isArray(cacheBrut?.ventes) ? cacheBrut.ventes : [];

  let caissesPermisesInit = caissesCache;
  if (caissesAutoriseesInitIds.length > 0) {
    const setPerm = new Set(caissesAutoriseesInitIds.map(String));
    const match = caissesCache.filter((c) => setPerm.has(String(c.id)));
    if (match.length > 0) caissesPermisesInit = match;
  } else if (!estAdminInit && caisseDefautUserInitId) {
    const matchDef = caissesCache.filter((c) => String(c.id) === caisseDefautUserInitId);
    if (matchDef.length > 0) caissesPermisesInit = matchDef;
  }

  const caisseChoisieInit =
    (caisseDefautUserInitId
      ? caissesPermisesInit.find((c) => String(c.id) === caisseDefautUserInitId)
      : null) ||
    caissesPermisesInit[0] ||
    caissesCache.find((c) => c.est_defaut === true) ||
    caissesCache[0] ||
    null;

  const caisseInitId = caisseChoisieInit ? caisseChoisieInit.id : '';
  const caisseInitNom = caisseChoisieInit
    ? caisseChoisieInit.nom_caisse || caisseChoisieInit.code_caisse || 'CAISSE'
    : '-- Saisir une caisse --';
  const codeCaisseInit = caisseChoisieInit?.code_caisse || 'C01';

  let depotsPermisesInit = depotsCache;
  if (depotsAutorisesInitIds.length > 0) {
    const setDep = new Set(depotsAutorisesInitIds.map(String));
    const matchDep = depotsCache.filter((d) => {
      const idVal = d ? String(d.id ?? d.ID ?? '').trim() : '';
      return setDep.has(idVal);
    });
    if (matchDep.length > 0) depotsPermisesInit = matchDep;
  } else if (!estAdminInit && depotDefautUserInitId) {
    const matchDepDef = depotsCache.filter((d) => {
      const idVal = d ? String(d.id ?? d.ID ?? '').trim() : '';
      return idVal === depotDefautUserInitId;
    });
    if (matchDepDef.length > 0) depotsPermisesInit = matchDepDef;
  }

  const depotChoisieInit =
    (depotDefautUserInitId
      ? depotsPermisesInit.find((d) => String(d?.id ?? d?.ID ?? '').trim() === depotDefautUserInitId)
      : null) ||
    depotsPermisesInit.find((d) => d.est_depot_par_defaut === true || d.Est_Depot_Par_Defaut === true) ||
    depotsPermisesInit[0] ||
    null;

  const depotInitId = depotChoisieInit ? String(depotChoisieInit.id ?? depotChoisieInit.ID ?? '').trim() : '';
  const depotInitNom = depotChoisieInit
    ? String(depotChoisieInit.nom_depot ?? depotChoisieInit.nom ?? depotChoisieInit.designation ?? depotChoisieInit.libelle ?? 'DÉPÔT').trim()
    : '-- Aucun dépôt --';

  let numeroTicketInit = '';
  if (caisseInitId) {
    const prefixe = String(codeCaisseInit || 'C01').trim().toUpperCase();
    let maxNumExistant = 0;
    ventesCache.forEach((v) => {
      if (!v || !v.numero_ticket) return;
      const matchCaisse = v.id_caisse !== null && v.id_caisse !== undefined && String(v.id_caisse) === String(caisseInitId);
      const numStr = String(v.numero_ticket).trim().toUpperCase();
      if (matchCaisse || numStr.startsWith(`${prefixe}-`)) {
        const parsed = parseInt(numStr.split('-').pop(), 10);
        if (!Number.isNaN(parsed) && parsed > maxNumExistant) maxNumExistant = parsed;
      }
    });
    const nbTix = ventesCache.filter((v) => String(v.id_caisse) === String(caisseInitId)).length;
    numeroTicketInit = `${prefixe}-${String(Math.max(nbTix + 1, maxNumExistant + 1)).padStart(2, '0')}`;
  }

  return {
    moduleActuel,
    cacheKey,
    cleCacheTarifsPartagee,
    cacheBrut,
    cacheTarifsPartage,
    caissierNom,
    roleNom,
    caisseInitId,
    caisseInitNom,
    codeCaisseInit,
    depotInitId,
    depotInitNom,
    caissesAutoriseesInitIds,
    caisseDefautUserInitId,
    depotsAutorisesInitIds,
    depotDefautUserInitId,
    numeroTicketInit,
  };
};
// =========================================================
// REMISE PAR ARTICLE & PLAFOND SUPERVISEUR
// =========================================================
const PLAFOND_REMISE_CAISSIER_POURCENT = 10; // Maximum 10% sans superviseur
const CODE_PIN_SUPERVISEUR_DEFAUT = '1234';  // À personnaliser ou lier aux paramètres boutique

const estSuperviseurOuAdmin = (utilisateur) => {
  const role = String(utilisateur?.role || utilisateur?.profil || '').toUpperCase();
  return (
    role.includes('ADMIN') ||
    role.includes('SUPER') ||
    role.includes('DIRECTEUR') ||
    role.includes('MANAGER') ||
    role.includes('GERANT') ||
    role.includes('GÉRANT')
  );
};

const normaliserLignePanierAvecRemise = (item, typeRemiseLigne, valeurRemiseLigne) => {
  const qte = Math.max(1, Number(item.quantite || 1));
  const prixRef = Math.max(0, Number(item.prix_initial ?? item.prix_unitaire ?? 0));
  const mode = typeRemiseLigne === 'MONTANT' ? 'MONTANT' : 'POURCENTAGE';
  const valBrute = Math.max(0, Number(valeurRemiseLigne || 0));

  let remiseUnitaire = 0;
  let valeurBornee = valBrute;

  if (mode === 'POURCENTAGE') {
    valeurBornee = Math.min(100, valBrute);
    remiseUnitaire = (prixRef * valeurBornee) / 100;
  } else {
    valeurBornee = Math.min(prixRef, valBrute);
    remiseUnitaire = valeurBornee;
  }

  const prixNetUnitaire = Math.max(0, Math.round((prixRef - remiseUnitaire) * 100) / 100);
  const remiseUnitaireArrondie = Math.max(0, prixRef - prixNetUnitaire);
  const remiseLigneTotale = Math.round(remiseUnitaireArrondie * qte);
  const totalLigneNet = Math.round(prixNetUnitaire * qte);
  const pourcentageEquivalent = prixRef > 0 ? (remiseUnitaireArrondie / prixRef) * 100 : 0;

  return {
      ...item,
      prix_initial: prixRef,
      prix_unitaire: prixNetUnitaire,
      remise_ligne_type: mode,
      remise_ligne_valeur: valeurBornee,
      remise_appliquee: remiseUnitaireArrondie,
      remise_ligne: remiseLigneTotale,
      montant_remise_ligne: remiseLigneTotale,
      remise_ligne_montant: remiseLigneTotale,
      remise_ligne_pourcentage_equiv: Math.round(pourcentageEquivalent * 100) / 100,
      total_ligne_net: totalLigneNet,
    };
  };

export default function GestionVentesHistoriques({ entrepriseId = '4TS-234321' }) {
  const snapshotInitial = lireSnapshotInitial(entrepriseId);
  const initialCache =
    snapshotInitial.cacheBrut && typeof snapshotInitial.cacheBrut === 'object'
      ? snapshotInitial.cacheBrut
      : null;

  const [ventes, setVentes] = useState(() => (Array.isArray(initialCache?.ventes) ? initialCache.ventes : []));
  const [articlesStock, setArticlesStock] = useState(() => {
    if (Array.isArray(initialCache?.articlesStock) && initialCache.articlesStock.length > 0) {
      return initialCache.articlesStock;
    }
    if (typeof window !== 'undefined') {
      const mod = obtenirModuleActuelClient();
      return localSync.recupererDonneesLocales(`4ts_cache_articles_${entrepriseId}_${mod}`, {
        ignorerExpiration: true,
      });
    }
    return [];
  });
  const [tarifsCaissesList, setTarifsCaissesList] = useState(() => {
    if (snapshotInitial.cacheTarifsPartage && typeof snapshotInitial.cacheTarifsPartage === 'object') {
      return convertirTarifsMapEnListe(snapshotInitial.cacheTarifsPartage);
    }
    return Array.isArray(initialCache?.tarifsCaissesList) ? initialCache.tarifsCaissesList : [];
  });
  const [famillesArticles, setFamillesArticles] = useState(() =>
    Array.isArray(initialCache?.famillesArticles) ? initialCache.famillesArticles : []
  );
  const [clientsList, setClientsList] = useState(() =>
    Array.isArray(initialCache?.clientsList) ? initialCache.clientsList : []
  );
  const [categoriesList, setCategoriesList] = useState(() =>
    Array.isArray(initialCache?.categoriesList) ? initialCache.categoriesList : []
  );
  const [caissesList, setCaissesList] = useState(() => {
    if (Array.isArray(initialCache?.caissesList) && initialCache.caissesList.length > 0) {
      return initialCache.caissesList;
    }
    if (typeof window !== 'undefined') {
      const mod = obtenirModuleActuelClient();
      return localSync.recupererDonneesLocales(`4ts_cache_caisses_${entrepriseId}_${mod}`, {
        ignorerExpiration: true,
      });
    }
    return [];
  });
  const [depotsList, setDepotsList] = useState(() => {
    if (Array.isArray(initialCache?.depotsList) && initialCache.depotsList.length > 0) {
      return initialCache.depotsList;
    }
    if (typeof window !== 'undefined') {
      const mod = obtenirModuleActuelClient();
      return localSync.recupererDonneesLocales(`4ts_cache_depots_${entrepriseId}_${mod}`, {
        ignorerExpiration: true,
      });
    }
    return [];
  });
  const [mouvements, setMouvements] = useState(() => {
    if (Array.isArray(initialCache?.mouvements) && initialCache.mouvements.length > 0) {
      return initialCache.mouvements;
    }
    if (typeof window !== 'undefined') {
      const mod = obtenirModuleActuelClient();
      const mvtCache = localSync.recupererDonneesLocales(`4ts_cache_mouvements_${entrepriseId}_${mod}`, {
        ignorerExpiration: true,
      });
      return Array.isArray(mvtCache) ? mvtCache : [];
    }
    return [];
  });
  const [approvisionnements, setApprovisionnements] = useState(() =>
    Array.isArray(initialCache?.approvisionnements) ? initialCache.approvisionnements : []
  );
  const [ventesHistoriques, setVentesHistoriques] = useState(() =>
    Array.isArray(initialCache?.ventes) ? initialCache.ventes : []
  );
  const [utilisateursList, setUtilisateursList] = useState(() =>
    Array.isArray(initialCache?.utilisateursList) ? initialCache.utilisateursList : []
  );
  const [cloturesList, setCloturesList] = useState(() =>
    Array.isArray(initialCache?.cloturesList) ? initialCache.cloturesList : []
  );
  const [comptesList, setComptesList] = useState(() =>
    Array.isArray(initialCache?.comptesList) ? initialCache.comptesList : []
  );
  const [reglesPromotions, setReglesPromotions] = useState(() =>
    Array.isArray(initialCache?.reglesPromotions) ? initialCache.reglesPromotions : []
  );

  const [chargement, setChargement] = useState(false);
  const chargementEnCoursRef = useRef(false);

  const [nbEnAttenteSync, setNbEnAttenteSync] = useState(() =>
    typeof localSync.compterFileAttente === 'function' ? localSync.compterFileAttente() : 0
  );
  const [syncManuelleEnCours, setSyncManuelleEnCours] = useState(false);

  const actualiserCompteurSync = () => {
    if (typeof window === 'undefined') return;
    if (typeof localSync.compterFileAttente === 'function') {
      setNbEnAttenteSync(localSync.compterFileAttente());
      return;
    }
    try {
      const q = JSON.parse(localStorage.getItem('4ts_offline_queue') || '[]');
      setNbEnAttenteSync(Array.isArray(q) ? q.length : 0);
    } catch {
      setNbEnAttenteSync(0);
    }
  };

  const [roleNom, setRoleNom] = useState(snapshotInitial.roleNom);
  const [caissierNomActuel, setCaissierNomActuel] = useState(snapshotInitial.caissierNom);
  const [caissesAutoriseesIds, setCaissesAutoriseesIds] = useState(snapshotInitial.caissesAutoriseesInitIds);
  const [caisseDefautUserId, setCaisseDefautUserId] = useState(snapshotInitial.caisseDefautUserInitId);
  const [depotsAutorisesIds, setDepotsAutorisesIds] = useState(snapshotInitial.depotsAutorisesInitIds);
  const [depotDefautUserId, setDepotDefautUserId] = useState(snapshotInitial.depotDefautUserInitId);
  const [permissions, setPermissions] = useState({
    lecture: true,
    creation: true,
    modification: false,
    suppression: false,
  });

  const [formatImpression, setFormatImpression] = useState('TICKET_80');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedFormat = localStorage.getItem('4ts_format_impression');
      if (savedFormat === 'A4' || savedFormat === 'TICKET_80') {
        setFormatImpression(savedFormat);
      }
    }
  }, []);

  const changerFormatImpression = (nouveauFormat) => {
    setFormatImpression(nouveauFormat);
    if (typeof window !== 'undefined') {
      localStorage.setItem('4ts_format_impression', nouveauFormat);
    }
  };
const fermerModalesApresPrintRef = useRef(false);
  const [afficherModalAuthSuppression, setAfficherModalAuthSuppression] = useState(false);
  const [adminEmailAuth, setAdminEmailAuth] = useState('');
  const [adminPasswordAuth, setAdminPasswordAuth] = useState('');
  const [ticketEnCoursDeSuppression, setTicketEnCoursDeSuppression] = useState(null);

  const [ticketEnEdition, setTicketEnEdition] = useState(null);
  const [articlesEditionTicket, setArticlesEditionTicket] = useState([]);
  const [afficherModalAjoutArticleEdition, setAfficherModalAjoutArticleEdition] = useState(false);
  const [rechercheArticleEditionInput, setRechercheArticleEditionInput] = useState('');

  const [afficherModalVersementCloture, setAfficherModalVersementCloture] = useState(false);
  const [caisseDestinationVersementId, setCaisseDestinationVersementId] = useState('');
  const [caisseDestinationNomSelectionnee, setCaisseDestinationNomSelectionnee] = useState('-- Choisir caisse principale --');
  const [afficherModalDestVersement, setAfficherModalDestVersement] = useState(false);
  const [clotureDetailSelectionnee, setClotureDetailSelectionnee] = useState(null);

  const [afficherModalSuccesTicket, setAfficherModalSuccesTicket] = useState(false);
  const [ticketDernierValide, setTicketDernierValide] = useState(null);

  const [modalAlerteMessage, setModalAlerteMessage] = useState(null);
  const [modalConfirmationData, setModalConfirmationData] = useState(null);

  const [afficherModalPaiement, setAfficherModalPaiement] = useState(false);
  const [afficherModalReglement, setAfficherModalReglement] = useState(false);

  const [zoneAvanceOuverteModal, setZoneAvanceOuverteModal] = useState(false);
  const [montantAvanceDraft, setMontantAvanceDraft] = useState('');

  const [afficherModalRemise, setAfficherModalRemise] = useState(false);
  const [afficherModalTva, setAfficherModalTva] = useState(false);

  const [enTrainDeSauvegarder, setEnTrainDeSauvegarder] = useState(false);

  const [recherche, setRecherche] = useState('');
  const [filtreModePaiement, setFiltreModePaiement] = useState('TOUS');
  const [filtreTicketCaissier, setFiltreTicketCaissier] = useState('TOUS');
  const [filtreTicketCaisse, setFiltreTicketCaisse] = useState('TOUTES');
  const [ticketSelectionne, setTicketSelectionne] = useState(null);

  const [ongletActif, setOngletActif] = useState('vente');
const [modeDocumentVente, setModeDocumentVente] = useState('FACTURE'); // 'FACTURE' | 'PROFORMA'
  const [proformas, setProformas] = useState([]);
  const [rechercheProforma, setRechercheProforma] = useState('');
const [proformaSelectionnee, setProformaSelectionnee] = useState(null);
const [documentImpressionMode, setDocumentImpressionMode] = useState('TICKET'); // 'TICKET' | 'PROFORMAT'

  const [pageTickets, setPageTickets] = useState(1);
  const taillePageTickets = 20;

  const [limiteJournal, setLimiteJournal] = useState(20);
  const [limiteArticlesModal, setLimiteArticlesModal] = useState(20);

  const [triTicketCol, setTriTicketCol] = useState('created_at');
  const [triTicketOrdre, setTriTicketOrdre] = useState('desc');

  const [triJournalCol, setTriJournalCol] = useState('date');
  const [triJournalOrdre, setTriJournalOrdre] = useState('desc');

  const dateDuJourStr = new Date().toISOString().split('T')[0];
  const [journalDateDebut, setJournalDateDebut] = useState(dateDuJourStr);
  const [journalDateFin, setJournalDateFin] = useState(dateDuJourStr);
  const [journalCaisseId, setJournalCaisseId] = useState('TOUTES');
  const [journalCaissierId, setJournalCaissierId] = useState('TOUS');

  const [clotureDateDebut, setClotureDateDebut] = useState(dateDuJourStr);
  const [clotureDateFin, setClotureDateFin] = useState(dateDuJourStr);

  const [clotureCaisseId, setClotureCaisseId] = useState('');
  const [clotureCaisseNomSelectionnee, setClotureCaisseNomSelectionnee] = useState('-- Choisir une caisse facturation --');
  const [afficherModalClotureCaisse, setAfficherModalClotureCaisse] = useState(false);
  const [rechercheClotureCaisseInput, setRechercheClotureCaisseInput] = useState('');

  const [clotureCaissierId, setClotureCaissierId] = useState('');
  const [clotureCaissierNomSelectionne, setClotureCaissierNomSelectionne] = useState('-- Choisir un caissier --');
  const [afficherModalClotureCaissier, setAfficherModalClotureCaissier] = useState(false);
  const [rechercheClotureCaissierInput, setRechercheClotureCaissierInput] = useState('');

  const [montantReelVerseCloture, setMontantReelVerseCloture] = useState('');

  const premierJourMoisStr = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`;
  const dernierJourMoisStr = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate()}`;

  const [filtreDateDebut, setFiltreDateDebut] = useState(premierJourMoisStr);
  const [filtreDateFin, setFiltreDateFin] = useState(dernierJourMoisStr);

  const [caisseId, setCaisseId] = useState(snapshotInitial.caisseInitId);
  const [caisseNomSelectionnee, setCaisseNomSelectionnee] = useState(snapshotInitial.caisseInitNom);
  const [afficherModalCaisse, setAfficherModalCaisse] = useState(false);
  const [rechercheCaisseInput, setRechercheCaisseInput] = useState('');

  const [afficherModalCaissier, setAfficherModalCaissier] = useState(false);
  const [rechercheCaissierInput, setRechercheCaissierInput] = useState('');

  const [depotId, setDepotId] = useState(snapshotInitial.depotInitId);
  const [depotNomSelectionne, setDepotNomSelectionne] = useState(snapshotInitial.depotInitNom);
  const [afficherModalDepot, setAfficherModalDepot] = useState(false);
  const [rechercheDepotInput, setRechercheDepotInput] = useState('');

  const [codeCaisseActif, setCodeCaisseActif] = useState(snapshotInitial.codeCaisseInit);
  const [numeroTicket, setNumeroTicket] = useState(snapshotInitial.numeroTicketInit);
  const [dateJour, setDateJour] = useState(dateDuJourStr);
  const [modePaiementTicket, setModePaiementTicket] = useState('ESPECES');

  const [typeReglementVente, setTypeReglementVente] = useState('COMPTANT');
  const [montantAvance, setMontantAvance] = useState(0);

  const [clientId, setClientId] = useState('');
  const [clientSelectionneObj, setClientSelectionneObj] = useState(null);
  const [clientNomSelectionne, setClientNomSelectionne] = useState('CLIENTS DIVERS');
  const [nomClientLibre, setNomClientLibre] = useState('');

  const [afficherModalClient, setAfficherModalClient] = useState(false);
  const [rechercheClientInput, setRechercheClientInput] = useState('');

  const [rechercheArticleRapide, setRechercheArticleRapide] = useState('');
  const [afficherModalArticle, setAfficherModalArticle] = useState(false);
  const [rechercheArticleInput, setSearchArticleInput] = useState('');

  const [ticketsEnAttente, setTicketsEnAttente] = useState([]);
  const [afficherModalAttente, setAfficherModalAttente] = useState(false);

  const [panier, setPanier] = useState([]);

  const [typeRemise, setTypeRemise] = useState('POURCENTAGE');
  const [valeurRemise, setValeurRemise] = useState(0);
  const [appliquerTva, setAppliquerTva] = useState('NON');
// Remise par article & autorisation superviseur
  const [ligneRemiseEnEdition, setLigneRemiseEnEdition] = useState(null);
  const [typeRemiseLigneDraft, setTypeRemiseLigneDraft] = useState('POURCENTAGE');
  const [valeurRemiseLigneDraft, setValeurRemiseLigneDraft] = useState(0);
  const [erreurRemiseLigne, setErreurRemiseLigne] = useState('');
  const [codeSuperviseurDraft, setCodeSuperviseurDraft] = useState('');
  const moduleActuel = obtenirModuleActuelClient();
  const cacheKey = `4ts_cache_ventes_historiques_${entrepriseId}_${moduleActuel}`;
  const cleCacheTarifsPartagee = `tarifs_articles_caisses_${entrepriseId}_${moduleActuel}`;

  const estSuperOuAdmin =
    roleNom === 'ADMINISTRATEUR' ||
    roleNom === 'SUPER ADMINISTRATEUR' ||
    roleNom === 'SUPER_ADMIN';

  const peutChangerDeCaissier = !enTrainDeSauvegarder && estSuperOuAdmin;
const entrepriseActive = (() => {
  if (typeof window === 'undefined') return null;
  const cles = [
    `4ts_entreprise_${entrepriseId}`,
    '4ts_entreprise_active',
    'entrepriseActive',
    'entreprise_active',
  ];
  for (const k of cles) {
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
  }
  return (
    
    { id: entrepriseId, raison_sociale: '4TS Suite Manager' }
  );
})();

  const caissesAutoriseesUtilisateur = (() => {
    if (!Array.isArray(caissesList) || caissesList.length === 0) return [];
    if (caissesAutoriseesIds.length > 0) {
      const setAutorisees = new Set(caissesAutoriseesIds.map(String));
      const filtrées = caissesList.filter((c) => setAutorisees.has(String(c.id)));
      return filtrées.length > 0 ? filtrées : estSuperOuAdmin ? caissesList : [];
    }
    if (estSuperOuAdmin) {
      return caissesList;
    }
    if (caisseDefautUserId) {
      return caissesList.filter((c) => String(c.id) === String(caisseDefautUserId));
    }
    return caissesList;
  })();

  const aUneSeuleCaisseAutorisee =
    !estSuperOuAdmin && caissesAutoriseesUtilisateur.length === 1;

  const peutChangerDeCaisse =
    !enTrainDeSauvegarder && !aUneSeuleCaisseAutorisee && caissesAutoriseesUtilisateur.length > 0;

  const getDepotIdVal = (d) => (d ? String(d.id ?? d.ID ?? '').trim() : '');
  const getDepotNomVal = (d) =>
    d ? String(d.nom_depot ?? d.nom ?? d.designation ?? d.libelle ?? 'DÉPÔT').trim() : 'DÉPÔT';

  const depotsAutorisesUtilisateur = (() => {
    if (!Array.isArray(depotsList) || depotsList.length === 0) return [];
    if (depotsAutorisesIds.length > 0) {
      const setAutorises = new Set(depotsAutorisesIds.map(String));
      const filtres = depotsList.filter((d) => setAutorises.has(getDepotIdVal(d)));
      if (filtres.length > 0) return filtres;
      return estSuperOuAdmin ? depotsList : [];
    }
    if (estSuperOuAdmin) {
      return depotsList;
    }
    if (depotDefautUserId) {
      return depotsList.filter((d) => getDepotIdVal(d) === String(depotDefautUserId));
    }
    return depotsList;
  })();

  const aUnSeulDepotAutorise =
    !estSuperOuAdmin && depotsAutorisesUtilisateur.length === 1;

  const peutChangerDeDepot =
    !enTrainDeSauvegarder && !aUnSeulDepotAutorise && depotsAutorisesUtilisateur.length > 0;

  const appliquerConfigurationDepotsUtilisateur = (dataDepots, userFusionne, estAdminEffectif) => {
    if (!Array.isArray(dataDepots) || dataDepots.length === 0) return;
    const depotsPermisBruts = extraireDepotsAutorisesDepuisUser(userFusionne);
    const defautDepotBrut = getDepotDefautIdDepuisUser(userFusionne);

    setDepotsAutorisesIds(depotsPermisBruts);
    setDepotDefautUserId(defautDepotBrut);

    let listePermise = [];
    if (depotsPermisBruts.length > 0) {
      const setPermis = new Set(depotsPermisBruts.map(String));
      const matchDepots = dataDepots.filter((d) => setPermis.has(getDepotIdVal(d)));
      listePermise = matchDepots.length > 0 ? matchDepots : estAdminEffectif ? dataDepots : dataDepots;
    } else if (estAdminEffectif) {
      listePermise = dataDepots;
    } else if (defautDepotBrut) {
      const matchDef = dataDepots.filter((d) => getDepotIdVal(d) === String(defautDepotBrut));
      listePermise = matchDef.length > 0 ? matchDef : dataDepots;
    } else {
      listePermise = dataDepots;
    }

    const depotDefautUserObj = defautDepotBrut
      ? listePermise.find((d) => getDepotIdVal(d) === String(defautDepotBrut))
      : null;

    const depotParDefautGlobal =
      listePermise.find((d) => d.est_depot_par_defaut === true || d.Est_Depot_Par_Defaut === true) ||
      listePermise[0] ||
      null;

    const depotChoisi =
      !estAdminEffectif && listePermise.length === 1
        ? listePermise[0]
        : depotDefautUserObj ||
          (depotId ? listePermise.find((d) => getDepotIdVal(d) === String(depotId)) : null) ||
          depotParDefautGlobal;

    if (depotChoisi) {
      setDepotId(getDepotIdVal(depotChoisi));
      setDepotNomSelectionne(getDepotNomVal(depotChoisi));
    }
  };

  const getPrixArticlePourCaisse = (article, idCaisseCible = caisseId) => {
    if (!article) return 0;
    const prixBase = Number(article.Prix_Vente ?? article.prix_vente ?? article.prix ?? 0);
    if (!idCaisseCible) return prixBase;

    const artIdStr = String(article.id_article ?? article.id ?? '').trim();
    const caisseIdStr = String(idCaisseCible).trim();

    if (!artIdStr || !caisseIdStr) return prixBase;

    const tarifSpecifique = tarifsCaissesList.find(
      (t) =>
        t &&
        t.actif !== false &&
        String(t.id_article).trim() === artIdStr &&
        String(t.id_caisse).trim() === caisseIdStr &&
        t.prix_vente !== null &&
        t.prix_vente !== undefined &&
        String(t.prix_vente).trim() !== ''
    );

    if (tarifSpecifique) {
      const prixCaisse = Number(tarifSpecifique.prix_vente);
      if (!isNaN(prixCaisse) && prixCaisse >= 0) {
        return prixCaisse;
      }
    }

    return prixBase;
  };

  const ouvrirModaleClotureCaisse = () => {
    if (enTrainDeSauvegarder) return;
    setRechercheClotureCaisseInput('');
    setAfficherModalClotureCaisse(true);
  };

  const ouvrirModaleClotureCaissier = () => {
    if (enTrainDeSauvegarder) return;
    setRechercheClotureCaissierInput('');
    setAfficherModalClotureCaissier(true);
  };

  const fusionnerParId = (liste1 = [], liste2 = []) => {
    const map = new Map();
    [...liste2, ...liste1].forEach(item => {
      if (item) {
        const cleUnique = item.id ? String(item.id) : `${item.numero_ticket || item.code_cloture}_${item.created_at?.split('T')[0]}_${item.id_caisse || ''}`;
        if (map.has(cleUnique)) {
          const existant = map.get(cleUnique);
          if (String(existant.id).startsWith('local_') && !String(item.id).startsWith('local_')) {
            map.set(cleUnique, item);
          }
        } else {
          map.set(cleUnique, item);
        }
      }
    });

    const mapFinale = new Map();
    Array.from(map.values()).forEach(item => {
      const dateJourSimple = item.created_at ? item.created_at.split('T')[0] : '';
      const cleMetier = item.code_cloture
        ? `cloture_${item.code_cloture}_${item.date_debut}_${item.date_fin}`
        : `${item.numero_ticket}_${dateJourSimple}_${item.id_caisse}`;
      if (mapFinale.has(cleMetier)) {
        const existant = mapFinale.get(cleMetier);
        if (String(existant.id).startsWith('local_') && !String(item.id).startsWith('local_')) {
          mapFinale.set(cleMetier, item);
        }
      } else {
        mapFinale.set(cleMetier, item);
      }
    });

    return Array.from(mapFinale.values());
  };

  const genererNumeroTicket = (code, totalVentes, listeVentesRef = ventes, idCaisseRef = caisseId) => {
    const prefixe = String(code || 'C01').trim().toUpperCase();
    let maxNumExistant = 0;

    if (Array.isArray(listeVentesRef)) {
      listeVentesRef.forEach((v) => {
        if (!v || !v.numero_ticket) return;
        const matchCaisse =
          !idCaisseRef ||
          (v.id_caisse !== null &&
            v.id_caisse !== undefined &&
            String(v.id_caisse) === String(idCaisseRef));
        const numStr = String(v.numero_ticket).trim().toUpperCase();
        const matchPrefixe = numStr.startsWith(`${prefixe}-`);

        if (matchCaisse || matchPrefixe) {
          const parties = numStr.split('-');
          const dernierSegment = parties[parties.length - 1];
          const parsed = parseInt(dernierSegment, 10);
          if (!Number.isNaN(parsed) && parsed > maxNumExistant) {
            maxNumExistant = parsed;
          }
        }
      });
    }

    const suivantParCompteur = Math.max(0, Number(totalVentes || 0)) + 1;
    const suivantParSequence = maxNumExistant + 1;
    const prochainNum = Math.max(suivantParCompteur, suivantParSequence);

    return `${prefixe}-${String(prochainNum).padStart(2, '0')}`;
  };

  const formaterNumeroTicket = (numeroBrut) => {
    if (!numeroBrut) return '-';
    const str = String(numeroBrut).trim();
    if (/^[A-Z0-9]+-\d+$/i.test(str) && !str.includes('202') && !str.includes('KTS') && !str.includes('CMD')) {
      return str.toUpperCase();
    }
    const parts = str.split('-');
    if (parts.length > 2) {
      const suffixe = parts[parts.length - 1];
      if (suffixe.length <= 4 && !isNaN(suffixe)) {
        return `CMD-${suffixe}`;
      }
    }
    if (str.toUpperCase().startsWith('CMD-')) {
      return str.toUpperCase();
    }
    return str;
  };

  const extraireSeqTicket = (num) => {
    if (!num) return 0;
    const match = String(num).match(/(\d+)$/);
    return match ? parseInt(match[1], 10) : 0;
  };

  const getTimestampTicket = (v) => {
    const raw = v?.created_at || v?.date_creation || v?.date || '';
    const ts = Date.parse(raw);
    return Number.isNaN(ts) ? 0 : ts;
  };

  const correspondAuDepot = (valeurDepotFlux, depotCibleId) => {
    if (!valeurDepotFlux || !depotCibleId) return false;
    if (String(valeurDepotFlux) === String(depotCibleId)) return true;
    const depotObj = depotsList.find((d) => String(d.id || d.ID) === String(depotCibleId));
    if (depotObj && (depotObj.nom_depot || depotObj.nom || depotObj.libelle)) {
      const nomDepotCible = depotObj.nom_depot || depotObj.nom || depotObj.libelle;
      if (String(valeurDepotFlux).trim().toUpperCase() === String(nomDepotCible).trim().toUpperCase()) return true;
    }
    return false;
  };

  const obtenirTousLesFluxArticle = (articleId, listeMouvementsRef = mouvements, listeApproRef = approvisionnements) => {
    let flux = [];
    (listeMouvementsRef || [])
      .filter((m) => String(m.id_article) === String(articleId))
      .forEach((m) => {
        flux.push({
          date: m.created_at || '',
          depot_source: m.id_depot_source,
          depot_destination: m.id_depot_destination,
          quantite: parseInt(m.quantite || 0),
          type: (m.type_mouvement || '').toUpperCase(),
        });
      });
    (listeApproRef || []).forEach((app) => {
      let articlesAppro = [];
      if (app.details_articles) {
        if (typeof app.details_articles === 'string') {
          try {
            articlesAppro = JSON.parse(app.details_articles);
          } catch (e) {}
        } else if (Array.isArray(app.details_articles)) {
          articlesAppro = app.details_articles;
        }
      }
      articlesAppro.forEach((ligne) => {
        if (String(ligne.id_article || ligne.article_id) === String(articleId)) {
          flux.push({
            date: app.created_at || '',
            depot_source: app.id_depot_destination,
            depot_destination: null,
            quantite: parseInt(ligne.quantite || 0),
            type: 'APPROVISIONNEMENT',
          });
        }
      });
    });
    flux.sort((a, b) => new Date(a.date) - new Date(b.date));
    return flux;
  };

  const getStockReelArticle = (article, listeMouvementsRef = mouvements, listeApproRef = approvisionnements) => {
    const articleId = String(article.id_article || article.id);
    const depotCibleId = depotId;
    if (!depotCibleId) {
      return Number(article.Quantite_Stock ?? article.stock_actuel ?? 0);
    }
    let stockDepot = 0;
    const fluxArticle = obtenirTousLesFluxArticle(articleId, listeMouvementsRef, listeApproRef);
    fluxArticle.forEach((m) => {
      const matchDepotSource = correspondAuDepot(m.depot_source, depotCibleId);
      const matchDepotDest = correspondAuDepot(m.depot_destination, depotCibleId);
      const qte = m.quantite;
      const typeMvt = m.type;
      if (typeMvt === 'INVENTAIRE' && matchDepotSource) {
        stockDepot = qte;
        return;
      }
      if (typeMvt === 'TRANSFERT') {
        if (matchDepotDest) stockDepot += qte;
        if (matchDepotSource) stockDepot -= qte;
        return;
      }
      if (
        typeMvt.includes('ENTREE') ||
        typeMvt.includes('ACHAT') ||
        typeMvt.includes('APPROVISIONNEMENT') ||
        typeMvt.includes('FACTURE')
      ) {
        if (matchDepotSource || matchDepotDest) stockDepot += qte;
      } else if (typeMvt.includes('SORTIE') || typeMvt.includes('VENTE') || typeMvt.includes('AVARIES')) {
        if (matchDepotSource) stockDepot -= qte;
      } else {
        if (matchDepotSource || matchDepotDest) stockDepot += qte;
      }
    });
    return Math.max(0, stockDepot);
  };

  const articleEstSuiviEnStock = (article, listeFamillesRef = famillesArticles) => {
    if (article.suivi_stock !== undefined && article.suivi_stock !== null) {
      return Boolean(article.suivi_stock);
    }
    const idFamilleArt = String(article.Famille || article.famille || '');
    const familleAssociee = (listeFamillesRef || []).find((f) => String(f.id) === idFamilleArt);
    if (familleAssociee && familleAssociee.suivi_stock !== undefined) {
      return Boolean(familleAssociee.suivi_stock);
    }
    return true;
  };

  const synchroniserArticlesEtStockPartage = (
    listeArticlesRef,
    listeMouvementsRef,
    listeApproRef,
    listeFamillesRef
  ) => {
    if (typeof window === 'undefined' || !Array.isArray(listeArticlesRef)) return listeArticlesRef;
    const articlesMaj = listeArticlesRef.map((art) => {
      if (!articleEstSuiviEnStock(art, listeFamillesRef)) return art;
      const stockCalcule = getStockReelArticle(art, listeMouvementsRef, listeApproRef);
      return {
        ...art,
        Quantite_Stock: stockCalcule,
        stock_actuel: stockCalcule,
      };
    });

    try {
      localSync.sauvegarderDonneesLocales(
        `4ts_cache_articles_${entrepriseId}_${moduleActuel}`,
        articlesMaj
      );
      localSync.sauvegarderDonneesLocales(
        `4ts_cache_mouvements_${entrepriseId}_${moduleActuel}`,
        Array.isArray(listeMouvementsRef) ? listeMouvementsRef : []
      );
      window.dispatchEvent(
        new CustomEvent('4ts_rafraichir_articles', {
          detail: { entrepriseId, module: moduleActuel, articles: articlesMaj, mouvements: listeMouvementsRef },
        })
      );
      window.dispatchEvent(
        new CustomEvent('4ts_rafraichir_stock', {
          detail: { entrepriseId, module: moduleActuel, articles: articlesMaj, mouvements: listeMouvementsRef },
        })
      );
    } catch (_) {}

    return articlesMaj;
  };

  const chargerCacheLocal = () => {
    if (typeof window === 'undefined') return false;
    try {
      const cacheTarifsPartage = localSync.recupererDonneesLocales(cleCacheTarifsPartagee, {
        ignorerExpiration: true,
      });
      if (cacheTarifsPartage && typeof cacheTarifsPartage === 'object') {
        setTarifsCaissesList(convertirTarifsMapEnListe(cacheTarifsPartage));
      }

      const rawCache = localSync.recupererDonneesLocales(cacheKey, {
        ignorerExpiration: true,
      });
      const cacheBrut = extraireObjetSnapshotCache(rawCache);

      const articlesSecours = localSync.recupererDonneesLocales(
        `4ts_cache_articles_${entrepriseId}_${moduleActuel}`,
        { ignorerExpiration: true }
      );
      const mouvementsSecours = localSync.recupererDonneesLocales(
        `4ts_cache_mouvements_${entrepriseId}_${moduleActuel}`,
        { ignorerExpiration: true }
      );
      const caissesSecours = localSync.recupererDonneesLocales(
        `4ts_cache_caisses_${entrepriseId}_${moduleActuel}`,
        { ignorerExpiration: true }
      );
      const depotsSecours = localSync.recupererDonneesLocales(
        `4ts_cache_depots_${entrepriseId}_${moduleActuel}`,
        { ignorerExpiration: true }
      );

      const ventesCache = Array.isArray(cacheBrut?.ventes) ? cacheBrut.ventes : [];
      const articlesCache =
        Array.isArray(cacheBrut?.articlesStock) && cacheBrut.articlesStock.length > 0
          ? cacheBrut.articlesStock
          : articlesSecours;
      const caissesCache =
        Array.isArray(cacheBrut?.caissesList) && cacheBrut.caissesList.length > 0
          ? cacheBrut.caissesList
          : caissesSecours;
      const depotsCache =
        Array.isArray(cacheBrut?.depotsList) && cacheBrut.depotsList.length > 0
          ? cacheBrut.depotsList
          : depotsSecours;
      const mouvementsCache =
        Array.isArray(cacheBrut?.mouvements) && cacheBrut.mouvements.length > 0
          ? cacheBrut.mouvements
          : Array.isArray(mouvementsSecours)
            ? mouvementsSecours
            : [];
      const approCache = Array.isArray(cacheBrut?.approvisionnements) ? cacheBrut.approvisionnements : [];

      if (cacheBrut || articlesCache.length > 0 || caissesCache.length > 0 || depotsCache.length > 0) {
        setVentes(ventesCache);
        setVentesHistoriques(ventesCache);
        setArticlesStock(articlesCache);
        if (!cacheTarifsPartage && Array.isArray(cacheBrut?.tarifsCaissesList)) {
          setTarifsCaissesList(cacheBrut.tarifsCaissesList);
        }
        setFamillesArticles(Array.isArray(cacheBrut?.famillesArticles) ? cacheBrut.famillesArticles : []);
        setClientsList(Array.isArray(cacheBrut?.clientsList) ? cacheBrut.clientsList : []);
        setCategoriesList(Array.isArray(cacheBrut?.categoriesList) ? cacheBrut.categoriesList : []);
        setCaissesList(caissesCache);
        setDepotsList(depotsCache);
        setMouvements(mouvementsCache);
        setApprovisionnements(approCache);
        setUtilisateursList(Array.isArray(cacheBrut?.utilisateursList) ? cacheBrut.utilisateursList : []);
        setCloturesList(Array.isArray(cacheBrut?.cloturesList) ? cacheBrut.cloturesList : []);
        setComptesList(Array.isArray(cacheBrut?.comptesList) ? cacheBrut.comptesList : []);
        if (Array.isArray(cacheBrut?.reglesPromotions)) setReglesPromotions(cacheBrut.reglesPromotions);

        if (caissesCache.length > 0 && !caisseId) {
          const premiereCaisse = caissesCache[0];
          setCaisseId(premiereCaisse.id);
          setCaisseNomSelectionnee(premiereCaisse.nom_caisse || premiereCaisse.code_caisse || 'CAISSE');
          const codeC = premiereCaisse.code_caisse || 'C01';
          setCodeCaisseActif(codeC);
          const nbTix = ventesCache.filter((v) => String(v.id_caisse) === String(premiereCaisse.id)).length;
          setNumeroTicket(genererNumeroTicket(codeC, nbTix, ventesCache, premiereCaisse.id));
        }

        if (depotsCache.length > 0 && !depotId) {
          const premierDepot =
            depotsCache.find((d) => d.est_depot_par_defaut === true || d.Est_Depot_Par_Defaut === true) ||
            depotsCache[0];
          setDepotId(getDepotIdVal(premierDepot));
          setDepotNomSelectionne(getDepotNomVal(premierDepot));
        }

        return articlesCache.length > 0 || ventesCache.length > 0 || caissesCache.length > 0;
      }
    } catch (e) {
      console.error('Erreur lecture cache local :', e);
    }
    return false;
  };

  const sauvegarderCacheLocal = (donnees) => {
    if (typeof window === 'undefined') return;
    try {
      const rawExistant = localSync.recupererDonneesLocales(cacheKey, {
        ignorerExpiration: true,
      });
      const cacheExistant = extraireObjetSnapshotCache(rawExistant) || {};

      const snapshotComplet = {
        ...cacheExistant,
        entrepriseId,
        module: moduleActuel,
        timestamp: Date.now(),
        ...donnees,
      };

      localSync.sauvegarderDonneesLocales(cacheKey, snapshotComplet);

      if (Array.isArray(snapshotComplet.articlesStock) && snapshotComplet.articlesStock.length > 0) {
        localSync.sauvegarderDonneesLocales(
          `4ts_cache_articles_${entrepriseId}_${moduleActuel}`,
          snapshotComplet.articlesStock
        );
      }
      if (Array.isArray(snapshotComplet.mouvements)) {
        localSync.sauvegarderDonneesLocales(
          `4ts_cache_mouvements_${entrepriseId}_${moduleActuel}`,
          snapshotComplet.mouvements
        );
      }
      if (Array.isArray(snapshotComplet.caissesList) && snapshotComplet.caissesList.length > 0) {
        localSync.sauvegarderDonneesLocales(
          `4ts_cache_caisses_${entrepriseId}_${moduleActuel}`,
          snapshotComplet.caissesList
        );
      }
      if (Array.isArray(snapshotComplet.depotsList) && snapshotComplet.depotsList.length > 0) {
        localSync.sauvegarderDonneesLocales(
          `4ts_cache_depots_${entrepriseId}_${moduleActuel}`,
          snapshotComplet.depotsList
        );
      }
    } catch (e) {
      console.error('Erreur écriture cache local :', e);
    }
  };

  const executerRequeteSecurisee = async (requete, valeurDefaut = []) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { data: valeurDefaut, error: null, horsLigne: true };
    }
    try {
      const res = await localSync.avecTimeout(requete, TIMEOUT_VENTES_MS);
      if (res?.error) {
        return { data: valeurDefaut, error: res.error, horsLigne: false };
      }
      return { data: res?.data ?? valeurDefaut, error: null, horsLigne: false };
    } catch (e) {
      return { data: valeurDefaut, error: e, horsLigne: true };
    }
  };

  const chargerToutesLesLignesPaginees = async (
    nomTable,
    construireFiltres,
    valeurDefaut = [],
    { ordreColonne = 'id', ascendant = true } = {}
  ) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { data: valeurDefaut, error: null, horsLigne: true };
    }

    try {
      const toutesLignes = await localSync.recupererTout(supabase, nomTable, construireFiltres, {
        timeoutMs: TIMEOUT_VENTES_MS,
        ordreColonne,
        ascendant,
      });
      return { data: toutesLignes, error: null, horsLigne: false };
    } catch (e) {
      return { data: valeurDefaut, error: e, horsLigne: true };
    }
  };

  const chargerDonneesEtPermissions = async ({ afficherIndicateur = false } = {}) => {
    if (chargementEnCoursRef.current) return;
    chargementEnCoursRef.current = true;

    const cacheExiste = chargerCacheLocal();
    if (afficherIndicateur && !cacheExiste) {
      setChargement(true);
    }

    try {
      let userObjSession = null;
      let nomRoleUser = '';
      let nomReelCaissier = (localStorage.getItem('utilisateurConnecte') || 'UTILISATEUR').toUpperCase();

      const utilisateurConnecteStr = localStorage.getItem('utilisateur_connecte');
      if (utilisateurConnecteStr) {
        try {
          userObjSession = JSON.parse(utilisateurConnecteStr);
          nomRoleUser = (userObjSession.nom_role || userObjSession.role || '').trim().toUpperCase();
          setRoleNom(nomRoleUser);

          nomReelCaissier = (
            userObjSession.nom_complet ||
            userObjSession.nom_complet_utilisateur ||
            userObjSession.nom ||
            localStorage.getItem('utilisateurConnecte') ||
            userObjSession.email ||
            'UTILISATEUR'
          ).toUpperCase();

          setCaissierNomActuel(nomReelCaissier);

          if (userObjSession.permissions) {
            const pHist =
              userObjSession.permissions['ventes_historiques'] ||
              userObjSession.permissions['caisse'] ||
              userObjSession.permissions['ventes'];
            if (pHist) {
              setPermissions({
                lecture: pHist.lecture ?? true,
                creation: pHist.creation ?? true,
                modification: pHist.modification ?? false,
                suppression: pHist.suppression ?? false,
              });
            }
          }
        } catch (e) {
          setCaissierNomActuel(nomReelCaissier);
        }
      } else {
        setCaissierNomActuel(nomReelCaissier);
      }

      const rawActuel = localSync.recupererDonneesLocales(cacheKey, {
        ignorerExpiration: true,
      });
      const cacheActuel = extraireObjetSnapshotCache(rawActuel) || {};

      const estEnLigne = typeof navigator === 'undefined' ? true : navigator.onLine;

      if (!estEnLigne) {
        const userFusionneOffline = { ...(userObjSession || {}) };
        const roleEffectifOff = (userFusionneOffline.nom_role || userFusionneOffline.role || nomRoleUser || '')
          .trim()
          .toUpperCase();
        const estAdminOff =
          roleEffectifOff === 'ADMINISTRATEUR' ||
          roleEffectifOff === 'SUPER ADMINISTRATEUR' ||
          roleEffectifOff === 'SUPER_ADMIN';
        if (Array.isArray(cacheActuel.depotsList) && cacheActuel.depotsList.length > 0) {
          appliquerConfigurationDepotsUtilisateur(cacheActuel.depotsList, userFusionneOffline, estAdminOff);
        }
        return;
      }

      const [
        resVentes,
        resArticles,
        resTarifsCaisses,
        resFamilles,
        resClients,
        resCategories,
        resCaisses,
        resDepots,
        resMouvements,
        resAppro,
        resUsers,
        resClotures,
        resPromos,
        resComptes,
      ] = await Promise.all([
        chargerToutesLesLignesPaginees(
          'ventes_historiques',
          (q) => q.eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.ventes || [],
          { ordreColonne: 'created_at', ascendant: false }
        ),
        executerRequeteSecurisee(
          supabase.from('articles_stock').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.articlesStock || []
        ),
        executerRequeteSecurisee(
          supabase.from('tarifs_articles_caisses').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.tarifsCaissesList || []
        ),
        executerRequeteSecurisee(
          supabase.from('familles_articles').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.famillesArticles || []
        ),
        executerRequeteSecurisee(
          supabase.from('clients').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.clientsList || []
        ),
        executerRequeteSecurisee(
          supabase.from('categories_clients').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.categoriesList || []
        ),
        executerRequeteSecurisee(
          supabase.from('caisses').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.caissesList || []
        ),
        executerRequeteSecurisee(
          supabase.from('depots_stock').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.depotsList || []
        ),
        chargerToutesLesLignesPaginees(
          'mouvements_stock',
          (q) => q.eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.mouvements || [],
          { ordreColonne: 'id', ascendant: true }
        ),
        executerRequeteSecurisee(
          supabase.from('approvisionnements').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.approvisionnements || []
        ),
        executerRequeteSecurisee(
          supabase.from('utilisateurs').select('*').eq('id_entreprise', entrepriseId),
          cacheActuel?.utilisateursList || []
        ),
        executerRequeteSecurisee(
          supabase
            .from('clotures_caisses')
            .select('*')
            .eq('id_entreprise', entrepriseId)
            .eq('module', moduleActuel)
            .order('created_at', { ascending: false }),
          cacheActuel?.cloturesList || []
        ),
        executerRequeteSecurisee(
          supabase.from('types_taxes_ristournes').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.reglesPromotions || []
        ),
        executerRequeteSecurisee(
          supabase.from('comptes_comptables').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
          cacheActuel?.comptesList || []
        ),
      ]);

      const ventesCloud = resVentes.data || [];
      const ventesLocales = cacheActuel?.ventes || [];
      const ventesData = fusionnerParId(ventesCloud, ventesLocales);

      const dataArticles = resArticles.error ? (cacheActuel?.articlesStock || []) : (resArticles.data || []);
      const dataTarifsCaisses = resTarifsCaisses.error
        ? (cacheActuel?.tarifsCaissesList || [])
        : (resTarifsCaisses.data || []).filter((t) => t.actif !== false);
      const dataFamilles = resFamilles.error ? (cacheActuel?.famillesArticles || []) : (resFamilles.data || []);
      const dataClients = resClients.error ? (cacheActuel?.clientsList || []) : (resClients.data || []);
      const dataCategories = resCategories.error ? (cacheActuel?.categoriesList || []) : (resCategories.data || []);
      const dataCaisses = resCaisses.error ? (cacheActuel?.caissesList || []) : (resCaisses.data || []);
      const dataDepots = resDepots.error ? (cacheActuel?.depotsList || []) : (resDepots.data || []);
      const dataMouvements = resMouvements.error ? (cacheActuel?.mouvements || []) : (resMouvements.data || []);
      const dataAppro = resAppro.error ? (cacheActuel?.approvisionnements || []) : (resAppro.data || []);
      const dataUsers = resUsers.error ? (cacheActuel?.utilisateursList || []) : (resUsers.data || []);
      const dataClotures = fusionnerParId(resClotures.data || [], cacheActuel?.cloturesList || []);
      const dataPromos = resPromos.error ? (cacheActuel?.reglesPromotions || []) : (resPromos.data || []);
      const dataComptes = resComptes.error ? (cacheActuel?.comptesList || []) : (resComptes.data || []);

      const userEnBase = dataUsers.find((u) => {
        if (userObjSession?.id && String(u.id) === String(userObjSession.id)) return true;
        if (userObjSession?.email && (u.email || '').trim().toLowerCase() === String(userObjSession.email).trim().toLowerCase()) return true;
        const nomU = (u.nom_complet || '').trim().toUpperCase();
        return nomU && nomU === nomReelCaissier;
      });

      const userFusionne = { ...(userObjSession || {}), ...(userEnBase || {}) };
      const roleEffectif = (userFusionne.nom_role || userFusionne.role || nomRoleUser || '').trim().toUpperCase();
      if (roleEffectif) {
        setRoleNom(roleEffectif);
      }

      const caissesAutoriseesBrutes = extraireCaissesAutoriseesDepuisUser(userFusionne);
      const defautBrut = userFusionne.id_caisse_defaut ?? userFusionne.id_caisse ?? caissesAutoriseesBrutes[0] ?? '';

      setCaissesAutoriseesIds(caissesAutoriseesBrutes);
      setCaisseDefautUserId(defautBrut ? String(defautBrut) : '');

      const estAdminEffectif =
        roleEffectif === 'ADMINISTRATEUR' ||
        roleEffectif === 'SUPER ADMINISTRATEUR' ||
        roleEffectif === 'SUPER_ADMIN';

      let caissesPermises = [];
      if (caissesAutoriseesBrutes.length > 0) {
        const setPermises = new Set(caissesAutoriseesBrutes.map(String));
        const matchCaisses = dataCaisses.filter((c) => setPermises.has(String(c.id)));
        caissesPermises = matchCaisses.length > 0 ? matchCaisses : (estAdminEffectif ? dataCaisses : dataCaisses);
      } else if (estAdminEffectif) {
        caissesPermises = dataCaisses;
      } else if (defautBrut) {
        const matchDef = dataCaisses.filter((c) => String(c.id) === String(defautBrut));
        caissesPermises = matchDef.length > 0 ? matchDef : dataCaisses;
      } else {
        caissesPermises = dataCaisses;
      }

      setVentes(ventesData);
      setVentesHistoriques(ventesData);
      setArticlesStock(dataArticles);
      setTarifsCaissesList(dataTarifsCaisses);
      setFamillesArticles(dataFamilles);
      setClientsList(dataClients);
      setCategoriesList(dataCategories);
      setCaissesList(dataCaisses);
      setReglesPromotions(dataPromos);
      setComptesList(dataComptes);

      const mapTarifsPartage = {};
      dataTarifsCaisses.forEach((t) => {
        if (t.prix_vente !== null && t.prix_vente !== undefined) {
          mapTarifsPartage[`${t.id_article}__${t.id_caisse}`] = String(t.prix_vente);
        }
      });
      localSync.sauvegarderDonneesLocales(cleCacheTarifsPartagee, mapTarifsPartage);

      const caisseDefautUserObj = defautBrut
        ? caissesPermises.find((c) => String(c.id) === String(defautBrut))
        : null;
      const caisseExistanteValide =
        !estAdminEffectif && caissesPermises.length === 1
          ? caissesPermises[0]
          : caisseId
            ? caissesPermises.find((c) => String(c.id) === String(caisseId))
            : null;

      const caisseParDefaut =
        caisseExistanteValide ||
        caisseDefautUserObj ||
        caissesPermises[0] ||
        dataCaisses.find((c) => c.est_defaut === true) ||
        dataCaisses[0];

      if (caisseParDefaut) {
        setCaisseId(caisseParDefaut.id);
        setCaisseNomSelectionnee(caisseParDefaut.nom_caisse || caisseParDefaut.code_caisse || 'CAISSE');
        const codeCaisseDefaut = caisseParDefaut.code_caisse || 'C01';
        setCodeCaisseActif(codeCaisseDefaut);

        const nbTixCaisse = ventesData.filter((v) => String(v.id_caisse) === String(caisseParDefaut.id)).length;
        setNumeroTicket(genererNumeroTicket(codeCaisseDefaut, nbTixCaisse, ventesData, caisseParDefaut.id));
      }

      setDepotsList(dataDepots);
      setMouvements(dataMouvements);
      setApprovisionnements(dataAppro);
      setUtilisateursList(dataUsers);
      setCloturesList(dataClotures);

      setDateJour(dateDuJourStr);

      appliquerConfigurationDepotsUtilisateur(dataDepots, userFusionne, estAdminEffectif);

      const clientDivers = dataClients.find(c => c.est_par_defaut || (c.nom_client || c.nom || '').toLowerCase().includes('divers'));
      if (clientDivers && !clientId) {
        setClientId(clientDivers.id);
        setClientSelectionneObj(clientDivers);
        setClientNomSelectionne((clientDivers.nom_client || clientDivers.nom || clientDivers.libelle || 'CLIENTS DIVERS').toUpperCase());
      } else if (dataClients.length > 0 && !clientId) {
        setClientId(dataClients[0].id);
        setClientSelectionneObj(dataClients[0]);
        setClientNomSelectionne((dataClients[0].nom_client || dataClients[0].nom || dataClients[0].libelle || 'CLIENTS DIVERS').toUpperCase());
      }

      sauvegarderCacheLocal({
        ventes: ventesData,
        articlesStock: dataArticles,
        tarifsCaissesList: dataTarifsCaisses,
        famillesArticles: dataFamilles,
        clientsList: dataClients,
        categoriesList: dataCategories,
        caissesList: dataCaisses,
        depotsList: dataDepots,
        mouvements: dataMouvements,
        approvisionnements: dataAppro,
        utilisateursList: dataUsers,
        cloturesList: dataClotures,
        reglesPromotions: dataPromos,
        comptesList: dataComptes,
      });
    } catch (err) {
      console.warn('Chargement différé / hors ligne :', err?.message || err);
    } finally {
      chargementEnCoursRef.current = false;
      setChargement(false);
    }
  };

  const executerSynchronisationCiblee = async ({ forcer = false } = {}) => {
    actualiserCompteurSync();
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (!supabase) return;
    setSyncManuelleEnCours(true);
    try {
      if (forcer && typeof localSync.forcerSynchronisationVersCloud === 'function') {
        await localSync.forcerSynchronisationVersCloud(supabase);
      } else {
        await localSync.synchroniserVersCloud(supabase);
      }
      actualiserCompteurSync();
      await chargerDonneesEtPermissions({ afficherIndicateur: false });
    } catch (e) {
      console.warn('Sync différée :', e?.message || e);
    } finally {
      actualiserCompteurSync();
      setSyncManuelleEnCours(false);
    }
  };

  useEffect(() => {
    actualiserCompteurSync();
    chargerDonneesEtPermissions({ afficherIndicateur: false });

    const gererRetourEnLigne = () => {
      executerSynchronisationCiblee({ forcer: true });
    };

    const gererVisibiliteOnglet = () => {
      actualiserCompteurSync();
      if (
        document.visibilityState === 'visible' &&
        (typeof navigator === 'undefined' || navigator.onLine) &&
        (typeof localSync.compterFileAttente === 'function' ? localSync.compterFileAttente() > 0 : false)
      ) {
        executerSynchronisationCiblee({ forcer: false });
      }
    };

    const gererRafraichissementExterne = () => {
      actualiserCompteurSync();
      chargerDonneesEtPermissions({ afficherIndicateur: false });
    };

    const gererMiseAJourArticlesStock = (evt) => {
      const detail = evt?.detail;
      if (Array.isArray(detail?.articles) && detail.articles.length > 0) {
        setArticlesStock(detail.articles);
      } else {
        const mod = obtenirModuleActuelClient();
        const artLocal = localSync.recupererDonneesLocales(`4ts_cache_articles_${entrepriseId}_${mod}`, {
          ignorerExpiration: true,
        });
        if (Array.isArray(artLocal) && artLocal.length > 0) {
          setArticlesStock(artLocal);
        }
      }
      if (Array.isArray(detail?.mouvements)) {
        setMouvements(detail.mouvements);
      }
    };

    window.addEventListener('online', gererRetourEnLigne);
    document.addEventListener('visibilitychange', gererVisibiliteOnglet);
    window.addEventListener('4ts_rafraichir_ventes', gererRafraichissementExterne);
    window.addEventListener('4ts_rafraichir_tarifs', gererRafraichissementExterne);
    window.addEventListener('4ts_personnel_updated', gererRafraichissementExterne);
    window.addEventListener('4ts_rafraichir_articles', gererMiseAJourArticlesStock);
    window.addEventListener('4ts_rafraichir_stock', gererMiseAJourArticlesStock);

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      localSync
        .synchroniserVersCloud(supabase)
        .then(() => actualiserCompteurSync())
        .catch(() => {});
    }

    if (!entrepriseId) {
      return () => {
        window.removeEventListener('online', gererRetourEnLigne);
        document.removeEventListener('visibilitychange', gererVisibiliteOnglet);
        window.removeEventListener('4ts_rafraichir_ventes', gererRafraichissementExterne);
        window.removeEventListener('4ts_rafraichir_tarifs', gererRafraichissementExterne);
        window.removeEventListener('4ts_personnel_updated', gererRafraichissementExterne);
        window.removeEventListener('4ts_rafraichir_articles', gererMiseAJourArticlesStock);
        window.removeEventListener('4ts_rafraichir_stock', gererMiseAJourArticlesStock);
      };
    }

    const nomCanal = `ventes-historiques-realtime-${entrepriseId}-${moduleActuel}`;
    supabase.getChannels().forEach((c) => {
      if (c.topic.includes(nomCanal)) {
        supabase.removeChannel(c);
      }
    });

    const canalRealtime = supabase
      .channel(nomCanal)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ventes_historiques',
          filter: `id_entreprise=eq.${entrepriseId}`
        },
        () => {
          chargerDonneesEtPermissions({ afficherIndicateur: false });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tarifs_articles_caisses',
          filter: `id_entreprise=eq.${entrepriseId}`
        },
        () => {
          chargerDonneesEtPermissions({ afficherIndicateur: false });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'utilisateurs',
          filter: `id_entreprise=eq.${entrepriseId}`
        },
        () => {
          chargerDonneesEtPermissions({ afficherIndicateur: false });
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener('online', gererRetourEnLigne);
      document.removeEventListener('visibilitychange', gererVisibiliteOnglet);
      window.removeEventListener('4ts_rafraichir_ventes', gererRafraichissementExterne);
      window.removeEventListener('4ts_rafraichir_tarifs', gererRafraichissementExterne);
      window.removeEventListener('4ts_personnel_updated', gererRafraichissementExterne);
      window.removeEventListener('4ts_rafraichir_articles', gererMiseAJourArticlesStock);
      window.removeEventListener('4ts_rafraichir_stock', gererMiseAJourArticlesStock);
      supabase.removeChannel(canalRealtime);
    };
  }, [entrepriseId, moduleActuel]);

  useEffect(() => {
    if (!caisseId) return;
    const nbTixCaisse = ventes.filter((v) => String(v.id_caisse) === String(caisseId)).length;
    setNumeroTicket(genererNumeroTicket(codeCaisseActif, nbTixCaisse, ventes, caisseId));
  }, [ventes, caisseId, codeCaisseActif]);

  useEffect(() => {
    setPageTickets(1);
  }, [
    recherche,
    filtreModePaiement,
    filtreTicketCaissier,
    filtreTicketCaisse,
    filtreDateDebut,
    filtreDateFin,
    triTicketCol,
    triTicketOrdre,
  ]);

  useEffect(() => {
    setLimiteJournal(20);
  }, [journalDateDebut, journalDateFin, journalCaisseId, journalCaissierId]);

  const chargerPlusJournal = () => {
    if (enTrainDeSauvegarder) return;
    setLimiteJournal(prev => prev + 20);
  };

  useEffect(() => {
    if (clientSelectionneObj) {
      const nom = (clientSelectionneObj.nom_client || clientSelectionneObj.nom || clientSelectionneObj.libelle || clientSelectionneObj.raison_sociale || '').toUpperCase();
      if (nom) {
        setClientNomSelectionne(nom);
      }
    }
  }, [clientSelectionneObj]);

  const idsTicketsClotures = new Set();
  const clesTicketsClotures = new Set();

  cloturesList.forEach(cl => {
    if (cl.ids_tickets && Array.isArray(cl.ids_tickets)) {
      cl.ids_tickets.forEach(id => {
        if (id !== null && id !== undefined) {
          idsTicketsClotures.add(String(id));
        }
      });
    }
    if (cl.details_tickets && Array.isArray(cl.details_tickets)) {
      cl.details_tickets.forEach(t => {
        if (t && t.id !== null && t.id !== undefined) {
          idsTicketsClotures.add(String(t.id));
        }
        if (t && t.numero_ticket) {
          const dateSimple = t.created_at ? t.created_at.split('T')[0] : '';
          clesTicketsClotures.add(`${String(t.numero_ticket).trim().toUpperCase()}_${dateSimple}_${String(t.id_caisse || '')}`);
        }
      });
    }
  });

  const estTicketDejaCloture = (v) => {
    if (!v) return false;
    if (v.id !== null && v.id !== undefined && idsTicketsClotures.has(String(v.id))) {
      return true;
    }
    const dateSimple = v.created_at ? v.created_at.split('T')[0] : '';
    const cleMetier = `${String(v.numero_ticket || '').trim().toUpperCase()}_${dateSimple}_${String(v.id_caisse || '')}`;
    return clesTicketsClotures.has(cleMetier);
  };

  const ventesNonCloturees = ventes.filter(v => !estTicketDejaCloture(v));

  const calculerTarifLigneArticle = (article, idCaisseCible) => {
    const articleId = article.id_article || article.id;
    const codeBarreArt = article.Code_Barre || String(articleId);
    const prixU = getPrixArticlePourCaisse(article, idCaisseCible);

    let prixRemiseU = prixU;
    let montantRemiseLigne = 0;

    reglesPromotions.forEach((regle) => {
      if (regle.actif !== false) {
        const articlesConcernes = regle.articles_concernes || [];
        const matchArticle = articlesConcernes.includes(codeBarreArt) || articlesConcernes.includes(String(articleId));

        if (matchArticle) {
          const aujourdHui = new Date().toISOString().split('T')[0];
          const debutValidite = regle.date_debut ? regle.date_debut.split('T')[0] : null;
          const finValidite = regle.date_fin ? regle.date_fin.split('T')[0] : null;
          const dansLesDates = (!debutValidite || aujourdHui >= debutValidite) && (!finValidite || aujourdHui <= finValidite);

          if (dansLesDates) {
            const modeCalc = (regle.mode_calcul || '').toUpperCase();
            const valRegle = Number(regle.valeur || 0);

            if (modeCalc === 'POURCENTAGE') {
              montantRemiseLigne = (prixU * valRegle) / 100;
            } else if (modeCalc === 'MONTANT') {
              montantRemiseLigne = valRegle;
            }
            prixRemiseU = Math.max(0, prixU - montantRemiseLigne);
          }
        }
      }
    });

    return {
      prix_unitaire: prixRemiseU,
      prix_initial: prixU,
      remise_appliquee: montantRemiseLigne,
    };
  };

  const selectionnerCaisseModale = (caisseObj) => {
    if (enTrainDeSauvegarder) return;
    if (!caissesAutoriseesUtilisateur.some((c) => String(c.id) === String(caisseObj.id))) {
      setModalAlerteMessage('Accès refusé : vous n’êtes pas autorisé à utiliser cette caisse.');
      return;
    }

    const idCaisseSel = caisseObj.id;
    setCaisseId(idCaisseSel);
    setCaisseNomSelectionnee(caisseObj.nom_caisse || 'CAISSE');
    const code = caisseObj.code_caisse || 'C01';
    setCodeCaisseActif(code);

    const nbTixCaisse = ventes.filter(v => String(v.id_caisse) === String(idCaisseSel)).length;
    setNumeroTicket(genererNumeroTicket(code, nbTixCaisse, ventes, idCaisseSel));

    if (panier.length > 0) {
      setPanier((prevPanier) =>
        prevPanier.map((item) => {
          const artRef = articlesStock.find((a) => String(a.id_article || a.id) === String(item.id));
          if (!artRef) return item;
          const tarifMaj = calculerTarifLigneArticle(artRef, idCaisseSel);
          return {
            ...item,
            prix_unitaire: tarifMaj.prix_unitaire,
            prix_initial: tarifMaj.prix_initial,
            remise_appliquee: tarifMaj.remise_appliquee,
          };
        })
      );
    }

    setAfficherModalCaisse(false);
  };

  const selectionnerCaissierModale = (caissierObj) => {
    if (enTrainDeSauvegarder) return;
    if (!peutChangerDeCaissier) {
      setModalAlerteMessage('Accès refusé : le caissier est verrouillé sur l’utilisateur connecté.');
      setAfficherModalCaissier(false);
      return;
    }
    const nomCaissierSel = (caissierObj.nom_complet || caissierObj.email || 'UTILISATEUR').toUpperCase();
    setCaissierNomActuel(nomCaissierSel);

    const roleCible = (caissierObj.nom_role || caissierObj.role || '').trim().toUpperCase();
    const estAdminCible =
      roleCible === 'ADMINISTRATEUR' ||
      roleCible === 'SUPER ADMINISTRATEUR' ||
      roleCible === 'SUPER_ADMIN';
    appliquerConfigurationDepotsUtilisateur(depotsList, caissierObj, estAdminCible);

    setAfficherModalCaissier(false);
  };

  const selectionnerDepotModale = (depotObj) => {
    if (enTrainDeSauvegarder) return;
    if (aUnSeulDepotAutorise) {
      setModalAlerteMessage('Accès refusé : ce caissier n’a droit qu’à un seul dépôt.');
      setAfficherModalDepot(false);
      return;
    }
    if (
      depotsAutorisesUtilisateur.length > 0 &&
      !depotsAutorisesUtilisateur.some((d) => getDepotIdVal(d) === getDepotIdVal(depotObj))
    ) {
      setModalAlerteMessage('Accès refusé : vous n’êtes pas autorisé à utiliser ce dépôt.');
      return;
    }
    const idDepotSel = getDepotIdVal(depotObj);
    const nomDepotSel = getDepotNomVal(depotObj);
    setDepotId(idDepotSel);
    setDepotNomSelectionne(nomDepotSel);
    setAfficherModalDepot(false);
  };

  const annulerVenteEnCours = () => {
    if (enTrainDeSauvegarder) return;
    setModalConfirmationData({
      titre: "Annulation de vente",
      message: "Voulez-vous vraiment annuler cette vente en cours ? Le panier sera vidé.",
      onConfirm: () => {
        setPanier([]);
        setNomClientLibre('');
        setValeurRemise(0);
        setAppliquerTva('NON');
        setTypeReglementVente('COMPTANT');
        setMontantAvance(0);
        setModePaiementTicket('ESPECES');

        const clientDivers = clientsList.find(c => c.est_par_defaut || (c.nom_client || c.nom || '').toLowerCase().includes('divers'));
        if (clientDivers) {
          setClientId(clientDivers.id);
          setClientSelectionneObj(clientDivers);
          setClientNomSelectionne((clientDivers.nom_client || clientDivers.libelle || 'CLIENTS DIVERS').toUpperCase());
        }
        const nbTixCaisse = ventes.filter(v => String(v.id_caisse) === String(caisseId)).length;
        setNumeroTicket(genererNumeroTicket(codeCaisseActif, nbTixCaisse, ventes, caisseId));
        setModalConfirmationData(null);
      }
    });
  };

  const mettreTicketEnAttente = () => {
    if (enTrainDeSauvegarder) return;
    if (panier.length === 0) {
      setModalAlerteMessage('Le panier est vide, impossible de mettre en attente.');
      return;
    }

    const depotActuelObj = depotsList.find(d => getDepotIdVal(d) === String(depotId));
    const estDepotVenteValide = depotActuelObj ? (depotActuelObj.est_depot_par_defaut === true || depotActuelObj.Est_Depot_Par_Defaut === true) : false;

    if (!estDepotVenteValide) {
      setModalAlerteMessage('Opération bloquée ! Le dépôt sélectionné ("' + (depotActuelObj ? getDepotNomVal(depotActuelObj) : 'MAGASIN') + '") est un dépôt de stockage simple. Veuillez sélectionner un dépôt de facturation et de vente.');
      return;
    }

    const clientNomActuel = nomClientLibre.trim().toUpperCase() || clientSelectionneObj?.nom_client || clientSelectionneObj?.nom || clientSelectionneObj?.libelle || clientNomSelectionne || 'CLIENTS DIVERS';
    const nouveauTicketAttente = {
      idAttente: Date.now(),
      numeroTicket,
      client: clientNomActuel,
      clientId: clientId || null,
      caisseId,
      depotId,
      panier: [...panier],
      typeRemise,
      valeurRemise,
      appliquerTva,
      modePaiementTicket,
      typeReglementVente,
      montantAvance,
      date: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    };

    setTicketsEnAttente([...ticketsEnAttente, nouveauTicketAttente]);
    setModalAlerteMessage(`Ticket ${numeroTicket} (${clientNomActuel}) mis en attente avec succès !`);

    setPanier([]);
    setNomClientLibre('');
    setValeurRemise(0);
    setAppliquerTva('NON');
    setTypeReglementVente('COMPTANT');
    setMontantAvance(0);
    setModePaiementTicket('ESPECES');

    const clientDivers = clientsList.find(c => c.est_par_defaut || (c.nom_client || c.nom || '').toLowerCase().includes('divers'));
    if (clientDivers) {
      setClientId(clientDivers.id);
      setClientSelectionneObj(clientDivers);
      setClientNomSelectionne((clientDivers.nom_client || clientDivers.libelle || 'CLIENTS DIVERS').toUpperCase());
    }
    const nbTixCaisse = ventes.filter(v => String(v.id_caisse) === String(caisseId)).length;
    setNumeroTicket(genererNumeroTicket(codeCaisseActif, nbTixCaisse, ventes, caisseId));
  };

  const rappelerTicket = (ticketAttente) => {
    if (enTrainDeSauvegarder) return;
    if (
      ticketAttente.caisseId &&
      caissesAutoriseesUtilisateur.length > 0 &&
      !caissesAutoriseesUtilisateur.some((c) => String(c.id) === String(ticketAttente.caisseId))
    ) {
      setModalAlerteMessage('Impossible de rappeler ce ticket : sa caisse ne fait pas partie de vos caisses autorisées.');
      return;
    }

    if (
      ticketAttente.depotId &&
      !estSuperOuAdmin &&
      depotsAutorisesUtilisateur.length > 0 &&
      !depotsAutorisesUtilisateur.some((d) => getDepotIdVal(d) === String(ticketAttente.depotId))
    ) {
      setModalAlerteMessage('Impossible de rappeler ce ticket : son dépôt ne fait pas partie de vos dépôts autorisés.');
      return;
    }

    setPanier(ticketAttente.panier);
    setNumeroTicket(ticketAttente.numeroTicket);
    setClientNomSelectionne(ticketAttente.client);
    setClientId(ticketAttente.clientId || '');
    if (ticketAttente.clientId) {
      const cliTrouve = clientsList.find(c => String(c.id) === String(ticketAttente.clientId));
      if (cliTrouve) setClientSelectionneObj(cliTrouve);
    }
    setTypeRemise(ticketAttente.typeRemise);
    setValeurRemise(ticketAttente.valeurRemise);
    setAppliquerTva(ticketAttente.appliquerTva);
    setModePaiementTicket(ticketAttente.modePaiementTicket);
    setTypeReglementVente(ticketAttente.typeReglementVente || 'COMPTANT');
    setMontantAvance(ticketAttente.montantAvance || 0);
    if (ticketAttente.caisseId) {
      setCaisseId(ticketAttente.caisseId);
      const caisseRappel = caissesList.find(c => String(c.id) === String(ticketAttente.caisseId));
      if (caisseRappel) {
        setCaisseNomSelectionnee(caisseRappel.nom_caisse || 'CAISSE');
        setCodeCaisseActif(caisseRappel.code_caisse || 'C01');
      }
    }
    if (ticketAttente.depotId) {
      setDepotId(String(ticketAttente.depotId));
      const depotRappel = depotsList.find(d => getDepotIdVal(d) === String(ticketAttente.depotId));
      if (depotRappel) {
        setDepotNomSelectionne(getDepotNomVal(depotRappel));
      }
    }

    setTicketsEnAttente(ticketsEnAttente.filter(t => t.idAttente !== ticketAttente.idAttente));
    setAfficherModalAttente(false);
    setModalAlerteMessage(`Ticket ${ticketAttente.numeroTicket} rappelé dans le panier.`);
  };

  const selectionnerClient = (client) => {
    if (enTrainDeSauvegarder) return;
    const nomExact = (client.nom_client || client.nom || client.libelle || client.raison_sociale || 'CLIENTS DIVERS').toUpperCase();
    setClientId(client.id);
    setClientSelectionneObj(client);
    setClientNomSelectionne(nomExact);
    setAfficherModalClient(false);
    setTimeout(() => {
      setAfficherModalArticle(true);
    }, 100);
  };
const cleCacheProformas = `4ts_cache_proformas_${entrepriseId}_${moduleActuel}`;

  const chargerProformas = async () => {
    try {
      const cached = localSync.recupererDonneesLocales(cleCacheProformas, { ignorerExpiration: true });
      if (Array.isArray(cached) && cached.length > 0) {
        setProformas(cached);
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      const { data, error } = await executerRequeteSecurisee(
        supabase
          .from('factures_proforma')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .order('created_at', { ascending: false }),
        cached || []
      );
      if (!error && Array.isArray(data)) {
        const fusion = fusionnerParId(data, cached || []);
        setProformas(fusion);
        localSync.sauvegarderDonneesLocales(cleCacheProformas, fusion);
      }
    } catch (err) {
      console.warn('Chargement proformas différé :', err?.message);
    }
  };

  useEffect(() => {
    chargerProformas();
  }, [entrepriseId, moduleActuel]);
  const ajouterAuPanier = (article) => {
    if (enTrainDeSauvegarder) return;

    if (!caisseId) {
      setModalAlerteMessage('Veuillez obligatoirement sélectionner une caisse avant d’ajouter des articles au panier.');
      return;
    }

    if (
      caissesAutoriseesUtilisateur.length > 0 &&
      !caissesAutoriseesUtilisateur.some((c) => String(c.id) === String(caisseId))
    ) {
      setModalAlerteMessage('Accès refusé : la caisse sélectionnée ne vous est pas autorisée.');
      return;
    }

    if (!depotId) {
      setModalAlerteMessage('Veuillez sélectionner un dépôt avant d’ajouter des articles au panier.');
      return;
    }

    const depotActuelObj = depotsList.find(d => getDepotIdVal(d) === String(depotId));
    const estDepotVenteValide = depotActuelObj ? (depotActuelObj.est_depot_par_defaut === true || depotActuelObj.Est_Depot_Par_Defaut === true) : false;

    if (!estDepotVenteValide) {
      setModalAlerteMessage('Opération bloquée ! Le dépôt actuel ("' + (depotActuelObj ? getDepotNomVal(depotActuelObj) : 'MAGASIN') + '") est un dépôt de stockage simple (magasin). Veuillez sélectionner un dépôt de facturation et de vente.');
      return;
    }

    const articleId = article.id_article || article.id;
    const designation = (article.Designation || article.nom || '').toUpperCase();
    const prixAchatU = Number(article.Prix_Achat || article.prix_achat || article.prix_revient || 0);

    const {
      prix_unitaire: prixRemiseU,
      prix_initial: prixU,
      remise_appliquee: montantRemiseLigne,
    } = calculerTarifLigneArticle(article, caisseId);

    const estSuivi = articleEstSuiviEnStock(article);
    const stockDispo = estSuivi ? getStockReelArticle(article) : 999999;

    const existant = panier.find((item) => item.id === articleId);
    const quantiteActuelleDansPanier = existant ? existant.quantite : 0;

    if (modeDocumentVente === 'FACTURE' && estSuivi && quantiteActuelleDansPanier + 1 > stockDispo) {
      setModalAlerteMessage(`Stock insuffisant dans ce dépôt pour "${designation}" ! Stock réel : ${stockDispo}`);
      return;
    }

    if (existant) {
      setPanier(
        panier.map((item) =>
          item.id === articleId
            ? {
                ...item,
                prix_unitaire: prixRemiseU,
                prix_initial: prixU,
                remise_appliquee: montantRemiseLigne,
                quantite: item.quantite + 1,
              }
            : item
        )
      );
    } else {
      setPanier([...panier, {
        id: articleId,
        designation,
        prix_unitaire: prixRemiseU,
        prix_initial: prixU,
        remise_appliquee: montantRemiseLigne,
        prix_achat: prixAchatU,
        quantite: 1,
        stockMax: stockDispo,
        est_suivi_stock: estSuivi
      }]);
    }
    setAfficherModalArticle(false);
  };

  const modifierQuantite = (id, qte) => {
    if (enTrainDeSauvegarder) return;
    if (qte <= 0) {
      setPanier(panier.filter((item) => item.id !== id));
      return;
    }

    const articleAssocie = articlesStock.find(a => (a.id_article || a.id) === id);
    const estSuivi = articleAssocie ? articleEstSuiviEnStock(articleAssocie) : true;
    const stockDispo = estSuivi ? (articleAssocie ? getStockReelArticle(articleAssocie) : 999999) : 999999;

    if (modeDocumentVente === 'FACTURE' && estSuivi && qte > stockDispo) {
      setModalAlerteMessage(`Quantité demandée supérieure au stock réel de ce dépôt (${stockDispo}) !`);
      return;
    }

    setPanier(panier.map((item) => (item.id === id ? { ...item, quantite: qte } : item)));
  };

  const handleKeyDownQuantite = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      setAfficherModalArticle(true);
    }
  };

  const sousTotalBrutPanier = panier.reduce(
  (acc, item) =>
    acc + Number(item.quantite || 1) * Number(item.prix_initial ?? item.prix_unitaire ?? 0),
  0
);

const totalRemisesArticles = panier.reduce(
  (acc, item) =>
    acc +
    Math.max(
      0,
      Number(item.quantite || 1) * Number(item.prix_initial ?? item.prix_unitaire ?? 0) -
        Number(item.quantite || 1) * Number(item.prix_unitaire || 0)
    ),
  0
);

const sousTotalPanier = panier.reduce(
  (acc, item) => acc + Number(item.quantite || 1) * Number(item.prix_unitaire || 0),
  0
);

const montantRemiseGlobale =
  typeRemise === 'POURCENTAGE'
    ? (sousTotalPanier * Number(valeurRemise || 0)) / 100
    : Math.min(sousTotalPanier, Number(valeurRemise || 0));

const montantRemise = totalRemisesArticles + montantRemiseGlobale;

  const baseImposable = Math.max(0, sousTotalPanier - montantRemiseGlobale);

  const categorieClientAssociee = clientSelectionneObj
    ? categoriesList.find(c => String(c.id) === String(clientSelectionneObj.id_categorie) || String(c.nom_categorie).toLowerCase() === String(clientSelectionneObj.categorie_client || '').toLowerCase())
    : null;

  const tauxTvaClient = (appliquerTva === 'OUI' && categorieClientAssociee && categorieClientAssociee.applique_tva)
    ? Number(categorieClientAssociee.taux_tva_defaut || 19.25)
    : (appliquerTva === 'OUI' ? 19.25 : 0);

  const totalFinal = baseImposable;

  let montantHt = totalFinal;
  let montantTva = 0;
  if (appliquerTva === 'OUI' && tauxTvaClient > 0) {
    montantHt = totalFinal / (1 + tauxTvaClient / 100);
    montantTva = totalFinal - montantHt;
  }

  let montantRegleEffectif = totalFinal;
  let montantCreditRestant = 0;

  if (typeReglementVente === 'CREDIT') {
    montantRegleEffectif = 0;
    montantCreditRestant = totalFinal;
  } else if (typeReglementVente === 'AVANCE') {
    montantRegleEffectif = Math.min(totalFinal, Math.max(0, Number(montantAvance || 0)));
    montantCreditRestant = Math.max(0, totalFinal - montantRegleEffectif);
  }
const ouvrirModaleReglement = () => {
    if (enTrainDeSauvegarder) return;
    const estAvance = typeReglementVente === 'AVANCE';
    setZoneAvanceOuverteModal(estAvance);
    setMontantAvanceDraft(estAvance ? String(Math.min(totalFinal, Number(montantAvance || 0))) : '');
    setAfficherModalReglement(true);
  };

  const fermerModaleReglement = () => {
    setZoneAvanceOuverteModal(false);
    setAfficherModalReglement(false);
  };

  const avanceDraftNum = Math.max(0, Number(montantAvanceDraft || 0));
  const avanceDraftBornee = Math.min(totalFinal, avanceDraftNum);
  const reliquatDraftModal = Math.max(0, totalFinal - avanceDraftBornee);
  const avanceDepasseTotalModal = avanceDraftNum > totalFinal;

  const validerAvanceDansModal = () => {
    if (avanceDepasseTotalModal) {
      setModalAlerteMessage(
        `Le montant avancé (${avanceDraftNum.toLocaleString('fr-FR')} F) ne peut pas dépasser le montant initial de la facture (${totalFinal.toLocaleString('fr-FR')} F).`
      );
      return;
    }
    setTypeReglementVente('AVANCE');
    setMontantAvance(avanceDraftBornee);
    fermerModaleReglement();
  };
const enregistrerProforma = async () => {
    if (enTrainDeSauvegarder) return;
    if (!Array.isArray(panier) || panier.length === 0) {
      setModalAlerteMessage('Veuillez ajouter au moins un article au panier avant d’enregistrer une proforma.');
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      const numeroProforma = `PRO-${String(codeCaisseActif || 'C01').toUpperCase()}-${String(proformas.length + 1).padStart(2, '0')}`;
      const nomClientFinal = (nomClientLibre || clientNomSelectionne || 'CLIENTS DIVERS').toUpperCase();
      const totalHt = Number(
  typeof baseImposable !== 'undefined'
    ? baseImposable
    : typeof sousTotalPanier !== 'undefined'
      ? sousTotalPanier
      : (panier || []).reduce(
          (acc, item) => acc + Number(item.prix_unitaire || 0) * Number(item.quantite || 1),
          0
        )
);
const montantRemiseCalc = Number(
  typeof montantRemise !== 'undefined' ? montantRemise : 0
);
const totalApresRemise = Math.max(0, totalHt - montantRemiseCalc);
const totalTtc =
  appliquerTva === 'OUI' ? Math.round(totalApresRemise * 1.1925) : totalApresRemise;

      const payload = {
        id_entreprise: entrepriseId,
        id_caisse: caisseId || null,
        id_depot: depotId || null,
        id_client: clientId || null,
        nom_client: nomClientFinal,
        numero_proforma: numeroProforma,
        statut: 'EN_ATTENTE',
        mode_paiement: modePaiementTicket,
        type_reglement: typeReglementVente,
        montant_avance: Number(montantAvance || 0),
        type_remise: typeRemise,
        valeur_remise: Number(valeurRemise || 0),
        montant_remise: Number(montantRemise || 0),
        appliquer_tva: appliquerTva,
        sous_total_ht: totalHt,
        total_ttc: totalTtc,
        lignes: panier,
        module: moduleActuel,
        created_at: new Date().toISOString(),
      };

      const tempId = `tmp_pro_${Date.now()}`;
      const proformaLocale = { id: tempId, ...payload };

      const nextCache = [proformaLocale, ...(proformas || [])];
      setProformas(nextCache);
      localSync.sauvegarderDonneesLocales(cleCacheProformas, nextCache);

      if (typeof navigator !== 'undefined' && navigator.onLine) {
        const { data, error } = await executerRequeteSecurisee(
          supabase.from('factures_proforma').insert([payload]).select('*').single(),
          proformaLocale
        );
        if (!error && data) {
          const MAJ = [data, ...nextCache.filter((p) => p.id !== tempId)];
          setProformas(MAJ);
          localSync.sauvegarderDonneesLocales(cleCacheProformas, MAJ);
        }
      }
      
      setPanier([]);
      setNomClientLibre('');
      setValeurRemise(0);
      setMontantAvance(0);
      setModeDocumentVente('FACTURE');
      setModalAlerteMessage(`Proforma ${numeroProforma} enregistrée (sans impact stock ni compta).`);
    } catch (err) {
      console.error('Erreur enregistrerProforma :', err);
      setModalAlerteMessage(`Erreur lors de l’enregistrement de la proforma : ${err?.message || err}`);
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };
const imprimerProforma = (proforma) => {
  if (!proforma) return;
  setProformaSelectionnee(proforma);
  setDocumentImpressionMode('PROFORMAT');

  let dejaRestaure = false;
  const restaurerFacturation = () => {
    if (dejaRestaure) return;
    dejaRestaure = true;

    window.removeEventListener('afterprint', restaurerFacturation);
    if (mediaQueryList?.removeEventListener) {
      mediaQueryList.removeEventListener('change', handlePrintChange);
    }

    // Ferme l'aperçu/mode impression et revient à la fenêtre de facturation
    setDocumentImpressionMode(null);
    setAfficherApercuImpression?.(false);
    setModeImpression?.(false);
    setOngletActif?.('FACTURATION');
  };

  const mediaQueryList = window.matchMedia ? window.matchMedia('print') : null;
  const handlePrintChange = (e) => {
    if (!e.matches) restaurerFacturation();
  };

  window.addEventListener('afterprint', restaurerFacturation);
  if (mediaQueryList?.addEventListener) {
    mediaQueryList.addEventListener('change', handlePrintChange);
  }

  setTimeout(() => {
    requestAnimationFrame(() => {
      window.print();
    });
  }, 80);
};
  const convertirProformaEnFacture = async (proforma) => {
  if (!proforma || enTrainDeSauvegarder) return;

  const depotCible = String(proforma.id_depot || depotId || '').trim();
  const lignesProforma = Array.isArray(proforma.lignes) ? proforma.lignes : [];

  if (lignesProforma.length === 0) {
    setModalAlerteMessage('Conversion impossible : cette proforma ne contient aucun article.');
    return;
  }

  const ruptures = [];
  for (const item of lignesProforma) {
    const idLigne = String(item.id ?? item.id_article ?? '').trim();
    const qteDemandee = Number(item.quantite || 1);
    const artRef = articlesStock.find(
      (a) => String(a.id_article ?? a.id ?? '').trim() === idLigne
    );
    const estSuivi = artRef ? articleEstSuiviEnStock(artRef) : item.est_suivi_stock !== false;

    if (!estSuivi) continue;

    if (!artRef) {
      ruptures.push(`${item.designation || idLigne} (introuvable dans le stock)`);
      continue;
    }

    let stockDispo = 0;
    if (!depotCible) {
      stockDispo = Number(artRef.Quantite_Stock ?? artRef.stock_actuel ?? 0);
    } else {
      const fluxArticle = obtenirTousLesFluxArticle(
        String(artRef.id_article ?? artRef.id),
        mouvements,
        approvisionnements
      );
      fluxArticle.forEach((m) => {
        const matchSrc = correspondAuDepot(m.depot_source, depotCible);
        const matchDst = correspondAuDepot(m.depot_destination, depotCible);
        const qte = Number(m.quantite || 0);
        const typeMvt = String(m.type || '').toUpperCase();
        if (typeMvt === 'INVENTAIRE' && matchSrc) stockDispo = qte;
        else if (typeMvt === 'TRANSFERT') {
          if (matchDst) stockDispo += qte;
          if (matchSrc) stockDispo -= qte;
        } else if (
          typeMvt.includes('ENTREE') ||
          typeMvt.includes('ACHAT') ||
          typeMvt.includes('APPROVISIONNEMENT') ||
          typeMvt.includes('FACTURE')
        ) {
          if (matchSrc || matchDst) stockDispo += qte;
        } else if (typeMvt.includes('SORTIE') || typeMvt.includes('VENTE') || typeMvt.includes('AVARIES')) {
          if (matchSrc) stockDispo -= qte;
        } else if (matchSrc || matchDst) {
          stockDispo += qte;
        }
      });
      stockDispo = Math.max(0, stockDispo);
    }

    if (qteDemandee > stockDispo) {
      ruptures.push(
        `${(item.designation || artRef.Designation || 'ARTICLE').toUpperCase()} : demandé ${qteDemandee}, disponible ${stockDispo}`
      );
    }
  }

  if (ruptures.length > 0) {
    setModalAlerteMessage(
      `Facturation bloquée ! Stock insuffisant pour convertir ${proforma.numero_proforma || 'la proforma'} :\n- ${ruptures.join('\n- ')}`
    );
    return;
  }

  try {
    setDocumentImpressionMode('TICKET');
    setModeDocumentVente('FACTURE');
    if (proforma.id_client) setClientId(proforma.id_client);
    if (proforma.nom_client) setClientNomSelectionne(String(proforma.nom_client).toUpperCase());
    if (proforma.id_caisse) setCaisseId(proforma.id_caisse);
    if (proforma.id_depot) {
      setDepotId(String(proforma.id_depot));
      const depotObj = depotsList.find((d) => getDepotIdVal(d) === String(proforma.id_depot));
      if (depotObj) setDepotNomSelectionne(getDepotNomVal(depotObj));
    }
    if (proforma.mode_paiement) setModePaiementTicket(proforma.mode_paiement);
    if (proforma.type_reglement) setTypeReglementVente(proforma.type_reglement);
    if (proforma.type_remise) setTypeRemise(proforma.type_remise);
    if (proforma.valeur_remise != null) setValeurRemise(Number(proforma.valeur_remise));
    if (proforma.appliquer_tva) setAppliquerTva(proforma.appliquer_tva);
    setPanier(lignesProforma);

    if (
      typeof navigator !== 'undefined' &&
      navigator.onLine &&
      !String(proforma.id).startsWith('tmp_pro_')
    ) {
      await executerRequeteSecurisee(
        supabase
          .from('factures_proforma')
          .update({ statut: 'CONVERTIE', updated_at: new Date().toISOString() })
          .eq('id', proforma.id)
          .eq('id_entreprise', entrepriseId),
        proforma
      );
    }

    const maj = (proformas || []).map((p) =>
      p.id === proforma.id ? { ...p, statut: 'CONVERTIE' } : p
    );
    setProformas(maj);
    localSync.sauvegarderDonneesLocales(cleCacheProformas, maj);

    setOngletActif('vente');
    setModalAlerteMessage(
      `Proforma ${proforma.numero_proforma || ''} chargée en mode FACTURE (stock vérifié). Validez pour déclencher stock et compta.`
    );
  } catch (err) {
    console.error('Erreur convertirProformaEnFacture :', err);
    setModalAlerteMessage(`Conversion impossible : ${err?.message || err}`);
  }
};
  const validerEtEnregistrerVente = async () => {
    if (enTrainDeSauvegarder) return;
    if (!permissions.creation) {
      setModalAlerteMessage('Action non autorisée : Vous n’avez pas le droit de créer des ventes.');
      return;
    }

    if (!caisseId) {
      setModalAlerteMessage('Veuillez sélectionner une caisse obligatoire pour valider la vente.');
      return;
    }

    if (
      caissesAutoriseesUtilisateur.length > 0 &&
      !caissesAutoriseesUtilisateur.some((c) => String(c.id) === String(caisseId))
    ) {
      setModalAlerteMessage('Accès refusé : vous n’êtes pas autorisé à encaisser sur cette caisse.');
      return;
    }

    if (panier.length === 0) {
      setModalAlerteMessage('Le panier est vide.');
      return;
    }

    if (!depotId) {
      setModalAlerteMessage('Veuillez sélectionner un dépôt pour facturer.');
      return;
    }

    const depotActuelObj = depotsList.find(d => getDepotIdVal(d) === String(depotId));
    const estDepotVenteValide = depotActuelObj ? (depotActuelObj.est_depot_par_defaut === true || depotActuelObj.Est_Depot_Par_Defaut === true) : false;

    if (!estDepotVenteValide) {
      setModalAlerteMessage('Échec de la facturation ! Le dépôt sélectionné ("' + (depotActuelObj ? getDepotNomVal(depotActuelObj) : 'MAGASIN') + '") est un dépôt de stockage (magasin) et ne peut pas émettre de factures.');
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      const nbTicketsCaisse = ventes.filter(v => String(v.id_caisse) === String(caisseId)).length;
      const numeroTicketSecurise =
        numeroTicket && String(numeroTicket).trim() !== ''
          ? String(numeroTicket).trim().toUpperCase()
          : genererNumeroTicket(codeCaisseActif || 'C01', nbTicketsCaisse, ventes, caisseId);

      const nomClientFacture = (
        nomClientLibre.trim() ||
        clientSelectionneObj?.nom_client ||
        clientSelectionneObj?.nom ||
        clientSelectionneObj?.libelle ||
        clientSelectionneObj?.raison_sociale ||
        clientNomSelectionne ||
        'CLIENTS DIVERS'
      ).toUpperCase();

      const clientIdFinal = clientId ? parseInt(clientId) : null;
      const dateHeureCreation = dateJour ? `${dateJour}T${new Date().toTimeString().split(' ')[0]}` : new Date().toISOString();
      const idLocalTemp = `local_${numeroTicketSecurise}_${dateJour}_${caisseId}`;
      const panierCopie = [...panier];
      const creditRestantCopie = montantCreditRestant;

      const payloadVente = {
        id_entreprise: entrepriseId,
        module: moduleActuel,
        numero_ticket: numeroTicketSecurise,
        mode_paiement: modePaiementTicket,
        total_montant: totalFinal,
        montant_regle: montantRegleEffectif,
        montant_credit: montantCreditRestant,
        type_reglement: typeReglementVente,
        details_articles: panierCopie,
        id_caisse: caisseId || null,
        id_depot: depotId || null,
        nom_client: nomClientFacture,
        id_client: clientIdFinal,
        caissier: caissierNomActuel,
        created_at: dateHeureCreation
      };

      const ticketValideFinal = {
        ...payloadVente,
        id: idLocalTemp,
        appliquer_tva: appliquerTva,
        taux_tva: tauxTvaClient,
        montant_ht: montantHt,
        montant_tva: montantTva,
        montant_remise: montantRemise
      };

      // 1. Mise à jour locale et affichage INSTANTANÉ de la modale
      const mouvementsLocauxTemp = [];
      for (const item of panierCopie) {
        const artRef = articlesStock.find(a => (a.id_article || a.id) === item.id);
        const estSuivi = artRef ? articleEstSuiviEnStock(artRef) : true;
        if (estSuivi) {
          mouvementsLocauxTemp.push({
            id: `local_mvt_${Date.now()}_${item.id}`,
            id_entreprise: entrepriseId,
            module: moduleActuel,
            type_mouvement: 'SORTIE',
            id_depot_source: depotId,
            id_depot_destination: null,
            id_article: parseInt(item.id),
            quantite: item.quantite,
            motif_remarque: `VENTE TICKET ${numeroTicketSecurise} (${nomClientFacture}) - ${typeReglementVente}`,
            created_at: dateHeureCreation
          });
        }
      }

      const mouvementsMaj = mouvementsLocauxTemp.length > 0 ? [...mouvementsLocauxTemp, ...mouvements] : mouvements;
      const articlesMajStock = synchroniserArticlesEtStockPartage(
        articlesStock,
        mouvementsMaj,
        approvisionnements,
        famillesArticles
      );

      setMouvements(mouvementsMaj);
      setArticlesStock(articlesMajStock);

      const ventesAvecNouveauTicket = fusionnerParId(ventes, [ticketValideFinal]);
      setVentes(ventesAvecNouveauTicket);
      setVentesHistoriques(prev => fusionnerParId(prev, [ticketValideFinal]));
      sauvegarderCacheLocal({
        ventes: ventesAvecNouveauTicket,
        articlesStock: articlesMajStock,
        tarifsCaissesList,
        famillesArticles,
        clientsList,
        categoriesList,
        caissesList,
        depotsList,
        mouvements: mouvementsMaj,
        approvisionnements,
        utilisateursList,
        cloturesList,
        comptesList
      });

      const nbTixApresValidation = ventesAvecNouveauTicket.filter(
        (v) => String(v.id_caisse) === String(caisseId)
      ).length;
      setNumeroTicket(
        genererNumeroTicket(codeCaisseActif, nbTixApresValidation, ventesAvecNouveauTicket, caisseId)
      );

      setPanier([]);
      setNomClientLibre('');
      setValeurRemise(0);
      setAppliquerTva('NON');
      setTypeReglementVente('COMPTANT');
      setMontantAvance(0);
      setModePaiementTicket('ESPECES');

      const clientDefaut = clientsList.find(c => c.est_par_defaut || (c.nom_client || c.nom || '').toLowerCase().includes('divers'));
      if (clientDefaut) {
        setClientId(clientDefaut.id);
        setClientSelectionneObj(clientDefaut);
        setClientNomSelectionne((clientDefaut.nom_client || clientDefaut.libelle || 'CLIENTS DIVERS').toUpperCase());
      } else {
        setClientNomSelectionne('CLIENTS DIVERS');
      }

      setTriTicketCol('created_at');
      setTriTicketOrdre('desc');
      setPageTickets(1);
      setTicketDernierValide(ticketValideFinal);
      setAfficherModalSuccesTicket(true);
      setEnTrainDeSauvegarder(false);

      // 2. Synchronisation Supabase en arrière-plan
      (async () => {
        try {
          for (const mvt of mouvementsLocauxTemp) {
            const { id: _idTmp, ...payloadMouvement } = mvt;
            const { data: mvtIns, error: errMvt } = await executerRequeteSecurisee(
              supabase.from('mouvements_stock').insert([payloadMouvement]).select().single(),
              null
            );
            if (errMvt || !mvtIns) {
              localSync.ajouterFileAttente('INSERT', 'mouvements_stock', payloadMouvement);
            }
          }

          const { error: errVente, data: dataVenteInsert } = await executerRequeteSecurisee(
            supabase.from('ventes_historiques').insert([payloadVente]).select().single(),
            null
          );

          if (errVente || !dataVenteInsert) {
            localSync.ajouterFileAttente('INSERT', 'ventes_historiques', payloadVente);
          } else {
            const mergedTicket = {
              ...dataVenteInsert,
              appliquer_tva: ticketValideFinal.appliquer_tva,
              taux_tva: ticketValideFinal.taux_tva,
              montant_ht: ticketValideFinal.montant_ht,
              montant_tva: ticketValideFinal.montant_tva,
              montant_remise: ticketValideFinal.montant_remise
            };
            setVentes(prev => {
              const listeMaj = fusionnerParId(prev, [mergedTicket]);
              sauvegarderCacheLocal({
                ventes: listeMaj,
                articlesStock: articlesMajStock,
                tarifsCaissesList,
                famillesArticles,
                clientsList,
                categoriesList,
                caissesList,
                depotsList,
                mouvements: mouvementsMaj,
                approvisionnements,
                utilisateursList,
                cloturesList,
                comptesList
              });
              return listeMaj;
            });
          }

          if (creditRestantCopie > 0 && clientIdFinal) {
            const clientRef = clientsList.find(c => String(c.id) === String(clientIdFinal));
            if (clientRef) {
              const creditActuel = Number(clientRef.solde_credit || clientRef.credit || 0);
              const nouveauCredit = creditActuel + creditRestantCopie;
              const { error: errCli } = await executerRequeteSecurisee(
                supabase.from('clients').update({ solde_credit: nouveauCredit }).eq('id', clientIdFinal),
                null
              );
              if (errCli) {
                localSync.ajouterFileAttente('UPDATE', 'clients', { id: clientIdFinal, solde_credit: nouveauCredit });
              }
            }
          }

          actualiserCompteurSync();
          if (typeof navigator === 'undefined' || navigator.onLine) {
            localSync.synchroniserVersCloud(supabase).then(() => actualiserCompteurSync()).catch(() => {});
          }
        } catch (bgErr) {
          console.warn('Sync vente arrière-plan :', bgErr?.message || bgErr);
        } finally {
          actualiserCompteurSync();
        }
      })();
    } catch (err) {
      setModalAlerteMessage('Erreur enregistrement : ' + err.message);
      setEnTrainDeSauvegarder(false);
    }
  };

  const ouvrirModificationTicket = (ticket) => {
    if (!ticket || enTrainDeSauvegarder) return;
    if (estTicketDejaCloture(ticket)) {
      setModalAlerteMessage('Ce ticket appartient à une caisse déjà clôturée et ne peut plus être modifié.');
      return;
    }

    let itemsInitiaux = [];
    if (ticket.details_articles) {
      if (typeof ticket.details_articles === 'string') {
        try {
          itemsInitiaux = JSON.parse(ticket.details_articles);
        } catch (e) {
          itemsInitiaux = [];
        }
      } else if (Array.isArray(ticket.details_articles)) {
        itemsInitiaux = ticket.details_articles;
      }
    }

    const copiesArticles = itemsInitiaux.map((item, idx) => ({
      id: item.id ?? item.id_article ?? `ligne_${idx}`,
      designation: (item.designation || item.Designation || item.nom || 'ARTICLE').toUpperCase(),
      quantite: Math.max(1, Number(item.quantite || 1)),
      prix_unitaire: Math.max(0, Number(item.prix_unitaire ?? item.prix_vente ?? item.prix ?? 0)),
      prix_achat: Number(item.prix_achat || item.prix_revient || 0),
    }));

    setTicketEnEdition(ticket);
    setArticlesEditionTicket(copiesArticles);
    setRechercheArticleEditionInput('');
    setAfficherModalAjoutArticleEdition(false);
    setTicketSelectionne(null);
  };

  const modifierLigneEditionTicket = (index, champ, valeur) => {
    setArticlesEditionTicket((prev) =>
      prev.map((ligne, idx) => {
        if (idx !== index) return ligne;
        if (champ === 'quantite') {
          const qteNum = Math.max(1, Number(valeur) || 1);
          const artAssocie = articlesStock.find(
            (a) => String(a.id_article ?? a.id) === String(ligne.id)
          );
          if (artAssocie) {
            const estSuivi = articleEstSuiviEnStock(artAssocie);
            const stockDispo = estSuivi ? getStockReelArticle(artAssocie) : 999999;
            const qteInitialeLigne = Number(ligne.quantite || 0);
            const ajoutSupplementaire = Math.max(0, qteNum - qteInitialeLigne);
            if (estSuivi && ajoutSupplementaire > stockDispo) {
              setModalAlerteMessage(
                `Quantité demandée supérieure au stock disponible pour "${ligne.designation}" (${stockDispo}).`
              );
              return ligne;
            }
          }
          return { ...ligne, quantite: qteNum };
        }
        if (champ === 'prix_unitaire') {
          const prixNum = Math.max(0, Number(valeur) || 0);
          return { ...ligne, prix_unitaire: prixNum };
        }
        return ligne;
      })
    );
  };

  const supprimerLigneEditionTicket = (index) => {
    setArticlesEditionTicket((prev) => prev.filter((_, idx) => idx !== index));
  };

  const ajouterArticleDepuisModaleEdition = (artTrouve) => {
    if (!artTrouve || enTrainDeSauvegarder) return;

    const artId = artTrouve.id_article ?? artTrouve.id;
    const designation = (artTrouve.Designation || artTrouve.nom || 'ARTICLE').toUpperCase();
    const prixU = getPrixArticlePourCaisse(artTrouve, ticketEnEdition?.id_caisse || caisseId);
    const prixAchat = Number(artTrouve.Prix_Achat || artTrouve.prix_achat || artTrouve.prix_revient || 0);

    const estSuivi = articleEstSuiviEnStock(artTrouve);
    const stockDispo = estSuivi ? getStockReelArticle(artTrouve) : 999999;
    const existant = articlesEditionTicket.find((item) => String(item.id) === String(artId));
    const quantiteActuelle = existant ? Number(existant.quantite || 0) : 0;

    if (estSuivi && stockDispo <= 0) {
      setModalAlerteMessage(
        `Impossible de sélectionner "${designation}" : le stock disponible est de 0.`
      );
      return;
    }

    if (estSuivi && quantiteActuelle + 1 > stockDispo) {
      setModalAlerteMessage(
        `Stock insuffisant pour "${designation}" ! Stock disponible : ${stockDispo}.`
      );
      return;
    }

    setArticlesEditionTicket((prev) => {
      const idxExistant = prev.findIndex((item) => String(item.id) === String(artId));
      if (idxExistant >= 0) {
        return prev.map((item, idx) =>
          idx === idxExistant ? { ...item, quantite: Number(item.quantite || 1) + 1 } : item
        );
      }
      return [
        ...prev,
        {
          id: artId,
          designation,
          quantite: 1,
          prix_unitaire: prixU,
          prix_achat: prixAchat,
        },
      ];
    });
    setRechercheArticleEditionInput('');
    setAfficherModalAjoutArticleEdition(false);
  };

  const sauvegarderModificationTicket = async (e) => {
    e.preventDefault();
    if (!ticketEnEdition || enTrainDeSauvegarder) return;

    if (!articlesEditionTicket || articlesEditionTicket.length === 0) {
      setModalAlerteMessage('Le ticket doit contenir au moins un article.');
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      let anciennesLignes = [];
      if (ticketEnEdition.details_articles) {
        if (typeof ticketEnEdition.details_articles === 'string') {
          try {
            anciennesLignes = JSON.parse(ticketEnEdition.details_articles);
          } catch (errParse) {
            anciennesLignes = [];
          }
        } else if (Array.isArray(ticketEnEdition.details_articles)) {
          anciennesLignes = ticketEnEdition.details_articles;
        }
      }

      const mapAvant = new Map();
      anciennesLignes.forEach((item) => {
        const idArt = String(item.id ?? item.id_article ?? '').trim();
        if (!idArt) return;
        const qte = Number(item.quantite || 0);
        mapAvant.set(idArt, (mapAvant.get(idArt) || 0) + qte);
      });

      const mapApres = new Map();
      articlesEditionTicket.forEach((item) => {
        const idArt = String(item.id ?? item.id_article ?? '').trim();
        if (!idArt) return;
        const qte = Number(item.quantite || 0);
        mapApres.set(idArt, (mapApres.get(idArt) || 0) + qte);
      });

      const tousIdsArticles = new Set([...mapAvant.keys(), ...mapApres.keys()]);
      const depotCibleTicket = ticketEnEdition.id_depot || depotId || null;
      const numBrutTicket = String(ticketEnEdition.numero_ticket || '').trim();
      const numTicketRef = formaterNumeroTicket(ticketEnEdition.numero_ticket);
      const motifStandard = `VENTE TICKET ${numBrutTicket} (${ticketEnEdition.nom_client || 'CLIENTS DIVERS'}) - ${ticketEnEdition.type_reglement || 'COMPTANT'}`;
      const nouveauxMouvementsStock = [];
      const idsMouvementsSupprimes = new Set();

      const estEnLigne = typeof navigator === 'undefined' ? true : navigator.onLine;

      for (const idArtStr of tousIdsArticles) {
        const qteAvant = mapAvant.get(idArtStr) || 0;
        const qteApres = mapApres.get(idArtStr) || 0;
        const delta = qteApres - qteAvant;

        if (delta === 0) continue;

        const artRef = articlesStock.find(
          (a) => String(a.id_article ?? a.id) === idArtStr
        );
        const estSuivi = artRef ? articleEstSuiviEnStock(artRef) : true;
        if (!estSuivi) continue;

        const idArticleNum = parseInt(idArtStr, 10);
        const idArticleVal = Number.isNaN(idArticleNum) ? idArtStr : idArticleNum;

        const { data: sortiesExistantes } = await executerRequeteSecurisee(
          supabase
            .from('mouvements_stock')
            .select('*')
            .eq('id_entreprise', entrepriseId)
            .eq('module', moduleActuel)
            .eq('id_article', idArticleVal)
            .eq('type_mouvement', 'SORTIE')
            .ilike('motif_remarque', `%VENTE TICKET ${numBrutTicket}%`),
          []
        );

        if (sortiesExistantes && sortiesExistantes.length > 0) {
          const premiereSortie = sortiesExistantes[0];

          if (qteApres <= 0) {
            const { error: errDelSortie } = await executerRequeteSecurisee(
              supabase.from('mouvements_stock').delete().eq('id', premiereSortie.id),
              null
            );
            if (errDelSortie) {
              localSync.ajouterFileAttente('DELETE', 'mouvements_stock', { id: premiereSortie.id });
            }
            idsMouvementsSupprimes.add(String(premiereSortie.id));
          } else {
            const { error: errUpdSortie } = await executerRequeteSecurisee(
              supabase.from('mouvements_stock').update({ quantite: qteApres }).eq('id', premiereSortie.id),
              null
            );
            if (errUpdSortie) {
              localSync.ajouterFileAttente('UPDATE', 'mouvements_stock', { id: premiereSortie.id, quantite: qteApres });
            }
          }

          for (let i = 1; i < sortiesExistantes.length; i++) {
            const { error: errDelExtra } = await executerRequeteSecurisee(
              supabase.from('mouvements_stock').delete().eq('id', sortiesExistantes[i].id),
              null
            );
            if (errDelExtra) {
              localSync.ajouterFileAttente('DELETE', 'mouvements_stock', { id: sortiesExistantes[i].id });
            }
            idsMouvementsSupprimes.add(String(sortiesExistantes[i].id));
          }
        } else if (qteApres > 0) {
          const payloadSortie = {
            id_entreprise: entrepriseId,
            module: moduleActuel,
            type_mouvement: 'SORTIE',
            id_depot_source: depotCibleTicket,
            id_depot_destination: null,
            id_article: idArticleVal,
            quantite: qteApres,
            motif_remarque: motifStandard,
            created_at: ticketEnEdition.created_at || new Date().toISOString(),
          };

          const { data: mvtIns, error: errMvt } = await executerRequeteSecurisee(
            supabase.from('mouvements_stock').insert([payloadSortie]).select().single(),
            null
          );

          if (errMvt || !mvtIns) {
            localSync.ajouterFileAttente('INSERT', 'mouvements_stock', payloadSortie);
            nouveauxMouvementsStock.push({
              ...payloadSortie,
              id: `local_mvt_${Date.now()}_${idArtStr}`,
              created_at: ticketEnEdition.created_at || new Date().toISOString(),
            });
          } else {
            nouveauxMouvementsStock.push(mvtIns);
          }
        }
      }

      const nouveauTotal = articlesEditionTicket.reduce(
        (acc, item) => acc + Number(item.quantite || 0) * Number(item.prix_unitaire || 0),
        0
      );

      const ancienTotal = Number(ticketEnEdition.total_montant || 0);
      const ancienRegle = Number(ticketEnEdition.montant_regle ?? ancienTotal);
      const ancienCredit = Number(
        ticketEnEdition.montant_credit ?? Math.max(0, ancienTotal - ancienRegle)
      );
      const typeReglementActuel = String(ticketEnEdition.type_reglement || 'COMPTANT').toUpperCase();

      let nouveauMontantRegle = ancienRegle;
      let nouveauMontantCredit = 0;

      if (typeReglementActuel === 'CREDIT') {
        nouveauMontantRegle = 0;
        nouveauMontantCredit = nouveauTotal;
      } else if (typeReglementActuel === 'AVANCE') {
        nouveauMontantRegle = Math.min(nouveauTotal, Math.max(0, ancienRegle));
        nouveauMontantCredit = Math.max(0, nouveauTotal - nouveauMontantRegle);
      } else {
        nouveauMontantRegle = nouveauTotal;
        nouveauMontantCredit = 0;
      }

      const deltaCreditClient = nouveauMontantCredit - ancienCredit;

      const payloadUpdate = {
        details_articles: articlesEditionTicket,
        total_montant: nouveauTotal,
        montant_regle: nouveauMontantRegle,
        montant_credit: nouveauMontantCredit,
        type_reglement: typeReglementActuel,
      };

      const ticketMisAJour = {
        ...ticketEnEdition,
        ...payloadUpdate,
      };

      // Mise à jour locale du solde_credit client si applicable
      let clientsMaj = clientsList;
      let nouveauCreditClient = null;
      if (deltaCreditClient !== 0 && ticketEnEdition.id_client) {
        const cliRef = clientsList.find((c) => String(c.id) === String(ticketEnEdition.id_client));
        if (cliRef) {
          const creditActuel = Number(cliRef.solde_credit || cliRef.credit || 0);
          nouveauCreditClient = Math.max(0, creditActuel + deltaCreditClient);
          clientsMaj = clientsList.map((c) =>
            String(c.id) === String(ticketEnEdition.id_client)
              ? { ...c, solde_credit: nouveauCreditClient }
              : c
          );
          setClientsList(clientsMaj);
        }
      }

      const mouvementsFiltres = mouvements
        .filter((m) => {
          if (idsMouvementsSupprimes.has(String(m.id))) return false;
          const idArtM = String(m.id_article ?? '').trim();
          const estSortieTicket =
            String(m.type_mouvement || '').toUpperCase() === 'SORTIE' &&
            String(m.motif_remarque || '').toUpperCase().includes(`VENTE TICKET ${numBrutTicket.toUpperCase()}`);
          if (!estSortieTicket) return true;
          const qteApresArt = mapApres.get(idArtM) || 0;
          return qteApresArt > 0;
        })
        .map((m) => {
          const idArtM = String(m.id_article ?? '').trim();
          const estSortieTicket =
            String(m.type_mouvement || '').toUpperCase() === 'SORTIE' &&
            String(m.motif_remarque || '').toUpperCase().includes(`VENTE TICKET ${numBrutTicket.toUpperCase()}`);
          if (estSortieTicket && mapApres.has(idArtM)) {
            return { ...m, quantite: mapApres.get(idArtM) };
          }
          return m;
        });

      const mouvementsMaj =
        nouveauxMouvementsStock.length > 0
          ? [...nouveauxMouvementsStock, ...mouvementsFiltres]
          : mouvementsFiltres;

      const articlesMajStock = synchroniserArticlesEtStockPartage(
        articlesStock,
        mouvementsMaj,
        approvisionnements,
        famillesArticles
      );

      setMouvements(mouvementsMaj);
      setArticlesStock(articlesMajStock);

      const ventesMaj = ventes.map((v) => (v.id === ticketEnEdition.id ? ticketMisAJour : v));
      setVentes(ventesMaj);
      setVentesHistoriques((prev) =>
        prev.map((v) => (v.id === ticketEnEdition.id ? ticketMisAJour : v))
      );

      sauvegarderCacheLocal({
        ventes: ventesMaj,
        articlesStock: articlesMajStock,
        tarifsCaissesList,
        famillesArticles,
        clientsList: clientsMaj,
        categoriesList,
        caissesList,
        depotsList,
        mouvements: mouvementsMaj,
        approvisionnements,
        utilisateursList,
        cloturesList,
        reglesPromotions,
        comptesList,
      });

      const estTicketLocal = String(ticketEnEdition.id).startsWith('local_');
      if (!estTicketLocal && estEnLigne) {
        const { error } = await executerRequeteSecurisee(
          supabase.from('ventes_historiques').update(payloadUpdate).eq('id', ticketEnEdition.id),
          null
        );
        if (error) {
          localSync.ajouterFileAttente('UPDATE', 'ventes_historiques', {
            id: ticketEnEdition.id,
            ...payloadUpdate,
          });
        }
      } else if (!estTicketLocal) {
        localSync.ajouterFileAttente('UPDATE', 'ventes_historiques', {
          id: ticketEnEdition.id,
          ...payloadUpdate,
        });
      } else {
        // Ticket encore local : on évite un UPDATE orphelin avant l'INSERT initial en mettant à jour la file existante si possible
        if (typeof localSync.remplacerOuMettreAJourFileAttente === 'function') {
          localSync.remplacerOuMettreAJourFileAttente('ventes_historiques', ticketEnEdition.numero_ticket, payloadUpdate);
        } else if (!estEnLigne) {
          localSync.ajouterFileAttente('UPDATE', 'ventes_historiques', {
            id: ticketEnEdition.id,
            ...payloadUpdate,
          });
        }
      }

      if (nouveauCreditClient !== null && ticketEnEdition.id_client) {
        if (estEnLigne) {
          const { error: errCli } = await executerRequeteSecurisee(
            supabase
              .from('clients')
              .update({ solde_credit: nouveauCreditClient })
              .eq('id', ticketEnEdition.id_client),
            null
          );
          if (errCli) {
            localSync.ajouterFileAttente('UPDATE', 'clients', {
              id: ticketEnEdition.id_client,
              solde_credit: nouveauCreditClient,
            });
          }
        } else {
          localSync.ajouterFileAttente('UPDATE', 'clients', {
            id: ticketEnEdition.id_client,
            solde_credit: nouveauCreditClient,
          });
        }
      }

      actualiserCompteurSync();
      setTicketEnEdition(null);
      setArticlesEditionTicket([]);
      setAfficherModalAjoutArticleEdition(false);
      setModalAlerteMessage(
        `Ticket #${numTicketRef} mis à jour (${nouveauTotal.toLocaleString('fr-FR')} CFA) et stock ajusté.`
      );
    } catch (err) {
      setModalAlerteMessage('Erreur lors de la modification du ticket : ' + err.message);
    } finally {
      actualiserCompteurSync();
      setEnTrainDeSauvegarder(false);
    }
  };

  const declencherReglementFacture = (ticket) => {
    if (!ticket) return;

    const totalMontant = Number(ticket.total_montant || 0);
    const montantRegleActuel = Number(ticket.montant_regle ?? totalMontant);
    const resteDu = totalMontant - montantRegleActuel;

    if (resteDu <= 0) {
      setModalAlerteMessage("Cette facture est déjà entièrement réglée.");
      return;
    }

    setTicketSelectionne(null);

    setModalConfirmationData({
      titre: "Régler et encaisser",
      message: `Confirmer le règlement de ${resteDu.toLocaleString('fr-FR')} CFA pour #${formaterNumeroTicket(ticket.numero_ticket)} ?`,
      onConfirm: async () => {
        setModalConfirmationData(null);
        setEnTrainDeSauvegarder(true);
        try {
          const payloadUpdate = {
            montant_regle: totalMontant,
            montant_credit: 0,
            type_reglement: 'COMPTANT'
          };

          const ticketMisAJour = {
            ...ticket,
            ...payloadUpdate
          };

          setVentes(prev => {
            const listeMaj = prev.map(v => v.id === ticket.id ? ticketMisAJour : v);
            sauvegarderCacheLocal({ ventes: listeMaj, articlesStock, tarifsCaissesList, famillesArticles, clientsList, categoriesList, caissesList, depotsList, mouvements, approvisionnements, utilisateursList, cloturesList, comptesList });
            return listeMaj;
          });
          setVentesHistoriques(prev => prev.map(v => v.id === ticket.id ? ticketMisAJour : v));

          setOngletActif('tickets');

          const { error } = await executerRequeteSecurisee(
            supabase.from('ventes_historiques').update(payloadUpdate).eq('id', ticket.id),
            null
          );

          if (error) {
            localSync.ajouterFileAttente('UPDATE', 'ventes_historiques', { id: ticket.id, ...payloadUpdate });
          }

          if (ticket.id_client) {
            const cliRef = clientsList.find(c => String(c.id) === String(ticket.id_client));
            if (cliRef) {
              const creditActuel = Number(cliRef.solde_credit || cliRef.credit || 0);
              const nouveauCredit = Math.max(0, creditActuel - resteDu);
              const { error: errCli } = await executerRequeteSecurisee(
                supabase.from('clients').update({ solde_credit: nouveauCredit }).eq('id', ticket.id_client),
                null
              );
              if (errCli) {
                localSync.ajouterFileAttente('UPDATE', 'clients', { id: ticket.id_client, solde_credit: nouveauCredit });
              }
            }
          }

          actualiserCompteurSync();
          setModalAlerteMessage(`Facture #${formaterNumeroTicket(ticket.numero_ticket)} réglée avec succès !`);
          if (typeof navigator === 'undefined' || navigator.onLine) {
            await chargerDonneesEtPermissions({ afficherIndicateur: false });
          }
        } catch (err) {
          setModalAlerteMessage("Erreur lors du règlement : " + err.message);
        } finally {
          actualiserCompteurSync();
          setEnTrainDeSauvegarder(false);
        }
      }
    });
  };

  const declencherSuppressionTicket = (ticket) => {
    if (enTrainDeSauvegarder) return;
    setTicketEnCoursDeSuppression(ticket);
    setAdminEmailAuth('');
    setAdminPasswordAuth('');
    setAfficherModalAuthSuppression(true);
  };

  const verifierEtExecuterSuppressionAdmin = async (e) => {
    e.preventDefault();
    if (!ticketEnCoursDeSuppression) return;

    const emailSaisi = (adminEmailAuth || '').trim().toLowerCase();
    const mdpSaisi = (adminPasswordAuth || '').trim();

    if (!emailSaisi || !mdpSaisi) {
      setModalAlerteMessage('Veuillez renseigner l’email et le mot de passe de l’administrateur/superviseur.');
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      const adminTrouve = utilisateursList.find(u =>
        (u.email || '').toLowerCase() === emailSaisi &&
        (u.mot_de_passe || '') === mdpSaisi &&
        (u.statut === 'ACTIF' || !u.statut)
      );

      if (!adminTrouve) {
        setModalAlerteMessage('Identifiants superviseur / administrateur incorrects ou utilisateur inactif.');
        setEnTrainDeSauvegarder(false);
        return;
      }

      let aDroitSuppression = false;
      const nomRoleAdmin = (adminTrouve.nom_role || '').toUpperCase();
      if (nomRoleAdmin.includes('ADMIN') || nomRoleAdmin.includes('SUPERVISEUR') || nomRoleAdmin.includes('SUPER_ADMIN')) {
        aDroitSuppression = true;
      } else if (adminTrouve.permissions) {
        const pAdmin = adminTrouve.permissions['ventes_historiques'] || adminTrouve.permissions['caisse'] || adminTrouve.permissions['ventes'];
        if (pAdmin && pAdmin.suppression) {
          aDroitSuppression = true;
        }
      }

      if (!aDroitSuppression) {
        setModalAlerteMessage('Ce compte superviseur n’a pas l’autorisation de suppression dans ses droits.');
        setEnTrainDeSauvegarder(false);
        return;
      }

      const ticketCible = ticketEnCoursDeSuppression;
      const estIdLocal = String(ticketCible.id || '').startsWith('local_');

      if (!estIdLocal) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          localSync.ajouterFileAttente('DELETE', 'ventes_historiques', { id: ticketCible.id });
        } else {
          const { data: deletedRows, error } = await executerRequeteSecurisee(
            supabase.from('ventes_historiques').delete().eq('id', ticketCible.id).select('id'),
            null
          );

          if (error) {
            setModalAlerteMessage(`Suppression impossible en base : ${error.message}`);
            setEnTrainDeSauvegarder(false);
            return;
          }

          if (!deletedRows || deletedRows.length === 0) {
            setModalAlerteMessage('Aucune ligne supprimée dans Supabase (vérifiez les droits ou politiques RLS).');
            setEnTrainDeSauvegarder(false);
            return;
          }
        }
      }

      const numeroTicketConcerne = String(ticketCible.numero_ticket || '').trim();
      const numeroTicketUpper = numeroTicketConcerne.toUpperCase();
      const motifExactPrefixe = `VENTE TICKET ${numeroTicketUpper} (`;
      const correspondAuMotifTicket = (motifBrut) => {
        const m = String(motifBrut || '').toUpperCase();
        if (!numeroTicketUpper) return false;
        if (m.includes(motifExactPrefixe)) return true;
        const regexMotif = new RegExp(`\\bTICKET\\s+${numeroTicketUpper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|\\(|$)`);
        return regexMotif.test(m);
      };

      let mouvementsMaj = mouvements;

      if (numeroTicketConcerne) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          localSync.ajouterFileAttente('DELETE', 'mouvements_stock', { motif_remarque: motifExactPrefixe });
        } else {
          const { data: mouvementsLies, error: errRechercheMvt } = await executerRequeteSecurisee(
            supabase
              .from('mouvements_stock')
              .select('*')
              .eq('id_entreprise', entrepriseId)
              .eq('module', moduleActuel)
              .ilike('motif_remarque', `%VENTE TICKET ${numeroTicketConcerne}%`),
            []
          );

          if (!errRechercheMvt && mouvementsLies && mouvementsLies.length > 0) {
            const mouvementsFiltresExact = mouvementsLies.filter((m) => correspondAuMotifTicket(m.motif_remarque));
            for (const mvt of mouvementsFiltresExact) {
              const { error: errSuppMvt } = await executerRequeteSecurisee(
                supabase.from('mouvements_stock').delete().eq('id', mvt.id),
                null
              );
              if (errSuppMvt) {
                localSync.ajouterFileAttente('DELETE', 'mouvements_stock', { id: mvt.id });
              }
            }
          }
        }

        mouvementsMaj = mouvements.filter((m) => !correspondAuMotifTicket(m.motif_remarque));
        setMouvements(mouvementsMaj);
      }

      const totalTicket = Number(ticketCible.total_montant || 0);
      const regleTicket = Number(ticketCible.montant_regle ?? totalTicket);
      const creditTicket = Number(ticketCible.montant_credit ?? Math.max(0, totalTicket - regleTicket));

      if (creditTicket > 0 && ticketCible.id_client) {
        const cliRef = clientsList.find((c) => String(c.id) === String(ticketCible.id_client));
        if (cliRef) {
          const creditActuel = Number(cliRef.solde_credit || cliRef.credit || 0);
          const nouveauCredit = Math.max(0, creditActuel - creditTicket);
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            localSync.ajouterFileAttente('UPDATE', 'clients', { id: ticketCible.id_client, solde_credit: nouveauCredit });
          } else {
            const { error: errCli } = await executerRequeteSecurisee(
              supabase.from('clients').update({ solde_credit: nouveauCredit }).eq('id', ticketCible.id_client),
              null
            );
            if (errCli) {
              localSync.ajouterFileAttente('UPDATE', 'clients', { id: ticketCible.id_client, solde_credit: nouveauCredit });
            }
          }
        }
      }

      const articlesMajStock = synchroniserArticlesEtStockPartage(
        articlesStock,
        mouvementsMaj,
        approvisionnements,
        famillesArticles
      );
      setArticlesStock(articlesMajStock);

      setVentes(prev => {
        const listeMaj = prev.filter(v => String(v.id) !== String(ticketCible.id));
        sauvegarderCacheLocal({
          ventes: listeMaj,
          articlesStock: articlesMajStock,
          tarifsCaissesList,
          famillesArticles,
          clientsList,
          categoriesList,
          caissesList,
          depotsList,
          mouvements: mouvementsMaj,
          approvisionnements,
          utilisateursList,
          cloturesList,
          comptesList
        });
        return listeMaj;
      });
      setVentesHistoriques(prev => prev.filter(v => String(v.id) !== String(ticketCible.id)));

      actualiserCompteurSync();
      setModalAlerteMessage(`Ticket #${formaterNumeroTicket(ticketCible.numero_ticket)} supprimé avec succès et stock restitué !`);
      setAfficherModalAuthSuppression(false);
      setTicketSelectionne(null);
      setTicketEnCoursDeSuppression(null);
      if (typeof navigator === 'undefined' || navigator.onLine) {
        await chargerDonneesEtPermissions({ afficherIndicateur: false });
      }
    } catch (err) {
      setModalAlerteMessage('Erreur lors de la suppression : ' + err.message);
    } finally {
      actualiserCompteurSync();
      setEnTrainDeSauvegarder(false);
    }
  };

  const gererTriTicket = (colonne) => {
    if (triTicketCol === colonne) {
      setTriTicketOrdre(triTicketOrdre === 'asc' ? 'desc' : 'asc');
    } else {
      setTriTicketCol(colonne);
      setTriTicketOrdre('asc');
    }
  };

  const rendreFlecheTriTicket = (colonne) => {
    if (triTicketCol !== colonne) return <span className="text-slate-400 ml-0.5">↕</span>;
    return <span className="text-orange-600 ml-0.5 font-bold">{triTicketOrdre === 'asc' ? '↑' : '↓'}</span>;
  };

  const optionsCaissiersTickets = (() => {
    const mapNoms = new Map();
    utilisateursList.forEach((u) => {
      const nom = (u.nom_complet || u.email || '').trim().toUpperCase();
      if (nom) mapNoms.set(nom, nom);
    });
    ventes.forEach((v) => {
      const nom = (v.caissier || caissierNomActuel || '').trim().toUpperCase();
      if (nom) mapNoms.set(nom, nom);
    });
    return Array.from(mapNoms.values()).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
  })();

  const ventesFiltrees = ventes.filter((v) => {
    const numTicketBrut = (v.numero_ticket || '').toLowerCase();
    const numTicketFormate = formaterNumeroTicket(v.numero_ticket).toLowerCase();
    const nomClientVente = (v.nom_client || '').toLowerCase();
    const nomCaissierVente = (v.caissier || caissierNomActuel || '').toLowerCase();
    const query = recherche.toLowerCase();
    const matchQuery =
      numTicketBrut.includes(query) ||
      numTicketFormate.includes(query) ||
      nomClientVente.includes(query) ||
      nomCaissierVente.includes(query);
    const matchPaiement = filtreModePaiement === 'TOUS' || (v.mode_paiement || '').toUpperCase() === filtreModePaiement.toUpperCase();
    const matchCaissier =
      filtreTicketCaissier === 'TOUS' ||
      (v.caissier || caissierNomActuel || '').trim().toUpperCase() === String(filtreTicketCaissier).toUpperCase();
    const matchCaisse =
      filtreTicketCaisse === 'TOUTES' ||
      String(v.id_caisse || '') === String(filtreTicketCaisse);

    let matchDate = true;
    if (v.created_at) {
      const dateVente = v.created_at.split('T')[0];
      if (filtreDateDebut && filtreDateFin) {
        matchDate = dateVente >= filtreDateDebut && dateVente <= filtreDateFin;
      } else if (filtreDateDebut) {
        matchDate = dateVente >= filtreDateDebut;
      } else if (filtreDateFin) {
        matchDate = dateVente <= filtreDateFin;
      }
    }

    return matchQuery && matchPaiement && matchCaissier && matchCaisse && matchDate;
  }).sort((a, b) => {
    const signe = triTicketOrdre === 'asc' ? 1 : -1;

    if (triTicketCol === 'created_at') {
      const diffTs = getTimestampTicket(a) - getTimestampTicket(b);
      if (diffTs !== 0) return diffTs * signe;

      const diffSeq = extraireSeqTicket(a.numero_ticket) - extraireSeqTicket(b.numero_ticket);
      if (diffSeq !== 0) return diffSeq * signe;

      return String(a.id || '').localeCompare(String(b.id || '')) * signe;
    }

    let valA = '';
    let valB = '';

    if (triTicketCol === 'numero_ticket') {
      const diffSeq = extraireSeqTicket(a.numero_ticket) - extraireSeqTicket(b.numero_ticket);
      if (diffSeq !== 0) return diffSeq * signe;
      valA = a.numero_ticket || '';
      valB = b.numero_ticket || '';
    } else if (triTicketCol === 'nom_client') {
      valA = a.nom_client || '';
      valB = b.nom_client || '';
    } else if (triTicketCol === 'total_montant') {
      valA = Number(a.montant_regle || a.total_montant || 0);
      valB = Number(b.montant_regle || b.total_montant || 0);
    } else if (triTicketCol === 'caissier') {
      valA = (a.caissier || caissierNomActuel || '').toUpperCase();
      valB = (b.caissier || caissierNomActuel || '').toUpperCase();
    }

    if (valA < valB) return -1 * signe;
    if (valA > valB) return 1 * signe;
    return 0;
  });

  const totalPagesTickets = Math.max(1, Math.ceil(ventesFiltrees.length / taillePageTickets));
  const pageTicketsSecurisee = Math.min(pageTickets, totalPagesTickets);
  const indexDebutTickets = (pageTicketsSecurisee - 1) * taillePageTickets;
  const indexFinTickets = indexDebutTickets + taillePageTickets;
  const ventesAffichees = ventesFiltrees.slice(indexDebutTickets, indexFinTickets);

  const gererTriJournal = (colonne) => {
    if (triJournalCol === colonne) {
      setTriJournalOrdre(triJournalOrdre === 'asc' ? 'desc' : 'asc');
    } else {
      setTriJournalCol(colonne);
      setTriJournalOrdre('asc');
    }
  };

  const rendreFlecheTriJournal = (colonne) => {
    if (triJournalCol !== colonne) return <span className="text-slate-400 ml-0.5">↕</span>;
    return <span className="text-orange-600 ml-0.5 font-bold">{triJournalOrdre === 'asc' ? '↑' : '↓'}</span>;
  };

  const ventesJournalFiltrees = ventes.filter((v) => {
    const numTicket = (v.numero_ticket || '').toUpperCase();
    const motif = (v.motif_remarque || v.libelle || '').toUpperCase();

    if (numTicket.startsWith('PC-') || motif.includes('VERSEMENT') || motif.includes('CLOTURE')) {
      return false;
    }

    let matchDate = true;
    if (v.created_at) {
      const dateVente = v.created_at.split('T')[0];
      if (journalDateDebut && journalDateFin) {
        matchDate = dateVente >= journalDateDebut && dateVente <= journalDateFin;
      } else if (journalDateDebut) {
        matchDate = dateVente >= journalDateDebut;
      } else if (journalDateFin) {
        matchDate = dateVente <= journalDateFin;
      }
    }

    let matchCaisse = journalCaisseId === 'TOUTES' || !journalCaisseId || String(v.id_caisse) === String(journalCaisseId);
    let matchCaissier = journalCaissierId === 'TOUS' || !journalCaissierId || String(v.caissier || v.caissier_email || '') === String(journalCaissierId);

    return matchDate && matchCaisse && matchCaissier;
  });

  let lignesJournalDetails = [];
  let totalVentesJournalGlobal = 0;
  let totalMargeJournalGlobal = 0;

  ventesJournalFiltrees.forEach((v) => {
    const totalMontantVente = Number(v.total_montant || 0);
    const montantRegleVente = Number(v.montant_regle ?? totalMontantVente);

    if (montantRegleVente <= 0 && v.type_reglement === 'CREDIT') {
      return;
    }

    let articlesVente = [];
    if (v.details_articles) {
      if (typeof v.details_articles === 'string') { try { articlesVente = JSON.parse(v.details_articles); } catch (e) {} }
      else if (Array.isArray(v.details_articles)) { articlesVente = v.details_articles; }
    }

    articlesVente.forEach((item) => {
      const qte = Number(item.quantite || 1);
      const artObj = articlesStock.find(a => String(a.id_article || a.id) === String(item.id || item.id_article));

      const prixVenteFallback = artObj ? getPrixArticlePourCaisse(artObj, v.id_caisse) : 0;
      const prixVenteU = Number(item.prix_unitaire ?? item.prix_vente ?? item.prix ?? prixVenteFallback);
      const prixAchatU = Number(item.prix_achat || item.prix_revient || artObj?.Prix_Achat || artObj?.prix_achat || 0);

      const montantTotalLigne = qte * prixVenteU;
      const montantTotalAchat = qte * prixAchatU;
      const margeLigne = montantTotalLigne - montantTotalAchat;

      totalVentesJournalGlobal += montantTotalLigne;
      totalMargeJournalGlobal += margeLigne;

      lignesJournalDetails.push({
        idTicket: v.id,
        numeroTicket: formaterNumeroTicket(v.numero_ticket),
        date: v.created_at ? new Date(v.created_at).toLocaleDateString('fr-FR') : '-',
        designation: (item.designation || artObj?.Designation || artObj?.nom || 'ARTICLE').toUpperCase(),
        quantite: qte,
        prixAchat: prixAchatU,
        prixVente: prixVenteU,
        montantTotal: montantTotalLigne,
        marge: margeLigne,
        caissier: v.caissier || caissierNomActuel,
        rawDate: v.created_at || ''
      });
    });
  });

  lignesJournalDetails.sort((a, b) => {
    let valA = '';
    let valB = '';

    if (triJournalCol === 'date') {
      valA = a.rawDate;
      valB = b.rawDate;
    } else if (triJournalCol === 'numeroTicket') {
      valA = a.numeroTicket;
      valB = b.numeroTicket;
    } else if (triJournalCol === 'designation') {
      valA = a.designation;
      valB = b.designation;
    }

    if (valA < valB) return triJournalOrdre === 'asc' ? -1 : 1;
    if (valA > valB) return triJournalOrdre === 'asc' ? 1 : -1;
    return 0;
  });

  const lignesJournalAffichees = lignesJournalDetails.slice(0, limiteJournal);

const normaliserCleCaisse = (val) =>
    String(val ?? '')
      .trim()
      .toUpperCase();

  const normaliserNomCaissier = (val) =>
    String(val ?? '')
      .trim()
      .toUpperCase();

  const resoudreNomCaissierCible = () => {
    const nomSelectionne = normaliserNomCaissier(clotureCaissierNomSelectionne);
    if (nomSelectionne && !nomSelectionne.startsWith('--')) {
      return nomSelectionne;
    }
    const idOuNom = normaliserNomCaissier(clotureCaissierId);
    if (!idOuNom) return '';
    const userMatch = (utilisateursList || []).find(
      (u) =>
        String(u.id ?? '').trim().toUpperCase() === idOuNom ||
        normaliserNomCaissier(u.nom_complet || u.email) === idOuNom
    );
    return userMatch
      ? normaliserNomCaissier(userMatch.nom_complet || userMatch.email)
      : idOuNom;
  };

  const caisseClotureSelectionneeObj = (caissesList || []).find(
    (c) => String(c.id ?? '').trim() === String(clotureCaisseId ?? '').trim()
  );
  const codeCaisseClotureNorm = normaliserCleCaisse(caisseClotureSelectionneeObj?.code_caisse);
  const nomCaissierClotureCible = resoudreNomCaissierCible();

  const ticketAppartientCaisseCloture = (idCaisseTicket) => {
    if (!clotureCaisseId) return true;
    const idCible = String(clotureCaisseId).trim();
    const idTicket = String(idCaisseTicket ?? '').trim();
    if (idTicket && idTicket === idCible) return true;
    if (codeCaisseClotureNorm && normaliserCleCaisse(idCaisseTicket) === codeCaisseClotureNorm) {
      return true;
    }
    return false;
  };

  const ventesClotureFiltrees = ventesNonCloturees.filter((v) => {
    let matchDate = true;
    if (v.created_at) {
      const dateVente = String(v.created_at).split('T')[0];
      if (clotureDateDebut && clotureDateFin) {
        matchDate = dateVente >= clotureDateDebut && dateVente <= clotureDateFin;
      } else if (clotureDateDebut) {
        matchDate = dateVente >= clotureDateDebut;
      } else if (clotureDateFin) {
        matchDate = dateVente <= clotureDateFin;
      }
    }

    const matchCaisse = ticketAppartientCaisseCloture(v.id_caisse);
    const caissierVente = normaliserNomCaissier(v.caissier || v.caissier_email || '');
    const matchCaissier = !nomCaissierClotureCible || caissierVente === nomCaissierClotureCible;

    return matchDate && matchCaisse && matchCaissier;
  });

  const totalFactureCloture =
    clotureCaisseId && nomCaissierClotureCible
      ? ventesClotureFiltrees.reduce((acc, v) => acc + Number(v.total_montant || 0), 0)
      : 0;
  const totalEncaisseCloture =
    clotureCaisseId && nomCaissierClotureCible
      ? ventesClotureFiltrees.reduce(
          (acc, v) => acc + Number(v.montant_regle ?? v.total_montant ?? 0),
          0
        )
      : 0;
  const montantAttenduCloture = totalEncaisseCloture;
  const montantReelClotureNum =
    montantReelVerseCloture !== '' ? Number(montantReelVerseCloture) : montantAttenduCloture;
  const ecartCaisseCloture =
    montantReelVerseCloture !== '' ? montantReelClotureNum - montantAttenduCloture : 0;

  const cloturesHistoriqueFiltrees = cloturesList.filter((cl) => {
    let matchDate = true;
    if (cl.date_debut && cl.date_fin) {
      if (clotureDateDebut && clotureDateFin) {
        matchDate = cl.date_debut <= clotureDateFin && cl.date_fin >= clotureDateDebut;
      } else if (clotureDateDebut) {
        matchDate = cl.date_fin >= clotureDateDebut;
      } else if (clotureDateFin) {
        matchDate = cl.date_debut <= clotureDateFin;
      }
    }

    const matchCaisse =
      !clotureCaisseId ||
      ticketAppartientCaisseCloture(cl.id_caisse_destination) ||
      ticketAppartientCaisseCloture(cl.id_caisse);

    const caissierCloture = normaliserNomCaissier(cl.caissier || '');
    const matchCaissier =
      !nomCaissierClotureCible || caissierCloture === nomCaissierClotureCible;

    return matchDate && matchCaisse && matchCaissier;
  });

  const ouvrirModalCloture = () => {
    if (!clotureCaisseId || !clotureCaissierId) {
      setModalAlerteMessage('Veuillez obligatoirement sélectionner la caisse et le caissier avant de valider la clôture.');
      return;
    }
    if (montantAttenduCloture <= 0) {
      setModalAlerteMessage('Aucun montant encaissé à verser pour cette période/caisse.');
      return;
    }

    const caissesPrincipales = caissesList.filter(c => {
      const nat = (c.nature || c.type_caisse || c.nature_caisse || '').toUpperCase();
      const nom = (c.nom_caisse || '').toUpperCase();
      return nat.includes('PRINCIPALE') || nat.includes('PRINCIPAL') || nat.includes('CP') || nom.includes('PRINCIPALE') || nom.includes('CP');
    });
    const caissePrincipaleDefaut = caissesPrincipales[0] || caissesList.filter(c => {
      const nat = (c.nature || c.type_caisse || c.nature_caisse || '').toUpperCase();
      return !nat.includes('FACTURATION');
    })[0] || caissesList[0];

    if (caissePrincipaleDefaut) {
      setCaisseDestinationVersementId(caissePrincipaleDefaut.id);
      setCaisseDestinationNomSelectionnee(caissePrincipaleDefaut.nom_caisse || 'Caisse Principale');
    }

    setAfficherModalVersementCloture(true);
  };

  const trouverCompteVenteBoutique = () => {
    if (!comptesList || comptesList.length === 0) return null;
    return (
      comptesList.find(c => (c.intitule_compte || '').toUpperCase().includes('VENTE BOUTIQUE')) ||
      comptesList.find(c => (c.intitule_compte || '').toUpperCase().includes('VENTE')) ||
      comptesList.find(c => String(c.code_compte || '').startsWith('7')) ||
      comptesList.find(c => (c.type_compte || '').toUpperCase().includes('PRODUIT')) ||
      null
    );
  };

const validerClotureCaisseEtVerser = async (e) => {
  e.preventDefault();
  if (enTrainDeSauvegarder) return;

  const nomCaissierEffectif =
    nomCaissierClotureCible || normaliserNomCaissier(clotureCaissierId);

  if (!clotureCaisseId || !nomCaissierEffectif) {
    setModalAlerteMessage(
      'Veuillez sélectionner une caisse et un caissier avant de valider la clôture.'
    );
    return;
  }

  if (!caisseDestinationVersementId) {
    setModalAlerteMessage(
      'Veuillez sélectionner la caisse de destination pour le versement.'
    );
    return;
  }

  if (!Array.isArray(ventesClotureFiltrees) || ventesClotureFiltrees.length === 0) {
    setModalAlerteMessage(
      'Aucun ticket non clôturé à verser pour cette sélection.'
    );
    return;
  }

  const montantAVerser =
    montantReelVerseCloture !== ''
      ? Number(montantReelVerseCloture)
      : Number(montantAttenduCloture || 0);

  if (Number.isNaN(montantAVerser) || montantAVerser < 0) {
    setModalAlerteMessage('Montant versé invalide.');
    return;
  }

  setEnTrainDeSauvegarder(true);
  try {
    const caisseDestObj = caissesList.find(
      (c) => String(c.id) === String(caisseDestinationVersementId)
    );
    const nomCaisseDest = caisseDestObj
      ? caisseDestObj.nom_caisse || caisseDestObj.code_caisse || 'Caisse Principale'
      : 'Caisse Principale';

    const idsTicketsInclus = ventesClotureFiltrees
      .map((v) => v.id)
      .filter((id) => id !== undefined && id !== null);

    const premierTicket = ventesClotureFiltrees[0];
    const numeroPieceTicket = premierTicket
      ? formaterNumeroTicket(premierTicket.numero_ticket)
      : `CL-${(clotureDateFin || dateDuJourStr).replace(/-/g, '')}`;

    const codeClotureRef = numeroPieceTicket;
    const dateIsoCloture = `${clotureDateFin || dateDuJourStr}T12:00:00.000Z`;
    const ecartCaisse = montantAVerser - Number(montantAttenduCloture || 0);

    const payloadCloture = {
      id_entreprise: entrepriseId,
      module: moduleActuel,
      code_cloture: codeClotureRef,
      date_debut: clotureDateDebut,
      date_fin: clotureDateFin,
      montant_total_facture: totalFactureCloture,
      montant_total_encaisse: totalEncaisseCloture,
      montant_attendu: montantAttenduCloture,
      montant_reel_verse: montantAVerser,
      ecart_caisse: ecartCaisse,
      id_caisse: clotureCaisseId,
      id_caisse_destination: caisseDestinationVersementId,
      ids_tickets: idsTicketsInclus,
      details_tickets: ventesClotureFiltrees,
      caissier: nomCaissierEffectif,
      created_at: dateIsoCloture,
    };

    const { data: dataClotureIns, error: errClotureTable } =
      await executerRequeteSecurisee(
        supabase
          .from('clotures_caisses')
          .insert([payloadCloture])
          .select()
          .single(),
        null
      );

    if (errClotureTable || !dataClotureIns) {
      localSync.ajouterFileAttente('INSERT', 'clotures_caisses', payloadCloture);
    }

    const compteVente = trouverCompteVenteBoutique();
    const tiersAssocie =
      clientsList.find(
        (c) =>
          normaliserNomCaissier(c.nom_client || c.nom) === nomCaissierEffectif
      ) ||
      utilisateursList.find(
        (u) =>
          normaliserNomCaissier(u.nom_complet || u.email) === nomCaissierEffectif
      );

    const payloadMouvementCaisse = {
      id_entreprise: entrepriseId,
      module: moduleActuel,
      id_caisse: caisseDestinationVersementId,
      type_mouvement: 'ENTREE',
      montant: montantAVerser,
      libelle: `VERSEMENT ${nomCaissierEffectif}`,
      id_compte: compteVente ? compteVente.id : null,
      piece_physique: codeClotureRef,
      id_utilisateur_tiers: tiersAssocie ? tiersAssocie.id : null,
      created_at: dateIsoCloture,
    };

    const { error: errMvtCaisse } = await executerRequeteSecurisee(
      supabase.from('mouvements_caisse').insert([payloadMouvementCaisse]),
      null
    );

    if (errMvtCaisse) {
      localSync.ajouterFileAttente(
        'INSERT',
        'mouvements_caisse',
        payloadMouvementCaisse
      );
    }

    const payloadEtatCaisse = {
      id_entreprise: entrepriseId,
      module: moduleActuel,
      id_caisse: clotureCaisseId,
      date_debut: clotureDateDebut,
      date_fin: clotureDateFin,
      caissier: nomCaissierEffectif,
      montant_attendu: montantAttenduCloture,
      montant_verse: montantAVerser,
      ecart: ecartCaisse,
      statut_versement: 'VERSE',
      responsable: nomCaissierEffectif,
      code_piece: codeClotureRef,
      created_at: dateIsoCloture,
    };

    const { error: errEtatCaisse } = await executerRequeteSecurisee(
      supabase.from('etats_caisse').insert([payloadEtatCaisse]),
      null
    );

    if (errEtatCaisse) {
      localSync.ajouterFileAttente('INSERT', 'etats_caisse', payloadEtatCaisse);
    }

    const clotureEnregistree = dataClotureIns || {
      ...payloadCloture,
      id: `local_${codeClotureRef}_${Date.now()}`,
    };

    const listeCloturesMaj = [
      clotureEnregistree,
      ...cloturesList.filter(
        (c) => String(c.id) !== String(clotureEnregistree.id)
      ),
    ];

    setCloturesList(listeCloturesMaj);

    sauvegarderCacheLocal({
      ventes,
      articlesStock,
      tarifsCaissesList,
      famillesArticles,
      clientsList,
      categoriesList,
      caissesList,
      depotsList,
      mouvements,
      approvisionnements,
      utilisateursList,
      cloturesList: listeCloturesMaj,
      reglesPromotions,
      comptesList,
    });

    actualiserCompteurSync();

    const infoCompte = compteVente
      ? ` sur le compte [${compteVente.code_compte || ''} ${compteVente.intitule_compte}]`
      : '';

    setModalAlerteMessage(
      `Clôture [${codeClotureRef}] validée ! Montant de ${montantAVerser.toLocaleString(
        'fr-FR'
      )} CFA versé dans "${nomCaisseDest}" et reflété dans le journal de caisse${infoCompte}.`
    );

    setAfficherModalVersementCloture(false);
    setMontantReelVerseCloture('');
    setClotureDateDebut(dateDuJourStr);
    setClotureDateFin(dateDuJourStr);
    setClotureCaisseId('');
    setClotureCaisseNomSelectionnee('-- Choisir une caisse facturation --');
    setClotureCaissierId('');
    setClotureCaissierNomSelectionne('-- Choisir un caissier --');

    if (typeof navigator === 'undefined' || navigator.onLine) {
      await chargerDonneesEtPermissions({ afficherIndicateur: false });
    }
  } catch (err) {
    setModalAlerteMessage('Erreur lors de la clôture : ' + err.message);
  } finally {
    actualiserCompteurSync();
    setEnTrainDeSauvegarder(false);
  }
};
  const sourceCaissesPourFiltres =
    caissesAutoriseesUtilisateur.length > 0 ? caissesAutoriseesUtilisateur : caissesList;

  const caissesFacturationList = sourceCaissesPourFiltres.filter(c => {
    const nat = (c.nature || c.type_caisse || c.nature_caisse || '').toUpperCase();
    return nat.includes('FACTURATION');
  });

  const baseCaissesCloture = caissesFacturationList.length > 0 ? caissesFacturationList : sourceCaissesPourFiltres;

  const caissesClotureDisponibles = baseCaissesCloture.filter(c => {
    const q = rechercheClotureCaisseInput.trim().toUpperCase();
    if (!q) return true;
    return (
      (c.nom_caisse || '').toUpperCase().includes(q) ||
      (c.code_caisse || '').toUpperCase().includes(q) ||
      (c.nature || '').toUpperCase().includes(q)
    );
  });

  const caissesPrincipalesVersementList = caissesList.filter(c => {
    const nat = (c.nature || c.type_caisse || c.nature_caisse || '').toUpperCase();
    const nom = (c.nom_caisse || '').toUpperCase();
    return nat.includes('PRINCIPALE') || nat.includes('PRINCIPAL') || nat.includes('CP') || nom.includes('PRINCIPALE') || nom.includes('CP') || (!nat.includes('FACTURATION') && !nom.includes('FACTURATION'));
  });

  const caissiersClotureDisponibles = (() => {
    const q = rechercheClotureCaissierInput.trim().toUpperCase();
    const mapCaissiers = new Map();

    (utilisateursList || []).forEach((u) => {
      const nomU = String(u.nom_complet || u.email || '').trim().toUpperCase();
      if (!nomU) return;
      mapCaissiers.set(nomU, {
        id: u.id ?? nomU,
        nom: nomU,
        role: (u.nom_role || u.role || 'CAISSIER').toUpperCase(),
        source: 'UTILISATEURS',
      });
    });

    (ventes || []).forEach((v) => {
      const nomV = String(v.caissier || v.caissier_email || '').trim().toUpperCase();
      if (!nomV || mapCaissiers.has(nomV)) return;
      mapCaissiers.set(nomV, {
        id: `vente_${nomV}`,
        nom: nomV,
        role: 'CAISSIER (TICKETS)',
        source: 'VENTES',
      });
    });

    const nomSession = String(caissierNomActuel || '').trim().toUpperCase();
    if (nomSession && nomSession !== 'UTILISATEUR' && !mapCaissiers.has(nomSession)) {
      mapCaissiers.set(nomSession, {
        id: `session_${nomSession}`,
        nom: nomSession,
        role: roleNom || 'SESSION ACTIVE',
        source: 'SESSION',
      });
    }

    return Array.from(mapCaissiers.values())
      .filter((item) => {
        if (!q) return true;
        return item.nom.includes(q) || item.role.includes(q);
      })
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }));
  })();

  const clientsFiltres = clientsList.filter(c => (c.nom_client || c.nom || c.libelle || '').toLowerCase().includes(rechercheClientInput.toLowerCase()));
  const caissesFiltrees = caissesAutoriseesUtilisateur.filter(c => (c.nom_caisse || '').toLowerCase().includes(rechercheCaisseInput.toLowerCase()));
  const caissiersFiltres = utilisateursList.filter(u => (u.nom_complet || u.email || '').toLowerCase().includes(rechercheCaissierInput.toLowerCase()));

  const depotsFiltres = depotsAutorisesUtilisateur
    .filter((d) => getDepotNomVal(d).toLowerCase().includes(rechercheDepotInput.toLowerCase()))
    .sort((a, b) => {
      const idA = getDepotIdVal(a);
      const idB = getDepotIdVal(b);
      const estDefA =
        (depotDefautUserId && idA === String(depotDefautUserId)) ||
        a.est_depot_par_defaut === true ||
        a.Est_Depot_Par_Defaut === true;
      const estDefB =
        (depotDefautUserId && idB === String(depotDefautUserId)) ||
        b.est_depot_par_defaut === true ||
        b.Est_Depot_Par_Defaut === true;

      if (estDefA && !estDefB) return -1;
      if (!estDefA && estDefB) return 1;
      return getDepotNomVal(a).localeCompare(getDepotNomVal(b), 'fr', { sensitivity: 'base' });
    });

  const termeRechercheArticle = (rechercheArticleRapide || rechercheArticleInput || '').toLowerCase();

  const articlesFiltres = articlesStock
    .filter(a => (a.Designation || a.nom || '').toLowerCase().includes(termeRechercheArticle))
    .sort((a, b) => {
      const estSuiviA = articleEstSuiviEnStock(a);
      const stockA = estSuiviA ? getStockReelArticle(a) : 999999;
      const disponibleA = !estSuiviA || stockA > 0;

      const estSuiviB = articleEstSuiviEnStock(b);
      const stockB = estSuiviB ? getStockReelArticle(b) : 999999;
      const disponibleB = !estSuiviB || stockB > 0;

      if (disponibleA && !disponibleB) return -1;
      if (!disponibleA && disponibleB) return 1;

      const desA = (a.Designation || a.nom || '').toUpperCase();
      const desB = (b.Designation || b.nom || '').toUpperCase();
      return desA.localeCompare(desB, 'fr', { sensitivity: 'base' });
    });

  const articlesFiltresEdition = articlesStock
    .filter((a) => (a.Designation || a.nom || '').toUpperCase().includes(rechercheArticleEditionInput.trim().toUpperCase()))
    .sort((a, b) => {
      const estSuiviA = articleEstSuiviEnStock(a);
      const stockA = estSuiviA ? getStockReelArticle(a) : 999999;
      const disponibleA = !estSuiviA || stockA > 0;

      const estSuiviB = articleEstSuiviEnStock(b);
      const stockB = estSuiviB ? getStockReelArticle(b) : 999999;
      const disponibleB = !estSuiviB || stockB > 0;

      if (disponibleA && !disponibleB) return -1;
      if (!disponibleA && disponibleB) return 1;

      const desA = (a.Designation || a.nom || '').toUpperCase();
      const desB = (b.Designation || b.nom || '').toUpperCase();
      return desA.localeCompare(desB, 'fr', { sensitivity: 'base' });
    });

  const articlesFiltresModalAffiches = articlesFiltres.slice(0, limiteArticlesModal);

  const ticketImpressionActif = ticketSelectionne || ticketDernierValide || null;

  const declencherImpressionSecurisee = (ticketCible, { retourVente = false } = {}) => {
  const ticketAImprimer = ticketCible || ticketImpressionActif || null;
  if (!ticketAImprimer) {
    setModalAlerteMessage("Aucun ticket récent ou sélectionné à imprimer.");
    return;
  }

  setTicketSelectionne(ticketAImprimer);
  fermerModalesApresPrintRef.current = retourVente;

  let nettoye = false;
  const nettoyerApresImpression = () => {
    if (nettoye) return;
    nettoye = true;

    window.removeEventListener('afterprint', nettoyerApresImpression);
    if (mql?.removeEventListener) {
      mql.removeEventListener('change', onMqlChange);
    }

    setTicketSelectionne(null);
    if (fermerModalesApresPrintRef.current) {
      setAfficherModalSuccesTicket(false);
      setOngletActif('vente');
      fermerModalesApresPrintRef.current = false;
    }
  };

  const mql = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('print') : null;
  const onMqlChange = (e) => {
    if (!e.matches) nettoyerApresImpression();
  };

  window.addEventListener('afterprint', nettoyerApresImpression);
  if (mql?.addEventListener) {
    mql.addEventListener('change', onMqlChange);
  }

  requestAnimationFrame(() => {
    setTimeout(() => {
      window.print();
      setTimeout(nettoyerApresImpression, 800);
    }, 60);
  });
};

  const totalEditionCalcule = articlesEditionTicket.reduce(
    (acc, item) => acc + Number(item.quantite || 0) * Number(item.prix_unitaire || 0),
    0
  );

  return (
    <div className="h-full max-h-[82vh] flex flex-col space-y-1 text-[10px] font-sans overflow-hidden text-slate-900">

      {modalConfirmationData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>⚠️ {modalConfirmationData.titre || "Confirmation"}</span>
              <button onClick={() => setModalConfirmationData(null)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-[11px] text-slate-700 font-bold leading-relaxed">
                {modalConfirmationData.message}
              </p>
              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalConfirmationData(null)}
                  className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2 rounded-xl text-[10px] transition"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={modalConfirmationData.onConfirm}
                  className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-black py-2 rounded-xl text-[10px] transition shadow-xs"
                >
                  Confirmer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {modalAlerteMessage && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>🔔 INFORMATION</span>
              <button onClick={() => setModalAlerteMessage(null)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-3 text-center">
              <p className="text-[11px] text-slate-800 font-bold leading-relaxed">
                {modalAlerteMessage}
              </p>
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalAlerteMessage(null)}
                  className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-2 rounded-xl text-[10px] transition shadow-xs"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
  @media print {
    html, body {
      width: 100% !important;
      min-width: 100% !important;
      height: auto !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
      background: #ffffff !important;
    }

    body * {
      visibility: hidden !important;
    }

    .ticket-impression-container,
    .ticket-impression-container * {
      visibility: visible !important;
      box-sizing: border-box !important;
    }

    .ticket-impression-container {
      display: block !important;
      position: static !important;
      float: none !important;
      inset: auto !important;
      margin: 0 !important;
      background: #ffffff !important;
      color: #000000 !important;
      overflow: visible !important;
      transform: none !important;
    }

    ${formatImpression === 'TICKET_80' ? `
      @page {
        size: auto;
        margin: 0mm;
      }
      .ticket-impression-container {
        width: 100% !important;
        max-width: 100% !important;
        padding: 1.5mm 2mm 4mm 2mm !important;
        font-family: 'Courier New', Courier, monospace !important;
        font-size: 8.5px !important;
        line-height: 1.25 !important;
      }
      .ticket-impression-container table {
        width: 100% !important;
        max-width: 100% !important;
        table-layout: fixed !important;
        border-collapse: collapse !important;
      }
      .ticket-impression-container th,
      .ticket-impression-container td {
        padding: 2px 1px !important;
        overflow-wrap: anywhere !important;
        word-break: break-word !important;
      }
    ` : `
      @page {
        size: A4 portrait;
        margin: 8mm;
      }
      .ticket-impression-container {
        width: 100% !important;
        max-width: 100% !important;
        padding: 0 !important;
        font-family: Arial, Helvetica, sans-serif !important;
        font-size: 11px !important;
        line-height: 1.35 !important;
      }
      .ticket-impression-container > div,
      .ticket-impression-container .table-a4,
      .ticket-impression-container table {
        width: 100% !important;
        max-width: 100% !important;
      }
      .ticket-impression-container table {
        table-layout: auto !important;
        border-collapse: collapse !important;
      }
      .ticket-impression-container th,
      .ticket-impression-container td {
        padding: 5px 6px !important;
        white-space: nowrap !important;
      }
      .ticket-impression-container td:nth-child(2),
      .ticket-impression-container th:nth-child(2) {
        width: 42% !important;
        white-space: normal !important;
        overflow-wrap: anywhere !important;
      }
      .ticket-impression-container .bloc-total-a4 {
        width: 100% !important;
        display: flex !important;
        justify-content: flex-end !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
    `}
  }
` }} />

      <div className="ticket-impression-container hidden">
        {documentImpressionMode === 'PROFORMAT' && proformaSelectionnee ? (
          <div style={{ width: '100%', boxSizing: 'border-box' }}>
            <div style={{ textAlign: 'center', borderBottom: '2px solid #000', paddingBottom: '6px', marginBottom: '8px' }}>
              <h1 style={{ fontSize: formatImpression === 'A4' ? '18px' : '13px', fontWeight: 'bold', margin: 0 }}>
                PROFORMAT
              </h1>
              <p style={{ fontSize: '9px', margin: '2px 0 0 0' }}>
                N° {proformaSelectionnee.numero_proforma} — Sans impact stock ni comptabilité
              </p>
            </div>
            <div style={{ fontSize: '10px', marginBottom: '6px' }}>
              <div><strong>Client :</strong> {(proformaSelectionnee.nom_client || 'CLIENTS DIVERS').toUpperCase()}</div>
              <div>
                <strong>Date :</strong>{' '}
                {proformaSelectionnee.created_at
                  ? new Date(proformaSelectionnee.created_at).toLocaleDateString('fr-FR')
                  : new Date().toLocaleDateString('fr-FR')}
              </div>
            </div>
            <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: '10px', marginBottom: '8px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #000' }}>
                  <th style={{ width: '46%', textAlign: 'left', padding: '3px 0' }}>Article</th>
                  <th style={{ width: '12%', textAlign: 'center', padding: '3px 0' }}>Qté</th>
                  <th style={{ width: '18%', textAlign: 'right', padding: '3px 0' }}>Remise</th>
                  <th style={{ width: '24%', textAlign: 'right', padding: '3px 0' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {(Array.isArray(proformaSelectionnee.lignes) ? proformaSelectionnee.lignes : []).map((item, idx) => {
                  const qte = Number(item.quantite || 1);
                  const pv = Number(item.prix_unitaire || 0);
                  const prixInit = Number(item.prix_initial ?? pv);
                  const remiseLigne = Math.max(0, qte * prixInit - qte * pv);
                  return (
                    <tr key={idx} style={{ borderBottom: '1px dashed #ccc' }}>
                      <td style={{ padding: '3px 0', overflowWrap: 'anywhere' }}>{item.designation}</td>
                      <td style={{ textAlign: 'center', padding: '3px 0' }}>{qte}</td>
                      <td style={{ textAlign: 'right', padding: '3px 0' }}>
                        {remiseLigne > 0 ? `-${remiseLigne.toLocaleString('fr-FR')} F` : '0 F'}
                      </td>
                      <td style={{ textAlign: 'right', padding: '3px 0' }}>
                        {Number(qte * pv).toLocaleString('fr-FR')} F
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="bloc-total-a4" style={{ width: '100%', display: 'flex', justifyContent: 'flex-end' }}>
              <div style={{ fontWeight: 'bold', fontSize: '12px', borderTop: '1px solid #000', paddingTop: '4px' }}>
                TOTAL TTC : {Number(proformaSelectionnee.total_ttc || 0).toLocaleString('fr-FR')} F
              </div>
            </div>
          </div>
        ) : ticketImpressionActif ? (
          (() => {
            const lignes = Array.isArray(ticketImpressionActif.details_articles)
              ? ticketImpressionActif.details_articles
              : [];
            const lignesCalculees = lignes.map((item) => {
  const qte = Number(item.quantite || 1);
  const prixEnregistre = Number(item.prix_unitaire || item.prix_vente || item.prix || 0);
  const remiseLigne = Math.max(
    0,
    Number(item.remise_ligne ?? item.montant_remise_ligne ?? item.remise ?? 0)
  );
  const remiseTicket = Math.max(0, Number(ticketImpressionActif.montant_remise || 0));
  const prixNormal = Number(
    item.prix_initial ??
      item.prix_catalogue ??
      (remiseLigne > 0
        ? prixEnregistre + remiseLigne
        : lignes.length === 1 && remiseTicket > 0 && Number(ticketImpressionActif.total_montant || 0) === prixEnregistre
          ? prixEnregistre + remiseTicket
          : prixEnregistre)
  );
  const remiseEffective =
    remiseLigne > 0
      ? remiseLigne
      : lignes.length === 1 && remiseTicket > 0 && prixNormal > prixEnregistre
        ? remiseTicket
        : 0;

  const brutLigne = qte * prixNormal;
  const totalLigne = Math.max(0, brutLigne - remiseEffective);

  return {
    ...item,
    qte,
    prixNormal,
    remiseEffective,
    brutLigne,
    totalLigne,
  };
});

const sousTotalArticles = lignesCalculees.reduce((acc, l) => acc + l.brutLigne, 0);
const remiseLignes = lignesCalculees.reduce((acc, l) => acc + l.remiseEffective, 0);
const remiseGlobale = Math.max(
  0,
  Number(ticketImpressionActif.montant_remise || 0) - remiseLignes
);
const remiseAccordee = remiseLignes + remiseGlobale;
const totalNetAPayer = Math.max(0, sousTotalArticles - remiseAccordee);

const entrepriseSource = entrepriseActive || ticketImpressionActif?.entreprise || {};
const adminSource =
  (typeof utilisateurConnecte !== 'undefined' ? utilisateurConnecte : null) ||
  (typeof adminCompte !== 'undefined' ? adminCompte : null) ||
  ticketImpressionActif?.admin ||
  ticketImpressionActif?.createur ||
  {};

const nomEntreprise = (() => {
  const candidats = [
    entrepriseSource?.nom_commercial,
    entrepriseSource?.raison_sociale,
    entrepriseSource?.nom_entreprise,
    entrepriseSource?.nom,
    ticketImpressionActif?.nom_entreprise,
  ];
  for (const val of candidats) {
    const s = String(val || '').trim();
    if (s && !/^4TS-[A-Z0-9-]+$/i.test(s) && s.toUpperCase() !== '4TS SUITE MANAGER') {
      return s;
    }
  }
  if (typeof window === 'undefined') return '';
  const idEnt = String(
    entrepriseId ||
      localStorage.getItem('entrepriseId') ||
      localStorage.getItem('entreprise_id') ||
      ''
  ).trim();
  const sourcesCache = [
    idEnt ? `4ts_cache_souscription_${idEnt}` : null,
    idEnt ? `4ts_dashboard_cache_${idEnt}` : null,
  ].filter(Boolean);
  for (const cle of sourcesCache) {
    try {
      const parsed = JSON.parse(localStorage.getItem(cle) || '{}');
      const s = String(parsed?.entreprise?.nom_entreprise || parsed?.nom_entreprise || '').trim();
      if (s && !/^4TS-[A-Z0-9-]+$/i.test(s) && s.toUpperCase() !== '4TS SUITE MANAGER') {
        return s;
      }
    } catch (_) {}
  }
  try {
    const vault = JSON.parse(localStorage.getItem('4ts_auth_offline_vault_v1') || '[]');
    if (Array.isArray(vault)) {
      const match = vault.find((x) => String(x?.entrepriseId || '').trim() === idEnt);
      const s = String(match?.nomEntreprise || '').trim();
      if (s && !/^4TS-[A-Z0-9-]+$/i.test(s) && s.toUpperCase() !== '4TS SUITE MANAGER') {
        return s;
      }
    }
  } catch (_) {}
  return '';
})();

const adresseEntreprise = String(
  entrepriseSource.adresse ||
  [entrepriseSource.quartier, entrepriseSource.ville, entrepriseSource.pays]
    .filter(Boolean)
    .join(', ') ||
  ''
).trim();

const telephoneEntreprise = String(
  entrepriseSource.telephone ||
  entrepriseSource.tel ||
  entrepriseSource.contact ||
  entrepriseSource.telephone_entreprise ||
  adminSource.telephone ||
  adminSource.tel ||
  adminSource.phone ||
  adminSource.telephone_admin ||
  ticketImpressionActif?.telephone_admin ||
  ''
).trim();

const rccmEntreprise = (entrepriseSource.rccm || entrepriseSource.registre_commerce || '').trim();
const niuEntreprise = (entrepriseSource.niu || entrepriseSource.numero_contribuable || '').trim();

            if (formatImpression === 'TICKET_80') {
              return (
                <div style={{ width: '100%', boxSizing: 'border-box', fontFamily: "'Segoe UI', Inter, Arial, sans-serif", color: '#111' }}>
  <div style={{ textAlign: 'center', marginBottom: '6px', borderBottom: '1px dashed #000', paddingBottom: '5px' }}>
    {nomEntreprise && (
      <h2 style={{ fontSize: '13px', fontWeight: '700', textTransform: 'uppercase', margin: '0 0 2px 0', letterSpacing: '0.3px' }}>
        {nomEntreprise}
      </h2>
    )}
    {adresseEntreprise && (
      <p style={{ fontSize: '9px', margin: '0' }}>{adresseEntreprise}</p>
    )}
    {telephoneEntreprise && (
      <p style={{ fontSize: '9px', margin: '1px 0 0 0' }}>Tél : {telephoneEntreprise}</p>
    )}
    {(rccmEntreprise || niuEntreprise) && (
      <p style={{ fontSize: '8px', margin: '1px 0 0 0' }}>
        {[rccmEntreprise && `RCCM : ${rccmEntreprise}`, niuEntreprise && `NIU : ${niuEntreprise}`]
          .filter(Boolean)
          .join(' | ')}
      </p>
    )}
  </div>

                  <div style={{ marginBottom: '5px', fontSize: '9px', borderBottom: '1px dashed #000', paddingBottom: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                      <span><strong>Ticket :</strong> {formaterNumeroTicket(ticketImpressionActif.numero_ticket)}</span>
                      <span><strong>Date :</strong> {ticketImpressionActif.created_at ? new Date(ticketImpressionActif.created_at).toLocaleDateString('fr-FR') : '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                      <span><strong>Client :</strong> {ticketImpressionActif.nom_client || 'CLIENTS DIVERS'}</span>
                      <span><strong>Caissier :</strong> {ticketImpressionActif.caissier || caissierNomActuel}</span>
                    </div>
                    <div><strong>Règlement :</strong> {ticketImpressionActif.type_reglement || 'COMPTANT'} ({ticketImpressionActif.mode_paiement || 'ESPECES'})</div>
                  </div>

                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9.5px', marginBottom: '6px' }}>
  <thead>
    <tr style={{ borderBottom: '1px solid #000' }}>
      <th style={{ textAlign: 'left', paddingBottom: '3px' }}>ART</th>
      <th style={{ textAlign: 'center', paddingBottom: '3px', width: '12%' }}>QTÉ</th>
      <th style={{ textAlign: 'right', paddingBottom: '3px', width: '22%' }}>P.U</th>
      <th style={{ textAlign: 'right', paddingBottom: '3px', width: '24%' }}>TOTAL</th>
    </tr>
  </thead>
  <tbody>
    {lignesCalculees.map((l, idx) => {
      const remiseLigneAffichee =
        l.remiseEffective > 0
          ? l.remiseEffective
          : lignesCalculees.length === 1 && remiseAccordee > 0
            ? remiseAccordee
            : 0;
      const totalLigneAffiche = Math.max(0, l.brutLigne - remiseLigneAffichee);

      return (
        <tr key={idx} style={{ borderBottom: '1px dotted #999' }}>
          <td style={{ padding: '3px 0', textTransform: 'uppercase', overflowWrap: 'anywhere' }}>
            <div style={{ fontWeight: '600' }}>{l.designation}</div>
            {remiseLigneAffichee > 0 && (
              <div style={{ fontSize: '8px', color: '#333' }}>
                Remise : -{remiseLigneAffichee.toLocaleString('fr-FR')} F
              </div>
            )}
          </td>
          <td style={{ padding: '3px 0', textAlign: 'center', verticalAlign: 'top' }}>{l.qte}</td>
          <td style={{ padding: '3px 0', textAlign: 'right', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
            {l.prixNormal.toLocaleString('fr-FR')}
          </td>
          <td style={{ padding: '3px 0', textAlign: 'right', verticalAlign: 'top', fontWeight: '700', whiteSpace: 'nowrap' }}>
            {totalLigneAffiche.toLocaleString('fr-FR')}
          </td>
        </tr>
      );
    })}
  </tbody>
</table>

                  <div style={{ borderTop: '1px dashed #000', paddingTop: '5px', marginBottom: '6px', fontSize: '9.5px' }}>
  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
    <span>Sous-total articles :</span>
    <span>{sousTotalArticles.toLocaleString('fr-FR')} CFA</span>
  </div>
  {remiseAccordee > 0 && (
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
      <span>Remise accordée :</span>
      <span>-{remiseAccordee.toLocaleString('fr-FR')} CFA</span>
    </div>
  )}
  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '700', fontSize: '11px', borderTop: '1px solid #000', paddingTop: '3px' }}>
    <span>{ticketImpressionActif.appliquer_tva === 'OUI' ? 'NET À PAYER (TTC) :' : 'TOTAL À PAYER :'}</span>
    <span>{totalNetAPayer.toLocaleString('fr-FR')} CFA</span>
  </div>
</div>

                  <div style={{ textAlign: 'center', fontSize: '8.5px', borderTop: '1px dashed #000', paddingTop: '4px' }}>
                    <p style={{ margin: '0 0 2px 0', fontWeight: 'bold' }}>MERCI POUR VOTRE ACHAT !</p>
                    {nomEntreprise && <p style={{ margin: '0' }}>À bientôt chez {nomEntreprise}</p>}
                  </div>
                </div>
              );
            }

            return (
    <div style={{ width: '100%', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', borderBottom: '2px solid #000', paddingBottom: '8px', marginBottom: '12px' }}>
        <p style={{ fontSize: '8.5px', letterSpacing: '0.06em', textTransform: 'uppercase', color: '#555', margin: '0 0 2px 0' }}>
        4TS Suite Manager
      </p>
      <h1 style={{ fontSize: '17px', fontWeight: 'bold', textTransform: 'uppercase', margin: '0 0 3px 0' }}>
        {nomEntreprise || entrepriseId}
      </h1>
      {adresseEntreprise && (
        <p style={{ fontSize: '10.5px', margin: '0 0 2px 0' }}>{adresseEntreprise}</p>
      )}
      {telephoneEntreprise && (
        <p style={{ fontSize: '10.5px', margin: 0 }}>Tél : {telephoneEntreprise}</p>
      )}
      {(rccmEntreprise || niuEntreprise) && (
        <p style={{ fontSize: '9.5px', margin: '2px 0 0 0' }}>
          {[rccmEntreprise && `RCCM : ${rccmEntreprise}`, niuEntreprise && `NIU : ${niuEntreprise}`]
            .filter(Boolean)
            .join(' | ')}
        </p>
      )}
                  <div style={{ textAlign: 'right', border: '1px solid #000', padding: '6px 10px', flexShrink: 0, maxWidth: '42%' }}>
                    <h2 style={{ fontSize: '12.5px', fontWeight: 'bold', textTransform: 'uppercase', margin: '0 0 3px 0', whiteSpace: 'nowrap' }}>
                      {ticketImpressionActif.appliquer_tva === 'OUI' ? 'FACTURE / REÇU' : 'REÇU DE CAISSE'}
                    </h2>
                    <p style={{ fontSize: '11px', fontWeight: 'bold', margin: '0 0 2px 0' }}>N° : {formaterNumeroTicket(ticketImpressionActif.numero_ticket)}</p>
                    <p style={{ fontSize: '10px', margin: 0 }}>Date : {ticketImpressionActif.created_at ? new Date(ticketImpressionActif.created_at).toLocaleDateString('fr-FR') : '-'}</p>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginBottom: '12px', border: '1px solid #000', padding: '8px 10px' }}>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ margin: '0 0 3px 0', fontSize: '10.5px' }}><strong>CLIENT :</strong> {ticketImpressionActif.nom_client || 'CLIENTS DIVERS'}</p>
                    <p style={{ margin: 0, fontSize: '10.5px' }}><strong>CAISSIER :</strong> {ticketImpressionActif.caissier || caissierNomActuel}</p>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <p style={{ margin: '0 0 3px 0', fontSize: '10.5px' }}><strong>TYPE RÈGLEMENT :</strong> {ticketImpressionActif.type_reglement || 'COMPTANT'}</p>
                    <p style={{ margin: 0, fontSize: '10.5px' }}><strong>MODE PAIEMENT :</strong> {ticketImpressionActif.mode_paiement || 'ESPECES'}</p>
                  </div>
                </div>

                <table className="table-a4" style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', marginBottom: '14px', fontSize: '10px' }}>
                  <thead>
                    <tr style={{ borderTop: '2px solid #000', borderBottom: '2px solid #000', backgroundColor: '#f3f4f6' }}>
                      <th style={{ width: '6%', textAlign: 'left', padding: '5px 4px', borderRight: '1px solid #ccc' }}>N°</th>
                      <th style={{ width: '36%', textAlign: 'left', padding: '5px 4px', borderRight: '1px solid #ccc' }}>DÉSIGNATION</th>
                      <th style={{ width: '9%', textAlign: 'center', padding: '5px 4px', borderRight: '1px solid #ccc' }}>QTÉ</th>
                      <th style={{ width: '16%', textAlign: 'right', padding: '5px 4px', borderRight: '1px solid #ccc' }}>P.U</th>
                      <th style={{ width: '13%', textAlign: 'right', padding: '5px 4px', borderRight: '1px solid #ccc' }}>REMISE</th>
                      <th style={{ width: '20%', textAlign: 'right', padding: '5px 4px' }}>MONTANT TOTAL</th>
                    </tr>
                  </thead>
                  <tbody>
          {lignesCalculees.map((l, idx) => {
            const remiseLigneAffichee =
              l.remiseEffective > 0
                ? l.remiseEffective
                : lignesCalculees.length === 1 && remiseAccordee > 0
                  ? remiseAccordee
                  : 0;
            const totalLigneAffiche = Math.max(0, l.brutLigne - remiseLigneAffichee);

            return (
              <tr key={idx} style={{ borderBottom: '1px solid #ccc' }}>
                <td style={{ padding: '5px 4px', borderRight: '1px solid #ccc' }}>{idx + 1}</td>
                <td style={{ padding: '5px 4px', textTransform: 'uppercase', fontWeight: 'bold', borderRight: '1px solid #ccc', overflowWrap: 'anywhere' }}>
                  {l.designation}
                </td>
                <td style={{ padding: '5px 4px', textAlign: 'center', borderRight: '1px solid #ccc' }}>{l.qte}</td>
                <td style={{ padding: '5px 4px', borderRight: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {l.prixNormal.toLocaleString('fr-FR')} F
                </td>
                <td style={{ padding: '5px 4px', borderRight: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {remiseLigneAffichee > 0 ? `-${remiseLigneAffichee.toLocaleString('fr-FR')} F` : '0 F'}
                </td>
                <td style={{ padding: '5px 4px', textAlign: 'right', fontWeight: 'bold', whiteSpace: 'nowrap' }}>
                  {totalLigneAffiche.toLocaleString('fr-FR')} CFA
                </td>
              </tr>
            );
          })}
                  </tbody>
                </table>

                <div className="bloc-total-a4" style={{ width: '100%', display: 'flex', justifyContent: 'flex-end', marginBottom: '20px' }}>
                  <div style={{ width: '55%', maxWidth: '320px', border: '1px solid #000', padding: '9px 12px', boxSizing: 'border-box' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '10.5px' }}>
                      <span>Sous-total articles :</span>
                      <span>{sousTotalArticles.toLocaleString('fr-FR')} CFA</span>
                    </div>
                    {remiseAccordee > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '10.5px' }}>
                        <span>Remise accordée :</span>
                        <span>-{remiseAccordee.toLocaleString('fr-FR')} CFA</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '12.5px', borderTop: '1px solid #000', paddingTop: '5px' }}>
                      <span>{ticketImpressionActif.appliquer_tva === 'OUI' ? 'NET À PAYER (TTC) :' : 'TOTAL NET À PAYER :'}</span>
                      <span>{totalNetAPayer.toLocaleString('fr-FR')} CFA</span>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '24px', padding: '0 16px', fontSize: '10.5px' }}>
                  <div style={{ textAlign: 'center' }}>
                    <p style={{ fontWeight: 'bold', textDecoration: 'underline', marginBottom: '30px' }}>Signature du Client</p>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <p style={{ fontWeight: 'bold', textDecoration: 'underline', marginBottom: '30px' }}>Cachet &amp; Signature Caissier</p>
                  </div>
                </div>

                <div style={{ textAlign: 'center', fontSize: '10px', borderTop: '1px solid #000', paddingTop: '7px', marginTop: '16px' }}>
                  <p style={{ margin: '0 0 2px 0', fontWeight: 'bold' }}>MERCI POUR VOTRE CONFIANCE !</p>
                  {nomEntreprise && <p style={{ margin: '0' }}>{nomEntreprise} - À bientôt</p>}
                </div>
              </div>
            );
          })()
        ) : (
          <div style={{ textAlign: 'center', padding: '10px' }}>Aucun ticket à imprimer</div>
        )}
      </div>
      <div className="flex justify-between items-center bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
        <div className="flex flex-1 gap-1">
          <button
            disabled={enTrainDeSauvegarder}
            onClick={() => setOngletActif('vente')}
            className={`flex-1 py-1 text-center font-bold rounded-xl transition text-[10px] ${
              ongletActif === 'vente' ? 'bg-orange-600 text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Vente
          </button>
          <button
            disabled={enTrainDeSauvegarder}
            onClick={() => {
              setOngletActif('tickets');
              setFiltreDateDebut(dateDuJourStr);
              setFiltreDateFin(dateDuJourStr);
              setTriTicketCol('created_at');
              setTriTicketOrdre('desc');
              setPageTickets(1);
            }}
            className={`flex-1 py-1 text-center font-bold rounded-xl transition text-[10px] ${
              ongletActif === 'tickets' ? 'bg-orange-600 text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Tickets ({ventesFiltrees.length}) • P.{pageTicketsSecurisee}/{totalPagesTickets}
          </button>
          <button
            disabled={enTrainDeSauvegarder}
            onClick={() => setOngletActif('journal')}
            className={`flex-1 py-1 text-center font-bold rounded-xl transition text-[10px] ${
              ongletActif === 'journal' ? 'bg-orange-600 text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Journal ({lignesJournalAffichees.length} / {lignesJournalDetails.length})
          </button>
          <button
            disabled={enTrainDeSauvegarder}
            onClick={() => setOngletActif('cloture')}
            className={`flex-1 py-1 text-center font-bold rounded-xl transition text-[10px] ${
              ongletActif === 'cloture' ? 'bg-orange-600 text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            Clôture
          </button>
<button
  disabled={enTrainDeSauvegarder}
  onClick={() => setOngletActif('proformas')}
  className={`flex-1 py-1 text-center font-bold rounded-xl transition text-[10px] ${
    ongletActif === 'proformas'
      ? 'bg-amber-500 text-white shadow-2xs'
      : 'text-slate-600 hover:bg-slate-200'
  }`}
>
  Proformas ({proformas.length})
</button>
        </div>

        <button
          type="button"
          disabled={enTrainDeSauvegarder || syncManuelleEnCours}
          onClick={() => {
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              setModalAlerteMessage(
                `Mode hors ligne : ${nbEnAttenteSync} opération(s) en attente de synchronisation dès le retour du réseau.`
              );
              return;
            }
            executerSynchronisationCiblee({ forcer: true });
          }}
          title="Données en attente de synchronisation vers le cloud (cliquer pour synchroniser)"
          className={`ml-1.5 px-2 py-1 rounded-xl text-[9px] font-black flex items-center gap-1 shrink-0 transition border ${
            nbEnAttenteSync > 0
              ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
              : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
          }`}
        >
          <span>{syncManuelleEnCours ? '🔄' : nbEnAttenteSync > 0 ? '⏳' : '☁️'}</span>
          <span className="font-mono">
            {syncManuelleEnCours ? 'Sync...' : `${nbEnAttenteSync} en attente`}
          </span>
        </button>
      </div>

      {ongletActif === 'vente' && (
        <div className="flex-1 min-h-0 flex flex-col space-y-1 overflow-hidden">
          <div className="bg-white border border-slate-200 rounded-xl p-1.5 space-y-1 shrink-0 shadow-2xs">
            <div className="grid grid-cols-12 gap-1 items-end">
              <div className="col-span-3">
                <label className="block text-[7.5px] font-extrabold text-slate-400 uppercase tracking-tighter">DATE</label>
                <input
                  type="date"
                  disabled={enTrainDeSauvegarder}
                  value={dateJour}
                  onChange={(e) => setDateJour(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-1 py-0.5 font-mono font-bold text-[8px] text-slate-900 h-[28px]"
                />
              </div>

              <div className="col-span-3">
                <label className="block text-[7.5px] font-extrabold text-slate-400 uppercase tracking-tighter">
                  CAISSE *{aUneSeuleCaisseAutorisee ? ' (FIXE)' : ''}
                </label>
                <div
                  onClick={() => {
                    if (enTrainDeSauvegarder) return;
                    if (!peutChangerDeCaisse) return;
                    setRechercheCaisseInput('');
                    setAfficherModalCaisse(true);
                  }}
                  title={
                    aUneSeuleCaisseAutorisee
                      ? 'Caisse unique affectée à votre compte (verrouillée)'
                      : caissesAutoriseesUtilisateur.length === 0
                        ? 'Aucune caisse autorisée pour ce compte'
                        : 'Cliquer pour sélectionner parmi vos caisses autorisées'
                  }
                  className={`w-full border rounded-lg px-1 py-0.5 font-bold text-[8.5px] flex justify-between items-center h-[28px] ${
                    !peutChangerDeCaisse
                      ? 'bg-slate-200/80 border-slate-300 text-slate-500 cursor-not-allowed opacity-80'
                      : 'bg-slate-50 border-slate-200 text-slate-900 cursor-pointer hover:bg-orange-50/40'
                  }`}
                >
                  <span className="truncate">{caisseNomSelectionnee}</span>
                  <span className="text-[7.5px] text-slate-400">
                    {aUneSeuleCaisseAutorisee ? '🔒' : '🔍'}
                  </span>
                </div>
              </div>

              <div className="col-span-3">
                <label className="block text-[7.5px] font-extrabold text-slate-400 uppercase tracking-tighter">
                  CAISSIER *{!peutChangerDeCaissier ? ' (FIXE)' : ''}
                </label>
                <div
                  onClick={() => {
                    if (enTrainDeSauvegarder) return;
                    if (!peutChangerDeCaissier) return;
                    setRechercheCaissierInput('');
                    setAfficherModalCaissier(true);
                  }}
                  title={
                    !peutChangerDeCaissier
                      ? 'Caissier verrouillé sur l’utilisateur connecté'
                      : 'Cliquer pour sélectionner un caissier (Administrateur)'
                  }
                  className={`w-full border rounded-lg px-1 py-0.5 font-extrabold uppercase flex justify-between items-center h-[28px] ${
                    !peutChangerDeCaissier
                      ? 'bg-slate-200/80 border-slate-300 text-slate-500 cursor-not-allowed opacity-80'
                      : 'bg-slate-50 border-slate-200 text-slate-900 cursor-pointer hover:bg-orange-50/40'
                  }`}
                >
                  <span className="truncate">{caissierNomActuel}</span>
                  <span className="text-[7.5px] text-slate-400">
                    {!peutChangerDeCaissier ? '🔒' : '🔍'}
                  </span>
                </div>
              </div>

              <div className="col-span-3 text-right bg-amber-50/60 border border-amber-200/80 rounded-lg px-1.5 py-0.5 h-[28px] flex flex-col justify-center">
                <span className="text-[7px] font-extrabold text-slate-500 uppercase block tracking-tighter leading-none">N° TICKET</span>
                <span className="font-mono font-black text-orange-600 text-[12px] leading-tight truncate">
  {modeDocumentVente === 'PROFORMA'
    ? `PRO-${String(codeCaisseActif || 'C01').toUpperCase()}-${String(proformas.length + 1).padStart(2, '0')}`
    : numeroTicket}
</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1 pt-0.5 border-t border-slate-100">
              <div>
                <label className="block text-[7.5px] font-extrabold text-slate-400 uppercase tracking-tighter">
                  DÉPÔT{aUnSeulDepotAutorise ? ' (FIXE)' : ''}
                </label>
                <div
                  onClick={() => {
                    if (enTrainDeSauvegarder) return;
                    if (!peutChangerDeDepot) return;
                    setRechercheDepotInput('');
                    setAfficherModalDepot(true);
                  }}
                  title={
                    aUnSeulDepotAutorise
                      ? 'Dépôt unique affecté à ce caissier (verrouillé)'
                      : depotsAutorisesUtilisateur.length === 0
                        ? 'Aucun dépôt autorisé pour ce compte'
                        : 'Cliquer pour sélectionner parmi les dépôts autorisés (dépôt par défaut en priorité)'
                  }
                  className={`w-full border rounded-lg px-1 py-0.5 font-bold text-[8.5px] flex justify-between items-center h-[22px] ${
                    !peutChangerDeDepot
                      ? 'bg-slate-200/80 border-slate-300 text-slate-500 cursor-not-allowed opacity-80'
                      : 'bg-slate-50 border-slate-200 text-slate-900 cursor-pointer hover:bg-orange-50/40'
                  }`}
                >
                  <span className="truncate">{depotNomSelectionne}</span>
                  <span className="text-[7.5px] text-slate-400">
                    {aUnSeulDepotAutorise ? '🔒' : '🔍'}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[7.5px] font-extrabold text-slate-400 uppercase tracking-tighter">
                  {moduleActuel === 'LIVRAISON' ? 'LIVREUR' : 'CLIENT'}
                </label>
                <div
                  onClick={() => !enTrainDeSauvegarder && setAfficherModalClient(true)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-1 py-0.5 font-bold text-[8.5px] text-slate-900 cursor-pointer flex justify-between items-center h-[22px]"
                >
                  <span className="truncate">{clientNomSelectionne}</span>
                  <span className="text-[7.5px] text-slate-400">🔍</span>
                </div>
              </div>

              <div>
                <label className="block text-[7.5px] font-extrabold text-slate-400 uppercase tracking-tighter">
                  {moduleActuel === 'LIVRAISON' ? 'LIVREUR LIBRE' : 'CLT LIBRE'}
                </label>
                <input
                  type="text"
                  disabled={enTrainDeSauvegarder}
                  value={nomClientLibre}
                  onChange={(e) => setNomClientLibre(e.target.value.toUpperCase())}
                  onFocus={selectionnerToutLeContenu}
                  onClick={selectionnerToutLeContenu}
                  placeholder={moduleActuel === 'LIVRAISON' ? 'LIVREUR...' : 'LIBRE...'}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-1 py-0.5 text-[8.5px] font-extrabold uppercase text-slate-900 placeholder:text-slate-400 h-[22px]"
                />
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-2 gap-1.5 overflow-hidden">
            <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-col h-full overflow-hidden">
              <div className="flex justify-between items-center mb-1 gap-1 shrink-0">
                <span className="font-extrabold text-slate-700 uppercase text-[10px] shrink-0">Articles</span>
                <input
                  type="text"
                  disabled={enTrainDeSauvegarder}
                  value={rechercheArticleRapide}
                  onChange={(e) => setRechercheArticleRapide(e.target.value.toUpperCase())}
                  onFocus={selectionnerToutLeContenu}
                  onClick={selectionnerToutLeContenu}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (!caisseId) {
                        setModalAlerteMessage('Veuillez obligatoirement sélectionner une caisse avant d’ajouter un article.');
                        return;
                      }
                      if (!depotId) {
                        setModalAlerteMessage('Veuillez sélectionner un dépôt avant d’ajouter un article.');
                        return;
                      }
                      const premierDispo = articlesFiltres.find((art) => {
                        const suivi = articleEstSuiviEnStock(art);
                        return !suivi || getStockReelArticle(art) > 0;
                      });
                      if (premierDispo) {
                        ajouterAuPanier(premierDispo);
                        setRechercheArticleRapide('');
                      } else {
                        setSearchArticleInput(rechercheArticleRapide);
                        setAfficherModalArticle(true);
                      }
                    }
                  }}
                  placeholder="SAISIR ARTICLE..."
                  className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-lg px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase text-slate-900 placeholder:text-slate-400 h-[22px] focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
                {articlesFiltres.length === 0 ? (
                  <p className="text-center text-slate-400 py-16 text-[11px]">Aucun article.</p>
                ) : (
                  articlesFiltres.map((art) => {
                    const artId = art.id_article || art.id;
                    const artDes = (art.Designation || art.nom || '').toUpperCase();
                    const artPrix = getPrixArticlePourCaisse(art, caisseId);

                    const estSuivi = articleEstSuiviEnStock(art);
                    const artStock = estSuivi ? getStockReelArticle(art) : 999999;
                    const estEpuise = modeDocumentVente === 'FACTURE' && estSuivi && artStock <= 0;

                    return (
                      <div
                        key={artId}
                        onClick={() => !enTrainDeSauvegarder && !estEpuise && ajouterAuPanier(art)}
                        className={`p-2 border rounded-xl flex flex-col justify-between transition shadow-2xs ${
                          estEpuise ? 'bg-slate-100 opacity-60 cursor-not-allowed border-slate-200' : 'bg-slate-50 hover:bg-orange-50 border-slate-200 cursor-pointer'
                        }`}
                      >
                        <p className={`font-black text-[12px] leading-tight break-words ${estEpuise ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                          {artDes}
                        </p>

                        <div className="flex justify-between items-center mt-1.5 pt-1 border-t border-slate-200/60">
                          <span className={`text-[10px] font-mono font-bold ${estEpuise ? 'text-rose-500' : 'text-slate-600'}`}>
                            {estSuivi ? `QTE : ${artStock} ${estEpuise ? '(Épuisé)' : ''}` : <span className="text-slate-400 italic">Libre</span>}
                          </span>
                          <span className={`font-black font-mono text-[12px] whitespace-nowrap ${estEpuise ? 'text-slate-400' : 'text-emerald-700'}`}>
                            {artPrix.toLocaleString('fr-FR')} F
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-col h-full overflow-hidden">
              <div className="flex justify-between items-center border-b border-slate-100 pb-1 mb-1 shrink-0 gap-1">
  <span className="font-extrabold text-slate-800 uppercase text-[11px]">PANIER</span>
  <button
    type="button"
    disabled={enTrainDeSauvegarder}
    onClick={() =>
      setModeDocumentVente((prev) => (prev === 'FACTURE' ? 'PROFORMA' : 'FACTURE'))
    }
    className={`px-2 py-0.5 rounded-md text-[9.5px] font-black border transition shadow-2xs cursor-pointer ${
      modeDocumentVente === 'PROFORMA'
        ? 'bg-amber-500 text-white border-amber-600'
        : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-amber-50'
    }`}
  >
    {modeDocumentVente === 'PROFORMA' ? '📄 Proforma (ACTIF)' : '📄 Facture / Proforma'}
  </button>
  <div
    onClick={() => !enTrainDeSauvegarder && setAfficherModalPaiement(true)}
    className="bg-slate-50 border border-slate-200 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-slate-900 cursor-pointer flex items-center gap-1 shadow-2xs"
  >
    <span>{modePaiementTicket}</span>
    <span className="text-[9px] text-slate-400">▼</span>
  </div>
</div>

              <div className="flex-1 overflow-y-auto space-y-1.5 divide-y divide-slate-100 pr-0.5">
                {panier.length === 0 ? (
                  <p className="text-center text-slate-400 py-20 text-[11px]">Panier vide.</p>
                ) : (
                  panier.map((item) => (
                    <div key={item.id} className="pt-1.5 pb-1.5 flex flex-col justify-between text-[11px]">
                      <p className="font-extrabold uppercase text-slate-900 leading-tight break-words">{item.designation}</p>

                      <div className="flex justify-between items-center mt-1.5 pt-0.5">
                        <div className="font-mono font-bold text-slate-700 text-[10px]">
                          {item.remise_appliquee > 0 ? (
                            <span className="line-through text-slate-400 mr-1">{Number(item.prix_initial).toLocaleString('fr-FR')}F</span>
                          ) : null}
                          <span className="text-emerald-700 font-black">{Number(item.prix_unitaire).toLocaleString('fr-FR')}F</span>
                        </div> {Number(item.remise_ligne_valeur || 0) > 0 && (
  <div className="text-[9px] text-amber-800 font-semibold leading-tight">
    Cat. {Number(item.prix_initial ?? item.prix_unitaire).toLocaleString('fr-FR')}F → 
    {Number(item.prix_unitaire).toLocaleString('fr-FR')}F
  </div>
)}
<div className="flex items-center gap-1 shrink-0">                        
<button
  type="button"
  disabled={enTrainDeSauvegarder}
  onClick={() => {
    setLigneRemiseEnEdition(item);
    setTypeRemiseLigneDraft(item.remise_ligne_type || 'POURCENTAGE');
    setValeurRemiseLigneDraft(Number(item.remise_ligne_valeur || 0));
    setErreurRemiseLigne('');
    setCodeSuperviseurDraft('');
  }}
  className={`px-1.5 h-5 rounded text-[9px] font-black border transition shrink-0 ${
    Number(item.remise_ligne_valeur || 0) > 0
      ? 'bg-amber-100 text-amber-900 border-amber-300'
      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-orange-50'
  }`}
  title="Accorder une remise sur cet article"
>
  {Number(item.remise_ligne_valeur || 0) > 0
    ? `-${item.remise_ligne_valeur}${item.remise_ligne_type === 'MONTANT' ? 'F' : '%'}`
    : '% Rem.'}
</button>
                          <button disabled={enTrainDeSauvegarder} onClick={() => modifierQuantite(item.id, item.quantite - 1)} className="w-5 h-5 bg-slate-100 hover:bg-slate-200 rounded font-bold text-slate-900 flex items-center justify-center text-xs">-</button>
                          <input
                            type="number"
                            disabled={enTrainDeSauvegarder}
                            value={item.quantite}
                            onChange={(e) => modifierQuantite(item.id, Number(e.target.value))}
                            onFocus={selectionnerToutLeContenu}
                            onClick={selectionnerToutLeContenu}
                            onKeyDown={handleKeyDownQuantite}
                            className="w-9 bg-slate-50 border border-slate-200 rounded text-center font-bold font-mono text-[11px] text-slate-900 h-5 px-0"
                          />
                          <button disabled={enTrainDeSauvegarder} onClick={() => modifierQuantite(item.id, item.quantite + 1)} className="w-5 h-5 bg-slate-100 hover:bg-slate-200 rounded font-bold text-slate-900 flex items-center justify-center text-xs">+</button>
                          <span className="font-black text-emerald-700 font-mono ml-1 text-[11px]">
                            {Number(item.quantite * item.prix_unitaire).toLocaleString('fr-FR')}F
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-2 space-y-2 shrink-0 shadow-2xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 items-center bg-slate-50 p-1.5 rounded-xl border border-slate-100">
              <div className="flex flex-col justify-center">
                <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                  <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-tighter">
                    {appliquerTva === 'OUI' ? 'NET (TTC)' : 'NET À PAYER'}
                  </span>
                  <span className="font-black text-emerald-700 font-mono text-[13px]">
                    {totalFinal.toLocaleString('fr-FR')} F
                  </span>
                </div>
                {appliquerTva === 'OUI' && (
                  <div className="text-[9.5px] text-slate-600 font-mono font-bold mt-0.5">
                    HT: {Math.round(montantHt).toLocaleString('fr-FR')}F | TVA: {Math.round(montantTva).toLocaleString('fr-FR')}F
                  </div>
                )}
              </div>
{montantRemise > 0 && (
  <div className="col-span-full flex flex-wrap items-center justify-between gap-1 text-[9.5px] font-mono bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-2 py-1">
    <span>Brut : {Number(sousTotalBrutPanier || 0).toLocaleString('fr-FR')} F</span>
    {totalRemisesArticles > 0 && (
      <span>Rem. articles : -{Number(totalRemisesArticles).toLocaleString('fr-FR')} F</span>
    )}
    {montantRemiseGlobale > 0 && (
      <span>Rem. globale : -{Number(montantRemiseGlobale).toLocaleString('fr-FR')} F</span>
    )}
  </div>
)}
              <div>
                <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-tighter block">RÈGLEMENT</span>
                <div
                  onClick={() => !enTrainDeSauvegarder && setAfficherModalReglement(true)}
                  className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-[10.5px] font-extrabold text-orange-600 cursor-pointer flex justify-between items-center shadow-2xs h-[26px]"
                >
                  <span>{typeReglementVente === 'COMPTANT' ? 'Comptant' : typeReglementVente === 'CREDIT' ? 'Crédit' : 'Avance'}</span>
                  <span className="text-[9px] text-slate-400">▼</span>
                </div>
              </div>

              <div>
                <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-tighter block">REMISE</span>
                <div
                  onClick={() => !enTrainDeSauvegarder && setAfficherModalRemise(true)}
                  className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[10.5px] font-bold text-slate-900 cursor-pointer flex justify-between items-center h-[26px] shadow-2xs"
                >
                  <span className="truncate">
                    {valeurRemise > 0 ? `${valeurRemise}${typeRemise === 'POURCENTAGE' ? '%' : 'F'}` : 'Aucune'}
                  </span>
                  <span className="text-[9px] text-slate-400">✏️</span>
                </div>
              </div>

              <div>
                <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-tighter block">TVA (19.25%)</span>
                <div
                  onClick={() => !enTrainDeSauvegarder && setAfficherModalTva(true)}
                  className={`border rounded-lg px-2 py-1 text-[10.5px] font-bold cursor-pointer flex justify-between items-center h-[26px] shadow-2xs ${
                    appliquerTva === 'OUI' ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-white border-slate-200 text-slate-900'
                  }`}
                >
                  <span>{appliquerTva === 'OUI' ? 'Oui' : 'Non'}</span>
                  <span className="text-[9px] text-slate-400">⚙️</span>
                </div>
              </div>
            </div>

            {typeReglementVente === 'AVANCE' && (
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[10px] font-bold text-slate-600 uppercase">Avance (CFA) :</span>
                <input
                  type="number"
                  min="0"
                  disabled={enTrainDeSauvegarder}
                  value={montantAvance}
                  onChange={(e) => setMontantAvance(e.target.value)}
                  onFocus={selectionnerToutLeContenu}
                  onClick={selectionnerToutLeContenu}
                  className="w-28 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-right font-mono font-bold text-[11px] text-slate-900 h-[26px]"
                />
              </div>
            )}

            <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-100">
              <button
                disabled={enTrainDeSauvegarder || panier.length === 0}
                onClick={mettreTicketEnAttente}
                className="bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200 font-bold px-1 py-1.5 rounded-xl text-[10px] transition shadow-2xs flex items-center justify-center truncate"
              >
                ⏳ Attente
              </button>

              <button
                disabled={enTrainDeSauvegarder}
                onClick={() => setAfficherModalAttente(true)}
                className="bg-sky-50 hover:bg-sky-100 disabled:opacity-50 text-sky-800 border border-sky-200 font-bold px-1 py-1.5 rounded-xl text-[10px] transition shadow-2xs flex items-center justify-center truncate"
              >
                📂 Rappel({ticketsEnAttente.length})
              </button>

              <button
                disabled={enTrainDeSauvegarder}
                onClick={annulerVenteEnCours}
                className="bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 font-bold px-1 py-1.5 rounded-xl text-[10px] transition shadow-2xs flex items-center justify-center truncate"
              >
                ❌ Annuler
              </button>

              {permissions.creation ? (
                <button
  onClick={() =>
    modeDocumentVente === 'PROFORMA'
      ? enregistrerProforma()
      : validerEtEnregistrerVente()
  }
  disabled={panier.length === 0 || enTrainDeSauvegarder}
  className={`font-black px-1 py-1.5 rounded-xl text-[10.5px] transition shadow-2xs flex items-center justify-center truncate ${
    panier.length > 0 && !enTrainDeSauvegarder
      ? modeDocumentVente === 'PROFORMA'
        ? 'bg-amber-500 hover:bg-amber-600 text-white'
        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
  }`}
>
  {enTrainDeSauvegarder
    ? '...'
    : modeDocumentVente === 'PROFORMA'
      ? '💾 Enregistrer Proforma'
      : '✅ Valider'}
</button>
              ) : (
                <div />
              )}
            </div>
          </div>
        </div>
      )}

{ligneRemiseEnEdition && (() => {
  const prixRef = Math.max(
    0,
    Number(ligneRemiseEnEdition.prix_initial ?? ligneRemiseEnEdition.prix_unitaire ?? 0)
  );
  const qteLigne = Math.max(1, Number(ligneRemiseEnEdition.quantite || 1));
  const draftVal = Math.max(0, Number(valeurRemiseLigneDraft || 0));
  const pctEstime =
    typeRemiseLigneDraft === 'POURCENTAGE'
      ? Math.min(100, draftVal)
      : prixRef > 0
        ? (Math.min(prixRef, draftVal) / prixRef) * 100
        : 0;
  const estSuperviseurActif =
    Boolean(estSuperOuAdmin) ||
    estSuperviseurOuAdmin({ role: roleNom }) ||
    String(codeSuperviseurDraft || '').trim() === CODE_PIN_SUPERVISEUR_DEFAUT;
  const depassePlafond = pctEstime > PLAFOND_REMISE_CAISSIER_POURCENT;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div>
            <h3 className="text-sm font-black text-slate-900 uppercase">
              Remise sur article
            </h3>
            <p className="text-[11px] text-slate-500 truncate">
              {ligneRemiseEnEdition.designation} — Qté : {qteLigne}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLigneRemiseEnEdition(null)}
            className="text-slate-400 hover:text-slate-700 font-black text-sm px-2"
          >
            ✕
          </button>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setTypeRemiseLigneDraft('POURCENTAGE');
              setErreurRemiseLigne('');
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-black border ${
              typeRemiseLigneDraft === 'POURCENTAGE'
                ? 'bg-orange-600 text-white border-orange-600'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            Pourcentage (%)
          </button>
          <button
            type="button"
            onClick={() => {
              setTypeRemiseLigneDraft('MONTANT');
              setErreurRemiseLigne('');
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-black border ${
              typeRemiseLigneDraft === 'MONTANT'
                ? 'bg-orange-600 text-white border-orange-600'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            Montant (FCFA)
          </button>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            Valeur ({typeRemiseLigneDraft === 'MONTANT' ? 'FCFA / unité' : '%'}) — Catalogue :{' '}
            {prixRef.toLocaleString('fr-FR')} F
          </label>
          <input
            type="number"
            min="0"
            step="any"
            value={valeurRemiseLigneDraft}
            onFocus={selectionnerToutLeContenu}
            onClick={selectionnerToutLeContenu}
            onChange={(e) => {
              setValeurRemiseLigneDraft(e.target.value);
              setErreurRemiseLigne('');
            }}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono font-bold text-slate-900"
          />
          <p className="text-[10px] text-slate-500 mt-1">
            Plafond caissier : {PLAFOND_REMISE_CAISSIER_POURCENT}% (équivalent actuel :{' '}
            {pctEstime.toFixed(1)}%).
          </p>
        </div>

        {depassePlafond && !estSuperviseurActif && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 space-y-1.5">
            <p className="text-[11px] font-bold text-amber-900">
              Autorisation superviseur / admin requise (&gt; {PLAFOND_REMISE_CAISSIER_POURCENT}%)
            </p>
            <input
              type="password"
              placeholder="Code PIN superviseur"
              value={codeSuperviseurDraft}
              onChange={(e) => {
                setCodeSuperviseurDraft(e.target.value);
                setErreurRemiseLigne('');
              }}
              className="w-full border border-amber-300 rounded-md px-2.5 py-1.5 text-xs font-mono bg-white"
            />
          </div>
        )}

        {erreurRemiseLigne && (
          <p className="text-xs font-bold text-rose-600">{erreurRemiseLigne}</p>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">
          <button
            type="button"
            onClick={() => {
              const ligneReset = normaliserLignePanierAvecRemise(
                ligneRemiseEnEdition,
                'POURCENTAGE',
                0
              );
              setPanier((prev) =>
                prev.map((p) => (p.id === ligneReset.id ? ligneReset : p))
              );
              setLigneRemiseEnEdition(null);
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200"
          >
            Retirer remise
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setLigneRemiseEnEdition(null)}
              className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 border border-slate-200"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={() => {
                if (depassePlafond && !estSuperviseurActif) {
                  setErreurRemiseLigne(
                    `Remise > ${PLAFOND_REMISE_CAISSIER_POURCENT}% : saisissez un code PIN superviseur valide.`
                  );
                  return;
                }
                const ligneMaj = normaliserLignePanierAvecRemise(
                  ligneRemiseEnEdition,
                  typeRemiseLigneDraft,
                  draftVal
                );
                setPanier((prev) =>
                  prev.map((p) => (p.id === ligneMaj.id ? ligneMaj : p))
                );
                setLigneRemiseEnEdition(null);
              }}
              className="px-4 py-1.5 rounded-lg text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700"
            >
              Appliquer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
})()}
      {afficherModalRemise && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200 animate-in fade-in zoom-in duration-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>🎁 GESTION DE LA REMISE SUR FACTURE</span>
              <button onClick={() => setAfficherModalRemise(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>

            <div className="p-4 space-y-3">
              <div>
                <label className="block text-[9px] font-black text-slate-700 uppercase mb-1">Type de remise :</label>
                <div className="grid grid-cols-2 gap-2">
                  <div
                    onClick={() => {
                      setTypeRemise('POURCENTAGE');
                      if (Number(valeurRemise) > 100) setValeurRemise(100);
                    }}
                    className={`p-2.5 rounded-xl border cursor-pointer transition flex flex-col justify-between ${
                      typeRemise === 'POURCENTAGE' ? 'bg-orange-50 border-orange-500 text-orange-800 shadow-2xs' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="font-black text-xs">Pourcentage (%)</span>
                    <span className="text-[8.5px] text-slate-500 mt-1">Accorder une remise en pourcentage sur le total de la commande (max 100%).</span>
                  </div>

                  <div
                    onClick={() => setTypeRemise('MONTANT')}
                    className={`p-2.5 rounded-xl border cursor-pointer transition flex flex-col justify-between ${
                      typeRemise === 'MONTANT' ? 'bg-orange-50 border-orange-500 text-orange-800 shadow-2xs' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="font-black text-xs">Montant fixe (F)</span>
                    <span className="text-[8.5px] text-slate-500 mt-1">Accorder une remise en montant forfaitaire en francs CFA.</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[9px] font-black text-slate-700 uppercase mb-1">
                  Valeur de la remise ({typeRemise === 'POURCENTAGE' ? '%' : 'CFA'}) :
                </label>
                <input
                  type="number"
                  min="0"
                  max={typeRemise === 'POURCENTAGE' ? "100" : undefined}
                  autoFocus
                  value={valeurRemise}
                  onChange={(e) => {
                    let val = Number(e.target.value);
                    if (typeRemise === 'POURCENTAGE') {
                      if (val > 100) val = 100;
                      if (val < 0) val = 0;
                    }
                    setValeurRemise(val);
                  }}
                  onFocus={selectionnerToutLeContenu}
                  onClick={selectionnerToutLeContenu}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono font-bold text-xs text-slate-900"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAfficherModalRemise(false)}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-black px-4 py-2 rounded-xl text-[10px] shadow-xs w-full"
                >
                  Valider la remise
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {afficherModalTva && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200 animate-in fade-in zoom-in duration-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>⚙️ PARAMÉTRAGE DE LA TVA</span>
              <button onClick={() => setAfficherModalTva(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>

            <div className="p-4 space-y-3">
              <p className="text-[10px] text-slate-600 font-bold">
                Le taux de TVA applicable dans ce module est de <strong className="text-slate-900 font-mono">19,25 %</strong>. Le montant net à payer reste inchangé (TTC).
              </p>

              <div className="space-y-2">
                <div
                  onClick={() => setAppliquerTva('OUI')}
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                    appliquerTva === 'OUI' ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs' : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <div>
                    <span className="font-black text-xs block">Appliquer la TVA (19.25%)</span>
                    <span className="text-[9px] text-slate-500">Affiche le détail du HT et de la TVA inclus dans le net à payer.</span>
                  </div>
                  {appliquerTva === 'OUI' && <span className="text-emerald-600 font-black text-sm">✓</span>}
                </div>

                <div
                  onClick={() => setAppliquerTva('NON')}
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                    appliquerTva === 'NON' ? 'bg-orange-50 border-orange-500 text-orange-800 shadow-2xs' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div>
                    <span className="font-black text-xs block">Ne pas appliquer la TVA (0%)</span>
                    <span className="text-[9px] text-slate-500">Facturation simple sans détail de taxe.</span>
                  </div>
                  {appliquerTva === 'NON' && <span className="text-orange-600 font-black text-sm">✓</span>}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAfficherModalTva(false)}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-black px-4 py-2 rounded-xl text-[10px] shadow-xs w-full"
                >
                  Enregistrer et fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {ongletActif === 'tickets' && (
        <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
          <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-2 shadow-2xs">
            <div className="flex justify-between items-center border-b border-slate-100 pb-1">
              <span className="font-extrabold text-slate-700 uppercase text-[9px]">🔍 FILTRER LES TICKETS</span>
              {(filtreDateDebut !== premierJourMoisStr ||
                filtreDateFin !== dernierJourMoisStr ||
                filtreModePaiement !== 'TOUS' ||
                filtreTicketCaissier !== 'TOUS' ||
                filtreTicketCaisse !== 'TOUTES' ||
                recherche) && (
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={() => {
                    setFiltreDateDebut(premierJourMoisStr);
                    setFiltreDateFin(dernierJourMoisStr);
                    setFiltreModePaiement('TOUS');
                    setFiltreTicketCaissier('TOUS');
                    setFiltreTicketCaisse('TOUTES');
                    setRecherche('');
                  }}
                  className="text-orange-600 hover:text-orange-700 font-bold text-[9px] underline"
                >
                  Réinitialiser
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Date Début</label>
                <input
                  type="date"
                  disabled={enTrainDeSauvegarder}
                  value={filtreDateDebut}
                  onChange={(e) => setFiltreDateDebut(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[10px] font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Date Fin</label>
                <input
                  type="date"
                  disabled={enTrainDeSauvegarder}
                  value={filtreDateFin}
                  onChange={(e) => setFiltreDateFin(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[10px] font-bold text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Caissier</label>
                <select
                  disabled={enTrainDeSauvegarder}
                  value={filtreTicketCaissier}
                  onChange={(e) => setFiltreTicketCaissier(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[10px] font-bold text-slate-900"
                >
                  <option value="TOUS">Tous les caissiers</option>
                  {optionsCaissiersTickets.map((nomCaissier) => (
                    <option key={nomCaissier} value={nomCaissier}>
                      {nomCaissier}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Caisse</label>
                <select
                  disabled={enTrainDeSauvegarder || aUneSeuleCaisseAutorisee}
                  value={filtreTicketCaisse}
                  onChange={(e) => setFiltreTicketCaisse(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[10px] font-bold text-slate-900 disabled:bg-slate-200 disabled:text-slate-500"
                >
                  {!aUneSeuleCaisseAutorisee && <option value="TOUTES">Toutes les caisses</option>}
                  {(caissesAutoriseesUtilisateur.length > 0 ? caissesAutoriseesUtilisateur : caissesList).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nom_caisse || c.code_caisse || 'CAISSE'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                disabled={enTrainDeSauvegarder}
                value={recherche}
                onChange={(e) => setRecherche(e.target.value.toUpperCase())}
                onFocus={selectionnerToutLeContenu}
                onClick={selectionnerToutLeContenu}
                placeholder={moduleActuel === 'LIVRAISON' ? "RECHERCHER TICKET, LIVREUR OU CAISSIER..." : "RECHERCHER TICKET, CLIENT OU CAISSIER..."}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] w-full focus:outline-none font-extrabold uppercase text-slate-900 placeholder:text-slate-400"
              />
              <select
                disabled={enTrainDeSauvegarder}
                value={filtreModePaiement}
                onChange={(e) => setFiltreModePaiement(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-900 shrink-0"
              >
                <option value="TOUS">Tous modes</option>
                <option value="ESPECES">Espèces</option>
                <option value="MOBILE_MONEY">Mobile Money</option>
                <option value="CARTE">Carte</option>
              </select>
            </div>
          </div>

          {chargement && ventesFiltrees.length === 0 ? (
            <div className="p-4 text-center text-slate-400 text-[10px]">Chargement...</div>
          ) : ventesFiltrees.length === 0 ? (
            <div className="p-4 text-center text-slate-400 bg-white border border-slate-200 rounded-xl text-[10px]">
              Aucun ticket enregistré pour cette période.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-2xs">
                <table className="w-full text-left text-[9.5px] whitespace-nowrap">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[8px] font-black select-none">
                    <tr>
                      <th onClick={() => gererTriTicket('created_at')} className="p-2 cursor-pointer hover:bg-slate-100 transition">
                        Date {rendreFlecheTriTicket('created_at')}
                      </th>
                      <th onClick={() => gererTriTicket('numero_ticket')} className="p-2 cursor-pointer hover:bg-slate-100 transition">
                        N° Ticket {rendreFlecheTriTicket('numero_ticket')}
                      </th>
                      <th onClick={() => gererTriTicket('nom_client')} className="p-2 cursor-pointer hover:bg-slate-100 transition">
                        {moduleActuel === 'LIVRAISON' ? 'Livreur' : 'Client'} {rendreFlecheTriTicket('nom_client')}
                      </th>
                      <th onClick={() => gererTriTicket('total_montant')} className="p-2 text-right cursor-pointer hover:bg-slate-100 transition">
                        Total {rendreFlecheTriTicket('total_montant')}
                      </th>
                      <th className="p-2 text-right">Avancé</th>
                      <th className="p-2 text-right">Reste dû</th>
                      <th onClick={() => gererTriTicket('caissier')} className="p-2 cursor-pointer hover:bg-slate-100 transition">
                        Caissier {rendreFlecheTriTicket('caissier')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ventesAffichees.map((v) => {
                      const nomClientVente = (v.nom_client || (moduleActuel === 'LIVRAISON' ? 'LIVREURS DIVERS' : 'CLIENTS DIVERS')).toUpperCase();
                      const nomCaissierVente = (v.caissier || caissierNomActuel || 'UTILISATEUR').toUpperCase();
                      const totalMontant = Number(v.total_montant || 0);
                      const montantRegle = Number(v.montant_regle ?? totalMontant);
                      const resteDu = Math.max(0, totalMontant - montantRegle);
                      const estCloture = estTicketDejaCloture(v);

                      return (
                        <tr
                          key={v.id}
                          onClick={() => !enTrainDeSauvegarder && setTicketSelectionne(v)}
                          className="hover:bg-slate-50/80 cursor-pointer transition"
                        >
                          <td className="p-2 text-slate-600 font-mono text-[9px] font-bold">
                            {v.created_at ? new Date(v.created_at).toLocaleDateString('fr-FR') : '-'}
                          </td>
                          <td className="p-2 font-mono font-bold text-orange-600">
                            <span className="inline-flex items-center gap-1">
                              {estCloture && (
                                <span
                                  title="Ticket déjà clôturé"
                                  className="inline-flex items-center justify-center bg-amber-100 text-amber-800 border border-amber-300 rounded px-1 py-0.2 text-[8.5px] font-black leading-none"
                                >
                                  🔒
                                </span>
                              )}
                              <span>{formaterNumeroTicket(v.numero_ticket)}</span>
                            </span>
                          </td>
                          <td className="p-2 font-extrabold uppercase text-slate-900 max-w-[120px] truncate" title={nomClientVente}>{nomClientVente}</td>
                          <td className="p-2 text-right font-black text-emerald-700 font-mono">
                            {totalMontant.toLocaleString('fr-FR')}
                          </td>
                          <td className="p-2 text-right font-mono font-bold text-slate-700">
                            {montantRegle.toLocaleString('fr-FR')}
                          </td>
                          <td className="p-2 text-right font-mono font-black text-rose-600">
                            {resteDu > 0 ? resteDu.toLocaleString('fr-FR') : '-'}
                          </td>
                          <td className="p-2 font-extrabold uppercase text-slate-700 max-w-[120px] truncate" title={nomCaissierVente}>
                            {nomCaissierVente}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-2 px-1 text-[10px]">
                <span className="font-bold text-white">
                  Affichage{' '}
                  <strong className="text-white">
                    {indexDebutTickets + 1}–{Math.min(indexFinTickets, ventesFiltrees.length)}
                  </strong>{' '}
                  sur <strong className="text-white">{ventesFiltrees.length}</strong> ticket(s)
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={enTrainDeSauvegarder || pageTicketsSecurisee <= 1}
                    onClick={() => setPageTickets((p) => Math.max(1, p - 1))}
                    className="bg-slate-200 hover:bg-slate-300 disabled:opacity-40 disabled:cursor-not-allowed text-slate-800 font-extrabold px-2.5 py-1 rounded-lg border border-slate-300 transition"
                  >
                    ◀ Précédent
                  </button>

                  <span className="bg-orange-600 text-white font-black px-2.5 py-1 rounded-lg shadow-2xs">
                    Page {pageTicketsSecurisee} / {totalPagesTickets}
                  </span>

                  <button
                    type="button"
                    disabled={enTrainDeSauvegarder || pageTicketsSecurisee >= totalPagesTickets}
                    onClick={() => setPageTickets((p) => Math.min(totalPagesTickets, p + 1))}
                    className="bg-slate-200 hover:bg-slate-300 disabled:opacity-40 disabled:cursor-not-allowed text-slate-800 font-extrabold px-2.5 py-1 rounded-lg border border-slate-300 transition"
                  >
                    Suivant ▶
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {ongletActif === 'journal' && (
        <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
          <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-2 shadow-2xs">
            <span className="font-extrabold text-slate-700 uppercase text-[9px] block border-b border-slate-100 pb-1">
              📊 PARAMÈTRES DU JOURNAL DES VENTES
            </span>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Date Début</label>
                <input
                  type="date"
                  disabled={enTrainDeSauvegarder}
                  value={journalDateDebut}
                  onChange={(e) => setJournalDateDebut(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Date Fin</label>
                <input
                  type="date"
                  disabled={enTrainDeSauvegarder}
                  value={journalDateFin}
                  onChange={(e) => setJournalDateFin(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Caisse</label>
                <select
                  disabled={enTrainDeSauvegarder || aUneSeuleCaisseAutorisee}
                  value={journalCaisseId}
                  onChange={(e) => setJournalCaisseId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-900 disabled:bg-slate-200 disabled:text-slate-500"
                >
                  {!aUneSeuleCaisseAutorisee && <option value="TOUTES">Toutes les caisses</option>}
                  {sourceCaissesPourFiltres.map(c => (
                    <option key={c.id} value={c.id}>{c.nom_caisse}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Caissier</label>
                <select
                  disabled={enTrainDeSauvegarder}
                  value={journalCaissierId}
                  onChange={(e) => setJournalCaissierId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-900"
                >
                  <option value="TOUS">Tous les caissiers</option>
                  {utilisateursList.map(u => (
                    <option key={u.id} value={u.nom_complet || u.email}>{u.nom_complet || u.email}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-2xs">
              <table className="w-full text-left text-[9.5px] whitespace-nowrap">
                <thead className="bg-slate-100 text-slate-700 border-b border-slate-200 uppercase text-[8px] font-black select-none">
                  <tr>
                    <th onClick={() => gererTriJournal('date')} className="p-2 cursor-pointer hover:bg-slate-200 transition">
                      Date {rendreFlecheTriJournal('date')}
                    </th>
                    <th onClick={() => gererTriJournal('numeroTicket')} className="p-2 cursor-pointer hover:bg-slate-200 transition">
                      N° Ticket {rendreFlecheTriJournal('numeroTicket')}
                    </th>
                    <th onClick={() => gererTriJournal('designation')} className="p-2 cursor-pointer hover:bg-slate-200 transition">
                      Articles {rendreFlecheTriJournal('designation')}
                    </th>
                    <th className="p-2 text-center">Qté</th>
                    <th className="p-2 text-right">P.Achat</th>
                    <th className="p-2 text-right">P.Vente</th>
                    <th className="p-2 text-right">Marge</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lignesJournalAffichees.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="p-6 text-center text-slate-400">Aucune vente encaissée enregistrée pour ces critères.</td>
                    </tr>
                  ) : (
                    lignesJournalAffichees.map((ligne, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 transition">
                        <td className="p-2 font-mono text-[9px] text-slate-600">{ligne.date}</td>
                        <td className="p-2 font-mono font-bold text-orange-600">{ligne.numeroTicket}</td>
                        <td className="p-2 font-extrabold uppercase text-slate-900 max-w-[120px] truncate" title={ligne.designation}>{ligne.designation}</td>
                        <td className="p-2 text-center font-bold text-slate-800">{ligne.quantite}</td>
                        <td className="p-2 text-right font-mono text-slate-600">{ligne.prixAchat.toLocaleString('fr-FR')}</td>
                        <td className="p-2 text-right font-mono font-bold text-slate-900">{ligne.prixVente.toLocaleString('fr-FR')}</td>
                        <td className="p-2 text-right font-mono font-black text-emerald-700">{ligne.marge.toLocaleString('fr-FR')}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {limiteJournal < lignesJournalDetails.length && (
              <div className="text-center pt-1 pb-1">
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={chargerPlusJournal}
                  className="bg-slate-200 hover:bg-slate-300 disabled:opacity-50 text-slate-800 font-extrabold px-3 py-1.5 rounded-xl text-[10px] transition shadow-xs border border-slate-300 w-full"
                >
                  📥 Charger 20 lignes de plus ({lignesJournalDetails.length - limiteJournal} restantes)
                </button>
              </div>
            )}
          </div>

          <div className="bg-slate-900 text-white p-3 rounded-xl flex justify-between items-center shadow-xs">
            <div className="space-y-0.5">
              <span className="text-[8.5px] text-slate-400 uppercase font-bold block">TOTAL ENCAISSÉ (VRAIES VENTES) :</span>
              <span className="text-xs font-black font-mono text-white">
                {totalVentesJournalGlobal.toLocaleString('fr-FR')} CFA
              </span>
            </div>
            <div className="space-y-0.5 text-right">
              <span className="text-[8.5px] text-emerald-400 uppercase font-bold block">MARGE DÉGAGÉE :</span>
              <span className="text-xs font-black font-mono text-emerald-400">
                {totalMargeJournalGlobal.toLocaleString('fr-FR')} CFA
              </span>
            </div>
          </div>
        </div>
      )}

      {ongletActif === 'cloture' && (
        <div className="space-y-2.5 overflow-y-auto flex-1 pr-0.5">
          <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-2 shadow-2xs">
            <div className="flex justify-between items-center border-b border-slate-100 pb-1">
              <span className="font-extrabold text-slate-700 uppercase text-[9px]">
                🔐 PARAMÈTRES DE CLÔTURE DE CAISSE (RECETTES NON CLÔTURÉES)
              </span>
              <span className="text-[9px] font-bold bg-orange-100 text-orange-800 px-2 py-0.5 rounded-lg">
                Caisses clôturées ({cloturesList.length})
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Date Début</label>
                <input
                  type="date"
                  disabled={enTrainDeSauvegarder}
                  value={clotureDateDebut}
                  onChange={(e) => setClotureDateDebut(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Date Fin</label>
                <input
                  type="date"
                  disabled={enTrainDeSauvegarder}
                  value={clotureDateFin}
                  onChange={(e) => setClotureDateFin(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Caisse (Facturation) *</label>
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={ouvrirModaleClotureCaisse}
                  className="w-full bg-slate-50 hover:bg-orange-50/50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold text-slate-900 cursor-pointer flex justify-between items-center h-[28px] text-left"
                >
                  <span className="truncate">{clotureCaisseNomSelectionnee}</span>
                  <span className="text-[9px] text-slate-400 shrink-0">🔍</span>
                </button>
              </div>

              <div>
                <label className="block text-[8px] font-bold text-slate-500 uppercase mb-0.5">Caissier *</label>
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={ouvrirModaleClotureCaissier}
                  className="w-full bg-slate-50 hover:bg-orange-50/50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold text-slate-900 cursor-pointer flex justify-between items-center h-[28px] text-left"
                >
                  <span className="truncate">{clotureCaissierNomSelectionne}</span>
                  <span className="text-[9px] text-slate-400 shrink-0">🔍</span>
                </button>
              </div>
            </div>
          </div>

          {(!clotureCaisseId || !clotureCaissierId) ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-center text-amber-800 font-bold text-xs space-y-1">
              <p>⚠️ Veuillez impérativement sélectionner une caisse (facturation) et un caissier pour afficher les recettes et effectuer la clôture.</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-1">
                  <span className="text-[8.5px] text-slate-500 uppercase font-bold block">MONTANT TOTAL FACTURÉ :</span>
                  <span className="text-sm font-black font-mono text-slate-900 block">
                    {totalFactureCloture.toLocaleString('fr-FR')} CFA
                  </span>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-1">
                  <span className="text-[8.5px] text-slate-500 uppercase font-bold block">MONTANT TOTAL ENCAISSÉ :</span>
                  <span className="text-sm font-black font-mono text-emerald-700 block">
                    {totalEncaisseCloture.toLocaleString('fr-FR')} CFA
                  </span>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-1">
                  <span className="text-[8.5px] text-slate-500 uppercase font-bold block">MONTANT ATTENDU :</span>
                  <span className="text-sm font-black font-mono text-blue-700 block">
                    {montantAttenduCloture.toLocaleString('fr-FR')} CFA
                  </span>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-1">
                  <span className="text-[8.5px] text-slate-500 uppercase font-bold block">ÉCART DE CAISSE :</span>
                  <span className={`text-sm font-black font-mono block ${ecartCaisseCloture < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {ecartCaisseCloture.toLocaleString('fr-FR')} CFA
                  </span>
                </div>
              </div>

              <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-3 shadow-2xs">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-2">
                  <div className="w-full sm:w-auto flex-1">
                    <label className="block text-[9px] font-black text-slate-700 uppercase mb-1">Montant réellement versé (Comptage physique) :</label>
                    <input
                      type="number"
                      min="0"
                      disabled={enTrainDeSauvegarder}
                      value={montantReelVerseCloture}
                      onChange={(e) => setMontantReelVerseCloture(e.target.value)}
                      onFocus={selectionnerToutLeContenu}
                      onClick={selectionnerToutLeContenu}
                      placeholder={`EX: ${montantAttenduCloture}`}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono font-bold text-xs text-slate-900"
                    />
                  </div>
                  <div className="w-full sm:w-auto pt-4">
                    <button
                      type="button"
                      disabled={enTrainDeSauvegarder || montantAttenduCloture <= 0}
                      onClick={ouvrirModalCloture}
                      className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black px-5 py-2 rounded-xl text-xs transition shadow-2xs"
                    >
                      🔒 Valider la clôture & Verser
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-2">
            <div className="flex justify-between items-center border-b border-slate-100 pb-1">
              <span className="font-extrabold text-slate-700 uppercase text-[9px]">
                📁 HISTORIQUE DES CAISSES CLÔTURÉES ({cloturesHistoriqueFiltrees.length})
              </span>
              <div className="text-[8.5px] font-bold text-slate-500">
                Filtre actif : {clotureDateDebut} au {clotureDateFin} | Caisse: {clotureCaisseNomSelectionnee} | Caissier: {clotureCaissierNomSelectionne}
              </div>
            </div>

            {cloturesHistoriqueFiltrees.length === 0 ? (
              <p className="text-center text-slate-400 py-6 text-[10px]">Aucune caisse clôturée pour ces critères.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[9.5px] whitespace-nowrap">
                  <thead className="bg-slate-100 text-slate-700 border-b border-slate-200 uppercase text-[8px] font-black">
                    <tr>
                      <th className="p-2">Période</th>
                      <th className="p-2">Caissier</th>
                      <th className="p-2 text-right">Montant Attendu</th>
                      <th className="p-2 text-right">Montant Versé</th>
                      <th className="p-2 text-right">Écart</th>
                      <th className="p-2 text-center">Tickets inclus</th>
                      <th className="p-2 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cloturesHistoriqueFiltrees.map((cl, index) => {
                      const mttAttendu = Number(cl.montant_attendu || 0);
                      const mttVerse = Number(cl.montant_reel_verse || cl.montant_attendu || 0);
                      const ecartVal = Number(cl.ecart_caisse || (mttVerse - mttAttendu));
                      const nomCaissierCloture = (cl.caissier || caissierNomActuel || 'UTILISATEUR').toUpperCase();
                      const cleUniqueLigne = cl.id ? String(cl.id) : `cloture_${cl.date_debut}_${cl.date_fin}_${index}`;

                      return (
                        <tr key={cleUniqueLigne} className="hover:bg-slate-50 transition">
                          <td className="p-2 text-slate-900 font-bold">{cl.date_debut} au {cl.date_fin}</td>
                          <td className="p-2 font-extrabold uppercase text-slate-800 max-w-[130px] truncate" title={nomCaissierCloture}>
                            {nomCaissierCloture}
                          </td>
                          <td className="p-2 text-right font-mono font-bold text-blue-700">{mttAttendu.toLocaleString('fr-FR')} CFA</td>
                          <td className="p-2 text-right font-mono font-black text-emerald-700">{mttVerse.toLocaleString('fr-FR')} CFA</td>
                          <td className={`p-2 text-right font-mono font-bold ${ecartVal < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {ecartVal.toLocaleString('fr-FR')} CFA
                          </td>
                          <td className="p-2 text-center font-bold text-slate-900">{cl.ids_tickets?.length || 0} ticket(s)</td>
                          <td className="p-2 text-center">
                            <button onClick={() => setClotureDetailSelectionnee(cl)} className="bg-slate-900 text-white px-2.5 py-1 rounded-lg font-bold hover:bg-slate-800 transition">
                              🔍 Voir détails
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
{ongletActif === 'proformas' && (
  <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
    <div className="bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2 shadow-2xs">
      <input
        type="text"
        value={rechercheProforma}
        onChange={(e) => setRechercheProforma(e.target.value.toUpperCase())}
        placeholder="RECHERCHER N° PROFORMA OU CLIENT..."
        className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-slate-900"
      />
      <button
        type="button"
        onClick={chargerProformas}
        className="bg-slate-900 text-white font-bold px-3 py-1.5 rounded-lg text-[10px] shrink-0"
      >
        ↻ Actualiser
      </button>
    </div>

    <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-2xs">
      <table className="w-full text-left text-[9.5px] whitespace-nowrap">
        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[8px] font-black">
          <tr>
            <th className="p-2">Date</th>
            <th className="p-2">N° Proforma</th>
            <th className="p-2">Client</th>
            <th className="p-2 text-right">Total TTC</th>
            <th className="p-2 text-center">Statut</th>
            <th className="p-2 text-center">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {(proformas || [])
            .filter((p) => {
              const q = rechercheProforma.trim().toUpperCase();
              if (!q) return true;
              return (
                String(p.numero_proforma || '').toUpperCase().includes(q) ||
                String(p.nom_client || '').toUpperCase().includes(q)
              );
            })
            .map((p) => (
              <tr
  key={p.id}
  onClick={() => setProformaSelectionnee(p)}
  className="hover:bg-amber-50/50 transition cursor-pointer"
>
                <td className="p-2 font-mono text-[9px] text-slate-600">
                  {p.created_at ? new Date(p.created_at).toLocaleDateString('fr-FR') : '-'}
                </td>
                <td className="p-2 font-mono font-bold text-amber-700">{p.numero_proforma}</td>
                <td className="p-2 font-extrabold uppercase text-slate-900">{p.nom_client || 'CLIENTS DIVERS'}</td>
                <td className="p-2 text-right font-mono font-black text-emerald-700">
                  {Number(p.total_ttc || 0).toLocaleString('fr-FR')} F
                </td>
                <td className="p-2 text-center font-bold">{p.statut || 'EN_ATTENTE'}</td>
                <td className="p-2 text-center space-x-1" onClick={(e) => e.stopPropagation()}>
  <button
    type="button"
    onClick={() => setProformaSelectionnee(p)}
    className="bg-slate-900 hover:bg-slate-800 text-white font-black px-2 py-1 rounded-lg text-[9px]"
  >
    Ouvrir
  </button>
  <button
    type="button"
    disabled={enTrainDeSauvegarder || p.statut === 'CONVERTIE'}
    onClick={() => convertirProformaEnFacture(p)}
    className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-black px-2 py-1 rounded-lg text-[9px]"
  >
    Convertir en facture
  </button>
</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  </div>
)}
{proformaSelectionnee && (
  <div
    onClick={() => setProformaSelectionnee(null)}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3"
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200"
    >
      <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
        <span>PROFORMAT — {proformaSelectionnee.numero_proforma}</span>
        <button type="button" onClick={() => setProformaSelectionnee(null)} className="text-slate-300 hover:text-white">
          ✕
        </button>
      </div>

      <div className="p-4 space-y-3 overflow-y-auto">
        <div className="flex justify-between text-[10px] font-bold text-slate-600 border-b border-slate-100 pb-2">
          <span>
            Client :{' '}
            <strong className="uppercase text-slate-900">
              {proformaSelectionnee.nom_client || 'CLIENTS DIVERS'}
            </strong>
          </span>
          <span>
            Statut :{' '}
            <strong className="text-amber-700">{proformaSelectionnee.statut || 'EN_ATTENTE'}</strong>
          </span>
        </div>

        <div className="space-y-1.5 border-b border-slate-100 pb-3">
          {(Array.isArray(proformaSelectionnee.lignes) ? proformaSelectionnee.lignes : []).map((item, i) => (
            <div key={i} className="flex justify-between text-xs py-1 border-b border-slate-50 last:border-b-0">
              <div>
                <span className="font-bold uppercase text-slate-900">{item.designation}</span>
                <span className="text-[10px] text-slate-500 ml-1">x{item.quantite}</span>
              </div>
              <span className="font-mono font-bold text-emerald-700">
                {Number((item.quantite || 1) * (item.prix_unitaire || 0)).toLocaleString('fr-FR')} F
              </span>
            </div>
          ))}
        </div>

        <div className="flex justify-between font-black text-sm text-slate-900">
          <span>Total TTC :</span>
          <span className="font-mono text-emerald-700">
            {Number(proformaSelectionnee.total_ttc || 0).toLocaleString('fr-FR')} F
          </span>
        </div>

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={() => imprimerProforma(proformaSelectionnee)}
            className="flex-1 bg-slate-900 hover:bg-slate-800 text-white font-black py-2 rounded-xl text-[10px]"
          >
            Imprimer PROFORMAT
          </button>
          <button
            type="button"
            disabled={enTrainDeSauvegarder || proformaSelectionnee.statut === 'CONVERTIE'}
            onClick={() => {
              const courante = proformaSelectionnee;
              setProformaSelectionnee(null);
              convertirProformaEnFacture(courante);
            }}
            className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-black py-2 rounded-xl text-[10px]"
          >
            Convertir en facture
          </button>
        </div>
      </div>
    </div>
  </div>
)}
      {afficherModalClotureCaisse && (
        <div
          onClick={() => setAfficherModalClotureCaisse(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200 animate-in fade-in zoom-in duration-200"
          >
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>💼 SÉLECTIONNER LA CAISSE ({caissesClotureDisponibles.length})</span>
              <button type="button" onClick={() => setAfficherModalClotureCaisse(false)} className="text-slate-300 hover:text-white cursor-pointer">✕</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <input
                type="text"
                autoFocus
                disabled={enTrainDeSauvegarder}
                value={rechercheClotureCaisseInput}
                onChange={(e) => setRechercheClotureCaisseInput(e.target.value.toUpperCase())}
                onFocus={selectionnerToutLeContenu}
                onClick={selectionnerToutLeContenu}
                placeholder="RECHERCHER UNE CAISSE (NOM OU CODE)..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none font-extrabold uppercase text-slate-900 placeholder:text-slate-400 shadow-inner"
              />
              <div className="space-y-1.5 pt-1">
                {caissesClotureDisponibles.length === 0 ? (
                  <p className="text-center text-slate-400 py-6 text-xs">
                    Aucune caisse trouvée pour l'entreprise [{entrepriseId}] / module [{moduleActuel}].
                  </p>
                ) : (
                  caissesClotureDisponibles.map((c) => {
                    const nomC = c.nom_caisse || c.code_caisse || 'CAISSE';
                    const codeC = c.code_caisse ? `[${c.code_caisse}] ` : '';
                    const natC = c.nature || 'CAISSE';
                    return (
                      <div
                        key={c.id}
                        onClick={() => {
                          if (enTrainDeSauvegarder) return;
                          setClotureCaisseId(c.id);
                          setClotureCaisseNomSelectionnee(`${codeC}${nomC}`);
                          setAfficherModalClotureCaisse(false);
                        }}
                        className="p-3 bg-slate-50 hover:bg-orange-50 border border-slate-200 rounded-xl flex justify-between items-center cursor-pointer transition shadow-2xs"
                      >
                        <div>
                          <p className="font-extrabold uppercase text-slate-900 text-xs">{codeC}{nomC}</p>
                          <span className="text-[8.5px] bg-orange-100 text-orange-800 px-2 py-0.5 rounded-md font-bold">{natC}</span>
                        </div>
                        <span className="font-bold text-orange-600 text-xs bg-orange-100 px-2.5 py-1 rounded-lg">Sélectionner</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {afficherModalClotureCaissier && (
        <div
          onClick={() => setAfficherModalClotureCaissier(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200 animate-in fade-in zoom-in duration-200"
          >
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>👤 SÉLECTIONNER LE CAISSIER ({caissiersClotureDisponibles.length})</span>
              <button type="button" onClick={() => setAfficherModalClotureCaissier(false)} className="text-slate-300 hover:text-white cursor-pointer">✕</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <input
                type="text"
                autoFocus
                disabled={enTrainDeSauvegarder}
                value={rechercheClotureCaissierInput}
                onChange={(e) => setRechercheClotureCaissierInput(e.target.value.toUpperCase())}
                onFocus={selectionnerToutLeContenu}
                onClick={selectionnerToutLeContenu}
                placeholder="RECHERCHER UN CAISSIER..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none font-extrabold uppercase text-slate-900 placeholder:text-slate-400 shadow-inner"
              />
              <div className="space-y-1.5 pt-1">
                {caissiersClotureDisponibles.length === 0 ? (
                  <p className="text-center text-slate-400 py-6 text-xs">Aucun caissier trouvé.</p>
                ) : (
                  caissiersClotureDisponibles.map((u, idx) => {
                const nomBrut =
                  u.nom_complet ||
                  u.nomComplet ||
                  u.full_name ||
                  u.nom ||
                  u.username ||
                  u.email ||
                  u.telephone ||
                  `CAISSIER ${idx + 1}`;
                const nomU = String(nomBrut).trim().toUpperCase();
                const roleU = (u.nom_role || u.role || 'CAISSIER').toUpperCase();
                return (
                  <div
                    key={u.id ?? u.email ?? idx}
                    onClick={() => {
                      if (enTrainDeSauvegarder) return;
                      setClotureCaissierId(u.id ?? nomU);
                      setClotureCaissierNomSelectionne(nomU);
                      setAfficherModalClotureCaissier(false);
                    }}
                    className="p-3 bg-slate-50 hover:bg-orange-50 border border-slate-200 rounded-xl flex justify-between items-center cursor-pointer transition shadow-2xs"
                  >
                    <div>
                      <p className="font-extrabold uppercase text-slate-900 text-xs">{nomU}</p>
                      <span className="text-[8.5px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded-md font-bold">{roleU}</span>
                    </div>
                    <span className="font-bold text-orange-600 text-xs bg-orange-100 px-2.5 py-1 rounded-lg">Sélectionner</span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  )}

  {afficherModalPaiement && (
    <div
      onClick={() => setAfficherModalPaiement(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-xs rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200 animate-in fade-in zoom-in duration-200"
      >
        <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
          <span>💳 MODE DE PAIEMENT</span>
          <button
            type="button"
            onClick={() => setAfficherModalPaiement(false)}
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div className="p-3 space-y-1.5">
          {['ESPECES', 'MOBILE_MONEY', 'CARTE'].map((mode) => (
            <div
              key={mode}
              onClick={() => {
                setModePaiementTicket(mode);
                setAfficherModalPaiement(false);
              }}
              className={`p-2.5 rounded-xl border flex justify-between items-center cursor-pointer transition ${
                modePaiementTicket === mode
                  ? 'bg-orange-50 border-orange-500 text-orange-800 shadow-2xs'
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <span className="font-extrabold text-xs">
                {mode === 'ESPECES' ? 'Espèces' : mode === 'MOBILE_MONEY' ? 'Mobile Money' : 'Carte'}
              </span>
              {modePaiementTicket === mode && (
                <span className="text-orange-600 font-black text-sm">✓</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )}

      {afficherModalReglement && (
        <div
          onClick={fermerModaleReglement}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200 animate-in fade-in zoom-in duration-200"
          >
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>💰 TYPE DE RÈGLEMENT</span>
              <button type="button" onClick={fermerModaleReglement} className="text-slate-300 hover:text-white">✕</button>
            </div>

            <div className="p-3 space-y-2">
              {[
                { val: 'COMPTANT', label: 'Comptant (Payé en totalité)' },
                { val: 'CREDIT', label: 'Crédit (Impayé / Facture à terme)' },
                { val: 'AVANCE', label: 'Avance (Paiement partiel)' }
              ].map((reg) => {
                const estActif =
                  reg.val === 'AVANCE'
                    ? zoneAvanceOuverteModal || typeReglementVente === 'AVANCE'
                    : typeReglementVente === reg.val && !zoneAvanceOuverteModal;

                return (
                  <div
                    key={reg.val}
                    onClick={() => {
                      if (reg.val === 'AVANCE') {
                        setTypeReglementVente('AVANCE');
                        setZoneAvanceOuverteModal(true);
                        setMontantAvanceDraft(
                          montantAvance > 0 ? String(Math.min(totalFinal, Number(montantAvance))) : ''
                        );
                        return;
                      }
                      setTypeReglementVente(reg.val);
                      setMontantAvance(0);
                      setMontantAvanceDraft('');
                      fermerModaleReglement();
                    }}
                    className={`p-2.5 rounded-xl border flex justify-between items-center cursor-pointer transition ${
                      estActif
                        ? 'bg-orange-50 border-orange-500 text-orange-800 shadow-2xs'
                        : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="font-extrabold text-xs">{reg.label}</span>
                    {estActif && <span className="text-orange-600 font-black text-sm">✓</span>}
                  </div>
                );
              })}

              {zoneAvanceOuverteModal && (
                <div className="mt-2 p-3 rounded-xl bg-amber-50/90 border border-amber-300 space-y-2.5">
                  <div className="flex justify-between items-center text-[10.5px]">
                    <span className="font-extrabold text-slate-600 uppercase">Montant initial facture</span>
                    <span className="font-mono font-black text-slate-900 text-xs">
                      {totalFinal.toLocaleString('fr-FR')} CFA
                    </span>
                  </div>

                  <div>
                    <label className="block text-[9.5px] font-black text-slate-700 uppercase mb-1">
                      Montant avancé (CFA) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={totalFinal}
                      autoFocus
                      value={montantAvanceDraft}
                      onChange={(e) => setMontantAvanceDraft(e.target.value)}
                      onFocus={selectionnerToutLeContenu}
                      onClick={selectionnerToutLeContenu}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          validerAvanceDansModal();
                        }
                      }}
                      placeholder={`Max ${totalFinal.toLocaleString('fr-FR')}`}
                      className={`w-full bg-white border rounded-lg px-2.5 py-1.5 text-right font-mono font-black text-xs text-slate-900 focus:outline-none ${
                        avanceDepasseTotalModal ? 'border-rose-500 ring-1 ring-rose-400' : 'border-orange-400 focus:border-orange-600'
                      }`}
                    />
                    {avanceDepasseTotalModal && (
                      <p className="text-[9px] font-bold text-rose-600 mt-1">
                        Dépasse le montant initial ({totalFinal.toLocaleString('fr-FR')} CFA).
                      </p>
                    )}
                  </div>

                  <div className="flex justify-between items-center pt-1.5 border-t border-amber-200/80 text-[10.5px]">
                    <span className="font-extrabold text-slate-700 uppercase">Reliquat (Reste dû)</span>
                    <span className={`font-mono font-black text-xs ${reliquatDraftModal > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                      {reliquatDraftModal.toLocaleString('fr-FR')} CFA
                    </span>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={fermerModaleReglement}
                      className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-1.5 rounded-xl text-[10px]"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={validerAvanceDansModal}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-1.5 rounded-xl text-[10px] shadow-2xs"
                    >
                      Valider l’avance
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {afficherModalCaisse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>💼 SÉLECTIONNER LA CAISSE ({caissesFiltrees.length})</span>
              <button onClick={() => setAfficherModalCaisse(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <input
                type="text"
                autoFocus
                value={rechercheCaisseInput}
                onChange={(e) => setRechercheCaisseInput(e.target.value.toUpperCase())}
                onFocus={selectionnerToutLeContenu}
                onClick={selectionnerToutLeContenu}
                placeholder="RECHERCHER UNE CAISSE..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none font-extrabold uppercase text-slate-900 placeholder:text-slate-400 shadow-inner"
              />
              <div className="space-y-1.5 pt-1">
                {caissesFiltrees.length === 0 ? (
                  <p className="text-center text-slate-400 py-6 text-xs">Aucune caisse autorisée disponible.</p>
                ) : (
                  caissesFiltrees.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => selectionnerCaisseModale(c)}
                      className="p-3 bg-slate-50 hover:bg-orange-50 border border-slate-200 rounded-xl flex justify-between items-center cursor-pointer transition shadow-2xs"
                    >
                      <div>
                        <p className="font-extrabold uppercase text-slate-900 text-xs">{c.nom_caisse}</p>
                        <span className="text-[8.5px] bg-orange-100 text-orange-800 px-2 py-0.5 rounded-md font-bold">{c.code_caisse || 'CAISSE'}</span>
                      </div>
                      <span className="font-bold text-orange-600 text-xs bg-orange-100 px-2.5 py-1 rounded-lg">Sélectionner</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {afficherModalCaissier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>👤 SÉLECTIONNER LE CAISSIER ({caissiersFiltres.length})</span>
              <button onClick={() => setAfficherModalCaissier(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <input
                type="text"
                autoFocus
                value={rechercheCaissierInput}
                onChange={(e) => setRechercheCaissierInput(e.target.value.toUpperCase())}
                onFocus={selectionnerToutLeContenu}
                onClick={selectionnerToutLeContenu}
                placeholder="RECHERCHER UN CAISSIER..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none font-extrabold uppercase text-slate-900 placeholder:text-slate-400 shadow-inner"
              />
              <div className="space-y-1.5 pt-1">
                {caissiersFiltres.length === 0 ? (
                  <p className="text-center text-slate-400 py-6 text-xs">Aucun caissier trouvé.</p>
                ) : (
                  caissiersFiltres.map((u) => (
                    <div
                      key={u.id}
                      onClick={() => selectionnerCaissierModale(u)}
                      className="p-3 bg-slate-50 hover:bg-orange-50 border border-slate-200 rounded-xl flex justify-between items-center cursor-pointer transition shadow-2xs"
                    >
                      <div>
                        <p className="font-extrabold uppercase text-slate-900 text-xs">{(u.nom_complet || u.email || 'UTILISATEUR').toUpperCase()}</p>
                        <span className="text-[8.5px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded-md font-bold">{u.nom_role || 'CAISSIER'}</span>
                      </div>
                      <span className="font-bold text-orange-600 text-xs bg-orange-100 px-2.5 py-1 rounded-lg">Sélectionner</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {afficherModalDepot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>📦 SÉLECTIONNER LE DÉPÔT ({depotsFiltres.length})</span>
              <button onClick={() => setAfficherModalDepot(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <input
                type="text"
                autoFocus
                value={rechercheDepotInput}
                onChange={(e) => setRechercheDepotInput(e.target.value.toUpperCase())}
                onFocus={selectionnerToutLeContenu}
                onClick={selectionnerToutLeContenu}
                placeholder="RECHERCHER UN DÉPÔT..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none font-extrabold uppercase text-slate-900 placeholder:text-slate-400 shadow-inner"
              />
              <div className="space-y-1.5 pt-1">
                {depotsFiltres.length === 0 ? (
                  <p className="text-center text-slate-400 py-6 text-xs">Aucun dépôt autorisé disponible.</p>
                ) : (
                  depotsFiltres.map((d) => {
                    const idDepot = getDepotIdVal(d);
                    const nomDepot = getDepotNomVal(d);
                    const estDefaut =
                      (depotDefautUserId && idDepot === String(depotDefautUserId)) ||
                      d.est_depot_par_defaut === true ||
                      d.Est_Depot_Par_Defaut === true;
                    return (
                      <div
                        key={idDepot}
                        onClick={() => selectionnerDepotModale(d)}
                        className="p-3 bg-slate-50 hover:bg-orange-50 border border-slate-200 rounded-xl flex justify-between items-center cursor-pointer transition shadow-2xs"
                      >
                        <div>
                          <p className="font-extrabold uppercase text-slate-900 text-xs">{nomDepot}</p>
                          <span className={`text-[8.5px] px-2 py-0.5 rounded-md font-bold ${estDefaut ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                            {estDefaut ? 'Dépôt par défaut (Facturation)' : 'Dépôt stockage'}
                          </span>
                        </div>
                        <span className="font-bold text-orange-600 text-xs bg-orange-100 px-2.5 py-1 rounded-lg">Sélectionner</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {afficherModalClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>👥 {moduleActuel === 'LIVRAISON' ? 'SÉLECTIONNER UN LIVREUR' : 'SÉLECTIONNER UN CLIENT'} ({clientsFiltres.length})</span>
              <button onClick={() => setAfficherModalClient(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <input
                type="text"
                autoFocus
                value={rechercheClientInput}
                onChange={(e) => setRechercheClientInput(e.target.value.toUpperCase())}
                onFocus={selectionnerToutLeContenu}
                onClick={selectionnerToutLeContenu}
                placeholder={moduleActuel === 'LIVRAISON' ? "RECHERCHER UN LIVREUR..." : "RECHERCHER UN CLIENT..."}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none font-extrabold uppercase text-slate-900 placeholder:text-slate-400 shadow-inner"
              />
              <div className="space-y-1.5 pt-1">
                {clientsFiltres.length === 0 ? (
                  <p className="text-center text-slate-400 py-6 text-xs">Aucun résultat trouvé.</p>
                ) : (
                  clientsFiltres.map((c) => {
                    const nomClient = (c.nom_client || c.nom || c.libelle || c.raison_sociale || 'CLIENTS DIVERS').toUpperCase();
                    return (
                      <div
                        key={c.id}
                        onClick={() => selectionnerClient(c)}
                        className="p-3 bg-slate-50 hover:bg-orange-50 border border-slate-200 rounded-xl flex justify-between items-center cursor-pointer transition shadow-2xs"
                      >
                        <div>
                          <p className="font-extrabold uppercase text-slate-900 text-xs">{nomClient}</p>
                          <p className="text-[9px] text-slate-500 font-bold">{c.telephone || 'Sans téléphone'}</p>
                        </div>
                        <span className="font-bold text-orange-600 text-xs bg-orange-100 px-2.5 py-1 rounded-lg">Sélectionner</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {afficherModalArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>📦 AJOUTER UN ARTICLE ({articlesFiltres.length})</span>
              <button onClick={() => { setAfficherModalArticle(false); setLimiteArticlesModal(20); }} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <input
                type="text"
                autoFocus
                value={rechercheArticleInput}
                onChange={(e) => { setSearchArticleInput(e.target.value.toUpperCase()); setLimiteArticlesModal(20); }}
                onFocus={selectionnerToutLeContenu}
                onClick={selectionnerToutLeContenu}
                placeholder="RECHERCHER UN ARTICLE..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none font-extrabold uppercase text-slate-900 placeholder:text-slate-400 shadow-inner"
              />
              <div className="space-y-1.5 pt-1">
                {articlesFiltresModalAffiches.length === 0 ? (
                  <p className="text-center text-slate-400 py-6 text-xs">Aucun article trouvé.</p>
                ) : (
                  articlesFiltresModalAffiches.map((art) => {
                    const artId = art.id_article || art.id;
                    const artDes = (art.Designation || art.nom || '').toUpperCase();
                    const artPrix = getPrixArticlePourCaisse(art, caisseId);
                    const estSuivi = articleEstSuiviEnStock(art);
                    const artStock = estSuivi ? getStockReelArticle(art) : 999999;
                    const estEpuise = estSuivi && artStock <= 0;

                    return (
                      <div
                        key={artId}
                        onClick={() => !estEpuise && ajouterAuPanier(art)}
                        className={`p-3 border rounded-xl flex justify-between items-center transition shadow-2xs ${
                          estEpuise ? 'bg-slate-100 opacity-60 cursor-not-allowed border-slate-200' : 'bg-slate-50 hover:bg-orange-50 border-slate-200 cursor-pointer'
                        }`}
                      >
                        <div>
                          <p className={`font-extrabold uppercase text-xs ${estEpuise ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{artDes}</p>
                          <p className="text-[9.5px] font-bold text-slate-500">
                            {estSuivi ? `Stock dépôt : ${artStock} ${estEpuise ? '(Épuisé)' : ''}` : 'Service / Libre'}
                          </p>
                        </div>
                        <span className={`font-black font-mono text-xs ${estEpuise ? 'text-slate-400' : 'text-emerald-700'}`}>
                          {artPrix.toLocaleString('fr-FR')} F
                        </span>
                      </div>
                    );
                  })
                )}
                {limiteArticlesModal < articlesFiltres.length && (
                  <button
                    type="button"
                    onClick={() => setLimiteArticlesModal(prev => prev + 20)}
                    className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-[10px] transition"
                  >
                    Voir 20 articles de plus ({articlesFiltres.length - limiteArticlesModal} restants)
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {afficherModalAttente && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>📂 TICKETS EN ATTENTE ({ticketsEnAttente.length})</span>
              <button onClick={() => setAfficherModalAttente(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-2 overflow-y-auto">
              {ticketsEnAttente.length === 0 ? (
                <p className="text-center text-slate-400 py-8 text-xs">Aucun ticket en attente.</p>
              ) : (
                ticketsEnAttente.map((t) => {
                  const totalT = t.panier.reduce((acc, item) => acc + item.quantite * Number(item.prix_unitaire || 0), 0);
                  return (
                    <div key={t.idAttente} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex justify-between items-center shadow-2xs">
                      <div>
                        <p className="font-mono font-bold text-orange-600 text-xs">{t.numeroTicket} <span className="text-[9px] text-slate-400 ml-1">({t.date})</span></p>
                        <p className="font-extrabold uppercase text-slate-900 text-xs mt-0.5">{t.client}</p>
                        <p className="font-black text-emerald-700 font-mono text-xs mt-0.5">{totalT.toLocaleString('fr-FR')} F</p>
                      </div>
                      <button onClick={() => rappelerTicket(t)} className="bg-sky-600 hover:bg-sky-500 text-white font-black px-3 py-1.5 rounded-lg text-[10px] shadow-xs">
                        Rappeler
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {afficherModalSuccesTicket && ticketDernierValide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200 text-center">
            <div className="p-4 bg-emerald-600 text-white font-black text-xs">
              ✅ VENTE ENREGISTRÉE AVEC SUCCÈS
            </div>
            <div className="p-4 space-y-2.5">
              <div className="bg-amber-50 border-2 border-orange-400 rounded-2xl py-2.5 px-3 shadow-inner">
                <p className="text-[9.5px] font-extrabold text-slate-600 uppercase tracking-wider">
                  N° TICKET À RECOPIER
                </p>
                <p className="text-3xl font-black font-mono text-orange-600 tracking-wider leading-tight mt-0.5 select-all">
                  {formaterNumeroTicket(ticketDernierValide.numero_ticket)}
                </p>
              </div>
              <p className="text-xs font-extrabold text-slate-700 uppercase">
                Client : {ticketDernierValide.nom_client}
              </p>
              <p className="text-lg font-black text-emerald-700 font-mono">
                Total : {Number(ticketDernierValide.total_montant || 0).toLocaleString('fr-FR')} CFA
              </p>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 text-left">
                <label className="block text-[8.5px] font-extrabold text-slate-500 uppercase mb-1">Format d'impression :</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => changerFormatImpression('TICKET_80')}
                    className={`py-1.5 rounded-lg text-[9.5px] font-black border transition ${
                      formatImpression === 'TICKET_80' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    🧾 Ticket 80mm
                  </button>
                  <button
                    type="button"
                    onClick={() => changerFormatImpression('A4')}
                    className={`py-1.5 rounded-lg text-[9.5px] font-black border transition ${
                      formatImpression === 'A4' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    📄 Format A4
                  </button>
                </div>
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => declencherImpressionSecurisee(ticketDernierValide, { retourVente: true })}
                  className="flex-1 bg-slate-900 hover:bg-slate-800 text-white font-black py-2 rounded-xl text-[10px] transition"
                >
                  🖨️ Imprimer le ticket
                </button>
                <button
                  type="button"
                  onClick={() => {
  setAfficherModalSuccesTicket(false);
  setTicketSelectionne(null);
  setOngletActif('vente');
}}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2 rounded-xl text-[10px] transition"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {ticketSelectionne && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>🧾 TICKET #{formaterNumeroTicket(ticketSelectionne.numero_ticket)}</span>
              <button onClick={() => setTicketSelectionne(null)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="flex justify-between text-[10px] font-bold text-slate-600 border-b border-slate-100 pb-2">
                <span>Client : <strong className="text-slate-900 uppercase">{ticketSelectionne.nom_client}</strong></span>
                <span>{ticketSelectionne.created_at ? new Date(ticketSelectionne.created_at).toLocaleDateString('fr-FR') : '-'}</span>
              </div>
              <div className="space-y-1.5 border-b border-slate-100 pb-3">
                {Array.isArray(ticketSelectionne.details_articles) && ticketSelectionne.details_articles.map((item, i) => (
                  <div key={i} className="flex justify-between text-xs py-1 border-b border-slate-50 last:border-b-0">
                    <div>
                      <span className="font-bold uppercase text-slate-900">{item.designation}</span>
                      <span className="text-[10px] text-slate-500 ml-1">x{item.quantite}</span>
                    </div>
                    <span className="font-mono font-bold text-emerald-700">{Number(item.quantite * (item.prix_unitaire || item.prix_vente || 0)).toLocaleString('fr-FR')} F</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between font-black text-sm text-slate-900">
                <span>Total :</span>
                <span className="font-mono text-emerald-700">{Number(ticketSelectionne.total_montant || 0).toLocaleString('fr-FR')} F</span>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex items-center justify-between gap-2">
                <span className="text-[9px] font-extrabold text-slate-600 uppercase">Format impression :</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => changerFormatImpression('TICKET_80')}
                    className={`px-2 py-1 rounded-lg text-[9px] font-black border transition ${
                      formatImpression === 'TICKET_80' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    80mm
                  </button>
                  <button
                    type="button"
                    onClick={() => changerFormatImpression('A4')}
                    className={`px-2 py-1 rounded-lg text-[9px] font-black border transition ${
                      formatImpression === 'A4' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    A4
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  onClick={() => declencherImpressionSecurisee(ticketSelectionne, { retourVente: false })}
                  className="flex-1 bg-slate-900 text-white font-black py-2 rounded-xl text-[10px] hover:bg-slate-800 transition"
                >
                  🖨️ Imprimer ({formatImpression === 'A4' ? 'A4' : '80mm'})
                </button>

                {!estTicketDejaCloture(ticketSelectionne) && (
                  <button
                    onClick={() => ouvrirModificationTicket(ticketSelectionne)}
                    className="flex-1 bg-blue-600 text-white font-black py-2 rounded-xl text-[10px] hover:bg-blue-500 transition"
                  >
                    ✏️ Modifier
                  </button>
                )}

                {Number(ticketSelectionne.montant_regle ?? ticketSelectionne.total_montant) < Number(ticketSelectionne.total_montant) && (
                  <button
                    onClick={() => declencherReglementFacture(ticketSelectionne)}
                    className="flex-1 bg-orange-600 text-white font-black py-2 rounded-xl text-[10px] hover:bg-orange-500 transition"
                  >
                    💰 Régler
                  </button>
                )}

                {!estTicketDejaCloture(ticketSelectionne) && (
                  <button
                    onClick={() => declencherSuppressionTicket(ticketSelectionne)}
                    className="flex-1 bg-rose-600 text-white font-black py-2 rounded-xl text-[10px] hover:bg-rose-500 transition"
                  >
                    🗑️ Supprimer
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {ticketEnEdition && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh] border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>✏️ MODIFIER TICKET #{formaterNumeroTicket(ticketEnEdition.numero_ticket)}</span>
              <button
                type="button"
                disabled={enTrainDeSauvegarder}
                onClick={() => {
                  setTicketEnEdition(null);
                  setArticlesEditionTicket([]);
                  setAfficherModalAjoutArticleEdition(false);
                }}
                className="text-slate-300 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={sauvegarderModificationTicket} className="p-4 space-y-3 overflow-y-auto flex-1">
              <div className="flex justify-between items-center text-[10px] font-bold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <span>Client : <strong className="uppercase text-slate-900">{ticketEnEdition.nom_client || 'CLIENTS DIVERS'}</strong></span>
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={() => {
                    setRechercheArticleEditionInput('');
                    setAfficherModalAjoutArticleEdition(true);
                  }}
                  className="bg-orange-600 hover:bg-orange-500 text-white font-black px-2.5 py-1 rounded-lg text-[9.5px] transition"
                >
                  + Ajouter article
                </button>
              </div>

              <div className="space-y-2">
                {articlesEditionTicket.map((ligne, idx) => (
                  <div key={`${ligne.id}_${idx}`} className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                    <div className="flex justify-between items-center gap-2">
                      <span className="font-extrabold uppercase text-[10.5px] text-slate-900 truncate">{ligne.designation}</span>
                      <button
                        type="button"
                        disabled={enTrainDeSauvegarder}
                        onClick={() => supprimerLigneEditionTicket(idx)}
                        className="text-rose-600 hover:text-rose-700 font-black text-[10px] px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2 items-center text-[10px]">
                      <div>
                        <label className="block text-[8px] font-bold text-slate-500 uppercase">Qté</label>
                        <input
                          type="number"
                          min="1"
                          disabled={enTrainDeSauvegarder}
                          value={ligne.quantite}
                          onChange={(e) => modifierLigneEditionTicket(idx, 'quantite', e.target.value)}
                          onFocus={selectionnerToutLeContenu}
                          onClick={selectionnerToutLeContenu}
                          className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 font-mono font-bold text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[8px] font-bold text-slate-500 uppercase">P.U (CFA)</label>
                        <input
                          type="number"
                          min="0"
                          disabled={enTrainDeSauvegarder}
                          value={ligne.prix_unitaire}
                          onChange={(e) => modifierLigneEditionTicket(idx, 'prix_unitaire', e.target.value)}
                          onFocus={selectionnerToutLeContenu}
                          onClick={selectionnerToutLeContenu}
                          className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 font-mono font-bold text-slate-900"
                        />
                      </div>
                      <div className="text-right">
                        <span className="block text-[8px] font-bold text-slate-500 uppercase">Sous-total</span>
                        <span className="font-mono font-black text-emerald-700">
                          {Number(ligne.quantite * ligne.prix_unitaire).toLocaleString('fr-FR')} F
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between items-center bg-slate-900 text-white rounded-xl px-3 py-2.5 text-xs font-black">
                <span>Nouveau Total :</span>
                <span className="font-mono text-emerald-400">{totalEditionCalcule.toLocaleString('fr-FR')} CFA</span>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={() => {
                    setTicketEnEdition(null);
                    setArticlesEditionTicket([]);
                    setAfficherModalAjoutArticleEdition(false);
                  }}
                  className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2 rounded-xl text-[10px]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={enTrainDeSauvegarder}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2 rounded-xl text-[10px]"
                >
                  {enTrainDeSauvegarder ? 'Enregistrement...' : 'Enregistrer les modifications'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {afficherModalAjoutArticleEdition && ticketEnEdition && (
        <div
          onClick={() => setAfficherModalAjoutArticleEdition(false)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-xs p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh] border border-slate-200"
          >
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>📦 AJOUTER UN ARTICLE AU TICKET ({articlesFiltresEdition.length})</span>
              <button
                type="button"
                onClick={() => setAfficherModalAjoutArticleEdition(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-3 space-y-2.5 overflow-y-auto">
              <input
                type="text"
                autoFocus
                value={rechercheArticleEditionInput}
                onChange={(e) => setRechercheArticleEditionInput(e.target.value.toUpperCase())}
                onFocus={selectionnerToutLeContenu}
                onClick={selectionnerToutLeContenu}
                placeholder="RECHERCHER UN ARTICLE..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-extrabold uppercase text-slate-900 focus:outline-none focus:border-orange-500"
              />
              <div className="space-y-1.5">
                {articlesFiltresEdition.length === 0 ? (
                  <p className="text-center text-slate-400 py-6 text-xs">Aucun article trouvé.</p>
                ) : (
                  articlesFiltresEdition.slice(0, 40).map((art) => {
                    const artId = art.id_article ?? art.id;
                    const artDes = (art.Designation || art.nom || 'ARTICLE').toUpperCase();
                    const artPrix = getPrixArticlePourCaisse(art, ticketEnEdition?.id_caisse || caisseId);
                    const estSuivi = articleEstSuiviEnStock(art);
                    const artStock = estSuivi ? getStockReelArticle(art) : 999999;
                    const estEpuise = estSuivi && artStock <= 0;
                    return (
                      <div
                        key={artId}
                        onClick={() => !estEpuise && ajouterArticleDepuisModaleEdition(art)}
                        className={`p-2.5 border rounded-xl flex justify-between items-center transition ${
                          estEpuise
                            ? 'bg-slate-100 opacity-60 cursor-not-allowed border-slate-200'
                            : 'bg-slate-50 hover:bg-orange-50 border-slate-200 cursor-pointer'
                        }`}
                      >
                        <div>
                          <p className={`font-extrabold uppercase text-xs ${estEpuise ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                            {artDes}
                          </p>
                          <p className="text-[9px] font-bold text-slate-500">
                            {estSuivi ? `Stock dépôt : ${artStock}` : 'Service / Libre'}
                          </p>
                        </div>
                        <span className={`font-mono font-black text-xs ${estEpuise ? 'text-slate-400' : 'text-emerald-700'}`}>
                          {artPrix.toLocaleString('fr-FR')} F
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {afficherModalAuthSuppression && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200">
            <div className="p-3 bg-rose-700 text-white flex justify-between items-center text-[11px] font-black">
              <span>🔒 AUTORISATION SUPPRESSION TICKET</span>
              <button onClick={() => { setAfficherModalAuthSuppression(false); setTicketEnCoursDeSuppression(null); }} className="text-rose-200 hover:text-white">✕</button>
            </div>
            <form onSubmit={verifierEtExecuterSuppressionAdmin} className="p-4 space-y-3">
              <p className="text-[10px] text-slate-600 font-bold">
                La suppression d'un ticket validé et la restitution du stock nécessitent les identifiants d'un <strong>Administrateur</strong> ou <strong>Superviseur</strong>.
              </p>

              <div>
                <label className="block text-[9px] font-black text-slate-700 uppercase mb-1">Email Superviseur / Admin *</label>
                <input
                  type="email"
                  required
                  value={adminEmailAuth}
                  onChange={(e) => setAdminEmailAuth(e.target.value)}
                  onFocus={selectionnerToutLeContenu}
                  onClick={selectionnerToutLeContenu}
                  placeholder="admin@exemple.com"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[9px] font-black text-slate-700 uppercase mb-1">Mot de passe *</label>
                <input
                  type="password"
                  required
                  value={adminPasswordAuth}
                  onChange={(e) => setAdminPasswordAuth(e.target.value)}
                  onFocus={selectionnerToutLeContenu}
                  onClick={selectionnerToutLeContenu}
                  placeholder="••••••••"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-900"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={() => { setAfficherModalAuthSuppression(false); setTicketEnCoursDeSuppression(null); }}
                  className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2 rounded-xl text-[10px]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={enTrainDeSauvegarder}
                  className="flex-1 bg-rose-600 hover:bg-rose-500 text-white font-black py-2 rounded-xl text-[10px]"
                >
                  {enTrainDeSauvegarder ? 'Vérification...' : 'Confirmer la suppression'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {afficherModalVersementCloture && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>🏦 VERSEMENT DE CLÔTURE</span>
              <button onClick={() => setAfficherModalVersementCloture(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <form onSubmit={validerClotureCaisseEtVerser} className="p-4 space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1 text-[10px]">
                <div className="flex justify-between font-bold text-slate-600">
                  <span>Caissier :</span>
                  <strong className="text-slate-900 uppercase">{clotureCaissierId}</strong>
                </div>
                <div className="flex justify-between font-bold text-slate-600">
                  <span>Période :</span>
                  <strong className="text-slate-900">{clotureDateDebut} au {clotureDateFin}</strong>
                </div>
                <div className="flex justify-between font-bold text-slate-600">
                  <span>Montant Attendu :</span>
                  <strong className="font-mono text-blue-700">{montantAttenduCloture.toLocaleString('fr-FR')} CFA</strong>
                </div>
                <div className="flex justify-between font-black text-xs text-slate-900 pt-1 border-t border-slate-200">
                  <span>Montant à verser :</span>
                  <strong className="font-mono text-emerald-700">{montantReelClotureNum.toLocaleString('fr-FR')} CFA</strong>
                </div>
              </div>

              <div>
                <label className="block text-[9px] font-black text-slate-700 uppercase mb-1">Caisse Principale de destination *</label>
                <div
                  onClick={() => setAfficherModalDestVersement(true)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-900 cursor-pointer flex justify-between items-center"
                >
                  <span className="truncate">{caisseDestinationNomSelectionnee}</span>
                  <span className="text-[10px] text-slate-400">▼</span>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={() => setAfficherModalVersementCloture(false)}
                  className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2 rounded-xl text-[10px]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={enTrainDeSauvegarder}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2 rounded-xl text-[10px]"
                >
                  {enTrainDeSauvegarder ? 'Versement...' : 'Confirmer & Verser'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {afficherModalDestVersement && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-xs rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh] border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>🏦 CAISSE PRINCIPALE ({caissesPrincipalesVersementList.length})</span>
              <button onClick={() => setAfficherModalDestVersement(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-3 space-y-1.5 overflow-y-auto">
              {caissesPrincipalesVersementList.length === 0 ? (
                <p className="text-center text-slate-400 py-6 text-xs">Aucune caisse principale disponible.</p>
              ) : (
                caissesPrincipalesVersementList.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => {
                      setCaisseDestinationVersementId(c.id);
                      setCaisseDestinationNomSelectionnee(c.nom_caisse || c.code_caisse || 'Caisse Principale');
                      setAfficherModalDestVersement(false);
                    }}
                    className="p-3 bg-slate-50 hover:bg-orange-50 border border-slate-200 rounded-xl flex justify-between items-center cursor-pointer transition"
                  >
                    <div>
                      <p className="font-extrabold uppercase text-slate-900 text-xs">{c.nom_caisse || c.code_caisse}</p>
                      <span className="text-[8.5px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md font-bold">{c.nature || 'PRINCIPALE'}</span>
                    </div>
                    <span className="font-bold text-orange-600 text-xs">Choisir</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {clotureDetailSelectionnee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] border border-slate-200">
            <div className="p-3 bg-slate-900 text-white flex justify-between items-center text-[11px] font-black">
              <span>📋 DÉTAIL CLÔTURE ({clotureDetailSelectionnee.date_debut} au {clotureDetailSelectionnee.date_fin})</span>
              <button onClick={() => setClotureDetailSelectionnee(null)} className="text-slate-300 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2 text-[10px] font-bold bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>Caissier : <strong className="uppercase text-slate-900">{clotureDetailSelectionnee.caissier || caissierNomActuel}</strong></div>
                <div>Tickets : <strong className="text-slate-900">{clotureDetailSelectionnee.ids_tickets?.length || 0} ticket(s)</strong></div>
                <div>Attendu : <strong className="font-mono text-blue-700">{Number(clotureDetailSelectionnee.montant_attendu || 0).toLocaleString('fr-FR')} CFA</strong></div>
                <div>Versé : <strong className="font-mono text-emerald-700">{Number(clotureDetailSelectionnee.montant_reel_verse || 0).toLocaleString('fr-FR')} CFA</strong></div>
              </div>
              <div className="space-y-1.5">
                {Array.isArray(clotureDetailSelectionnee.details_tickets) && clotureDetailSelectionnee.details_tickets.length > 0 ? (
                  clotureDetailSelectionnee.details_tickets.map((t, i) => (
                    <div key={i} className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex justify-between items-center text-xs">
                      <div>
                        <span className="font-mono font-bold text-orange-600">{formaterNumeroTicket(t.numero_ticket)}</span>
                        <span className="ml-2 font-bold uppercase text-slate-900">{t.nom_client || 'CLIENTS DIVERS'}</span>
                      </div>
                      <span className="font-mono font-black text-emerald-700">{Number(t.total_montant || 0).toLocaleString('fr-FR')} F</span>
                    </div>
                  ))
                ) : (
                  <p className="text-center text-slate-400 py-4 text-xs">Aucun détail de ticket archivé.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}