'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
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

const MODULES_DISPONIBLES = [
  { id: 'BOUTIQUE', label: '🏪 Boutique / Ventes' },
  { id: 'LIVRAISON', label: '🚚 Livraison / Transport' },
  { id: 'LOGISTIQUE', label: '📦 Stock & Logistique' },
  { id: 'TONTINE', label: '👥 Tontine & Épargne' },
  { id: 'ELECTORAT', label: '🗳️ Électorat & Scrutins' },
];

const IDS_MODULES_VALIDES = MODULES_DISPONIBLES.map((m) => m.id);

const MODULES_BOUTIQUE = [
  { id: 'commandes_clients_qr', nom: '📱 Commandes QR Code' },
  { id: 'caisse', nom: '🛒 Caisse & Vente' },
  { id: 'articles_stock', nom: '📦 Articles & Stock' },
  { id: 'tarifs_articles_caisses', nom: '🏷️ Tarifs par Caisse' },
  { id: 'gestion_tables', nom: '🪑 Gestion des Tables' },
  { id: 'depots_stock', nom: '🏢 Dépôts & Magasins' },
  { id: 'emplacements_stock', nom: '📍 Emplacements & Zones' },
  { id: 'familles_articles', nom: '🏷️ Familles & Catégories' },
  { id: 'mouvements_stock', nom: '🔄 Mouvements Stock' },
  { id: 'gestion_production', nom: '🏭 Gestion de la Production' },
  { id: 'approvisionnements', nom: '📥 Approvisionnements' },
  { id: 'clients', nom: '👥 Fichier Clients' },
  { id: 'categories_clients', nom: '🏷️ Catégories Clients' },
  { id: 'fournisseurs', nom: '🤝 Fournisseurs' },
  { id: 'caisses', nom: '💵 Gestion Caisses' },
  { id: 'ventes_historiques', nom: '📊 Historique Ventes & Rapports' },
  { id: 'journal', nom: '📝 Journal de Caisse & Saisie' },
  { id: 'grand_livre', nom: '📚 Grand Livre & Rapports' },
  { id: 'controle', nom: '🔍 Contrôle & Clôture' },
  { id: 'commandes_livraison', nom: '📦 Commandes & Livraisons' },
  { id: 'grille_tarifaire', nom: '🗺️ Grille Tarifaire Livraison' },
  { id: 'challenges_commerciaux', nom: '🏆 Challenges Commerciaux' },
  { id: 'plan_comptable', nom: '📚 Plan Comptable' },
  { id: 'taxes_ristournes', nom: '🏷️ Taxes & Promos' },
  { id: 'roles_utilisateurs', nom: '🔑 Rôles & Personnel' },
];

const MODULES_TONTINE = [
  { id: 'tontine_participants', nom: '👥 Participants & Membres' },
  { id: 'tontine_cycles', nom: '🔄 Cycles & Sessions' },
  { id: 'tontine_cotisations', nom: '💰 Suivi des Cotisations' },
  { id: 'tontine_attributions', nom: '🏆 Attributions & Cagnottes' },
];

const MODULES_ELECTORAT = [
  { id: 'electorat_scrutins', nom: '🗳️ Scrutins Électoraux' },
  { id: 'electorat_terrain_pv', nom: '📱 Saisie Terrain & Scan PV' },
  { id: 'electorat_war_room', nom: '🏛️ War Room QG & Compilation' },
  { id: 'electorat_bureaux_vote', nom: '📍 Bureaux de Vote' },
  { id: 'electorat_listes_candidates', nom: '🏳️ Partis & Listes' },
  { id: 'electorat_cartographie', nom: '🗺️ Cartographie Cameroun' },
  { id: 'electorat_pv_resultats', nom: '📊 Procès-Verbaux & Résultats (PV)' },
  { id: 'roles_utilisateurs', nom: '👥 Scrutateurs & Rôles' },
];

const obtenirModulesAppPourModule = (mod) => {
  const code = String(mod || '').trim().toUpperCase();
  if (code === 'TONTINE') return MODULES_TONTINE;
  if (code === 'ELECTORAT') return MODULES_ELECTORAT;
  return MODULES_BOUTIQUE;
};

const normaliserCodeModule = (val) =>
  String(val || '')
    .trim()
    .toUpperCase()
    .replace('ESPACE_', '');

const lireModuleActifDepuisStorage = (fallback = 'BOUTIQUE') => {
  if (typeof window === 'undefined') return normaliserCodeModule(fallback) || 'BOUTIQUE';
  return (
    normaliserCodeModule(
      localStorage.getItem('module_actif') || localStorage.getItem('moduleActif') || fallback
    ) || 'BOUTIQUE'
  );
};

const lireHeadersAuth4TS = async (entrepriseId) => {
  const baseHeaders = {
    'x-4ts-entreprise-id': String(entrepriseId || '').trim(),
    'x-4ts-user-email': '',
    'x-4ts-session-token': '',
    'x-4ts-super-admin-token': '',
    'x-4ts-role': '',
  };
  if (typeof window === 'undefined') return baseHeaders;

  let email = '';
  let token = '';
  let superAdminToken = '';
  let role = '';

  const clesUsers = [
    '4ts_user',
    'utilisateur_connecte',
    'utilisateur_actif',
    '4ts_super_admin',
    'super_admin_user',
    '4ts_session',
    'session_4ts',
  ];

  for (const cle of clesUsers) {
    try {
      const raw = localStorage.getItem(cle) || sessionStorage.getItem(cle) || '';
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const source = parsed?.utilisateur || parsed?.user || parsed;
      if (!email) {
        email = String(source?.email || parsed?.email || '').trim().toLowerCase();
      }
      if (!superAdminToken) {
        superAdminToken = String(
          parsed?.super_admin_token || source?.super_admin_token || ''
        ).trim();
      }
      if (!token) {
        token = String(
          parsed?.sessionToken ||
            parsed?.token ||
            source?.token ||
            source?.session_token ||
            source?.access_token ||
            source?.jwt ||
            parsed?.super_admin_token ||
            ''
        ).trim();
      }
      if (!role) {
        role = String(
          source?.role || source?.nom_role || parsed?.role || parsed?.type_compte || ''
        )
          .trim()
          .toUpperCase();
      }
    } catch {}
  }
if (!superAdminToken) {
    superAdminToken = String(
      localStorage.getItem('4ts_super_admin_token') ||
        sessionStorage.getItem('4ts_super_admin_token') ||
        ''
    ).trim();
  }
  if (!email) {
    email = String(
      localStorage.getItem('4ts_user_email') ||
        sessionStorage.getItem('4ts_user_email') ||
        localStorage.getItem('emailConnecte') ||
        localStorage.getItem('user_email') ||
        ''
    )
      .trim()
      .toLowerCase();
  }

  if (!token) {
    const clesTokens = [
      '4ts_session_token',
      'sessionToken',
      '4ts_auth_token',
      '4ts_super_admin_token',
      'sb-access-token',
      'supabase_access_token',
    ];
    for (const cle of clesTokens) {
      const val = String(localStorage.getItem(cle) || sessionStorage.getItem(cle) || '').trim();
      if (val) {
        token = val;
        break;
      }
    }
  }

  if (!token || !email) {
    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (!token && accessToken) token = String(accessToken).trim();
      if (!email && data?.session?.user?.email) {
        email = String(data.session.user.email).trim().toLowerCase();
      }
    } catch {}
  }

  if (!role) {
    role = String(localStorage.getItem('4ts_role') || sessionStorage.getItem('4ts_role') || '')
      .trim()
      .toUpperCase();
  }

  const headers = {
    'x-4ts-entreprise-id': String(entrepriseId || '').trim(),
    'x-4ts-user-email': email,
    'x-4ts-session-token': token,
    'x-4ts-role': role,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
};

const normaliserTelephoneCanonique = (valeur) => {
  const digits = String(valeur || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00237') && digits.length >= 14) {
    return digits.slice(2);
  }
  if (digits.length === 9 && digits.startsWith('6')) {
    return `237${digits}`;
  }
  return digits;
};

const parseListeIds = (raw) => {
  let val = raw;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    try {
      val = JSON.parse(trimmed);
    } catch {
      val = trimmed.split(',');
    }
  }
  if (!Array.isArray(val)) return [];
  return [...new Set(val.map((v) => String(v ?? '').trim()).filter(Boolean))];
};

const verifierLicenceExpiree = (entrepriseInfo) => {
  if (typeof window !== 'undefined') {
    const flagLocal =
      localStorage.getItem('licence_expiree') || localStorage.getItem('4ts_licence_expiree');
    if (flagLocal === 'true' || flagLocal === '1') return true;
  }
  if (!entrepriseInfo) return false;
  const statut = String(entrepriseInfo.statut_licence || entrepriseInfo.statut || '').toUpperCase();
  if (['EXPIREE', 'EXPIRED', 'SUSPENDUE', 'BLOQUEE'].includes(statut)) return true;
  const dateFin =
    entrepriseInfo.date_expiration ||
    entrepriseInfo.date_fin_licence ||
    entrepriseInfo.expiration_licence;
  if (dateFin) {
    const ts = Date.parse(dateFin);
    if (!Number.isNaN(ts) && ts < Date.now()) return true;
  }
  return false;
};

const lireRegistreLocal = (cle) => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(cle);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const ecrireDansRegistreLocal = (cle, userObj, entree) => {
  if (typeof window === 'undefined' || !userObj) return;
  try {
    const registre = lireRegistreLocal(cle);
    if (userObj.id !== null && userObj.id !== undefined && String(userObj.id).trim() !== '') {
      registre[`ID:${String(userObj.id).trim()}`] = entree;
    }
    const email = String(userObj.email || '').trim().toLowerCase();
    if (email) registre[`EMAIL:${email}`] = entree;
    const nom = String(userObj.nom_complet || '').trim().toUpperCase();
    const prenom = String(userObj.prenom || '').trim().toUpperCase();
    if (nom || prenom) registre[`NOM:${nom}_${prenom}`] = entree;
    localStorage.setItem(cle, JSON.stringify(registre));
  } catch {}
};

const supprimerDansRegistreLocal = (cle, userObj) => {
  if (typeof window === 'undefined' || !userObj) return;
  try {
    const registre = lireRegistreLocal(cle);
    if (userObj.id !== null && userObj.id !== undefined && String(userObj.id).trim() !== '') {
      delete registre[`ID:${String(userObj.id).trim()}`];
    }
    const email = String(userObj.email || '').trim().toLowerCase();
    if (email) delete registre[`EMAIL:${email}`];
    const nom = String(userObj.nom_complet || '').trim().toUpperCase();
    const prenom = String(userObj.prenom || '').trim().toUpperCase();
    if (nom || prenom) delete registre[`NOM:${nom}_${prenom}`];
    localStorage.setItem(cle, JSON.stringify(registre));
  } catch {}
};

const trouverEntreeRegistreLocal = (registre, u) => {
  const cleId = u?.id ? `ID:${String(u.id).trim()}` : '';
  const cleEmail = u?.email ? `EMAIL:${String(u.email).trim().toLowerCase()}` : '';
  const cleNom = `NOM:${String(u?.nom_complet || '').trim().toUpperCase()}_${String(u?.prenom || '').trim().toUpperCase()}`;
  return (cleId && registre[cleId]) || (cleEmail && registre[cleEmail]) || registre[cleNom] || null;
};

const cleRegistreMdpUser = (entrepriseId) =>
  `4ts_mdp_users_${String(entrepriseId || '').trim()}`;

const enregistrerMotDePasseLocal = (entrepriseId, userObj, motDePasse) => {
  const mdp = String(motDePasse || '').trim();
  if (!mdp) return;
  ecrireDansRegistreLocal(cleRegistreMdpUser(entrepriseId), userObj, {
    mot_de_passe: mdp,
    updated_at: Date.now(),
  });
};

const lireMotDePasseLocal = (entrepriseId, userObj) => {
  const entree = trouverEntreeRegistreLocal(
    lireRegistreLocal(cleRegistreMdpUser(entrepriseId)),
    userObj
  );
  return entree?.mot_de_passe ? String(entree.mot_de_passe) : '';
};

const effacerMotDePasseLocal = (entrepriseId, userObj) => {
  supprimerDansRegistreLocal(cleRegistreMdpUser(entrepriseId), userObj);
};

const estHashMotDePasse = (val) => {
  const s = String(val || '').trim();
  return (
    s.startsWith('$2a$') ||
    s.startsWith('$2b$') ||
    s.startsWith('$2y$') ||
    s.startsWith('argon2')
  );
};

const cleRegistreDepotsUser = (entrepriseId, moduleActuel) =>
  `4ts_depots_users_${String(entrepriseId || '').trim()}_${normaliserCodeModule(moduleActuel)}`;

const enregistrerDansRegistreDepotsLocal = (
  entrepriseId,
  moduleActuel,
  userObj,
  depotsAutorises,
  idDepotDefaut
) => {
  const listeIds = parseListeIds(depotsAutorises);
  const defautId = idDepotDefaut ? String(idDepotDefaut).trim() : listeIds[0] || '';
  ecrireDansRegistreLocal(cleRegistreDepotsUser(entrepriseId, moduleActuel), userObj, {
    depots_autorises: listeIds,
    id_depot_defaut: defautId || null,
    updated_at: Date.now(),
  });
};

const cleRegistreBureauxUser = (entrepriseId) =>
  `4ts_bureaux_users_${String(entrepriseId || '').trim()}_ELECTORAT`;

const enregistrerDansRegistreBureauxLocal = (
  entrepriseId,
  userObj,
  bureauxAutorises,
  idBureauDefaut
) => {
  const listeIds = parseListeIds(bureauxAutorises);
  const defautId = idBureauDefaut ? String(idBureauDefaut).trim() : listeIds[0] || '';
  ecrireDansRegistreLocal(cleRegistreBureauxUser(entrepriseId), userObj, {
    bureaux_vote_autorises: listeIds,
    id_bureau_vote_defaut: defautId || null,
    updated_at: Date.now(),
  });
};

const extraireModulesUtilisateur = (u, moduleDefaut = 'BOUTIQUE') => {
  const mods = [];
  let mc = u?.modules_cibles;
  if (typeof mc === 'string') {
    try {
      mc = JSON.parse(mc);
    } catch {
      mc = mc ? [mc] : [];
    }
  }
  if (Array.isArray(mc)) {
    mc.forEach((m) => {
      const code = normaliserCodeModule(m);
      if (code && IDS_MODULES_VALIDES.includes(code)) mods.push(code);
    });
  }
  const modDirect = normaliserCodeModule(u?.module);
  if (modDirect && IDS_MODULES_VALIDES.includes(modDirect)) mods.push(modDirect);
  const propres = [...new Set(mods)];
  return propres.length > 0 ? propres : [normaliserCodeModule(moduleDefaut) || 'BOUTIQUE'];
};

const extraireCaissesAutoriseesUtilisateur = (u) => {
  const ids = parseListeIds(u?.caisses_autorisees);
  const defautId = u?.id_caisse_defaut || u?.id_caisse;
  if (defautId !== null && defautId !== undefined && String(defautId).trim() !== '') {
    ids.push(String(defautId).trim());
  }
  return [...new Set(ids)];
};

const extraireDepotsAutorisesUtilisateur = (u, entrepriseId = '', moduleActuel = 'BOUTIQUE') => {
  const ids = parseListeIds(u?.depots_autorises);
  const defautId = u?.id_depot_defaut || u?.id_depot;
  if (defautId !== null && defautId !== undefined && String(defautId).trim() !== '') {
    ids.push(String(defautId).trim());
  }
  if (ids.length > 0) return [...new Set(ids)];

  const entreeLocale = trouverEntreeRegistreLocal(
    lireRegistreLocal(cleRegistreDepotsUser(entrepriseId, moduleActuel)),
    u
  );
  return entreeLocale?.depots_autorises ? parseListeIds(entreeLocale.depots_autorises) : [];
};

const extraireDepotDefautUtilisateur = (
  u,
  depotsAutorises = [],
  entrepriseId = '',
  moduleActuel = 'BOUTIQUE'
) => {
  if (
    u?.id_depot_defaut !== null &&
    u?.id_depot_defaut !== undefined &&
    String(u.id_depot_defaut).trim() !== ''
  ) {
    return String(u.id_depot_defaut).trim();
  }
  if (u?.id_depot !== null && u?.id_depot !== undefined && String(u.id_depot).trim() !== '') {
    return String(u.id_depot).trim();
  }
  const entreeLocale = trouverEntreeRegistreLocal(
    lireRegistreLocal(cleRegistreDepotsUser(entrepriseId, moduleActuel)),
    u
  );
  if (entreeLocale?.id_depot_defaut) return String(entreeLocale.id_depot_defaut).trim();
  return depotsAutorises[0] || '';
};

const extraireBureauxAutorisesUtilisateur = (u, entrepriseId = '') => {
  const ids = parseListeIds(u?.bureaux_vote_autorises ?? u?.bureaux_autorises);
  const defautId = u?.id_bureau_vote_defaut || u?.id_bureau_defaut;
  if (defautId !== null && defautId !== undefined && String(defautId).trim() !== '') {
    ids.push(String(defautId).trim());
  }
  if (ids.length > 0) return [...new Set(ids)];

  const entreeLocale = trouverEntreeRegistreLocal(
    lireRegistreLocal(cleRegistreBureauxUser(entrepriseId)),
    u
  );
  return entreeLocale?.bureaux_vote_autorises
    ? parseListeIds(entreeLocale.bureaux_vote_autorises)
    : [];
};

const extraireBureauDefautUtilisateur = (u, bureauxAutorises = [], entrepriseId = '') => {
  const rawDef = u?.id_bureau_vote_defaut || u?.id_bureau_defaut;
  if (rawDef !== null && rawDef !== undefined && String(rawDef).trim() !== '') {
    return String(rawDef).trim();
  }
  const entreeLocale = trouverEntreeRegistreLocal(
    lireRegistreLocal(cleRegistreBureauxUser(entrepriseId)),
    u
  );
  if (entreeLocale?.id_bureau_vote_defaut) return String(entreeLocale.id_bureau_vote_defaut).trim();
  return bureauxAutorises[0] || '';
};

const estDepotFacturationVente = (d) =>
  Boolean(
    d?.est_depot_vente ??
      d?.peut_facturer ??
      d?.est_depot_par_defaut ??
      d?.Est_Depot_Par_Defaut ??
      false
  );

const appartientStrictementEntrepriseEtModule = (u, entrepriseId, moduleActuel) => {
  if (!u || !entrepriseId) return false;
  if (String(u.id_entreprise || '').trim() !== String(entrepriseId).trim()) return false;
  const modCible = normaliserCodeModule(moduleActuel);
  return extraireModulesUtilisateur(u, modCible).includes(modCible);
};

const dedupliquerRolesAdmin = (listeRoles, listeUtilisateurs = []) => {
  if (!Array.isArray(listeRoles)) return [];
  const rolesMap = new Map();
  const idsRolesUtilises = new Set(
    (listeUtilisateurs || []).map((u) => String(u.id_role || '')).filter(Boolean)
  );

  listeRoles.forEach((r) => {
    const nomNorm = (r.nom_role || '').trim().toUpperCase();
    if (nomNorm === 'ADMINISTRATEUR') {
      const existant = rolesMap.get('ADMINISTRATEUR');
      if (!existant) {
        rolesMap.set('ADMINISTRATEUR', r);
      } else if (!idsRolesUtilises.has(String(existant.id)) && idsRolesUtilises.has(String(r.id))) {
        rolesMap.set('ADMINISTRATEUR', r);
      }
    } else {
      rolesMap.set(String(r.id), r);
    }
  });

  return Array.from(rolesMap.values());
};

const notifierChangementPersonnel = (entrepriseId, action = 'UPDATE', utilisateur = null) => {
  if (typeof window === 'undefined') return;
  const detail = {
    entrepriseId: String(entrepriseId || ''),
    action,
    utilisateurId: utilisateur?.id || null,
    nomRole: (utilisateur?.nom_role || '').trim().toUpperCase(),
    depotsAutorises: utilisateur?.depots_autorises || [],
    idDepotDefaut: utilisateur?.id_depot_defaut || null,
    bureauxVoteAutorises: utilisateur?.bureaux_vote_autorises || [],
    idBureauVoteDefaut: utilisateur?.id_bureau_vote_defaut || null,
    timestamp: Date.now(),
  };

  try {
    localStorage.setItem(`4ts_personnel_sync_${entrepriseId}`, JSON.stringify(detail));
  } catch {}
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(`4ts_personnel_channel_${entrepriseId}`);
      bc.postMessage(detail);
      bc.close();
    }
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent('4ts_personnel_updated', { detail }));
  } catch {}
};

const lireCacheSecurise = (cle) => {
  if (typeof window === 'undefined') return [];
  try {
    if (localSync && typeof localSync.recupererDonneesLocales === 'function') {
      const data = localSync.recupererDonneesLocales(cle);
      if (Array.isArray(data)) return data;
    }
    const raw = localStorage.getItem(cle);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const ecrireCacheSecurise = (cle, valeur) => {
  if (typeof window === 'undefined') return;
  try {
    if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
      localSync.sauvegarderDonneesLocales(cle, valeur);
    } else {
      localStorage.setItem(cle, JSON.stringify(valeur));
    }
  } catch {}
};

const handleInputFocusSelect = (e) => {
  try {
    if (e?.target && typeof e.target.select === 'function') {
      e.target.select();
    }
  } catch {}
};

export default function GestionUtilisateurs({
  entrepriseId = '4TS-TEST',
  isDarkMode = false,
  moduleActif = null,
}) {
  const [moduleActuel, setModuleActuel] = useState(() =>
    moduleActif ? normaliserCodeModule(moduleActif) : lireModuleActifDepuisStorage('BOUTIQUE')
  );

  useEffect(() => {
    if (moduleActif) {
      const norm = normaliserCodeModule(moduleActif);
      if (norm && norm !== moduleActuel) {
        setModuleActuel(norm);
      }
    }
  }, [moduleActif, moduleActuel]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncModule = () => {
      if (moduleActif) return;
      const courant = lireModuleActifDepuisStorage('BOUTIQUE');
      setModuleActuel((prev) => (prev !== courant ? courant : prev));
    };
    const handleStorage = (e) => {
      if (e.key === 'module_actif' || e.key === 'moduleActif') {
        syncModule();
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('4ts_module_updated', syncModule);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('4ts_module_updated', syncModule);
    };
  }, [moduleActif]);

  const estElectorat = moduleActuel === 'ELECTORAT';
  const modulesApp = useMemo(() => obtenirModulesAppPourModule(moduleActuel), [moduleActuel]);
  const estModeLivraison = moduleActuel === 'LIVRAISON';
  const masquerCaissesEtDepots = estModeLivraison || estElectorat;

  const cleCacheUtilisateurs = `utilisateurs_${entrepriseId}_${moduleActuel}`;
  const cleCacheRoles = `roles_${entrepriseId}_${moduleActuel}`;
  const cleCacheCaisses = `caisses_${entrepriseId}_${moduleActuel}`;
  const cleCacheDepots = `depots_${entrepriseId}_${moduleActuel}`;
  const cleCacheBureaux = `electorat_bv_${entrepriseId}`;

  const [utilisateurs, setUtilisateurs] = useState(() =>
    lireCacheSecurise(cleCacheUtilisateurs).filter((u) =>
      appartientStrictementEntrepriseEtModule(u, entrepriseId, moduleActuel)
    )
  );
  const [utilisateursBruts, setUtilisateursBruts] = useState(() =>
    lireCacheSecurise(cleCacheUtilisateurs).filter((u) =>
      appartientStrictementEntrepriseEtModule(u, entrepriseId, moduleActuel)
    )
  );
  const [roles, setRoles] = useState(() => {
    const cachedRoles = lireCacheSecurise(cleCacheRoles);
    const cachedUsers = lireCacheSecurise(cleCacheUtilisateurs).filter((u) =>
      appartientStrictementEntrepriseEtModule(u, entrepriseId, moduleActuel)
    );
    return dedupliquerRolesAdmin(cachedRoles, cachedUsers);
  });
  const [caisses, setCaisses] = useState(() => lireCacheSecurise(cleCacheCaisses));
  const [depots, setDepots] = useState(() => lireCacheSecurise(cleCacheDepots));
  const [bureauxVote, setBureauxVote] = useState(() => lireCacheSecurise(cleCacheBureaux));

  const [emplacements, setEmplacements] = useState([]);
  const [entrepriseInfo, setEntrepriseInfo] = useState(null);
  const [modulesSouscrits, setModulesSouscrits] = useState(IDS_MODULES_VALIDES);
  const [erreurChargement, setErreurChargement] = useState('');
  const [chargement, setChargement] = useState(() => {
    const cached = lireCacheSecurise(cleCacheUtilisateurs).filter((u) =>
      appartientStrictementEntrepriseEtModule(u, entrepriseId, moduleActuel)
    );
    return cached.length === 0;
  });

  const [afficherForm, setAfficherForm] = useState(false);
  const [userEnEdition, setUserEnEdition] = useState(null);
  const [recherche, setRecherche] = useState('');
  const [afficherMotDePasse, setAfficherMotDePasse] = useState(false);
  const [enTrainDeSauvegarder, setEnTrainDeSauvegarder] = useState(false);

  const [ongletFicheActif, setOngletFicheActif] = useState('infos');

  const [afficherModalePermissions, setAfficherModalePermissions] = useState(false);
  const [afficherModaleRoles, setAfficherModaleRoles] = useState(false);
  const [rechercheRoleModale, setRechercheRoleModale] = useState('');

  const [afficherModaleCaisses, setAfficherModaleCaisses] = useState(false);
  const [rechercheCaisseModale, setRechercheCaisseModale] = useState('');
  const [chargementCaissesModale, setChargementCaissesModale] = useState(false);

  const [afficherModaleDepots, setAfficherModaleDepots] = useState(false);
  const [rechercheDepotModale, setRechercheDepotModale] = useState('');
  const [chargementDepotsModale, setChargementDepotsModale] = useState(false);

  const [afficherModaleBureaux, setAfficherModaleBureaux] = useState(false);
  const [rechercheBureauModale, setRechercheBureauModale] = useState('');
  const [chargementBureauxModale, setChargementBureauxModale] = useState(false);

  const [etatModale, setEtatModale] = useState({
    ouverte: false,
    titre: '',
    message: '',
    type: 'info',
    onConfirmer: null,
  });

  const fileInputRef = useRef(null);
  const chargementEnCoursRef = useRef(false);
  const debounceTimerRef = useRef(null);
  const [triCol, setTriCol] = useState('nom_complet');
  const [triOrdre, setTriOrdre] = useState('asc');

  const estLectureSeule = useMemo(() => verifierLicenceExpiree(entrepriseInfo), [entrepriseInfo]);

  const initialiserPermissionsDefaut = (listeMods = modulesApp) => {
    const perms = {};
    listeMods.forEach((m) => {
      perms[m.id] = { lecture: false, creation: false, modification: false, suppression: false };
    });
    return perms;
  };

  const creerEtatUtilisateurVide = () => ({
    nom_complet: '',
    prenom: '',
    date_naissance: '',
    lieu_naissance: '',
    statut_matrimonial: 'CELIBATAIRE',
    nombre_enfants: 0,
    lieu_residence: '',
    numero_cni: '',
    type_collaborateur: 'EMPLOYE',
    categorie_permis: '',
    numero_permis: '',
    email: '',
    pays: 'cmr',
    telephone: '',
    mot_de_passe: '',
    has_password: false,
    id_role: '',
    nom_role: '',
    id_caisse: '',
    id_caisse_defaut: '',
    caisses_autorisees: [],
    id_depot_defaut: '',
    depots_autorises: [],
    id_bureau_vote_defaut: '',
    bureaux_vote_autorises: [],
    id_emplacement: '',
    photo: '',
    statut: 'ACTIF',
    acces_application: false,
    modules_cibles: [moduleActuel],
    permissions: initialiserPermissionsDefaut(modulesApp),
  });

  const [nouveauUser, setNouveauUser] = useState(creerEtatUtilisateurVide);

  const roleActuelObj = roles.find((r) => String(r.id) === String(nouveauUser.id_role));
  const estRoleLivreurStrict =
    roleActuelObj && (roleActuelObj.nom_role || '').trim().toUpperCase() === 'LIVREUR';
  const estRoleLivreurOuChauffeur =
    estRoleLivreurStrict ||
    (roleActuelObj &&
      (roleActuelObj.nom_role.toUpperCase().includes('LIVREUR') ||
        roleActuelObj.nom_role.toUpperCase().includes('CHAUFFEUR'))) ||
    nouveauUser.type_collaborateur === 'LIVREUR' ||
    nouveauUser.type_collaborateur === 'CHAUFFEUR';

  const construirePermissionsFusionnees = (roleObj, permsPerso = {}, listeMods = modulesApp) => {
    const base = initialiserPermissionsDefaut(listeMods);
    const rolePerms = roleObj?.permissions || {};
    const estPleinAcces =
      rolePerms._plein_acces === true ||
      (roleObj?.nom_role || '').trim().toUpperCase() === 'ADMINISTRATEUR';

    listeMods.forEach((m) => {
      if (estPleinAcces) {
        base[m.id] = { lecture: true, creation: true, modification: true, suppression: true };
      } else {
        base[m.id] = {
          lecture: Boolean(permsPerso?.[m.id]?.lecture ?? rolePerms?.[m.id]?.lecture ?? false),
          creation: Boolean(permsPerso?.[m.id]?.creation ?? rolePerms?.[m.id]?.creation ?? false),
          modification: Boolean(
            permsPerso?.[m.id]?.modification ?? rolePerms?.[m.id]?.modification ?? false
          ),
          suppression: Boolean(
            permsPerso?.[m.id]?.suppression ?? rolePerms?.[m.id]?.suppression ?? false
          ),
        };
      }
    });
    return base;
  };

  const appelApiUtilisateurs = useCallback(
    async (method, { id = null, payload = null } = {}) => {
      const authHeaders = await lireHeadersAuth4TS(entrepriseId);
      const headers = {
        ...authHeaders,
        'Content-Type': 'application/json',
      };
      const query =
        method === 'GET'
          ? `?entrepriseId=${encodeURIComponent(entrepriseId)}&module=${encodeURIComponent(moduleActuel)}`
          : method === 'DELETE'
            ? `?entrepriseId=${encodeURIComponent(entrepriseId)}&id=${encodeURIComponent(id)}`
            : '';

      const res = await fetch(`/api/utilisateurs${query}`, {
        method,
        headers,
        body:
          method === 'POST' || method === 'PATCH'
            ? JSON.stringify({ entrepriseId, id, payload })
            : undefined,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data?.error || `Erreur API (${res.status})`);
        err.status = res.status;
        throw err;
      }
      return data;
    },
    [entrepriseId, moduleActuel]
  );

  const rafraichirCaissesDepuisBase = async () => {
    if (!entrepriseId) return [];
    setChargementCaissesModale(true);
    try {
      const apiData = await appelApiUtilisateurs('GET');
      const dataCaisses = apiData?.caisses;
      if (Array.isArray(dataCaisses)) {
        const caissesEntreprise = dataCaisses.filter(
          (c) => String(c.id_entreprise || '').trim() === String(entrepriseId).trim()
        );
        const caissesModule = caissesEntreprise.filter(
          (c) => !c.module || normaliserCodeModule(c.module) === moduleActuel
        );
        const listeFinale = caissesModule.length > 0 ? caissesModule : caissesEntreprise;
        setCaisses(listeFinale);
        ecrireCacheSecurise(cleCacheCaisses, listeFinale);
        return listeFinale;
      }
    } catch (err) {
      console.warn('Chargement caisses (repli cache) :', err?.message || err);
    } finally {
      setChargementCaissesModale(false);
    }
    return caisses;
  };

  const rafraichirDepotsDepuisBase = async () => {
    if (!entrepriseId) return [];
    setChargementDepotsModale(true);
    try {
      const apiData = await appelApiUtilisateurs('GET');
      const dataDepots = apiData?.depots;
      if (Array.isArray(dataDepots)) {
        const depotsEntreprise = dataDepots.filter(
          (d) => String(d.id_entreprise || '').trim() === String(entrepriseId).trim()
        );
        const depotsModule = depotsEntreprise.filter(
          (d) => !d.module || normaliserCodeModule(d.module) === moduleActuel
        );
        const listeFinale = depotsModule.length > 0 ? depotsModule : depotsEntreprise;
        setDepots(listeFinale);
        ecrireCacheSecurise(cleCacheDepots, listeFinale);
        return listeFinale;
      }
    } catch (err) {
      console.warn('Chargement dépôts (repli cache) :', err?.message || err);
    } finally {
      setChargementDepotsModale(false);
    }
    return depots;
  };

  const rafraichirBureauxDepuisBase = async () => {
    if (!entrepriseId) return [];
    setChargementBureauxModale(true);
    try {
      const apiData = await appelApiUtilisateurs('GET');
      const dataBureaux = apiData?.bureauxVote;
      if (Array.isArray(dataBureaux)) {
        const bureauxEntreprise = dataBureaux.filter(
          (b) => String(b.id_entreprise || '').trim() === String(entrepriseId).trim()
        );
        setBureauxVote(bureauxEntreprise);
        ecrireCacheSecurise(cleCacheBureaux, bureauxEntreprise);
        return bureauxEntreprise;
      }
    } catch (err) {
      console.warn('Chargement bureaux de vote (repli cache) :', err?.message || err);
    } finally {
      setChargementBureauxModale(false);
    }
    return bureauxVote;
  };

  const normaliserListeUtilisateurs = (rawUsersModule, rolesNettoyes, listeModulesSouscrits) => {
    const mapUniques = new Map();
    rawUsersModule.forEach((u) => {
      const modsValides = extraireModulesUtilisateur(u, moduleActuel).filter((m) =>
        listeModulesSouscrits.includes(m)
      );
      const modulesFinal = modsValides.length > 0 ? modsValides : [moduleActuel];
      const aDroitAppli = Boolean(u.acces_application);
      const roleAssocie = rolesNettoyes.find(
        (r) =>
          String(r.id) === String(u.id_role) ||
          (u.nom_role &&
            (r.nom_role || '').trim().toUpperCase() === String(u.nom_role).trim().toUpperCase())
      );
      const permissionsFinal = construirePermissionsFusionnees(
        roleAssocie,
        u.permissions || {},
        modulesApp
      );
      const caissesAutoriseesFinal = extraireCaissesAutoriseesUtilisateur(u);
      const caisseDefautFinal =
        u.id_caisse_defaut || u.id_caisse || caissesAutoriseesFinal[0] || '';
      const depotsAutorisesFinal = extraireDepotsAutorisesUtilisateur(u, entrepriseId, moduleActuel);
      const depotDefautFinal = extraireDepotDefautUtilisateur(
        u,
        depotsAutorisesFinal,
        entrepriseId,
        moduleActuel
      );
      const bureauxAutorisesFinal = extraireBureauxAutorisesUtilisateur(u, entrepriseId);
      const bureauDefautFinal = extraireBureauDefautUtilisateur(
        u,
        bureauxAutorisesFinal,
        entrepriseId
      );

      if (bureauxAutorisesFinal.length > 0 || bureauDefautFinal) {
        enregistrerDansRegistreBureauxLocal(
          entrepriseId,
          u,
          bureauxAutorisesFinal,
          bureauDefautFinal
        );
      }

      const mdpBrut = String(u.mot_de_passe || '').trim();
      const mdpClairApi = mdpBrut && !estHashMotDePasse(mdpBrut) ? mdpBrut : '';
      const mdpLocal = aDroitAppli
        ? mdpClairApi || lireMotDePasseLocal(entrepriseId, u)
        : '';
      if (aDroitAppli && mdpLocal) {
        enregistrerMotDePasseLocal(entrepriseId, u, mdpLocal);
      } else if (!aDroitAppli) {
        effacerMotDePasseLocal(entrepriseId, u);
      }

      const cleUnique = u.id
        ? String(u.id)
        : `${(u.nom_complet || '').trim().toUpperCase()}_${(u.prenom || '').trim().toUpperCase()}_${(u.nom_role || '').trim().toUpperCase()}`;

      if (!mapUniques.has(cleUnique)) {
        mapUniques.set(cleUnique, {
          ...u,
          id_entreprise: entrepriseId,
          module: modulesFinal[0] || moduleActuel,
          modules_cibles: modulesFinal,
          id_caisse: caisseDefautFinal || null,
          id_caisse_defaut: caisseDefautFinal || null,
          caisses_autorisees: caissesAutoriseesFinal,
          id_depot_defaut: depotDefautFinal || null,
          depots_autorises: depotsAutorisesFinal,
          id_bureau_vote_defaut: bureauDefautFinal || null,
          bureaux_vote_autorises: bureauxAutorisesFinal,
          acces_application: aDroitAppli,
          has_password: Boolean(u.has_password || mdpLocal),
          mot_de_passe: aDroitAppli ? mdpLocal : null,
          permissions: permissionsFinal,
        });
      }
    });
    return Array.from(mapUniques.values());
  };

  const chargerDonnees = useCallback(async ({ silencieux = false } = {}) => {
    if (!entrepriseId || chargementEnCoursRef.current) return;
    chargementEnCoursRef.current = true;
    if (!silencieux) setErreurChargement('');

    const cacheInitial = lireCacheSecurise(cleCacheUtilisateurs).filter((u) =>
      appartientStrictementEntrepriseEtModule(u, entrepriseId, moduleActuel)
    );
    if (cacheInitial.length > 0) {
      setUtilisateurs(cacheInitial);
      setUtilisateursBruts(cacheInitial);
      setChargement(false);
    }

    try {
      const apiData = await appelApiUtilisateurs('GET');
      const dataEnt = apiData?.entreprise || null;
      const dataRoles = apiData?.roles || [];
      const dataCaisses = apiData?.caisses || [];
      const dataDepots = apiData?.depots || [];
      const dataBureaux = apiData?.bureauxVote || [];
      const dataEmplacements = apiData?.emplacements || [];
      const dataUsers = apiData?.utilisateurs || [];

      let listeModulesSouscrits = IDS_MODULES_VALIDES;
      if (dataEnt) {
        setEntrepriseInfo(dataEnt);
        let rawEspaces = dataEnt.espaces_souscrits || dataEnt.modules_souscrits;
        if (rawEspaces) {
          rawEspaces =
            typeof rawEspaces === 'string'
              ? rawEspaces.split(',').map((m) => normaliserCodeModule(m))
              : rawEspaces.map((m) => normaliserCodeModule(m));
          const propresSouscrits = [...new Set(rawEspaces)].filter((m) =>
            IDS_MODULES_VALIDES.includes(m)
          );
          if (propresSouscrits.length > 0) listeModulesSouscrits = propresSouscrits;
        } else if (dataEnt.module) {
          const modEnt = normaliserCodeModule(dataEnt.module);
          if (IDS_MODULES_VALIDES.includes(modEnt)) listeModulesSouscrits = [modEnt];
        }
        setModulesSouscrits(listeModulesSouscrits);
      }

      if (dataCaisses) {
        const caissesEntreprise = dataCaisses.filter(
          (c) => String(c.id_entreprise || '').trim() === String(entrepriseId).trim()
        );
        const caissesModule = caissesEntreprise.filter(
          (c) => !c.module || normaliserCodeModule(c.module) === moduleActuel
        );
        const listeCaissesFiltrees = caissesModule.length > 0 ? caissesModule : caissesEntreprise;
        setCaisses(listeCaissesFiltrees);
        ecrireCacheSecurise(cleCacheCaisses, listeCaissesFiltrees);
      }

      if (dataDepots) {
        const depotsEntreprise = dataDepots.filter(
          (d) => String(d.id_entreprise || '').trim() === String(entrepriseId).trim()
        );
        const depotsModule = depotsEntreprise.filter(
          (d) => !d.module || normaliserCodeModule(d.module) === moduleActuel
        );
        const listeDepotsFiltres = depotsModule.length > 0 ? depotsModule : depotsEntreprise;
        setDepots(listeDepotsFiltres);
        ecrireCacheSecurise(cleCacheDepots, listeDepotsFiltres);
      }

      if (dataBureaux) {
        const bureauxEntreprise = dataBureaux.filter(
          (b) => String(b.id_entreprise || '').trim() === String(entrepriseId).trim()
        );
        setBureauxVote(bureauxEntreprise);
        ecrireCacheSecurise(cleCacheBureaux, bureauxEntreprise);
      }

      if (dataEmplacements) {
        setEmplacements(
          dataEmplacements.filter(
            (e) => String(e.id_entreprise || '').trim() === String(entrepriseId).trim()
          )
        );
      }

      const rolesEntreprise = (dataRoles || []).filter(
        (r) => String(r.id_entreprise || '').trim() === String(entrepriseId).trim()
      );
      const rolesDuModule = rolesEntreprise.filter(
        (r) => !r.module || normaliserCodeModule(r.module) === moduleActuel
      );
      const sourceRoles = rolesDuModule.length > 0 ? rolesDuModule : rolesEntreprise;

      const usersStrictEntreprise = (dataUsers || []).filter(
        (u) => String(u.id_entreprise || '').trim() === String(entrepriseId).trim()
      );
      let rawUsersModule = usersStrictEntreprise.filter((u) =>
        appartientStrictementEntrepriseEtModule(u, entrepriseId, moduleActuel)
      );

      const rolesNettoyes = dedupliquerRolesAdmin(sourceRoles, rawUsersModule);
      const adminRole = rolesNettoyes.find(
        (r) => (r.nom_role || '').trim().toUpperCase() === 'ADMINISTRATEUR'
      );

      setRoles(rolesNettoyes);
      ecrireCacheSecurise(cleCacheRoles, rolesNettoyes);

      if (rawUsersModule.length === 0 && dataEnt && !verifierLicenceExpiree(dataEnt)) {
        const mdpEntrepriseAuto =
          String(dataEnt.mot_de_passe || dataEnt.code_pin_activation || '').trim() || null;
        const payloadAdminAuto = {
          id_entreprise: entrepriseId,
          module: moduleActuel,
          modules_cibles: [moduleActuel],
          nom_complet: (dataEnt.nom_entreprise || 'ADMINISTRATEUR').trim().toUpperCase(),
          prenom: '',
          email: (dataEnt.email || '').trim().toLowerCase(),
          telephone: dataEnt.telephone || '',
          mot_de_passe: mdpEntrepriseAuto,
          id_role: adminRole ? adminRole.id : null,
          nom_role: 'ADMINISTRATEUR',
          statut: 'ACTIF',
          acces_application: true,
          permissions: { _plein_acces: true },
        };

        try {
          const insRes = await appelApiUtilisateurs('POST', { payload: payloadAdminAuto });
          const insertedAdmin = Array.isArray(insRes?.data) ? insRes.data[0] : insRes?.data;
          if (
            insertedAdmin &&
            appartientStrictementEntrepriseEtModule(insertedAdmin, entrepriseId, moduleActuel)
          ) {
            if (mdpEntrepriseAuto) {
              enregistrerMotDePasseLocal(entrepriseId, insertedAdmin, mdpEntrepriseAuto);
            }
            rawUsersModule = [insertedAdmin];
          }
        } catch {}
      }

      const listUsers = normaliserListeUtilisateurs(
        rawUsersModule,
        rolesNettoyes,
        listeModulesSouscrits
      );
      setUtilisateursBruts(usersStrictEntreprise.length > 0 ? usersStrictEntreprise : listUsers);
      setUtilisateurs(listUsers);
      ecrireCacheSecurise(cleCacheUtilisateurs, listUsers);
    } catch (err) {
      const msg = err?.message || 'réseau';
      console.warn('Erreur chargement utilisateurs (repli cache) :', msg);
      if (!silencieux) {
        setErreurChargement(
          `Synchronisation API impossible (${msg}). Affichage du cache local.`
        );
      }
    } finally {
      chargementEnCoursRef.current = false;
      setChargement(false);
    }
  }, [
    entrepriseId,
    moduleActuel,
    cleCacheUtilisateurs,
    cleCacheRoles,
    cleCacheCaisses,
    cleCacheDepots,
    cleCacheBureaux,
    appelApiUtilisateurs,
    modulesApp,
  ]);

  const chargerDonneesRef = useRef(chargerDonnees);
  useEffect(() => {
    chargerDonneesRef.current = chargerDonnees;
  }, [chargerDonnees]);

  const planifierRechargementSilencieux = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      chargerDonneesRef.current?.({ silencieux: true });
    }, 140);
  }, []);

  useEffect(() => {
    chargerDonneesRef.current?.({ silencieux: false });
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [entrepriseId, moduleActuel]);

  useEffect(() => {
    if (typeof window === 'undefined' || !entrepriseId) return;

    const handlePersonnelUpdated = (event) => {
      const detail = event?.detail;
      if (detail?.entrepriseId && String(detail.entrepriseId) !== String(entrepriseId)) return;
      planifierRechargementSilencieux();
    };

    const handleStorageChange = (e) => {
      if (e.key === `4ts_personnel_sync_${entrepriseId}` && e.newValue) {
        planifierRechargementSilencieux();
      }
    };

    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(`4ts_personnel_channel_${entrepriseId}`);
        bc.onmessage = () => planifierRechargementSilencieux();
      }
    } catch {}

    window.addEventListener('4ts_personnel_updated', handlePersonnelUpdated);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener('4ts_personnel_updated', handlePersonnelUpdated);
      window.removeEventListener('storage', handleStorageChange);
      if (bc) {
        try {
          bc.close();
        } catch {}
      }
    };
  }, [entrepriseId, planifierRechargementSilencieux]);

  useEffect(() => {
    if (typeof window === 'undefined' || !entrepriseId) return;

    let cancelled = false;
    const channelId = `4ts_utilisateurs_rt_${entrepriseId}_${moduleActuel}`;
    let channel = null;

    try {
      const existants =
        typeof supabase.getChannels === 'function' ? supabase.getChannels() : [];
      existants.forEach((ch) => {
        if (ch?.topic === `realtime:${channelId}`) {
          try {
            supabase.removeChannel(ch);
          } catch {}
        }
      });

      channel = supabase.channel(channelId).on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'utilisateurs',
          filter: `id_entreprise=eq.${entrepriseId}`,
        },
        () => {
          if (!cancelled) planifierRechargementSilencieux();
        }
      );

      if (channel && typeof channel.subscribe === 'function') {
        channel.subscribe();
      }
    } catch (err) {
      console.warn('Realtime utilisateurs non initialisé :', err?.message || err);
    }

    return () => {
      cancelled = true;
      if (channel) {
        try {
          channel.unsubscribe();
        } catch {}
        try {
          supabase.removeChannel(channel);
        } catch {}
      }
    };
  }, [entrepriseId, moduleActuel, planifierRechargementSilencieux]);

  const gererSaisieTelephone = (e) => {
    const chiffres = e.target.value.replace(/[^0-9]/g, '');
    setNouveauUser({ ...nouveauUser, telephone: chiffres });
  };

  const gererSelectionImage = (e) => {
    const fichier = e.target.files[0];
    if (fichier) {
      const lecteur = new FileReader();
      lecteur.onloadend = () => setNouveauUser((prev) => ({ ...prev, photo: lecteur.result }));
      lecteur.readAsDataURL(fichier);
    }
  };

  const basculerCaisseAutorisee = (caisseIdVal) => {
    const idStr = String(caisseIdVal);
    setNouveauUser((prev) => {
      const actuelles = parseListeIds(prev.caisses_autorisees);
      const existe = actuelles.includes(idStr);
      let prochaineDefaut = prev.id_caisse_defaut ? String(prev.id_caisse_defaut) : '';
      const prochaines = existe
        ? actuelles.filter((id) => id !== idStr)
        : [...actuelles, idStr];
      if (existe && prochaineDefaut === idStr) prochaineDefaut = prochaines[0] || '';
      if (!existe && !prochaineDefaut) prochaineDefaut = idStr;
      return {
        ...prev,
        caisses_autorisees: prochaines,
        id_caisse_defaut: prochaineDefaut,
        id_caisse: prochaineDefaut,
      };
    });
  };

  const definirCaisseParDefaut = (caisseIdVal) => {
    const idStr = String(caisseIdVal);
    setNouveauUser((prev) => {
      const actuelles = parseListeIds(prev.caisses_autorisees);
      const prochaines = actuelles.includes(idStr) ? actuelles : [...actuelles, idStr];
      return {
        ...prev,
        caisses_autorisees: prochaines,
        id_caisse_defaut: idStr,
        id_caisse: idStr,
      };
    });
  };

  const basculerDepotAutorise = (depotIdVal) => {
    const idStr = String(depotIdVal);
    setNouveauUser((prev) => {
      const actuels = parseListeIds(prev.depots_autorises);
      const existe = actuels.includes(idStr);
      let prochainDefaut = prev.id_depot_defaut ? String(prev.id_depot_defaut) : '';
      const prochains = existe ? actuels.filter((id) => id !== idStr) : [...actuels, idStr];
      if (existe && prochainDefaut === idStr) prochainDefaut = prochains[0] || '';
      if (!existe && !prochainDefaut) prochainDefaut = idStr;
      return { ...prev, depots_autorises: prochains, id_depot_defaut: prochainDefaut };
    });
  };

  const definirDepotParDefaut = (depotIdVal) => {
    const idStr = String(depotIdVal);
    setNouveauUser((prev) => {
      const actuels = parseListeIds(prev.depots_autorises);
      const prochains = actuels.includes(idStr) ? actuels : [...actuels, idStr];
      return { ...prev, depots_autorises: prochains, id_depot_defaut: idStr };
    });
  };

  const basculerBureauAutorise = (bureauIdVal) => {
    const idStr = String(bureauIdVal);
    setNouveauUser((prev) => {
      const actuels = parseListeIds(prev.bureaux_vote_autorises);
      const existe = actuels.includes(idStr);
      let prochainDefaut = prev.id_bureau_vote_defaut ? String(prev.id_bureau_vote_defaut) : '';
      const prochains = existe ? actuels.filter((id) => id !== idStr) : [...actuels, idStr];
      if (existe && prochainDefaut === idStr) prochainDefaut = prochains[0] || '';
      if (!existe && !prochaineDefaut) prochainDefaut = idStr;
      return { ...prev, bureaux_vote_autorises: prochains, id_bureau_vote_defaut: prochainDefaut };
    });
  };

  const definirBureauParDefaut = (bureauIdVal) => {
    const idStr = String(bureauIdVal);
    setNouveauUser((prev) => {
      const actuels = parseListeIds(prev.bureaux_vote_autorises);
      const prochains = actuels.includes(idStr) ? actuels : [...actuels, idStr];
      return { ...prev, bureaux_vote_autorises: prochains, id_bureau_vote_defaut: idStr };
    });
  };

  const basculerModuleCible = (modId) => {
    if (!modulesSouscrits.includes(modId)) {
      setEtatModale({
        ouverte: true,
        titre: 'Module non souscrit',
        message: `Votre entreprise n'a pas souscrit au module "${modId}". Veuillez souscrire à ce module pour y autoriser du personnel.`,
        type: 'erreur',
        onConfirmer: null,
      });
      return;
    }
    setNouveauUser((prev) => ({
      ...prev,
      modules_cibles: prev.modules_cibles.includes(modId)
        ? prev.modules_cibles.filter((m) => m !== modId)
        : [...prev.modules_cibles, modId],
    }));
  };

  const togglePermissionUser = (moduleId, action) => {
    setNouveauUser((prev) => {
      const permsModule = prev.permissions[moduleId] || {
        lecture: false,
        creation: false,
        modification: false,
        suppression: false,
      };
      const nouvelleValeur = !permsModule[action];
      const majModule = { ...permsModule, [action]: nouvelleValeur };
      if (
        (action === 'creation' || action === 'modification' || action === 'suppression') &&
        nouvelleValeur
      ) {
        majModule.lecture = true;
      }
      return { ...prev, permissions: { ...prev.permissions, [moduleId]: majModule } };
    });
  };

  const accorderToutModuleUser = (moduleId, toutAccorder) => {
    setNouveauUser((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [moduleId]: {
          lecture: toutAccorder,
          creation: toutAccorder,
          modification: toutAccorder,
          suppression: toutAccorder,
        },
      },
    }));
  };

  const basculerColonneGlobale = (action) => {
    setNouveauUser((prev) => {
      const nouvellesPermissions = { ...prev.permissions };
      const toutActif = modulesApp.every((m) => nouvellesPermissions[m.id]?.[action]);
      const nouvelleValeur = !toutActif;
      modulesApp.forEach((m) => {
        const current = nouvellesPermissions[m.id] || {
          lecture: false,
          creation: false,
          modification: false,
          suppression: false,
        };
        const majModule = { ...current, [action]: nouvelleValeur };
        if (
          (action === 'creation' || action === 'modification' || action === 'suppression') &&
          nouvelleValeur
        ) {
          majModule.lecture = true;
        }
        nouvellesPermissions[m.id] = majModule;
      });
      return { ...prev, permissions: nouvellesPermissions };
    });
  };

  const selectionnerRoleModale = (roleObj) => {
    setNouveauUser((prev) => ({
      ...prev,
      id_role: roleObj ? String(roleObj.id) : '',
      nom_role: roleObj ? roleObj.nom_role : '',
      permissions: construirePermissionsFusionnees(roleObj, {}, modulesApp),
    }));
    setAfficherModaleRoles(false);
  };

  const preparerEnregistrement = (e) => {
    e.preventDefault();
    if (enTrainDeSauvegarder || estLectureSeule) return;

    if (!nouveauUser.nom_complet.trim()) {
      setEtatModale({
        ouverte: true,
        titre: 'Champ requis',
        message: 'Veuillez renseigner le nom du collaborateur.',
        type: 'erreur',
        onConfirmer: null,
      });
      return;
    }
    if (!nouveauUser.id_role) {
      setEtatModale({
        ouverte: true,
        titre: 'Champ requis',
        message: 'Veuillez sélectionner un rôle ou une fonction.',
        type: 'erreur',
        onConfirmer: null,
      });
      return;
    }

    const emailNettoye = (nouveauUser.email || '').trim().toLowerCase();
    const paysObj = LISTE_PAYS.find((p) => p.code === nouveauUser.pays) || LISTE_PAYS[0];
    const chiffresPur = (nouveauUser.telephone || '').replace(/[^0-9]/g, '');
    const mdpNettoye = String(nouveauUser.mot_de_passe || '').trim();
    const mdpDejaEnregistre =
      Boolean(nouveauUser.has_password) ||
      Boolean(userEnEdition && lireMotDePasseLocal(entrepriseId, userEnEdition));

    if (nouveauUser.acces_application) {
      const avaitDejaLicence = Boolean(userEnEdition?.acces_application);
      if (!avaitDejaLicence && nbLicencesUtilisees >= limiteLicenceMax) {
        setEtatModale({
          ouverte: true,
          titre: 'Limite de licences atteinte',
          message: `Votre entreprise a atteint sa limite de ${limiteLicenceMax} licence(s) (${nbLicencesUtilisees}/${limiteLicenceMax} utilisée(s)).`,
          type: 'erreur',
          onConfirmer: null,
        });
        return;
      }
      if (!emailNettoye && chiffresPur.length === 0) {
        setEtatModale({
          ouverte: true,
          titre: 'Information de connexion requise',
          message:
            'Veuillez renseigner soit un email, soit un numéro de téléphone pour permettre la connexion.',
          type: 'erreur',
          onConfirmer: null,
        });
        return;
      }
      if (!mdpNettoye && !mdpDejaEnregistre) {
        setEtatModale({
          ouverte: true,
          titre: 'Mot de passe requis',
          message: "Veuillez renseigner un mot de passe ou code PIN pour l'accès à l'application.",
          type: 'erreur',
          onConfirmer: null,
        });
        return;
      }
      if (chiffresPur.length > 0 && chiffresPur.length !== paysObj.longueur) {
        setEtatModale({
          ouverte: true,
          titre: 'Numéro invalide',
          message: `Numéro invalide pour ${paysObj.code}. Le numéro doit comporter exactement ${paysObj.longueur} chiffres.`,
          type: 'erreur',
          onConfirmer: null,
        });
        return;
      }
    }

    if (chiffresPur.length > 0) {
      const numeroCompletCandidat = `${paysObj.indicatif}${chiffresPur}`;
      const canonCandidat = normaliserTelephoneCanonique(numeroCompletCandidat);
      const doublonTel = utilisateursBruts.find((u) => {
        if (userEnEdition && userEnEdition.id && String(u.id) === String(userEnEdition.id)) {
          return false;
        }
        return normaliserTelephoneCanonique(u.telephone) === canonCandidat;
      });
      if (doublonTel) {
        setEtatModale({
          ouverte: true,
          titre: 'Numéro déjà utilisé',
          message: `Le numéro ${numeroCompletCandidat} est déjà attribué à "${doublonTel.nom_complet} ${doublonTel.prenom || ''}".`,
          type: 'erreur',
          onConfirmer: null,
        });
        return;
      }
    }

    setEtatModale({
      ouverte: true,
      titre: 'Confirmation requise',
      message: nouveauUser.acces_application
        ? `Voulez-vous valider et enregistrer l'accès application et les droits pour "${nouveauUser.nom_complet}" ?`
        : `Voulez-vous enregistrer "${nouveauUser.nom_complet}" SANS accès application (accès décoché) ?`,
      type: 'confirmation',
      onConfirmer: enregistrerUtilisateurDefinitif,
    });
  };

  const sauvegarderUtilisateurViaApi = async (mode, payload, id = null) => {
    const res =
      mode === 'update'
        ? await appelApiUtilisateurs('PATCH', { id, payload })
        : await appelApiUtilisateurs('POST', { payload });

    const rows = Array.isArray(res?.data) ? res.data : res?.data ? [res.data] : [];
    return { data: rows };
  };

  const enregistrerUtilisateurDefinitif = async () => {
    if (enTrainDeSauvegarder || estLectureSeule) return;

    const emailNettoye = (nouveauUser.email || '').trim().toLowerCase();
    const paysObj = LISTE_PAYS.find((p) => p.code === nouveauUser.pays) || LISTE_PAYS[0];
    const chiffresPur = (nouveauUser.telephone || '').replace(/[^0-9]/g, '');

    const modulesCandidats =
      Array.isArray(nouveauUser.modules_cibles) && nouveauUser.modules_cibles.length > 0
        ? [...new Set(nouveauUser.modules_cibles.map((m) => normaliserCodeModule(m)))].filter(
            (m) => IDS_MODULES_VALIDES.includes(m) && modulesSouscrits.includes(m)
          )
        : [moduleActuel];

    const modulesPayload = modulesCandidats.length > 0 ? modulesCandidats : [moduleActuel];
    const modulePrincipal = modulesPayload.includes(moduleActuel) ? moduleActuel : modulesPayload[0];

    const numeroComplet = chiffresPur ? `${paysObj.indicatif}${chiffresPur}` : null;
    const emailFinal = emailNettoye ? emailNettoye : null;

    const selectedRoleObj = roles.find((r) => String(r.id) === String(nouveauUser.id_role));
    const nomRoleFinal = selectedRoleObj
      ? selectedRoleObj.nom_role.trim().toUpperCase()
      : (nouveauUser.nom_role || 'EMPLOYE').trim().toUpperCase();
    const isRoleAdmin = nomRoleFinal === 'ADMINISTRATEUR';

    const depassementQuotaNouvelAcces =
      Boolean(nouveauUser.acces_application) &&
      !Boolean(userEnEdition?.acces_application) &&
      nbLicencesUtilisees >= limiteLicenceMax;
    const aDroitAppli = Boolean(nouveauUser.acces_application) && !depassementQuotaNouvelAcces;

    const permissionsEffectives = isRoleAdmin
      ? { _plein_acces: true }
      : construirePermissionsFusionnees(selectedRoleObj, nouveauUser.permissions, modulesApp);

    const caissesAutoriseesNettoyees = masquerCaissesEtDepots
      ? []
      : parseListeIds(nouveauUser.caisses_autorisees);
    const caisseDefautNettoyee = masquerCaissesEtDepots
      ? null
      : nouveauUser.id_caisse_defaut
        ? String(nouveauUser.id_caisse_defaut)
        : caissesAutoriseesNettoyees[0] ||
          (nouveauUser.id_caisse ? String(nouveauUser.id_caisse) : null);
    const listeCaissesFinale = masquerCaissesEtDepots
      ? []
      : caisseDefautNettoyee && !caissesAutoriseesNettoyees.includes(String(caisseDefautNettoyee))
        ? [String(caisseDefautNettoyee), ...caissesAutoriseesNettoyees]
        : caissesAutoriseesNettoyees;

    const depotsAutorisesNettoyes = masquerCaissesEtDepots
      ? []
      : parseListeIds(nouveauUser.depots_autorises);
    const depotDefautNettoye = masquerCaissesEtDepots
      ? null
      : nouveauUser.id_depot_defaut
        ? String(nouveauUser.id_depot_defaut)
        : depotsAutorisesNettoyes[0] || null;
    const listeDepotsFinale = masquerCaissesEtDepots
      ? []
      : depotDefautNettoye && !depotsAutorisesNettoyes.includes(String(depotDefautNettoye))
        ? [String(depotDefautNettoye), ...depotsAutorisesNettoyes]
        : depotsAutorisesNettoyes;

    const bureauxAutorisesNettoyes = estElectorat
      ? parseListeIds(nouveauUser.bureaux_vote_autorises)
      : [];
    const bureauDefautNettoye = estElectorat
      ? nouveauUser.id_bureau_vote_defaut
        ? String(nouveauUser.id_bureau_vote_defaut)
        : bureauxAutorisesNettoyes[0] || null
      : null;
    const listeBureauxFinale = estElectorat
      ? bureauDefautNettoye && !bureauxAutorisesNettoyes.includes(String(bureauDefautNettoye))
        ? [String(bureauDefautNettoye), ...bureauxAutorisesNettoyes]
        : bureauxAutorisesNettoyes
      : [];

    setEnTrainDeSauvegarder(true);
    try {
      let emplacementIdFinal = nouveauUser.id_emplacement;
      const nomNomCollab = (nouveauUser.nom_complet || '').trim().toUpperCase();
      const prenomCollab = (nouveauUser.prenom || '').trim().toUpperCase();

      if (estRoleLivreurStrict && !emplacementIdFinal) {
        const existant = emplacements.find(
          (e) =>
            String(e.nom_emplacement || '').trim().toUpperCase() === nomNomCollab &&
            normaliserCodeModule(e.module) === 'LIVRAISON'
        );
        if (existant?.id) {
          emplacementIdFinal = existant.id;
        } else {
          try {
            const { data: empCree, error: errEmp } = await supabase
              .from('emplacements_stock')
              .insert([
                {
                  id_entreprise: entrepriseId,
                  module: 'LIVRAISON',
                  nom_emplacement: nomNomCollab,
                  responsable_emplacement: nomNomCollab,
                },
              ])
              .select()
              .maybeSingle();
            if (!errEmp && empCree) {
              emplacementIdFinal = empCree.id;
              setEmplacements((prev) => [...prev, empCree]);
            }
          } catch {}
        }
      }

      const mdpSaisi = String(nouveauUser.mot_de_passe || '').trim();
      const mdpPrecedent = userEnEdition ? lireMotDePasseLocal(entrepriseId, userEnEdition) : '';
      const mdpEffectif = aDroitAppli
        ? mdpSaisi || mdpPrecedent || (userEnEdition?.has_password ? undefined : null)
        : null;

      const basePayload = {
        id_entreprise: entrepriseId,
        nom_complet: nomNomCollab,
        prenom: prenomCollab,
        date_naissance: nouveauUser.date_naissance || null,
        lieu_naissance: (nouveauUser.lieu_naissance || '').trim().toUpperCase(),
        statut_matrimonial: nouveauUser.statut_matrimonial,
        nombre_enfants: parseInt(nouveauUser.nombre_enfants || 0, 10),
        lieu_residence: (nouveauUser.lieu_residence || '').trim().toUpperCase(),
        numero_cni: (nouveauUser.numero_cni || '').trim().toUpperCase(),
        type_collaborateur: nouveauUser.type_collaborateur,
        categorie_permis: estRoleLivreurOuChauffeur
          ? (nouveauUser.categorie_permis || '').trim().toUpperCase()
          : null,
        numero_permis: estRoleLivreurOuChauffeur
          ? (nouveauUser.numero_permis || '').trim().toUpperCase()
          : null,
        email: emailFinal,
        pays: nouveauUser.pays,
        telephone: numeroComplet,
        id_role: nouveauUser.id_role || null,
        nom_role: nomRoleFinal,
        id_caisse: caisseDefautNettoyee,
        id_caisse_defaut: caisseDefautNettoyee,
        caisses_autorisees: listeCaissesFinale,
        id_depot_defaut: depotDefautNettoye,
        depots_autorises: listeDepotsFinale,
        id_bureau_vote_defaut: bureauDefautNettoye,
        bureaux_vote_autorises: listeBureauxFinale,
        id_emplacement: estRoleLivreurStrict ? emplacementIdFinal || null : null,
        photo: nouveauUser.photo || null,
        statut: nouveauUser.statut,
        acces_application: aDroitAppli,
        permissions: permissionsEffectives,
        modules_cibles: modulesPayload,
      };
      if (mdpEffectif !== undefined) {
        basePayload.mot_de_passe = mdpEffectif;
      }

      let savedUser = null;
      if (userEnEdition && userEnEdition.id) {
        const { data: updRows } = await sauvegarderUtilisateurViaApi(
          'update',
          { ...basePayload, module: modulePrincipal },
          userEnEdition.id
        );
        savedUser = {
          ...(updRows && updRows[0] ? updRows[0] : {}),
          ...basePayload,
          id: userEnEdition.id,
          module: modulePrincipal,
        };
      } else {
        const { data: insRows } = await sauvegarderUtilisateurViaApi('insert', {
          ...basePayload,
          module: modulePrincipal,
        });
        savedUser = {
          ...(insRows && insRows[0] ? insRows[0] : {}),
          ...basePayload,
          module: modulePrincipal,
        };
      }

      const mdpAConserverLocal = mdpEffectif || mdpPrecedent || '';
      if (aDroitAppli && mdpAConserverLocal) {
        enregistrerMotDePasseLocal(entrepriseId, savedUser, mdpAConserverLocal);
      } else if (!aDroitAppli) {
        effacerMotDePasseLocal(entrepriseId, savedUser);
      }

      enregistrerDansRegistreDepotsLocal(
        entrepriseId,
        moduleActuel,
        savedUser,
        listeDepotsFinale,
        depotDefautNettoye
      );
      modulesPayload.forEach((modCible) => {
        enregistrerDansRegistreDepotsLocal(
          entrepriseId,
          modCible,
          savedUser,
          listeDepotsFinale,
          depotDefautNettoye
        );
      });

      if (estElectorat) {
        enregistrerDansRegistreBureauxLocal(
          entrepriseId,
          savedUser,
          listeBureauxFinale,
          bureauDefautNettoye
        );
      }

      const hasPwdFinal = Boolean(
        aDroitAppli &&
          (savedUser.has_password ||
            mdpAConserverLocal ||
            (userEnEdition && userEnEdition.has_password))
      );

      const userNormalise = {
        ...savedUser,
        created_at: savedUser.created_at || userEnEdition?.created_at || new Date().toISOString(),
        id_caisse: caisseDefautNettoyee || null,
        id_caisse_defaut: caisseDefautNettoyee || null,
        caisses_autorisees: listeCaissesFinale,
        id_depot_defaut: depotDefautNettoye || null,
        depots_autorises: listeDepotsFinale,
        id_bureau_vote_defaut: bureauDefautNettoye || null,
        bureaux_vote_autorises: listeBureauxFinale,
        acces_application: aDroitAppli,
        has_password: hasPwdFinal,
        mot_de_passe: aDroitAppli ? mdpAConserverLocal : null,
        permissions: permissionsEffectives,
      };

      const appartientModuleCourant = appartientStrictementEntrepriseEtModule(
        userNormalise,
        entrepriseId,
        moduleActuel
      );

      setUtilisateursBruts((prev) => {
        const sansAncien = prev.filter((u) => String(u.id) !== String(userNormalise.id));
        return [...sansAncien, userNormalise];
      });
      setUtilisateurs((prev) => {
        const sansAncien = prev.filter((u) => String(u.id) !== String(userNormalise.id));
        const prochaineListe = appartientModuleCourant
          ? [...sansAncien, userNormalise]
          : sansAncien;
        ecrireCacheSecurise(cleCacheUtilisateurs, prochaineListe);
        return prochaineListe;
      });

      notifierChangementPersonnel(entrepriseId, userEnEdition ? 'UPDATE' : 'INSERT', savedUser);
      annulerForm();
      await chargerDonnees({ silencieux: true });

      setEtatModale({
        ouverte: true,
        titre: 'Opération réussie',
        message: 'Collaborateur enregistré et synchronisé en base Supabase !',
        type: 'succes',
        onConfirmer: null,
      });
    } catch (err) {
      setEtatModale({
        ouverte: true,
        titre: 'Erreur',
        message: 'Erreur lors de l’enregistrement : ' + err.message,
        type: 'erreur',
        onConfirmer: null,
      });
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const ouvrirEdition = (user) => {
    setUserEnEdition(user);
    setOngletFicheActif('infos');
    let telLocal = user.telephone || '';
    const paysTrouve =
      LISTE_PAYS.find((p) => user.telephone && user.telephone.startsWith(p.indicatif)) || LISTE_PAYS[0];
    if (user.telephone && user.telephone.startsWith(paysTrouve.indicatif)) {
      telLocal = user.telephone.replace(paysTrouve.indicatif, '');
    }

    let roleIdMatch = '';
    let roleObjMatch = null;
    if (user.id_role && roles.some((r) => String(r.id) === String(user.id_role))) {
      roleIdMatch = String(user.id_role);
      roleObjMatch = roles.find((r) => String(r.id) === String(user.id_role));
    } else if (user.nom_role) {
      const roleParNom = roles.find(
        (r) => (r.nom_role || '').trim().toUpperCase() === user.nom_role.trim().toUpperCase()
      );
      if (roleParNom) {
        roleIdMatch = String(roleParNom.id);
        roleObjMatch = roleParNom;
      }
    }

    const modulesDetectes = extraireModulesUtilisateur(user, moduleActuel).filter((m) =>
      modulesSouscrits.includes(m)
    );
    const aDroitAppli = Boolean(user.acces_application);
    const mdpBrut = String(user.mot_de_passe || '').trim();
    const mdpClairApi = mdpBrut && !estHashMotDePasse(mdpBrut) ? mdpBrut : '';
    const mdpLocal = aDroitAppli
      ? mdpClairApi || lireMotDePasseLocal(entrepriseId, user)
      : '';
    const caissesAutoriseesDetectees = extraireCaissesAutoriseesUtilisateur(user);
    const caisseDefautDetectee =
      user.id_caisse_defaut || user.id_caisse || caissesAutoriseesDetectees[0] || '';
    const depotsAutorisesDetectees = extraireDepotsAutorisesUtilisateur(user, entrepriseId, moduleActuel);
    const depotDefautDetecte = extraireDepotDefautUtilisateur(
      user,
      depotsAutorisesDetectees,
      entrepriseId,
      moduleActuel
    );
    const bureauxAutorisesDetectees = extraireBureauxAutorisesUtilisateur(user, entrepriseId);
    const bureauDefautDetecte = extraireBureauDefautUtilisateur(
      user,
      bureauxAutorisesDetectees,
      entrepriseId
    );

    setNouveauUser({
      nom_complet: user.nom_complet || '',
      prenom: user.prenom || '',
      date_naissance: user.date_naissance || '',
      lieu_naissance: user.lieu_naissance || '',
      statut_matrimonial: user.statut_matrimonial || 'CELIBATAIRE',
      nombre_enfants: user.nombre_enfants || 0,
      lieu_residence: user.lieu_residence || '',
      numero_cni: user.numero_cni || '',
      type_collaborateur: user.type_collaborateur || 'EMPLOYE',
      categorie_permis: user.categorie_permis || '',
      numero_permis: user.numero_permis || '',
      email: (user.email || '').toLowerCase(),
      pays: user.pays || paysTrouve.code,
      telephone: telLocal.replace(/[^0-9]/g, ''),
      mot_de_passe: mdpLocal,
      has_password: Boolean(user.has_password || mdpLocal),
      id_role: roleIdMatch,
      nom_role: user.nom_role || '',
      id_caisse: caisseDefautDetectee ? String(caisseDefautDetectee) : '',
      id_caisse_defaut: caisseDefautDetectee ? String(caisseDefautDetectee) : '',
      caisses_autorisees: caissesAutoriseesDetectees.map(String),
      id_depot_defaut: depotDefautDetecte ? String(depotDefautDetecte) : '',
      depots_autorises: depotsAutorisesDetectees.map(String),
      id_bureau_vote_defaut: bureauDefautDetecte ? String(bureauDefautDetecte) : '',
      bureaux_vote_autorises: bureauxAutorisesDetectees.map(String),
      id_emplacement: user.id_emplacement || '',
      photo: user.photo || '',
      statut: user.statut || 'ACTIF',
      acces_application: aDroitAppli,
      modules_cibles: modulesDetectes.length > 0 ? modulesDetectes : [moduleActuel],
      permissions: construirePermissionsFusionnees(roleObjMatch, user.permissions || {}, modulesApp),
    });
    setAfficherForm(true);
  };

  const annulerForm = () => {
    if (enTrainDeSauvegarder) return;
    setUserEnEdition(null);
    setOngletFicheActif('infos');
    setNouveauUser(creerEtatUtilisateurVide());
    setAfficherForm(false);
  };

  const supprimerUtilisateur = async () => {
    if (enTrainDeSauvegarder || estLectureSeule || !userEnEdition) return;
    setEtatModale({
      ouverte: true,
      titre: 'Confirmer la suppression',
      message: `Voulez-vous vraiment supprimer définitivement le collaborateur "${userEnEdition.nom_complet}" ?`,
      type: 'confirmation',
      onConfirmer: async () => {
        setEnTrainDeSauvegarder(true);
        try {
          const userSupprime = { ...userEnEdition };
          await appelApiUtilisateurs('DELETE', { id: userEnEdition.id });
          effacerMotDePasseLocal(entrepriseId, userSupprime);

          setUtilisateursBruts((prev) => prev.filter((u) => String(u.id) !== String(userSupprime.id)));
          setUtilisateurs((prev) => {
            const prochaineListe = prev.filter((u) => String(u.id) !== String(userSupprime.id));
            ecrireCacheSecurise(cleCacheUtilisateurs, prochaineListe);
            return prochaineListe;
          });
          notifierChangementPersonnel(entrepriseId, 'DELETE', userSupprime);
          annulerForm();
          await chargerDonnees({ silencieux: true });
        } catch (err) {
          setEtatModale({
            ouverte: true,
            titre: 'Erreur',
            message: 'Erreur : ' + err.message,
            type: 'erreur',
            onConfirmer: null,
          });
        } finally {
          setEnTrainDeSauvegarder(false);
        }
      },
    });
  };

  const gererTri = (colonne) => {
    if (enTrainDeSauvegarder) return;
    if (triCol === colonne) setTriOrdre(triOrdre === 'asc' ? 'desc' : 'asc');
    else {
      setTriCol(colonne);
      setTriOrdre('asc');
    }
  };

  const rendreFlecheTri = (colonne) => {
    if (triCol !== colonne) return <span className="text-slate-400 ml-1">↕</span>;
    return <span className="text-orange-600 ml-1 font-bold">{triOrdre === 'asc' ? '↑' : '↓'}</span>;
  };

  const utilisateursStricts = useMemo(
    () =>
      utilisateurs.filter((u) =>
        appartientStrictementEntrepriseEtModule(u, entrepriseId, moduleActuel)
      ),
    [utilisateurs, entrepriseId, moduleActuel]
  );

  const nbLicencesUtilisees = useMemo(() => {
    const source = utilisateursBruts.length > 0 ? utilisateursBruts : utilisateursStricts;
    const parIdentifiant = new Map();
    source.forEach((u, idx) => {
      const cle = u?.id ? String(u.id) : `idx_${idx}`;
      parIdentifiant.set(cle, Boolean(u?.acces_application));
    });
    return Array.from(parIdentifiant.values()).filter(Boolean).length;
  }, [utilisateursBruts, utilisateursStricts]);

  const limiteLicenceMax = entrepriseInfo?.limite_utilisateurs || 5;

  const mapIdStables = useMemo(() => {
    const triesParCreation = [...utilisateursStricts].sort((a, b) => {
      const tA = a.created_at || '';
      const tB = b.created_at || '';
      if (tA < tB) return -1;
      if (tA > tB) return 1;
      return (a.nom_complet || '').localeCompare(b.nom_complet || '');
    });
    const map = new Map();
    const largeurPad = Math.max(2, String(triesParCreation.length).length);
    triesParCreation.forEach((u, idx) => {
      map.set(u.id, `${entrepriseId}-${String(idx + 1).padStart(largeurPad, '0')}`);
    });
    return map;
  }, [utilisateursStricts, entrepriseId]);

  const usersFiltres = useMemo(() => {
    const query = recherche.toLowerCase();
    const queryDigits = recherche.replace(/[^0-9]/g, '');
    return utilisateursStricts
      .filter((u) => {
        const nomComplet = `${u.nom_complet || ''} ${u.prenom || ''}`.toLowerCase();
        const email = (u.email || '').toLowerCase();
        const roleStr = (u.nom_role || '').toLowerCase();
        const telStr = String(u.telephone || '').replace(/[^0-9]/g, '');
        return (
          nomComplet.includes(query) ||
          email.includes(query) ||
          roleStr.includes(query) ||
          (queryDigits.length >= 3 && telStr.includes(queryDigits))
        );
      })
      .sort((a, b) => {
        let valA = '';
        let valB = '';
        if (triCol === 'id') {
          valA = mapIdStables.get(a.id) || '';
          valB = mapIdStables.get(b.id) || '';
        } else if (triCol === 'nom_complet') {
          valA = a.nom_complet || '';
          valB = b.nom_complet || '';
        } else if (triCol === 'role') {
          const rA = roles.find((r) => String(r.id) === String(a.id_role));
          const rB = roles.find((r) => String(r.id) === String(b.id_role));
          valA = (rA ? rA.nom_role : a.nom_role) || '';
          valB = (rB ? rB.nom_role : b.nom_role) || '';
        } else if (triCol === 'bureaux') {
          valA = String(extraireBureauxAutorisesUtilisateur(a, entrepriseId).length);
          valB = String(extraireBureauxAutorisesUtilisateur(b, entrepriseId).length);
        } else if (triCol === 'acces') {
          valA = String(Boolean(a.acces_application));
          valB = String(Boolean(b.acces_application));
        }
        return triOrdre === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
      });
  }, [utilisateursStricts, recherche, triCol, triOrdre, mapIdStables, roles, entrepriseId]);

  const paysActuelObj = LISTE_PAYS.find((p) => p.code === nouveauUser.pays) || LISTE_PAYS[0];
  const cardStyle = 'bg-white rounded-xl border border-slate-200 shadow-2xs';
  const inputStyle =
    'w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 text-[10px] focus:ring-1 focus:ring-orange-500 focus:outline-none uppercase';
  const tableHeaderStyle =
    'bg-slate-50 text-slate-700 uppercase text-[8.5px] font-extrabold border-b border-slate-200';

  const titreBarreGestion = estElectorat
    ? '👥 GESTION DES SCRUTATEURS & PERMISSIONS'
    : '👥 GESTION DU PERSONNEL & PERMISSIONS';

  const roleSelectionneObj = roles.find((r) => String(r.id) === String(nouveauUser.id_role));
  const libelleRoleActuel = roleSelectionneObj
    ? roleSelectionneObj.nom_role
    : nouveauUser.nom_role || 'Sélectionner un rôle...';

  const rolesNettoyesPourModale = dedupliquerRolesAdmin(roles, utilisateursBruts);
  const rolesFiltresModale = rolesNettoyesPourModale.filter((r) =>
    (r.nom_role || '').toLowerCase().includes(rechercheRoleModale.toLowerCase())
  );

  const caissesAutoriseesIdsSet = new Set(parseListeIds(nouveauUser.caisses_autorisees));
  const caisseDefautIdStr = nouveauUser.id_caisse_defaut
    ? String(nouveauUser.id_caisse_defaut)
    : nouveauUser.id_caisse
      ? String(nouveauUser.id_caisse)
      : '';
  const caisseDefautObj = caisses.find((c) => String(c.id) === caisseDefautIdStr);
  const resumeCaissesAffectees =
    caissesAutoriseesIdsSet.size === 0
      ? 'Sélectionner les caisses (1 ou plusieurs)...'
      : `${caisseDefautObj ? `Défaut : ${caisseDefautObj.nom_caisse || caisseDefautObj.code_caisse}` : 'Caisse par défaut'} (${caissesAutoriseesIdsSet.size})`;

  const caissesFiltreesModale = caisses.filter((c) => {
    const q = rechercheCaisseModale.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.nom_caisse || c.nom || '').toLowerCase().includes(q) ||
      (c.code_caisse || '').toLowerCase().includes(q)
    );
  });

  const depotsAutorisesIdsSet = new Set(parseListeIds(nouveauUser.depots_autorises));
  const depotDefautIdStr = nouveauUser.id_depot_defaut ? String(nouveauUser.id_depot_defaut) : '';
  const depotDefautObj = depots.find((d) => String(d.id || d.ID) === depotDefautIdStr);
  const resumeDepotsAffectees =
    depotsAutorisesIdsSet.size === 0
      ? 'Sélectionner les dépôts (1 ou plusieurs)...'
      : `${depotDefautObj ? `Défaut : ${depotDefautObj.nom_depot || depotDefautObj.Nom_Depot}` : 'Dépôt par défaut'} (${depotsAutorisesIdsSet.size})`;

  const depotsFiltresModale = depots.filter((d) => {
    const q = rechercheDepotModale.trim().toLowerCase();
    if (!q) return true;
    return (
      (d.nom_depot || d.Nom_Depot || '').toLowerCase().includes(q) ||
      (d.adresse_localisation || d.Adresse_Localisation || '').toLowerCase().includes(q)
    );
  });

  const bureauxAutorisesIdsSet = new Set(parseListeIds(nouveauUser.bureaux_vote_autorises));
  const bureauDefautIdStr = nouveauUser.id_bureau_vote_defaut
    ? String(nouveauUser.id_bureau_vote_defaut)
    : '';
  const bureauDefautObj = bureauxVote.find((b) => String(b.id) === bureauDefautIdStr);
  const resumeBureauxAffectes =
    bureauxAutorisesIdsSet.size === 0
      ? 'Affecter 1 ou plusieurs bureaux de vote...'
      : `${bureauDefautObj ? `Défaut : ${bureauDefautObj.nom_bureau || bureauDefautObj.code_bureau}` : 'Bureau par défaut'} (${bureauxAutorisesIdsSet.size})`;

  const bureauxFiltresModale = bureauxVote.filter((b) => {
    const q = rechercheBureauModale.trim().toLowerCase();
    if (!q) return true;
    return [b.nom_bureau, b.code_bureau, b.commune, b.centre_vote]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  return (
    <div className="space-y-2 font-sans text-[10px]">
      {erreurChargement && (
        <div className="p-2 rounded-xl border border-rose-300 bg-rose-50 text-rose-800 font-bold text-[9.5px] flex items-center justify-between gap-2">
          <span>⚠️ {erreurChargement}</span>
          <button
            type="button"
            onClick={() => chargerDonnees({ silencieux: false })}
            className="px-2.5 py-1 rounded bg-rose-700 text-white font-black uppercase text-[9px] shrink-0 cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      )}

      {estLectureSeule && (
        <div className="p-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 font-bold text-[9.5px] flex items-center justify-between gap-2">
          <span>🔒 Licence expirée : consultation active, création/modification/suppression désactivées.</span>
        </div>
      )}

      <div className={`flex justify-between items-center p-2 gap-2 flex-wrap ${cardStyle}`}>
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
          <span className="font-extrabold uppercase text-slate-900 text-[10.5px] truncate">
            {titreBarreGestion}
          </span>
          <span className="text-[9px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-bold border border-slate-200 shrink-0">
            Licences :{' '}
            <strong
              className={
                nbLicencesUtilisees > limiteLicenceMax
                  ? 'text-red-600'
                  : 'text-emerald-700 font-black'
              }
            >
              {nbLicencesUtilisees}
            </strong>{' '}
            / {limiteLicenceMax}
          </span>
        </div>
        <button
          type="button"
          disabled={enTrainDeSauvegarder || (estLectureSeule && !afficherForm)}
          onClick={() => {
            if (enTrainDeSauvegarder) return;
            if (afficherForm) annulerForm();
            else {
              if (estLectureSeule) return;
              setNouveauUser(creerEtatUtilisateurVide());
              setUserEnEdition(null);
              setOngletFicheActif('infos');
              setAfficherForm(true);
            }
          }}
          className={`py-1.5 px-3 rounded-lg font-black transition text-center text-[10px] uppercase flex items-center justify-center gap-1 border shadow-xs ${
            estLectureSeule && !afficherForm
              ? 'bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed'
              : 'bg-orange-600 hover:bg-orange-700 text-white border-orange-700 cursor-pointer'
          }`}
        >
          <span>{afficherForm ? '✖' : '＋'}</span> {afficherForm ? 'Fermer' : 'Nouveau'}
        </button>
      </div>

      <div className="flex justify-start items-center gap-1.5">
        <button
          type="button"
          disabled={enTrainDeSauvegarder}
          onClick={() => {
            if (!enTrainDeSauvegarder) annulerForm();
          }}
          className={`py-1.5 px-3 rounded-xl font-black transition text-center text-[9.5px] uppercase border cursor-pointer truncate ${
            !afficherForm
              ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
              : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
          }`}
        >
          📋 {estElectorat ? 'Liste des scrutateurs' : 'Liste du personnel & tiers'} ({utilisateursStricts.length})
        </button>
      </div>

      {afficherForm && (
        <div className={`p-3 space-y-3 shadow-md max-h-[85vh] overflow-y-auto ${cardStyle}`}>
          <div className="flex justify-between items-center border-b border-slate-100 pb-2">
            <div>
              <h4 className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
                <span>{userEnEdition ? '✏️' : '➕'}</span>{' '}
                {userEnEdition ? 'Fiche du collaborateur / tiers' : 'Nouveau collaborateur / tiers'}
              </h4>
              {userEnEdition && userEnEdition.id && (
                <p className="text-[9px] font-mono font-bold text-orange-600 mt-0.5">
                  ID Unique : {mapIdStables.get(userEnEdition.id) || `${entrepriseId}-01`}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={annulerForm}
              className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition cursor-pointer"
            >
              ✕
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setOngletFicheActif('infos')}
              className={`py-1.5 px-2 rounded-lg font-black text-[9.5px] transition text-center cursor-pointer uppercase ${
                ongletFicheActif === 'infos'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-700 hover:text-slate-900 bg-white border border-slate-200'
              }`}
            >
              👤 Infos
            </button>
            <button
              type="button"
              onClick={() => setOngletFicheActif('modules')}
              className={`py-1.5 px-2 rounded-lg font-black text-[9.5px] transition text-center cursor-pointer uppercase ${
                ongletFicheActif === 'modules'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-700 hover:text-slate-900 bg-white border border-slate-200'
              }`}
            >
              💳 Modules ({nouveauUser.modules_cibles.length})
            </button>
            <button
              type="button"
              onClick={() => setOngletFicheActif('permissions')}
              className={`py-1.5 px-2 rounded-lg font-black text-[9.5px] transition text-center cursor-pointer uppercase ${
                ongletFicheActif === 'permissions'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-700 hover:text-slate-900 bg-white border border-slate-200'
              }`}
            >
              🔑 Droits
            </button>
          </div>

          <form onSubmit={preparerEnregistrement} className="space-y-3" autoComplete="off">
            {ongletFicheActif === 'infos' && (
              <div className="space-y-2.5 animate-fadeIn">
                <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between">
                  <div>
                    <span className="font-black text-[9.5px] uppercase text-slate-900 block">
                      Accès application (Licence / Connexion)
                    </span>
                    <span className="text-[8.5px] font-semibold text-slate-500">
                      {nouveauUser.acces_application
                        ? 'Coché : accès application autorisé et synchronisé.'
                        : 'Décoché : aucun droit de connexion à l’application.'}
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={enTrainDeSauvegarder || estLectureSeule}
                      checked={Boolean(nouveauUser.acces_application)}
                      onChange={(e) => {
                        const coche = e.target.checked;
                        setNouveauUser((prev) => ({
                          ...prev,
                          acces_application: coche,
                          mot_de_passe: coche ? prev.mot_de_passe : '',
                          has_password: coche ? prev.has_password : false,
                        }));
                      }}
                      className="sr-only peer cursor-pointer"
                    />
                    <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-orange-600"></div>
                  </label>
                </div>

                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={gererSelectionImage}
                  accept="image/*"
                  className="hidden"
                />

                <div className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50">
                  <div
                    onClick={() =>
                      !enTrainDeSauvegarder &&
                      !estLectureSeule &&
                      fileInputRef.current &&
                      fileInputRef.current.click()
                    }
                    className="w-12 h-12 rounded-full bg-slate-800 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 shadow-2xs cursor-pointer hover:opacity-80 transition"
                  >
                    {nouveauUser.photo ? (
                      <img src={nouveauUser.photo} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-white text-xs font-black">📷</span>
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="font-black text-[9px] uppercase text-slate-900">Photo de profil</p>
                    <p className="text-[8.5px] font-semibold text-slate-500">Cliquez pour ajouter.</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                      Nom *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={enTrainDeSauvegarder || estLectureSeule}
                      value={nouveauUser.nom_complet}
                      onFocus={handleInputFocusSelect}
                      onChange={(e) =>
                        setNouveauUser({ ...nouveauUser, nom_complet: e.target.value.toUpperCase() })
                      }
                      placeholder="EX: MBOA"
                      className={inputStyle}
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                      Prénom
                    </label>
                    <input
                      type="text"
                      disabled={enTrainDeSauvegarder || estLectureSeule}
                      value={nouveauUser.prenom}
                      onFocus={handleInputFocusSelect}
                      onChange={(e) =>
                        setNouveauUser({ ...nouveauUser, prenom: e.target.value.toUpperCase() })
                      }
                      placeholder="EX: JEAN"
                      className={inputStyle}
                    />
                  </div>
                </div>

                <div
                  className={`grid gap-2 ${
                    estElectorat || !estModeLivraison ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  <div>
                    <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                      Rôle / Fonction ({moduleActuel}) *
                    </label>
                    <button
                      type="button"
                      disabled={enTrainDeSauvegarder || estLectureSeule}
                      onClick={() => {
                        setRechercheRoleModale('');
                        setAfficherModaleRoles(true);
                      }}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 text-[10px] text-left flex justify-between items-center uppercase cursor-pointer hover:bg-slate-100 transition"
                    >
                      <span className="truncate">{libelleRoleActuel}</span>
                      <span className="text-slate-400">🔍</span>
                    </button>
                  </div>

                  {estElectorat && (
                    <div>
                      <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                        Bureaux de vote affectés (1 ou plusieurs)
                      </label>
                      <button
                        type="button"
                        disabled={enTrainDeSauvegarder || estLectureSeule}
                        onClick={async () => {
                          setRechercheBureauModale('');
                          setAfficherModaleBureaux(true);
                          await rafraichirBureauxDepuisBase();
                        }}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 text-[10px] text-left flex justify-between items-center cursor-pointer hover:bg-slate-100 transition"
                      >
                        <span className="truncate">{resumeBureauxAffectes}</span>
                        <span className="text-slate-400 shrink-0 ml-1">📍</span>
                      </button>
                    </div>
                  )}

                  {!masquerCaissesEtDepots && (
                    <>
                      <div>
                        <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                          Caisses autorisées & par défaut
                        </label>
                        <button
                          type="button"
                          disabled={enTrainDeSauvegarder || estLectureSeule}
                          onClick={async () => {
                            setRechercheCaisseModale('');
                            setAfficherModaleCaisses(true);
                            await rafraichirCaissesDepuisBase();
                          }}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 text-[10px] text-left flex justify-between items-center cursor-pointer hover:bg-slate-100 transition"
                        >
                          <span className="truncate">{resumeCaissesAffectees}</span>
                          <span className="text-slate-400 shrink-0 ml-1">💵</span>
                        </button>
                      </div>

                      <div>
                        <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                          Dépôts autorisés & par défaut
                        </label>
                        <button
                          type="button"
                          disabled={enTrainDeSauvegarder || estLectureSeule}
                          onClick={async () => {
                            setRechercheDepotModale('');
                            setAfficherModaleDepots(true);
                            await rafraichirDepotsDepuisBase();
                          }}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 text-[10px] text-left flex justify-between items-center cursor-pointer hover:bg-slate-100 transition"
                        >
                          <span className="truncate">{resumeDepotsAffectees}</span>
                          <span className="text-slate-400 shrink-0 ml-1">🏢</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {nouveauUser.acces_application && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                        Mot de Passe de Connexion {nouveauUser.has_password ? '(enregistré)' : '*'}
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type={afficherMotDePasse ? 'text' : 'password'}
                          disabled={enTrainDeSauvegarder || estLectureSeule}
                          required={nouveauUser.acces_application && !nouveauUser.has_password}
                          value={nouveauUser.mot_de_passe}
                          onFocus={handleInputFocusSelect}
                          onChange={(e) =>
                            setNouveauUser({ ...nouveauUser, mot_de_passe: e.target.value })
                          }
                          placeholder={
                            nouveauUser.has_password
                              ? 'Défini (saisir pour modifier)'
                              : 'Mot de passe ou PIN'
                          }
                          autoComplete="new-password"
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 text-[10px] focus:ring-1 focus:ring-orange-500 focus:outline-none font-mono pr-7"
                        />
                        <button
                          type="button"
                          disabled={enTrainDeSauvegarder}
                          onClick={() => setAfficherMotDePasse(!afficherMotDePasse)}
                          className="absolute right-2 text-slate-400 hover:text-slate-700 text-xs cursor-pointer"
                        >
                          {afficherMotDePasse ? '🙈' : '👁️'}
                        </button>
                      </div>
                    </div>
<p className="text-[8px] font-semibold mt-1 text-amber-700">
                        {nouveauUser.mot_de_passe
                          ? '💾 Disponible en cache local sur ce navigateur'
                          : nouveauUser.has_password
                            ? '🔒 Hashé serveur (non relisible après reconnexion)'
                            : 'Aucun mot de passe défini'}
                      </p>
                    <div>
                      <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                        Email
                      </label>
                      <input
                        type="email"
                        disabled={enTrainDeSauvegarder || estLectureSeule}
                        value={nouveauUser.email}
                        onFocus={handleInputFocusSelect}
                        onChange={(e) =>
                          setNouveauUser({ ...nouveauUser, email: e.target.value.toLowerCase() })
                        }
                        autoComplete="off"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 text-[10px] focus:ring-1 focus:ring-orange-500 focus:outline-none lowercase"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-100">
                  <div>
                    <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                      Pays
                    </label>
                    <select
                      disabled={enTrainDeSauvegarder || estLectureSeule}
                      value={nouveauUser.pays}
                      onChange={(e) => setNouveauUser({ ...nouveauUser, pays: e.target.value })}
                      className={inputStyle}
                    >
                      {LISTE_PAYS.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.code.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                      Téléphone ({paysActuelObj.longueur} chiffres)
                    </label>
                    <div className="flex items-center rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                      <span className="px-2 py-1.5 text-[9.5px] font-extrabold border-r border-slate-200 bg-slate-100 text-slate-700 shrink-0">
                        {paysActuelObj.indicatif}
                      </span>
                      <input
                        type="text"
                        disabled={enTrainDeSauvegarder || estLectureSeule}
                        maxLength={paysActuelObj.longueur}
                        value={nouveauUser.telephone}
                        onFocus={handleInputFocusSelect}
                        onChange={gererSaisieTelephone}
                        className="w-full p-1.5 font-mono text-[10px] font-bold bg-slate-50 text-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {!nouveauUser.acces_application && (
                  <div>
                    <label className="block font-bold text-[7.5px] text-slate-600 uppercase mb-0.5">
                      Email
                    </label>
                    <input
                      type="email"
                      disabled={enTrainDeSauvegarder || estLectureSeule}
                      value={nouveauUser.email}
                      onFocus={handleInputFocusSelect}
                      onChange={(e) =>
                        setNouveauUser({ ...nouveauUser, email: e.target.value.toLowerCase() })
                      }
                      autoComplete="off"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 text-[10px] focus:ring-1 focus:ring-orange-500 focus:outline-none lowercase"
                    />
                  </div>
                )}
              </div>
            )}

            {ongletFicheActif === 'modules' && (
              <div className="space-y-2 animate-fadeIn">
                <div className="p-2.5 rounded-xl space-y-1.5 border border-slate-200 bg-slate-50">
                  <span className="font-black text-[9.5px] uppercase block text-slate-900">
                    💳 Modules autorisés :
                  </span>
                  <div className="grid grid-cols-1 gap-1.5 pt-1">
                    {MODULES_DISPONIBLES.map((mod) => {
                      const estSouscrit = modulesSouscrits.includes(mod.id);
                      const estCoche = nouveauUser.modules_cibles.includes(mod.id);
                      return (
                        <div
                          key={mod.id}
                          onClick={() => estSouscrit && !estLectureSeule && basculerModuleCible(mod.id)}
                          className={`flex items-center justify-between p-2 rounded-lg border transition select-none ${
                            !estSouscrit || estLectureSeule
                              ? 'bg-slate-100 border-slate-200 text-slate-400 opacity-60 cursor-not-allowed'
                              : estCoche
                                ? 'bg-orange-50 border-orange-300 text-slate-900 font-black cursor-pointer shadow-2xs'
                                : 'bg-white border-slate-200 text-slate-800 cursor-pointer hover:bg-slate-50 font-bold'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <input
                              type="checkbox"
                              disabled={!estSouscrit || estLectureSeule}
                              checked={estCoche}
                              onChange={() => {}}
                              className="w-3.5 h-3.5 accent-orange-600 rounded cursor-pointer disabled:cursor-not-allowed"
                            />
                            <span className="text-[9.5px] truncate">{mod.label}</span>
                          </div>
                          {!estSouscrit && (
                            <span className="text-[8px] px-1.5 py-0.5 rounded font-bold bg-slate-200 text-slate-600 shrink-0">
                              Non souscrit
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {ongletFicheActif === 'permissions' && (
              <div className="space-y-2 animate-fadeIn">
                <div className="flex justify-between items-center">
                  <span className="font-black text-[9.5px] uppercase text-slate-900">
                    🔑 Droits & Permissions ({moduleActuel})
                  </span>
                  <button
                    type="button"
                    onClick={() => setAfficherModalePermissions(true)}
                    className="px-2.5 py-1 rounded-lg text-[9px] font-black transition cursor-pointer border bg-slate-800 hover:bg-slate-700 text-white border-slate-800"
                  >
                    🛠️ Matrice complète
                  </button>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-[40vh] bg-white">
                  <table className="w-full text-left text-[9.5px]">
                    <thead className={tableHeaderStyle}>
                      <tr>
                        <th className="p-2">Module / Table</th>
                        <th className="p-2 text-center">Lecture</th>
                        <th className="p-2 text-center">Création</th>
                        <th className="p-2 text-center">Modif.</th>
                        <th className="p-2 text-center">Suppr.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-[9.5px] text-slate-900 bg-white">
                      {modulesApp.map((m) => {
                        const p = nouveauUser.permissions[m.id] || {
                          lecture: false,
                          creation: false,
                          modification: false,
                          suppression: false,
                        };
                        return (
                          <tr key={m.id} className="hover:bg-orange-50/70 transition">
                            <td className="p-2 font-extrabold text-slate-900">{m.nom}</td>
                            <td className="p-2 text-center">
                              <input
                                type="checkbox"
                                disabled={estLectureSeule}
                                checked={p.lecture}
                                onChange={() => togglePermissionUser(m.id, 'lecture')}
                                className="w-3.5 h-3.5 accent-orange-600 rounded cursor-pointer disabled:cursor-not-allowed"
                              />
                            </td>
                            <td className="p-2 text-center">
                              <input
                                type="checkbox"
                                disabled={estLectureSeule}
                                checked={p.creation}
                                onChange={() => togglePermissionUser(m.id, 'creation')}
                                className="w-3.5 h-3.5 accent-emerald-600 rounded cursor-pointer disabled:cursor-not-allowed"
                              />
                            </td>
                            <td className="p-2 text-center">
                              <input
                                type="checkbox"
                                disabled={estLectureSeule}
                                checked={p.modification}
                                onChange={() => togglePermissionUser(m.id, 'modification')}
                                className="w-3.5 h-3.5 accent-blue-600 rounded cursor-pointer disabled:cursor-not-allowed"
                              />
                            </td>
                            <td className="p-2 text-center">
                              <input
                                type="checkbox"
                                disabled={estLectureSeule}
                                checked={p.suppression}
                                onChange={() => togglePermissionUser(m.id, 'suppression')}
                                className="w-3.5 h-3.5 accent-rose-600 rounded cursor-pointer disabled:cursor-not-allowed"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex justify-between items-center">
              {userEnEdition ? (
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder || estLectureSeule}
                  onClick={supprimerUtilisateur}
                  className={`font-bold px-3 py-1.5 rounded-lg text-[10px] shadow-2xs transition ${
                    estLectureSeule
                      ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      : 'bg-red-600 hover:bg-red-700 text-white cursor-pointer'
                  }`}
                >
                  🗑️ Supprimer
                </button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={annulerForm}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold px-3.5 py-1.5 rounded-lg text-[10px] transition cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={enTrainDeSauvegarder || estLectureSeule}
                  className={`font-black px-4 py-1.5 rounded-lg text-[10px] shadow-2xs transition ${
                    estLectureSeule
                      ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                  }`}
                >
                  {enTrainDeSauvegarder
                    ? 'Enregistrement...'
                    : userEnEdition
                      ? 'Mettre à jour'
                      : '✅ Enregistrer'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {afficherModaleBureaux && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md max-h-[82vh] p-4 flex flex-col space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2 shrink-0">
              <div>
                <h4 className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
                  <span>📍</span> Bureaux de vote affectés & Bureau par défaut
                </h4>
                <p className="text-[8.5px] font-semibold text-slate-500">
                  Cochez 1 ou plusieurs bureaux pour ce scrutateur, puis choisissez le défaut.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAfficherModaleBureaux(false)}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="shrink-0">
              <input
                type="text"
                value={rechercheBureauModale}
                onFocus={handleInputFocusSelect}
                onChange={(e) => setRechercheBureauModale(e.target.value.toUpperCase())}
                placeholder="Rechercher un bureau, commune ou centre..."
                autoFocus
                className={inputStyle}
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5">
              {chargementBureauxModale && bureauxFiltresModale.length === 0 ? (
                <div className="p-4 text-center text-slate-400 font-bold">
                  Chargement des bureaux de vote...
                </div>
              ) : bureauxFiltresModale.length === 0 ? (
                <div className="p-4 text-center text-slate-400 font-bold">
                  Aucun bureau de vote trouvé.
                </div>
              ) : (
                bureauxFiltresModale.map((b) => {
                  const idBureauStr = String(b.id);
                  const estAutorise = bureauxAutorisesIdsSet.has(idBureauStr);
                  const estDefaut = bureauDefautIdStr === idBureauStr;

                  return (
                    <div
                      key={b.id}
                      onClick={() => !estLectureSeule && basculerBureauAutorise(idBureauStr)}
                      className={`p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                        estLectureSeule ? 'cursor-not-allowed opacity-75 ' : 'cursor-pointer '
                      }${
                        estDefaut
                          ? 'bg-emerald-50/80 border-emerald-400 text-slate-900 shadow-2xs'
                          : estAutorise
                            ? 'bg-orange-50/70 border-orange-300 text-slate-900'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          disabled={estLectureSeule}
                          checked={estAutorise}
                          onChange={() => {}}
                          className="w-3.5 h-3.5 accent-orange-600 rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-black uppercase text-[10px] text-slate-900 truncate">
                            {b.commune ? `${b.commune} — ` : ''}
                            {b.nom_bureau || b.code_bureau || 'BUREAU'}
                          </p>
                          <span className="text-[8px] font-bold text-slate-500 uppercase truncate block">
                            {b.centre_vote || ''} {b.code_bureau ? `• ${b.code_bureau}` : ''}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={estLectureSeule}
                        onClick={(e) => {
                          e.stopPropagation();
                          definirBureauParDefaut(idBureauStr);
                        }}
                        className={`px-2 py-1 rounded-lg text-[8.5px] font-black shrink-0 transition cursor-pointer ${
                          estDefaut
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'bg-slate-100 hover:bg-orange-100 text-slate-700 hover:text-orange-800 border border-slate-200'
                        }`}
                      >
                        {estDefaut ? '★ Par défaut' : 'Définir défaut'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 flex justify-between items-center border-t border-slate-100 shrink-0">
              <button
                type="button"
                disabled={estLectureSeule}
                onClick={() =>
                  setNouveauUser((prev) => ({
                    ...prev,
                    bureaux_vote_autorises: [],
                    id_bureau_vote_defaut: '',
                  }))
                }
                className="text-[9px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer disabled:opacity-50"
              >
                Effacer la sélection
              </button>
              <button
                type="button"
                onClick={() => setAfficherModaleBureaux(false)}
                className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded-lg text-[10px] shadow-2xs transition cursor-pointer"
              >
                Valider ({bureauxAutorisesIdsSet.size})
              </button>
            </div>
          </div>
        </div>
      )}

      {afficherModaleCaisses && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md max-h-[82vh] p-4 flex flex-col space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2 shrink-0">
              <div>
                <h4 className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
                  <span>💵</span> Caisses autorisées & Caisse par défaut
                </h4>
                <p className="text-[8.5px] font-semibold text-slate-500">
                  Cochez 1 ou plusieurs caisses, puis choisissez la caisse par défaut.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAfficherModaleCaisses(false)}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="shrink-0">
              <input
                type="text"
                value={rechercheCaisseModale}
                onFocus={handleInputFocusSelect}
                onChange={(e) => setRechercheCaisseModale(e.target.value.toUpperCase())}
                placeholder="Rechercher une caisse..."
                autoFocus
                className={inputStyle}
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5">
              {chargementCaissesModale && caissesFiltreesModale.length === 0 ? (
                <div className="p-4 text-center text-slate-400 font-bold">Chargement des caisses...</div>
              ) : caissesFiltreesModale.length === 0 ? (
                <div className="p-4 text-center text-slate-400 font-bold">
                  Aucune caisse trouvée ({moduleActuel}).
                </div>
              ) : (
                caissesFiltreesModale.map((c) => {
                  const idCaisseStr = String(c.id);
                  const estAutorisee = caissesAutoriseesIdsSet.has(idCaisseStr);
                  const estDefaut = caisseDefautIdStr === idCaisseStr;
                  const libelleCaisse = (c.nom_caisse || c.nom || 'CAISSE').toUpperCase();
                  return (
                    <div
                      key={c.id}
                      onClick={() => !estLectureSeule && basculerCaisseAutorisee(idCaisseStr)}
                      className={`p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                        estLectureSeule ? 'cursor-not-allowed opacity-75 ' : 'cursor-pointer '
                      }${
                        estDefaut
                          ? 'bg-emerald-50/80 border-emerald-400 text-slate-900 shadow-2xs'
                          : estAutorisee
                            ? 'bg-orange-50/70 border-orange-300 text-slate-900'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          disabled={estLectureSeule}
                          checked={estAutorisee}
                          onChange={() => {}}
                          className="w-3.5 h-3.5 accent-orange-600 rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-black uppercase text-[10px] text-slate-900 truncate">
                            {c.code_caisse ? `[${c.code_caisse}] ` : ''}
                            {libelleCaisse}
                          </p>
                          {c.nature && (
                            <span className="text-[8px] font-bold text-slate-500 uppercase">
                              {c.nature}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={estLectureSeule}
                        onClick={(e) => {
                          e.stopPropagation();
                          definirCaisseParDefaut(idCaisseStr);
                        }}
                        className={`px-2 py-1 rounded-lg text-[8.5px] font-black shrink-0 transition cursor-pointer ${
                          estDefaut
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'bg-slate-100 hover:bg-orange-100 text-slate-700 hover:text-orange-800 border border-slate-200'
                        }`}
                      >
                        {estDefaut ? '★ Par défaut' : 'Définir défaut'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 flex justify-between items-center border-t border-slate-100 shrink-0">
              <button
                type="button"
                disabled={estLectureSeule}
                onClick={() =>
                  setNouveauUser((prev) => ({
                    ...prev,
                    caisses_autorisees: [],
                    id_caisse_defaut: '',
                    id_caisse: '',
                  }))
                }
                className="text-[9px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer disabled:opacity-50"
              >
                Effacer la sélection
              </button>
              <button
                type="button"
                onClick={() => setAfficherModaleCaisses(false)}
                className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded-lg text-[10px] shadow-2xs transition cursor-pointer"
              >
                Valider ({caissesAutoriseesIdsSet.size})
              </button>
            </div>
          </div>
        </div>
      )}

      {afficherModaleDepots && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md max-h-[82vh] p-4 flex flex-col space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2 shrink-0">
              <div>
                <h4 className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
                  <span>🏢</span> Dépôts autorisés & Dépôt par défaut
                </h4>
                <p className="text-[8.5px] font-semibold text-slate-500">
                  Cochez 1 ou plusieurs dépôts autorisés, puis choisissez le dépôt par défaut.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAfficherModaleDepots(false)}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="shrink-0">
              <input
                type="text"
                value={rechercheDepotModale}
                onFocus={handleInputFocusSelect}
                onChange={(e) => setRechercheDepotModale(e.target.value.toUpperCase())}
                placeholder="Rechercher un dépôt..."
                autoFocus
                className={inputStyle}
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5">
              {chargementDepotsModale && depotsFiltresModale.length === 0 ? (
                <div className="p-4 text-center text-slate-400 font-bold">Chargement des dépôts...</div>
              ) : depotsFiltresModale.length === 0 ? (
                <div className="p-4 text-center text-slate-400 font-bold">
                  Aucun dépôt trouvé ({moduleActuel}).
                </div>
              ) : (
                depotsFiltresModale.map((d) => {
                  const idDepotStr = String(d.id || d.ID);
                  const estAutorise = depotsAutorisesIdsSet.has(idDepotStr);
                  const estDefaut = depotDefautIdStr === idDepotStr;
                  const libelleDepot = (d.nom_depot || d.Nom_Depot || 'DÉPÔT').toUpperCase();
                  const estFacturation = estDepotFacturationVente(d);
                  return (
                    <div
                      key={idDepotStr}
                      onClick={() => !estLectureSeule && basculerDepotAutorise(idDepotStr)}
                      className={`p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                        estLectureSeule ? 'cursor-not-allowed opacity-75 ' : 'cursor-pointer '
                      }${
                        estDefaut
                          ? 'bg-emerald-50/80 border-emerald-400 text-slate-900 shadow-2xs'
                          : estAutorise
                            ? 'bg-orange-50/70 border-orange-300 text-slate-900'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          disabled={estLectureSeule}
                          checked={estAutorise}
                          onChange={() => {}}
                          className="w-3.5 h-3.5 accent-orange-600 rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-black uppercase text-[10px] text-slate-900 truncate">
                            {libelleDepot}
                          </p>
                          <span
                            className={`inline-block text-[7.5px] font-black px-1.5 py-0.5 rounded mt-0.5 uppercase ${
                              estFacturation
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {estFacturation ? 'Facturation / Vente' : 'Stock / Magasin'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={estLectureSeule}
                        onClick={(e) => {
                          e.stopPropagation();
                          definirDepotParDefaut(idDepotStr);
                        }}
                        className={`px-2 py-1 rounded-lg text-[8.5px] font-black shrink-0 transition cursor-pointer ${
                          estDefaut
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'bg-slate-100 hover:bg-orange-100 text-slate-700 hover:text-orange-800 border border-slate-200'
                        }`}
                      >
                        {estDefaut ? '★ Par défaut' : 'Définir défaut'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 flex justify-between items-center border-t border-slate-100 shrink-0">
              <button
                type="button"
                disabled={estLectureSeule}
                onClick={() =>
                  setNouveauUser((prev) => ({
                    ...prev,
                    depots_autorises: [],
                    id_depot_defaut: '',
                  }))
                }
                className="text-[9px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer disabled:opacity-50"
              >
                Effacer la sélection
              </button>
              <button
                type="button"
                onClick={() => setAfficherModaleDepots(false)}
                className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded-lg text-[10px] shadow-2xs transition cursor-pointer"
              >
                Valider ({depotsAutorisesIdsSet.size})
              </button>
            </div>
          </div>
        </div>
      )}

      {afficherModaleRoles && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md max-h-[80vh] p-4 flex flex-col space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
                <span>🔑</span> Sélectionner un Rôle
              </h4>
              <button
                type="button"
                onClick={() => setAfficherModaleRoles(false)}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div>
              <input
                type="text"
                value={rechercheRoleModale}
                onFocus={handleInputFocusSelect}
                onChange={(e) => setRechercheRoleModale(e.target.value.toUpperCase())}
                placeholder="Rechercher un rôle..."
                autoFocus
                className={inputStyle}
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5">
              {rolesFiltresModale.length === 0 ? (
                <div className="p-4 text-center text-slate-400 font-bold">Aucun rôle trouvé.</div>
              ) : (
                rolesFiltresModale.map((r) => {
                  const estActif = String(nouveauUser.id_role) === String(r.id);
                  return (
                    <div
                      key={r.id}
                      onClick={() => !estLectureSeule && selectionnerRoleModale(r)}
                      className={`p-2.5 rounded-xl border transition flex justify-between items-center ${
                        estLectureSeule ? 'cursor-not-allowed opacity-75 ' : 'cursor-pointer '
                      }${
                        estActif
                          ? 'bg-orange-50 border-orange-500 text-orange-900 font-black shadow-2xs'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800 font-bold'
                      }`}
                    >
                      <span className="uppercase text-[10px]">{r.nom_role}</span>
                      {estActif && <span className="text-orange-600 font-black">✓</span>}
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 flex justify-end border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAfficherModaleRoles(false)}
                className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-black px-4 py-1.5 rounded-lg text-[10px] cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {afficherModalePermissions && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] p-4 flex flex-col space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2 shrink-0">
              <h4 className="font-black uppercase text-xs text-slate-900 flex items-center gap-1.5">
                <span>🔑</span> Matrice complète des Droits ({moduleActuel})
              </h4>
              <button
                type="button"
                onClick={() => setAfficherModalePermissions(false)}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto border border-slate-200 rounded-xl bg-white">
              <table className="w-full text-left text-[9.5px]">
                <thead className={tableHeaderStyle}>
                  <tr>
                    <th className="p-2">Module / Table</th>
                    <th
                      onClick={() => !estLectureSeule && basculerColonneGlobale('lecture')}
                      className="p-2 text-center cursor-pointer hover:bg-orange-100 transition select-none text-orange-800"
                    >
                      Lecture ↕
                    </th>
                    <th
                      onClick={() => !estLectureSeule && basculerColonneGlobale('creation')}
                      className="p-2 text-center cursor-pointer hover:bg-orange-100 transition select-none text-orange-800"
                    >
                      Création ↕
                    </th>
                    <th
                      onClick={() => !estLectureSeule && basculerColonneGlobale('modification')}
                      className="p-2 text-center cursor-pointer hover:bg-orange-100 transition select-none text-orange-800"
                    >
                      Modif. ↕
                    </th>
                    <th
                      onClick={() => !estLectureSeule && basculerColonneGlobale('suppression')}
                      className="p-2 text-center cursor-pointer hover:bg-orange-100 transition select-none text-orange-800"
                    >
                      Suppr. ↕
                    </th>
                    <th className="p-2 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[9.5px] text-slate-900 bg-white">
                  {modulesApp.map((m) => {
                    const p = nouveauUser.permissions[m.id] || {
                      lecture: false,
                      creation: false,
                      modification: false,
                      suppression: false,
                    };
                    const estToutAccorde =
                      p.lecture && p.creation && p.modification && p.suppression;
                    return (
                      <tr key={m.id} className="hover:bg-orange-50/70 transition">
                        <td className="p-2 font-extrabold text-slate-900">{m.nom}</td>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            disabled={estLectureSeule}
                            checked={p.lecture}
                            onChange={() => togglePermissionUser(m.id, 'lecture')}
                            className="w-3.5 h-3.5 accent-orange-600 rounded cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            disabled={estLectureSeule}
                            checked={p.creation}
                            onChange={() => togglePermissionUser(m.id, 'creation')}
                            className="w-3.5 h-3.5 accent-emerald-600 rounded cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            disabled={estLectureSeule}
                            checked={p.modification}
                            onChange={() => togglePermissionUser(m.id, 'modification')}
                            className="w-3.5 h-3.5 accent-blue-600 rounded cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            disabled={estLectureSeule}
                            checked={p.suppression}
                            onChange={() => togglePermissionUser(m.id, 'suppression')}
                            className="w-3.5 h-3.5 accent-rose-600 rounded cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            disabled={estLectureSeule}
                            onClick={() => accorderToutModuleUser(m.id, !estToutAccorde)}
                            className={`px-2 py-0.5 rounded font-black text-[8.5px] cursor-pointer disabled:opacity-50 ${
                              estToutAccorde
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            {estToutAccorde ? 'Retirer tout' : 'Tout accorder'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="pt-2 flex justify-end shrink-0 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAfficherModalePermissions(false)}
                className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-1.5 rounded-lg text-[10px] shadow-2xs transition cursor-pointer"
              >
                Valider 👍
              </button>
            </div>
          </div>
        </div>
      )}

      {etatModale.ouverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-5 space-y-4 text-center shadow-2xl text-slate-900">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto text-xl font-black border ${
                etatModale.type === 'confirmation'
                  ? 'bg-orange-50 text-orange-600 border-orange-200'
                  : etatModale.type === 'succes'
                    ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                    : 'bg-rose-50 text-rose-600 border-rose-200'
              }`}
            >
              {etatModale.type === 'confirmation'
                ? '❓'
                : etatModale.type === 'succes'
                  ? '✓'
                  : '⚠️'}
            </div>

            <div className="space-y-1">
              <h4 className="font-black text-xs uppercase tracking-wider text-slate-900">
                {etatModale.titre}
              </h4>
              <p className="text-[11px] font-semibold leading-relaxed text-slate-600">
                {etatModale.message}
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              {etatModale.type === 'confirmation' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setEtatModale({ ...etatModale, ouverte: false })}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold py-2 rounded-xl text-[10px] transition cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const action = etatModale.onConfirmer;
                      setEtatModale({ ...etatModale, ouverte: false });
                      if (action) action();
                    }}
                    className="flex-1 font-black py-2 rounded-xl text-[10px] shadow-2xs transition cursor-pointer bg-orange-600 hover:bg-orange-700 text-white"
                  >
                    Confirmer
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setEtatModale({ ...etatModale, ouverte: false })}
                  className="w-full font-black py-2 rounded-xl text-[10px] transition shadow-2xs cursor-pointer bg-orange-600 hover:bg-orange-700 text-white"
                >
                  Compris 👍
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {!afficherForm && (
        <>
          <div className={`p-2 ${cardStyle}`}>
            <input
              type="text"
              disabled={enTrainDeSauvegarder}
              value={recherche}
              onFocus={handleInputFocusSelect}
              onChange={(e) => setRecherche(e.target.value.toUpperCase())}
              placeholder="RECHERCHER PAR NOM, RÔLE, EMAIL OU TÉLÉPHONE..."
              className={inputStyle}
            />
          </div>

          <div className="flex justify-between items-center text-[9.5px] px-1 font-bold text-slate-600">
            <span>
              Total répertorié ({moduleActuel}) : <strong>{usersFiltres.length}</strong> personne(s)
            </span>
          </div>

          {chargement && utilisateursStricts.length === 0 ? (
            <div className="p-4 text-center text-slate-400 font-bold">Chargement...</div>
          ) : usersFiltres.length === 0 ? (
            <div className={`p-4 text-center font-bold text-slate-500 ${cardStyle}`}>
              Aucun enregistrement trouvé ({moduleActuel}).
            </div>
          ) : (
            <div className={`overflow-x-auto ${cardStyle}`}>
              <table className="w-full text-left text-[9.5px]">
                <thead className={tableHeaderStyle}>
                  <tr>
                    <th className="p-2 w-8 text-center">Avatar</th>
                    <th
                      onClick={() => !enTrainDeSauvegarder && gererTri('id')}
                      className="p-2 text-center font-mono cursor-pointer hover:text-orange-600 whitespace-nowrap"
                    >
                      ID Unique {rendreFlecheTri('id')}
                    </th>
                    <th
                      onClick={() => !enTrainDeSauvegarder && gererTri('nom_complet')}
                      className="p-2 cursor-pointer hover:text-orange-600"
                    >
                      Nom & Prénom {rendreFlecheTri('nom_complet')}
                    </th>
                    <th
                      onClick={() => !enTrainDeSauvegarder && gererTri('role')}
                      className="p-2 cursor-pointer hover:text-orange-600"
                    >
                      Rôle {rendreFlecheTri('role')}
                    </th>
                    {estElectorat && (
                      <th
                        onClick={() => !enTrainDeSauvegarder && gererTri('bureaux')}
                        className="p-2 cursor-pointer hover:text-orange-600"
                      >
                        Bureaux affectés {rendreFlecheTri('bureaux')}
                      </th>
                    )}
                    <th
                      onClick={() => !enTrainDeSauvegarder && gererTri('acces')}
                      className="p-2 text-center cursor-pointer hover:text-orange-600"
                    >
                      Type d&apos;accès {rendreFlecheTri('acces')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[9.5px] text-slate-900 bg-white">
                  {usersFiltres.map((u) => {
                    const roleTrouve = roles.find((r) => String(r.id) === String(u.id_role));
                    const libelleRole =
                      (roleTrouve ? roleTrouve.nom_role : u.nom_role) || 'NON DÉFINI';
                    const aAcces = Boolean(u.acces_application);
                    const idAffichageLisible = mapIdStables.get(u.id) || `${entrepriseId}-01`;

                    const idsBureauxUser = extraireBureauxAutorisesUtilisateur(u, entrepriseId);
                    const bureauxLabels = idsBureauxUser.map((idB) => {
                      const found = bureauxVote.find((b) => String(b.id) === String(idB));
                      return found
                        ? found.nom_bureau || found.code_bureau || `BV #${idB}`
                        : `BV #${idB}`;
                    });

                    return (
                      <tr
                        key={u.id}
                        onClick={() => !enTrainDeSauvegarder && ouvrirEdition(u)}
                        className="cursor-pointer transition select-none hover:bg-orange-50/70"
                      >
                        <td className="p-2 text-center">
                          <div className="w-6 h-6 rounded-full bg-slate-800 border border-slate-200 mx-auto overflow-hidden flex items-center justify-center">
                            {u.photo ? (
                              <img
                                src={u.photo}
                                alt=""
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  e.target.style.display = 'none';
                                }}
                              />
                            ) : (
                              <span className="text-[8px] font-bold text-white">👤</span>
                            )}
                          </div>
                        </td>
                        <td
                          className="p-2 text-center font-mono font-bold text-[9px] whitespace-nowrap"
                          title={`ID Technique : ${u.id}`}
                        >
                          <span className="px-1.5 py-0.5 rounded border inline-block whitespace-nowrap bg-slate-100 text-slate-800 border-slate-200">
                            {idAffichageLisible}
                          </span>
                        </td>
                        <td className="p-2 font-black uppercase text-slate-900">
                          {u.nom_complet} {u.prenom ? u.prenom : ''}
                        </td>
                        <td className="p-2">
                          <span className="inline-block border px-1.5 py-0.5 rounded font-black text-[9px] whitespace-nowrap bg-slate-100 text-slate-800 border-slate-200">
                            🛡️ {libelleRole}
                          </span>
                        </td>
                        {estElectorat && (
                          <td className="p-2">
                            {bureauxLabels.length === 0 ? (
                              <span className="inline-block px-1.5 py-0.5 rounded text-[8.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                Aucun bureau
                              </span>
                            ) : (
                              <div className="flex flex-wrap gap-1 max-w-[240px]">
                                {bureauxLabels.slice(0, 2).map((lbl, idx) => (
                                  <span
                                    key={`${u.id}_bv_${idx}`}
                                    className="inline-block px-1.5 py-0.5 rounded text-[8.5px] font-bold bg-blue-50 text-blue-800 border border-blue-200 truncate max-w-[115px]"
                                    title={bureauxLabels.join(', ')}
                                  >
                                    📍 {lbl}
                                  </span>
                                ))}
                                {bureauxLabels.length > 2 && (
                                  <span
                                    className="inline-block px-1.5 py-0.5 rounded text-[8.5px] font-black bg-slate-100 text-slate-700 border border-slate-200"
                                    title={bureauxLabels.join(', ')}
                                  >
                                    +{bureauxLabels.length - 2}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                        )}
                        <td className="p-2 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded font-black text-[9px] border whitespace-nowrap ${
                              aAcces
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {aAcces ? '🟢 Utilisateur' : '👤 Terrain'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}