'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const TAILLE_PAGE = 20;

const MOTIFS_STANDARDS = [
  'CARBURANT',
  'TRANSPORT / DÉPLACEMENT',
  'ACHAT FOURNITURES',
  'ENTRETIEN / RÉPARATION',
  'SALAIRE / AVANCE',
  'COMMUNICATION / INTERNET',
  'LOYER / CHARGES',
  'DIVERS'
];

const IDS_MODULES_VALIDES = ['BOUTIQUE', 'LIVRAISON', 'LOGISTIQUE', 'TONTINE', 'ELECTORAT'];

const normaliserCodeModule = (val) =>
  String(val || '')
    .trim()
    .toUpperCase()
    .replace('ESPACE_', '');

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

const normaliserTexteRecherche = (val) =>
  String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

const estStatutUtilisateurActif = (u) => {
  const statut = String(u?.statut || 'ACTIF').trim().toUpperCase();
  return !['INACTIF', 'ARCHIVE', 'ARCHIVED', 'SUPPRIME', 'SUPPRIMÉ', 'SUSPENDU'].includes(statut);
};

const appartientEntrepriseEtModule = (u, entrepriseId, moduleActuel) => {
  if (!u || !entrepriseId) return false;
  if (String(u.id_entreprise || '').trim() !== String(entrepriseId).trim()) return false;
  if (!estStatutUtilisateurActif(u)) return false;
  const modCible = normaliserCodeModule(moduleActuel);
  return extraireModulesUtilisateur(u, modCible).includes(modCible);
};

const lireHeadersAuth4TS = async (entrepriseId) => {
  const baseHeaders = {
    'x-4ts-entreprise-id': String(entrepriseId || '').trim(),
    'x-4ts-user-email': '',
    'x-4ts-session-token': '',
    'x-4ts-role': ''
  };
  if (typeof window === 'undefined') return baseHeaders;

  let email = '';
  let token = '';
  let role = '';

  const clesUsers = [
    '4ts_user',
    'utilisateur_connecte',
    'utilisateur_actif',
    '4ts_super_admin',
    'super_admin_user'
  ];

  for (const cle of clesUsers) {
    try {
      const raw = localStorage.getItem(cle) || sessionStorage.getItem(cle) || '';
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!email) email = String(parsed?.email || '').trim().toLowerCase();
      if (!token) {
        token = String(
          parsed?.token ||
            parsed?.session_token ||
            parsed?.access_token ||
            parsed?.jwt ||
            parsed?.super_admin_token ||
            ''
        ).trim();
      }
      if (!role) {
        role = String(parsed?.role || parsed?.nom_role || parsed?.type_compte || '')
          .trim()
          .toUpperCase();
      }
    } catch {}
  }

  if (!email) {
    email = String(
      localStorage.getItem('4ts_user_email') ||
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
      '4ts_auth_token',
      '4ts_super_admin_token',
      'sb-access-token',
      'supabase_access_token'
    ];
    for (const cle of clesTokens) {
      const val = String(localStorage.getItem(cle) || sessionStorage.getItem(cle) || '').trim();
      if (val) {
        token = val;
        break;
      }
    }
  }

  if (!token) {
    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (accessToken) token = String(accessToken).trim();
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
    'x-4ts-role': role
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
};

const verifierLicenceExpireeLocale = () => {
  if (typeof window === 'undefined') return false;
  const flag =
    localStorage.getItem('licence_expiree') || localStorage.getItem('4ts_licence_expiree');
  return flag === 'true' || flag === '1';
};

function BarrePagination({
  pageActuelle,
  totalElements,
  taillePage = TAILLE_PAGE,
  onChangerPage,
  libelleElement = 'ligne(s)'
}) {
  const totalPages = Math.max(1, Math.ceil(totalElements / taillePage));
  const pageSure = Math.min(Math.max(1, pageActuelle), totalPages);
  const debut = totalElements === 0 ? 0 : (pageSure - 1) * taillePage + 1;
  const fin = Math.min(totalElements, pageSure * taillePage);

  if (totalElements === 0) return null;

  const btnBase =
    'px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[9px] sm:text-[10px] font-black border transition select-none shrink-0';
  const btnActif = 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300 cursor-pointer';
  const btnInactif = 'bg-slate-50 text-slate-300 border-slate-200 cursor-not-allowed';

  return (
    <div className="py-2 flex flex-wrap items-center justify-between gap-2 text-[9px] sm:text-[10px] text-slate-600">
      <div className="font-bold shrink-0">
        Affichage <span className="font-black text-slate-900">{debut}–{fin}</span> sur{' '}
        <span className="font-black text-slate-900">{totalElements}</span> {libelleElement}
      </div>

      <div className="flex items-center gap-1 flex-wrap">
        <button
          type="button"
          disabled={pageSure <= 1}
          onClick={() => onChangerPage(1)}
          title="Première page"
          className={`${btnBase} ${pageSure <= 1 ? btnInactif : btnActif}`}
        >
          |◀
        </button>
        <button
          type="button"
          disabled={pageSure <= 1}
          onClick={() => onChangerPage(pageSure - 1)}
          className={`${btnBase} ${pageSure <= 1 ? btnInactif : btnActif}`}
        >
          ◀ Préc.
        </button>
        <span className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[9px] sm:text-[10px] font-black bg-orange-600 text-white border border-orange-700 shadow-2xs shrink-0">
          Page {pageSure} / {totalPages}
        </span>
        <button
          type="button"
          disabled={pageSure >= totalPages}
          onClick={() => onChangerPage(pageSure + 1)}
          className={`${btnBase} ${pageSure >= totalPages ? btnInactif : btnActif}`}
        >
          Suiv. ▶
        </button>
        <button
          type="button"
          disabled={pageSure >= totalPages}
          onClick={() => onChangerPage(totalPages)}
          title="Dernière page"
          className={`${btnBase} ${pageSure >= totalPages ? btnInactif : btnActif}`}
        >
          ▶|
        </button>
      </div>
    </div>
  );
}

export default function GestionJournalCaisse({
  entrepriseId = '4TS-234321',
  vueInitiale = 'saisie_operations',
  utilisateurActif = ''
}) {
  const [modeSaisie, setModeSaisie] = useState('historique');
  const [modalNouveauOuverte, setModalNouveauOuverte] = useState(false);
  const [sousOngletControle, setSousOngletControle] = useState('nouveau_controle');
  const [enTrainDeSauvegarder, setEnTrainDeSauvegarder] = useState(false);
  const [estLectureSeule, setEstLectureSeule] = useState(() => verifierLicenceExpireeLocale());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncLicence = () => setEstLectureSeule(verifierLicenceExpireeLocale());
    syncLicence();
    window.addEventListener('storage', syncLicence);
    window.addEventListener('4ts_licence_updated', syncLicence);
    return () => {
      window.removeEventListener('storage', syncLicence);
      window.removeEventListener('4ts_licence_updated', syncLicence);
    };
  }, []);

  const [utilisateurConnecte, setUtilisateurConnecte] = useState(() => {
    if (utilisateurActif) return utilisateurActif.toUpperCase();
    if (typeof window !== 'undefined') {
      const userStored =
        localStorage.getItem('utilisateur_actif') ||
        localStorage.getItem('nom_utilisateur') ||
        localStorage.getItem('user_name') ||
        sessionStorage.getItem('utilisateur_actif') ||
        '';
      if (userStored) return userStored.toUpperCase();

      try {
        const profilCache = localStorage.getItem(`4ts_cache_profil_complet_${entrepriseId}`);
        if (profilCache) {
          const parsed = JSON.parse(profilCache);
          if (parsed?.nom) return String(parsed.nom).toUpperCase();
        }
        const sessionRaw =
          localStorage.getItem('utilisateur_connecte') ||
          localStorage.getItem('utilisateurConnecte') ||
          localStorage.getItem('user');
        if (sessionRaw) {
          if (sessionRaw.trim().startsWith('{')) {
            const parsed = JSON.parse(sessionRaw);
            const nomComplet = `${parsed?.nom_complet || parsed?.nom || ''} ${parsed?.prenom || ''}`.trim();
            if (nomComplet) return nomComplet.toUpperCase();
          } else {
            return sessionRaw.trim().toUpperCase();
          }
        }
      } catch (e) {}
    }
    return 'UTILISATEUR';
  });

  useEffect(() => {
    if (utilisateurActif) {
      setUtilisateurConnecte(utilisateurActif.toUpperCase());
    }
  }, [utilisateurActif]);

  const [modalNotification, setModalNotification] = useState(null);

  const afficherNotification = (titre, texte, type = 'info', onConfirm = null, avecAnnulation = false) => {
    setModalNotification({ titre, texte, type, onConfirm, avecAnnulation });
  };

  const obtenirDateDuJour = () => {
    const d = new Date();
    const annee = d.getFullYear();
    const mois = String(d.getMonth() + 1).padStart(2, '0');
    const jour = String(d.getDate()).padStart(2, '0');
    return `${annee}-${mois}-${jour}`;
  };

  const dateDuJourStr = obtenirDateDuJour();

  const obtenirPremierJourDuMois = () => {
    const d = new Date();
    const annee = d.getFullYear();
    const mois = String(d.getMonth() + 1).padStart(2, '0');
    return `${annee}-${mois}-01`;
  };

  const obtenirDernierJourDuMois = () => {
    const d = new Date();
    const annee = d.getFullYear();
    const mois = d.getMonth() + 1;
    const dernierJour = new Date(annee, mois, 0).getDate();
    return `${annee}-${String(mois).padStart(2, '0')}-${String(dernierJour).padStart(2, '0')}`;
  };

  const premierJourMoisStr = obtenirPremierJourDuMois();
  const dernierJourMoisStr = obtenirDernierJourDuMois();

  const [pageHistorique, setPageHistorique] = useState(1);
  const [pageGrandLivre, setPageGrandLivre] = useState(1);
  const [pageJournal, setPageJournal] = useState(1);
  const [pageEtatsCaisse, setPageEtatsCaisse] = useState(1);
  const [limiteModal, setLimiteModal] = useState(50);

  const [modaleSelection, setModaleSelection] = useState(null);
  const [rechercheModale, setRechercheModale] = useState('');
  const [motifsSauvegardes, setMotifsSauvegardes] = useState([]);

  const [afficherFormulaireNouveauCompte, setAfficherFormulaireNouveauCompte] = useState(false);
  const [formNouveauCompte, setFormNouveauCompte] = useState({
    type_compte: 'CHARGE',
    code_compte: '605007',
    intitule: ''
  });

  const [caisseHistoriqueId, setCaisseHistoriqueId] = useState('');
  const [historiqueDateDebut, setHistoriqueDateDebut] = useState(premierJourMoisStr);
  const [historiqueDateFin, setHistoriqueDateFin] = useState(dateDuJourStr);

  const [dateDebutJournal, setDateDebutJournal] = useState(dateDuJourStr);
  const [dateFinJournal, setDateFinJournal] = useState(dateDuJourStr);
  const [caisseSelectionneeJournal, setCaisseSelectionneeJournal] = useState('');

  const [colonneTriJournal, setColonneTriJournal] = useState('created_at');
  const [ordreTriJournal, setOrdreTriJournal] = useState('asc');

  const [colonneTriGrandLivre, setColonneTriGrandLivre] = useState('created_at');
  const [ordreTriGrandLivre, setOrdreTriGrandLivre] = useState('asc');

  const [dateDebutLivre, setDateDebutLivre] = useState(premierJourMoisStr);
  const [dateFinLivre, setDateFinLivre] = useState(dernierJourMoisStr);
  const [compteLivreId, setCompteLivreId] = useState('');
  const [tiersLivreFiltre, setTiersLivreFiltre] = useState('');

  const [filtreDateDebut, setFiltreDateDebut] = useState(premierJourMoisStr);
  const [filtreDateFin, setFiltreDateFin] = useState(dernierJourMoisStr);
  const [filtreCaisseId, setFiltreCaisseId] = useState('');
  const [filtreCaissierId, setFiltreCaissierId] = useState('');

  useEffect(() => {
    setPageHistorique(1);
  }, [caisseHistoriqueId, historiqueDateDebut, historiqueDateFin]);

  useEffect(() => {
    setPageGrandLivre(1);
  }, [dateDebutLivre, dateFinLivre, compteLivreId, tiersLivreFiltre]);

  useEffect(() => {
    setPageJournal(1);
  }, [dateDebutJournal, dateFinJournal, caisseSelectionneeJournal]);

  useEffect(() => {
    setPageEtatsCaisse(1);
  }, [filtreDateDebut, filtreDateFin, filtreCaisseId, filtreCaissierId]);

  useEffect(() => {
    setLimiteModal(50);
  }, [modaleSelection, rechercheModale]);

  const obtenirModuleActuel = () => {
    if (typeof window !== 'undefined') {
      return (
        normaliserCodeModule(
          localStorage.getItem('module_actif') || localStorage.getItem('moduleActif') || 'BOUTIQUE'
        ) || 'BOUTIQUE'
      );
    }
    return 'BOUTIQUE';
  };

  const moduleActuel = obtenirModuleActuel();
  const cleCacheMouvements = `mouvements_caisse_${entrepriseId}_${moduleActuel}`;
  const cleCacheEtatsCaisse = `etats_caisse_${entrepriseId}_${moduleActuel}`;
  const cleCacheClotures = `clotures_caisses_${entrepriseId}_${moduleActuel}`;
  const cleCacheMotifs = `motifs_caisse_${entrepriseId}_${moduleActuel}`;
  const cleCacheComptesPlan = `comptes_comptables_${entrepriseId}_${moduleActuel}`;
  const cleCacheUtilisateurs = `utilisateurs_${entrepriseId}_${moduleActuel}`;

  const [caisses, setCaisses] = useState([]);
  const [comptes, setComptes] = useState([]);
  const [mouvements, setMouvements] = useState([]);
  const [ventes, setVentes] = useState([]);
  const [approvisionnements, setApprovisionnements] = useState([]);
  const [commandesLivraison, setCommandesLivraison] = useState([]);
  const [emplacementsStock, setEmplacementsStock] = useState([]);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [roles, setRoles] = useState([]);
  const [etatsCaisseList, setEtatsCaisseList] = useState([]);
  const [cloturesCaissesList, setCloturesCaissesList] = useState([]);
  const [chargement, setChargement] = useState(false);

  const estCaissePrincipale = (caisseObj) => {
    if (!caisseObj) return false;
    const nat = (caisseObj.nature || '').toUpperCase();
    const nom = (caisseObj.nom_caisse || '').toUpperCase();
    return nat === 'PRINCIPALE' || nat === 'CAISSE ENTREPRISE' || nom.includes('PRINCIPALE');
  };

  const { caissesAfficheesListe, idsPrincipalesCanoniques, mapAliasVersCanonique } = useMemo(() => {
    const principales = caisses.filter(estCaissePrincipale);
    const canonique =
      principales.find(c => Boolean(c.est_defaut || c.par_defaut)) ||
      principales.find(c => /\b0?1\b/.test(String(c.nom_caisse || '').toUpperCase())) ||
      principales[0] ||
      null;

    const aliasMap = new Map();
    const canonIds = new Set();

    if (canonique) {
      const canonId = String(canonique.id).trim();
      canonIds.add(canonId);
      principales.forEach(p => {
        aliasMap.set(String(p.id).trim(), canonId);
      });
    }

    const listeFiltree = caisses.filter(c => {
      if (!estCaissePrincipale(c) || !canonique) return true;
      return String(c.id).trim() === String(canonique.id).trim();
    });

    return {
      caissesAfficheesListe: listeFiltree,
      idsPrincipalesCanoniques: canonIds,
      mapAliasVersCanonique: aliasMap
    };
  }, [caisses]);

  const resoudreIdCaisseCanonique = useCallback(
    (caisseId) => {
      if (!caisseId) return '';
      const s = String(caisseId).trim();
      return mapAliasVersCanonique.get(s) || s;
    },
    [mapAliasVersCanonique]
  );

  const estReglementClient = (m) => {
    if (!m) return false;
    const lib = String(m.libelle || '').toUpperCase();
    const mode = String(m.mode_reglement || '').toUpperCase();
    return lib.includes('REGLEMENT_CLIENT') || lib.includes('RÈGLEMENT CLIENT') || mode === 'REGLEMENT_CLIENT';
  };

  const determinerTypeMouvementDepuisCompte = useCallback((compteObj, fallbackType = 'SORTIE') => {
    if (!compteObj) return fallbackType;
    const natureCompte = (compteObj.type_compte || '').trim().toUpperCase();
    const codeCompte = String(compteObj.code_compte || '').trim();
    if (
      natureCompte.includes('PRODUIT') ||
      natureCompte.includes('RECETTE') ||
      natureCompte.includes('VENTE') ||
      natureCompte.includes('CLIENT') ||
      codeCompte.startsWith('7') ||
      codeCompte.startsWith('411')
    ) {
      return 'ENTREE';
    }
    if (
      natureCompte.includes('CHARGE') ||
      natureCompte.includes('DEPENSE') ||
      natureCompte.includes('ACHAT') ||
      codeCompte.startsWith('6')
    ) {
      return 'SORTIE';
    }
    return fallbackType;
  }, []);

  const deduplicquerUtilisateursStricts = useCallback(
    (listeRaw) => {
      const valides = (Array.isArray(listeRaw) ? listeRaw : []).filter(u =>
        appartientEntrepriseEtModule(u, entrepriseId, moduleActuel)
      );
      const mapParCle = new Map();
      valides.forEach((u, idx) => {
        const nomNorm = normaliserTexteRecherche(u.nom_complet);
        const prenomNorm = normaliserTexteRecherche(u.prenom);
        const emailNorm = String(u.email || '').trim().toLowerCase();
        const cleIdentite =
          emailNorm ||
          `${nomNorm}_${prenomNorm}` ||
          (u.id ? `ID:${String(u.id).trim()}` : `IDX:${idx}`);

        const existant = mapParCle.get(cleIdentite);
        if (!existant) {
          mapParCle.set(cleIdentite, u);
        } else {
          const scoreExistant = (existant.acces_application ? 2 : 0) + (existant.id_role ? 1 : 0);
          const scoreCourant = (u.acces_application ? 2 : 0) + (u.id_role ? 1 : 0);
          if (scoreCourant > scoreExistant) {
            mapParCle.set(cleIdentite, { ...existant, ...u });
          }
        }
      });
      return Array.from(mapParCle.values());
    },
    [entrepriseId, moduleActuel]
  );

  const chargerUtilisateursEntrepriseModule = useCallback(async () => {
    const cacheUsers =
      localSync.recupererDonneesLocales(cleCacheUtilisateurs, { ignorerExpiration: true }) || [];
    const cacheFiltres = deduplicquerUtilisateursStricts(cacheUsers);

    if (cacheFiltres.length > 0) {
      setUtilisateurs(cacheFiltres);
    }

    if (typeof window !== 'undefined' && !navigator.onLine) {
      return cacheFiltres;
    }

    try {
      const headers = await lireHeadersAuth4TS(entrepriseId);
      const url = `/api/utilisateurs?entrepriseId=${encodeURIComponent(entrepriseId)}&module=${encodeURIComponent(moduleActuel)}`;
      const res = await fetch(url, { method: 'GET', headers });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const rawUsers = Array.isArray(data?.utilisateurs) ? data.utilisateurs : [];
        const usersModule = deduplicquerUtilisateursStricts(rawUsers);

        if (Array.isArray(data?.roles) && data.roles.length > 0) {
          setRoles(data.roles);
        }

        setUtilisateurs(usersModule);
        localSync.sauvegarderDonneesLocales(cleCacheUtilisateurs, usersModule);
        return usersModule;
      }
    } catch (err) {
      console.warn('API /api/utilisateurs indisponible dans caisse :', err?.message || err);
    }

    try {
      const { data: dataUsersDirect } = await supabase
        .from('utilisateurs')
        .select('id, id_entreprise, module, modules_cibles, nom_complet, prenom, email, id_role, id_caisse, nom_role, statut, acces_application')
        .eq('id_entreprise', entrepriseId);

      const usersModuleDirect = deduplicquerUtilisateursStricts(dataUsersDirect || []);
      setUtilisateurs(usersModuleDirect);
      localSync.sauvegarderDonneesLocales(cleCacheUtilisateurs, usersModuleDirect);
      return usersModuleDirect;
    } catch (err) {
      console.warn('Repli direct Supabase utilisateurs échoué :', err?.message || err);
    }

    return cacheFiltres;
  }, [cleCacheUtilisateurs, deduplicquerUtilisateursStricts, entrepriseId, moduleActuel]);

  const chargerComptesPlanComptable = useCallback(async () => {
    const comptesCaches = localSync.recupererDonneesLocales(cleCacheComptesPlan, { ignorerExpiration: true }) || [];
    if (comptesCaches.length > 0) {
      setComptes(prev => (prev.length > 0 ? prev : comptesCaches));
    }

    if (typeof window !== 'undefined' && !navigator.onLine) {
      return comptesCaches;
    }

    try {
      const { data: dataComptesModule, error } = await supabase
        .from('comptes_comptables')
        .select('id, code_compte, intitule_compte, type_compte, module, est_systeme')
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .order('code_compte', { ascending: true });

      if (error) throw error;

      let listeFinale = dataComptesModule || [];
      if (listeFinale.length === 0) {
        const { data: dataComptesTous } = await supabase
          .from('comptes_comptables')
          .select('id, code_compte, intitule_compte, type_compte, module, est_systeme')
          .eq('id_entreprise', entrepriseId)
          .order('code_compte', { ascending: true });
        listeFinale = dataComptesTous || [];
      }

      if (listeFinale.length > 0) {
        setComptes(listeFinale);
        localSync.sauvegarderDonneesLocales(cleCacheComptesPlan, listeFinale);
      } else if (comptesCaches.length > 0) {
        setComptes(comptesCaches);
      }

      return listeFinale;
    } catch (err) {
      console.error('Erreur chargement plan comptable dans caisse :', err.message);
      return comptesCaches;
    }
  }, [cleCacheComptesPlan, entrepriseId, moduleActuel]);

  const ouvrirModaleSelection = async (type) => {
    setRechercheModale('');
    setAfficherFormulaireNouveauCompte(false);
    setModaleSelection(type);

    if (type === 'compte_saisie' || type === 'compte_gl') {
      await chargerComptesPlanComptable();
    } else if (type === 'tiers_saisie' || type === 'tiers_gl') {
      await chargerUtilisateursEntrepriseModule();
    }
  };

  const fermerModaleSelection = () => {
    setModaleSelection(null);
    setRechercheModale('');
    setAfficherFormulaireNouveauCompte(false);
  };

  const obtenirTypeMouvementEffectif = (m, listeComptesRef = comptes) => {
    if (!m) return 'SORTIE';
    if (estReglementClient(m)) return 'ENTREE';
    if (m.id_compte && listeComptesRef.length > 0) {
      const cObj = listeComptesRef.find(c => String(c.id) === String(m.id_compte));
      if (cObj) {
        return determinerTypeMouvementDepuisCompte(cObj, m.type_mouvement || 'SORTIE');
      }
    }
    return (m.type_mouvement || 'SORTIE').toUpperCase();
  };

  const enregistrerNouveauCompteComptable = async (e) => {
    if (e) e.preventDefault();
    if (estLectureSeule) return;
    const intituleClean = (formNouveauCompte.intitule || '').trim().toUpperCase();
    const codeClean = (formNouveauCompte.code_compte || '').trim().toUpperCase();
    const typeCompteClean = (formNouveauCompte.type_compte || 'CHARGE').trim().toUpperCase();

    if (!intituleClean || !codeClean) {
      afficherNotification('Champ requis', "Veuillez saisir le code et l'intitulé du compte.", 'erreur');
      return;
    }

    try {
      const payload = {
        id_entreprise: entrepriseId,
        module: moduleActuel,
        intitule_compte: intituleClean,
        code_compte: codeClean,
        type_compte: typeCompteClean
      };

      const { data, error } = await supabase.from('comptes_comptables').insert([payload]).select().single();
      if (error) throw error;

      if (data) {
        setComptes(prev => {
          const maj = [...prev, data];
          localSync.sauvegarderDonneesLocales(cleCacheComptesPlan, maj);
          return maj;
        });
        const sensAuto = determinerTypeMouvementDepuisCompte(data, 'SORTIE');
        setLigneUnique(prev => ({ ...prev, id_compte: data.id }));
        setEnteteSaisie(prev => ({ ...prev, type_mouvement: sensAuto }));
        fermerModaleSelection();
        afficherNotification('Succès', `Compte [${codeClean} - ${intituleClean}] créé et sélectionné.`, 'succes');
      }
    } catch (err) {
      afficherNotification('Erreur', 'Impossible de créer le compte : ' + err.message, 'erreur');
    }
  };

  const [colonneTri, setColonneTri] = useState('date_debut');
  const [ordreTri, setOrdreTri] = useState('desc');

  const [dateControle, setDateControle] = useState(new Date().toISOString().split('T')[0]);
  const [caisseControleId, setCaisseControleId] = useState('');
  const [caissierFiltre, setCaissierFiltre] = useState('');
  const [livreurControle, setLivreurControle] = useState('');
  const [montantVerse, setMontantVerse] = useState('');

  const [dernierEtatIdValidé, setDernierEtatIdValidé] = useState(null);
  const [numeroPieceCloture, setNumeroPieceCloture] = useState('');

  const [idOperationEnCoursModif, setIdOperationEnCoursModif] = useState(null);
  const [numeroPieceEnCoursModif, setNumeroPieceEnCoursModif] = useState('');
  const [enteteSaisie, setEnteteSaisie] = useState({
    date: new Date().toISOString().split('T')[0],
    id_caisse: '',
    type_mouvement: 'SORTIE'
  });
  const [ligneUnique, setLigneUnique] = useState({
    id_compte: '',
    montant: '',
    piece_physique: '',
    id_utilisateur_tiers: ''
  });
  const [utilisateurMotif, setUtilisateurMotif] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = JSON.parse(localStorage.getItem(cleCacheMotifs) || '[]');
        if (Array.isArray(saved)) setMotifsSauvegardes(saved);
      } catch (e) {
        setMotifsSauvegardes([]);
      }
    }
  }, [cleCacheMotifs]);

  const ajouterMotifPersonnalise = (motifText) => {
    const clean = (motifText || '').trim().toUpperCase();
    if (!clean) return;
    setMotifsSauvegardes((prev) => {
      const maj = Array.from(new Set([clean, ...prev]));
      if (typeof window !== 'undefined') {
        localStorage.setItem(cleCacheMotifs, JSON.stringify(maj));
      }
      return maj;
    });
  };

  const obtenirNomAuteur = (auteurBrut) => {
    if (!auteurBrut) {
      if (utilisateurs.length > 0) {
        return (utilisateurs[0].nom_complet || utilisateurs[0].email || 'UTILISATEUR').toUpperCase();
      }
      return 'UTILISATEUR';
    }
    const clean = String(auteurBrut).trim();
    if (clean === '' || clean.toUpperCase() === 'UTILISATEUR') {
      if (utilisateurConnecte && utilisateurConnecte !== 'UTILISATEUR') {
        const matchConnecte = utilisateurs.find(u =>
          String(u.id) === String(utilisateurConnecte) ||
          (u.email && u.email.toUpperCase() === utilisateurConnecte) ||
          (u.nom_complet && u.nom_complet.toUpperCase() === utilisateurConnecte)
        );
        if (matchConnecte) return (matchConnecte.nom_complet || matchConnecte.email).toUpperCase();
        return utilisateurConnecte.toUpperCase();
      }
      if (utilisateurs.length > 0) {
        return (utilisateurs[0].nom_complet || utilisateurs[0].email || 'UTILISATEUR').toUpperCase();
      }
      return 'UTILISATEUR';
    }

    const userMatch = utilisateurs.find(u =>
      String(u.id) === String(clean) ||
      (u.email && u.email.toUpperCase() === clean.toUpperCase()) ||
      (u.nom_complet && u.nom_complet.toUpperCase() === clean.toUpperCase()) ||
      (u.prenom && u.prenom.toUpperCase() === clean.toUpperCase())
    );
    if (userMatch) {
      return (userMatch.nom_complet || userMatch.email || clean).toUpperCase();
    }
    return clean.toUpperCase();
  };

  const extraireAuteurEtMotif = (libelleRaw, fallbackUser = '') => {
    const str = (libelleRaw || '').trim();
    if (str.startsWith('[')) {
      const idxFermet = str.indexOf(']');
      if (idxFermet !== -1) {
        const auteurBrut = str.substring(1, idxFermet).trim();
        const motif = str.substring(idxFermet + 1).replace(/^[\s—-]+/, '').trim();
        return { auteur: obtenirNomAuteur(auteurBrut || fallbackUser), motif: motif || '-' };
      }
    }
    return { auteur: obtenirNomAuteur(fallbackUser || 'UTILISATEUR'), motif: str || '-' };
  };

  const fusionnerParId = (liste1 = [], liste2 = []) => {
    const map = new Map();
    [...liste2, ...liste1].forEach(item => {
      if (item && item.id) {
        map.set(String(item.id), item);
      }
    });
    return Array.from(map.values());
  };

  const genererCodePieceSequentiel = (dateStr, listeEtats, listeClotures) => {
    const dClean = (dateStr || new Date().toISOString().split('T')[0]).replace(/-/g, '');
    const elementsMemeDate = [
      ...listeEtats.filter(e => (e.date_debut || '').replace(/-/g, '') === dClean),
      ...listeClotures.filter(cl => (cl.date_debut || cl.created_at || '').split('T')[0].replace(/-/g, '') === dClean)
    ];

    let maxNum = 0;
    elementsMemeDate.forEach(item => {
      const piece = item.code_piece || item.code_cloture || '';
      const parts = piece.split('-');
      if (parts.length >= 3) {
        const num = parseInt(parts[2], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    });

    return `CL-${dClean}-${maxNum + 1}`;
  };

  const genererPieceMouvementManuelle = (listeMvts, indexGlobal = 0) => {
    const nbMvtsManuels = listeMvts.filter(
      m => !String(m.id).startsWith('vente-') && !String(m.id).startsWith('appro-')
    ).length;
    return `PC-${String(nbMvtsManuels + indexGlobal + 1).padStart(2, '0')}`;
  };

  const chargerDonneesGlobales = useCallback(async () => {
    const mouvementsLocaux = localSync.recupererDonneesLocales(cleCacheMouvements, { ignorerExpiration: true }) || [];
    const etatsLocaux = localSync.recupererDonneesLocales(cleCacheEtatsCaisse, { ignorerExpiration: true }) || [];
    const cloturesLocaux = localSync.recupererDonneesLocales(cleCacheClotures, { ignorerExpiration: true }) || [];
    const comptesLocaux = localSync.recupererDonneesLocales(cleCacheComptesPlan, { ignorerExpiration: true }) || [];
    const usersLocaux = localSync.recupererDonneesLocales(cleCacheUtilisateurs, { ignorerExpiration: true }) || [];

    if (mouvementsLocaux.length > 0) {
      setMouvements(mouvementsLocaux);
      setChargement(false);
    } else {
      setChargement(true);
    }

    if (comptesLocaux.length > 0) setComptes(comptesLocaux);
    if (usersLocaux.length > 0) setUtilisateurs(deduplicquerUtilisateursStricts(usersLocaux));
    if (etatsLocaux.length > 0) setEtatsCaisseList(etatsLocaux);
    if (cloturesLocaux.length > 0) setCloturesCaissesList(cloturesLocaux);

    if (typeof window !== 'undefined' && !navigator.onLine) {
      setChargement(false);
      return;
    }

    try {
      const listeUsersFinales = await chargerUtilisateursEntrepriseModule();

      const { data: dataCaisses } = await supabase
        .from('caisses')
        .select('*')
        .eq('id_entreprise', entrepriseId);

      const toutesCaissesEntreprise = dataCaisses || [];
      const filtreParModule = toutesCaissesEntreprise.filter(c => {
        const mod = String(c.module || '').toUpperCase();
        const nat = String(c.nature || '').toUpperCase();
        return !mod || mod === moduleActuel || mod === 'ENTREPRISE' || nat.includes('PRINCIPALE');
      });
      const caissesModule = filtreParModule.length > 0 ? filtreParModule : toutesCaissesEntreprise;
      setCaisses(caissesModule);

      const prefCaisseCreances =
        typeof window !== 'undefined' ? localStorage.getItem(`4ts_caisse_creances_${entrepriseId}`) : '';
      const caissePrefObj = prefCaisseCreances
        ? caissesModule.find(c => String(c.id) === String(prefCaisseCreances))
        : null;

      const principalesModule = caissesModule.filter(estCaissePrincipale);
      const caisseEntrepriseObj =
        caissePrefObj ||
        principalesModule.find(c => Boolean(c.est_defaut || c.par_defaut)) ||
        principalesModule.find(c => /\b0?1\b/.test(String(c.nom_caisse || '').toUpperCase())) ||
        principalesModule[0] ||
        caissesModule[0];

      if (caisseEntrepriseObj) {
        setCaisseSelectionneeJournal(prev => prev || caisseEntrepriseObj.id);
        setEnteteSaisie(prev => (prev.id_caisse ? prev : { ...prev, id_caisse: caisseEntrepriseObj.id }));
      }

      const comptesFinales = await chargerComptesPlanComptable();

      const { data: dataRoles } = await supabase
        .from('roles')
        .select('id, nom_role')
        .eq('id_entreprise', entrepriseId);
      if (Array.isArray(dataRoles) && dataRoles.length > 0) {
        setRoles(prev => (prev.length > 0 ? prev : dataRoles));
      }

      const { data: dataMvtsEntreprise } = await supabase
        .from('mouvements_caisse')
        .select('*')
        .eq('id_entreprise', entrepriseId)
        .order('created_at', { ascending: true })
        .limit(1000);

      const idsCaissesModuleSet = new Set(
        caissesModule
          .filter(c => !c.module || String(c.module).toUpperCase() === moduleActuel)
          .map(c => String(c.id).trim())
      );

      const dataMvtsFiltres = (dataMvtsEntreprise || []).filter(m => {
        const modM = String(m.module || '').toUpperCase();
        if (modM === moduleActuel) return true;
        if (estReglementClient(m)) {
          return !modM || modM === moduleActuel || (m.id_caisse && idsCaissesModuleSet.has(String(m.id_caisse).trim()));
        }
        return !modM;
      });

      const listMvtsBruts = dataMvtsFiltres.length > 0 ? dataMvtsFiltres : mouvementsLocaux;

      const listMvtsFinal = listMvtsBruts.map(m => {
        if (estReglementClient(m)) return { ...m, type_mouvement: 'ENTREE' };
        if (m.id_compte && comptesFinales.length > 0) {
          const cObj = comptesFinales.find(c => String(c.id) === String(m.id_compte));
          if (cObj) {
            const sensCorrect = determinerTypeMouvementDepuisCompte(cObj, m.type_mouvement);
            if (sensCorrect !== m.type_mouvement) return { ...m, type_mouvement: sensCorrect };
          }
        }
        return m;
      });

      setMouvements(listMvtsFinal);
      localSync.sauvegarderDonneesLocales(cleCacheMouvements, listMvtsFinal);

      const { data: dataVentes } = await supabase
        .from('ventes_historiques')
        .select('id, created_at, id_caisse, numero_ticket, nom_client, montant_regle, total_montant, id_utilisateur, id_compte')
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .order('created_at', { ascending: false })
        .limit(500);
      setVentes(dataVentes || []);

      const { data: dataAppros } = await supabase
        .from('approvisionnements')
        .select('id, created_at, date_approvisionnement, reference, nom_fournisseur, montant_total, montant, responsable, id_utilisateur, id_compte')
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .limit(200);
      setApprovisionnements(dataAppros || []);

      const { data: dataCmdLivr } = await supabase
        .from('commandes_livraison_en_tete')
        .select('id, date_commande, vendeur_livreur, statut_commande, statut_cloture, id_cloture, code_cloture, montant_commande, frais_livraison')
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .limit(300);
      setCommandesLivraison(dataCmdLivr || []);

      const { data: dataEmp } = await supabase
        .from('emplacements_stock')
        .select('id, nom_emplacement, responsable_emplacement')
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel);
      setEmplacementsStock(dataEmp || []);

      if (!utilisateurConnecte && !utilisateurActif) {
        const { data: authData } = await supabase.auth.getUser();
        if (authData?.user) {
          const emailAuth = authData.user.email;
          const userMatch = listeUsersFinales.find(u => u.email === emailAuth || u.id === authData.user.id);
          if (userMatch) {
            setUtilisateurConnecte((userMatch.nom_complet || userMatch.email || '').toUpperCase());
          } else if (authData.user.user_metadata?.nom_complet || authData.user.user_metadata?.name) {
            setUtilisateurConnecte((authData.user.user_metadata.nom_complet || authData.user.user_metadata.name).toUpperCase());
          }
        }
      }

      const { data: dataEtats } = await supabase
        .from('etats_caisse')
        .select('id, id_caisse, date_debut, date_fin, caissier, montant_attendu, montant_verse, ecart, statut_versement, responsable, code_piece, created_at')
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .order('created_at', { ascending: false })
        .limit(150);

      const listEtatsFinal = fusionnerParId(dataEtats || [], etatsLocaux);
      setEtatsCaisseList(listEtatsFinal);
      localSync.sauvegarderDonneesLocales(cleCacheEtatsCaisse, listEtatsFinal);

      const { data: dataCloturesCaisses } = await supabase
        .from('clotures_caisses')
        .select('id, id_caisse_destination, date_debut, date_fin, code_cloture, caissier, livreur, responsable, montant_attendu, montant_total_encaisse, montant_reel_verse, created_at')
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .order('created_at', { ascending: false })
        .limit(150);

      const listCloturesFinal = fusionnerParId(dataCloturesCaisses || [], cloturesLocaux);
      setCloturesCaissesList(listCloturesFinal);
      localSync.sauvegarderDonneesLocales(cleCacheClotures, listCloturesFinal);
    } catch (err) {
      console.error('Erreur chargement :', err.message);
    } finally {
      setChargement(false);
    }
  }, [
    chargerComptesPlanComptable,
    chargerUtilisateursEntrepriseModule,
    cleCacheClotures,
    cleCacheComptesPlan,
    cleCacheEtatsCaisse,
    cleCacheMouvements,
    cleCacheUtilisateurs,
    deduplicquerUtilisateursStricts,
    determinerTypeMouvementDepuisCompte,
    entrepriseId,
    moduleActuel,
    utilisateurActif,
    utilisateurConnecte
  ]);

  useEffect(() => {
    chargerDonneesGlobales();
    localSync.synchroniserVersCloud(supabase);
  }, [chargerDonneesGlobales]);

  useEffect(() => {
    const prochainNum = genererCodePieceSequentiel(dateControle, etatsCaisseList, cloturesCaissesList);
    setNumeroPieceCloture(prochainNum);
  }, [dateControle, etatsCaisseList, cloturesCaissesList]);

  const obtenirCommandesNonCloturees = (dateCible, livreurCible) => {
    const dateNorm = (dateCible || '').trim();
    const livreurNorm = (livreurCible || '').trim().toUpperCase();

    return commandesLivraison.filter(cmd => {
      if (dateNorm && cmd.date_commande !== dateNorm) return false;
      if (livreurNorm && (cmd.vendeur_livreur || '').trim().toUpperCase() !== livreurNorm) return false;
      if (cmd.statut_cloture === 'CLOTURE' || cmd.id_cloture || cmd.code_cloture) return false;
      return true;
    });
  };

  useEffect(() => {
    if (moduleActuel === 'LIVRAISON' && livreurControle) {
      const cmdsEligibles = obtenirCommandesNonCloturees(dateControle, livreurControle);
      const totalFraisLivraisonLivreur = cmdsEligibles
        .filter(cmd => (cmd.statut_commande || 'EN ATTENTE') === 'LIVRÉ')
        .reduce((sum, cmd) => sum + (Number(cmd.frais_livraison) || 0), 0);

      setMontantVerse(totalFraisLivraisonLivreur > 0 ? String(totalFraisLivraisonLivreur) : '');
    }
  }, [moduleActuel, livreurControle, dateControle, commandesLivraison]);

  const preparerNouvelleCloture = () => {
    setCaisseControleId('');
    setCaissierFiltre('');
    setLivreurControle('');
    setMontantVerse('');
    setDernierEtatIdValidé(null);
    const prochainNum = genererCodePieceSequentiel(dateControle, etatsCaisseList, cloturesCaissesList);
    setNumeroPieceCloture(prochainNum);
  };

  const mouvementCorrespondCaisse = (mvt, caisseIdCible) => {
    if (!caisseIdCible) return true;
    const cibleCanon = resoudreIdCaisseCanonique(caisseIdCible);
    const mvtCaisseStr = mvt.id_caisse !== null && mvt.id_caisse !== undefined ? String(mvt.id_caisse).trim() : '';
    const mvtCaisseCanon = resoudreIdCaisseCanonique(mvtCaisseStr);

    if (mvtCaisseCanon === cibleCanon) return true;

    const caisseCibleObj = caisses.find(c => String(c.id).trim() === cibleCanon);
    if (estCaissePrincipale(caisseCibleObj)) {
      if (estReglementClient(mvt) && (!mvtCaisseStr || !caisses.some(c => String(c.id).trim() === mvtCaisseStr))) {
        return true;
      }
      const lib = (mvt.libelle || '').toUpperCase();
      const piece = (mvt.piece_physique || '').toUpperCase();
      const estVersementLivraison =
        lib.includes('CLÔTURE LIVRAISON') ||
        lib.includes('VERS. CLÔTURE') ||
        lib.includes('FRAIS LIVR') ||
        piece.includes('LIVR-');
      if (estVersementLivraison && (!mvtCaisseStr || !caisses.some(c => String(c.id).trim() === mvtCaisseStr))) {
        return true;
      }
    }

    return false;
  };

  const listePiecesMouvements = mouvements
    .filter(m => m.piece_physique && m.piece_physique !== '-')
    .map(m => String(m.piece_physique).trim().toUpperCase());

  const toutesPiecesDansMouvements = new Set(listePiecesMouvements);

  const pieceExisteDejaDansMouvements = (codePiece) => {
    const codeClean = String(codePiece || '').trim().toUpperCase();
    if (!codeClean) return false;
    if (toutesPiecesDansMouvements.has(codeClean)) return true;
    return listePiecesMouvements.some(
      p => p.startsWith(`${codeClean}-`) || codeClean.startsWith(`${p}-`)
    );
  };

  const calculerSoldeCaisse = (caisseId) => {
    if (!caisseId) return 0;
    const cibleCanon = resoudreIdCaisseCanonique(caisseId);
    const caisseObj = caisses.find(c => String(c.id).trim() === cibleCanon);
    const estCaissePrin = estCaissePrincipale(caisseObj);

    let totalMvts = mouvements
      .filter(m => mouvementCorrespondCaisse(m, cibleCanon))
      .reduce((acc, m) => {
        const typeEff = obtenirTypeMouvementEffectif(m);
        return typeEff === 'ENTREE' ? acc + Number(m.montant || 0) : acc - Number(m.montant || 0);
      }, 0);

    if (estCaissePrin) {
      const listePiecesCaisse = mouvements
        .filter(m => mouvementCorrespondCaisse(m, cibleCanon) && m.piece_physique)
        .map(m => String(m.piece_physique).trim().toUpperCase());
      const piecesDejaDansMvts = new Set(listePiecesCaisse);
      const pieceDejaDansCaisse = (codePiece) => {
        const codeClean = String(codePiece || '').trim().toUpperCase();
        if (!codeClean) return false;
        if (piecesDejaDansMvts.has(codeClean)) return true;
        return listePiecesCaisse.some(p => p.startsWith(`${codeClean}-`) || codeClean.startsWith(`${p}-`));
      };

      const totalVersementsEtats = etatsCaisseList
        .filter(e => {
          const codeE = String(e.code_piece || '').trim().toUpperCase();
          return e.statut_versement === 'VERSE' && (!codeE || !pieceDejaDansCaisse(codeE));
        })
        .reduce((acc, e) => acc + Number(e.montant_verse || 0), 0);

      const totalVersementsCloturesNonDoublonnes = cloturesCaissesList
        .filter(cl => {
          const destCanon = resoudreIdCaisseCanonique(cl.id_caisse_destination);
          const destOk = !destCanon || destCanon === cibleCanon || idsPrincipalesCanoniques.has(destCanon);
          const codeCl = String(cl.code_cloture || '').trim().toUpperCase();
          return destOk && (!codeCl || !pieceDejaDansCaisse(codeCl));
        })
        .reduce((acc, cl) => acc + Number((cl.montant_reel_verse ?? cl.montant_attendu ?? cl.montant_total_encaisse) || 0), 0);

      totalMvts += totalVersementsEtats + totalVersementsCloturesNonDoublonnes;
    } else {
      const totalVentesCaisse = ventes
        .filter(v => v.id_caisse && resoudreIdCaisseCanonique(v.id_caisse) === cibleCanon)
        .reduce((acc, v) => acc + Number(v.montant_regle ?? v.total_montant ?? 0), 0);
      totalMvts += totalVentesCaisse;
    }

    return totalMvts;
  };

  const auteurEffectif = (() => {
    if (utilisateurConnecte && utilisateurConnecte !== 'UTILISATEUR') {
      const match = utilisateurs.find(u =>
        String(u.id) === String(utilisateurConnecte) ||
        (u.email && u.email.toUpperCase() === utilisateurConnecte) ||
        (u.nom_complet && u.nom_complet.toUpperCase() === utilisateurConnecte)
      );
      if (match) return (match.nom_complet || match.email).toUpperCase();
      return utilisateurConnecte.toUpperCase();
    }
    if (utilisateurs.length > 0) {
      return (utilisateurs[0].nom_complet || utilisateurs[0].email || 'UTILISATEUR').toUpperCase();
    }
    return 'UTILISATEUR';
  })();

  const enregistrerOperationUnique = async (e) => {
    if (e) e.preventDefault();
    if (enTrainDeSauvegarder || estLectureSeule) return;

    if (!enteteSaisie.id_caisse) {
      afficherNotification('Champ requis', 'Veuillez obligatoirement sélectionner une caisse.', 'erreur');
      return;
    }
    if (!ligneUnique.id_compte) {
      afficherNotification('Champ requis', 'Veuillez obligatoirement sélectionner un compte.', 'erreur');
      return;
    }

    const compteSelectionne = comptes.find(c => String(c.id) === String(ligneUnique.id_compte));
    const typeMouvementVerifie = determinerTypeMouvementDepuisCompte(compteSelectionne, enteteSaisie.type_mouvement);

    setEnTrainDeSauvegarder(true);

    const motifBrut = utilisateurMotif ? utilisateurMotif.trim().toUpperCase() : 'MOUV. INT.';
    if (utilisateurMotif && motifBrut !== 'MOUV. INT.') {
      ajouterMotifPersonnalise(motifBrut);
    }

    let libelleFinal = `[${auteurEffectif}] ${motifBrut}`;
    if (ligneUnique.id_utilisateur_tiers) {
      const tiersObj = utilisateurs.find(u => String(u.id) === String(ligneUnique.id_utilisateur_tiers));
      if (tiersObj) {
        const nomTiersAssocie = `${tiersObj.nom_complet || ''} ${tiersObj.prenom || ''}`.trim() || tiersObj.email || '';
        if (nomTiersAssocie && !libelleFinal.includes(nomTiersAssocie.toUpperCase())) {
          libelleFinal = `[${auteurEffectif}] ${motifBrut} - ${nomTiersAssocie.toUpperCase()}`;
        }
      }
    }

    const idModifNettoye = idOperationEnCoursModif
      ? String(idOperationEnCoursModif).replace(/^(mvt-|vente-|appro-|cloture-|cloture-jnl-)/, '').trim()
      : null;

    const piecePhysiqueFinale =
      (ligneUnique.piece_physique || '').trim() ||
      (idModifNettoye && numeroPieceEnCoursModif ? numeroPieceEnCoursModif : genererPieceMouvementManuelle(mouvements));

    const dateIsoChoisie = `${enteteSaisie.date}T12:00:00.000Z`;
    const caisseCanoniqueSaisie = resoudreIdCaisseCanonique(enteteSaisie.id_caisse);

    const payload = {
      id_entreprise: entrepriseId,
      module: moduleActuel,
      id_caisse: caisseCanoniqueSaisie,
      type_mouvement: typeMouvementVerifie,
      montant: Math.abs(Number(ligneUnique.montant)),
      libelle: libelleFinal,
      id_compte: ligneUnique.id_compte || null,
      piece_physique: piecePhysiqueFinale,
      id_utilisateur_tiers: ligneUnique.id_utilisateur_tiers || null,
      created_at: dateIsoChoisie
    };

    try {
      if (idModifNettoye) {
        const { data: updatedData, error } = await supabase
          .from('mouvements_caisse')
          .update(payload)
          .eq('id', idModifNettoye)
          .select()
          .maybeSingle();

        if (error) throw error;

        if (piecePhysiqueFinale && piecePhysiqueFinale !== '-') {
          await supabase
            .from('clotures_caisses')
            .update({ date_debut: enteteSaisie.date, date_fin: enteteSaisie.date, created_at: dateIsoChoisie })
            .eq('id_entreprise', entrepriseId)
            .eq('code_cloture', piecePhysiqueFinale);

          await supabase
            .from('etats_caisse')
            .update({ date_debut: enteteSaisie.date, date_fin: enteteSaisie.date, created_at: dateIsoChoisie })
            .eq('id_entreprise', entrepriseId)
            .eq('code_piece', piecePhysiqueFinale);
        }

        setMouvements(prev => {
          const listeMaj = prev.map(m =>
            String(m.id) === String(idModifNettoye) ? (updatedData || { ...m, ...payload }) : m
          );
          localSync.sauvegarderDonneesLocales(cleCacheMouvements, listeMaj);
          return listeMaj;
        });

        afficherNotification('Succès', `Opération mise à jour par ${auteurEffectif}.`, 'succes', () => {
          setModeSaisie('historique');
        });
      } else {
        const { error, data } = await supabase.from('mouvements_caisse').insert([payload]).select().single();
        if (error) throw error;

        if (data) {
          setMouvements(prev => {
            const listeMaj = fusionnerParId(prev, [data]);
            localSync.sauvegarderDonneesLocales(cleCacheMouvements, listeMaj);
            return listeMaj;
          });
        }

        afficherNotification('Succès', `Opération enregistrée par ${auteurEffectif}.`, 'succes', () => {
          setModeSaisie('historique');
        });
      }

      setLigneUnique({ id_compte: '', montant: '', piece_physique: '', id_utilisateur_tiers: '' });
      setUtilisateurMotif('');
      setIdOperationEnCoursModif(null);
      setNumeroPieceEnCoursModif('');
    } catch (err) {
      afficherNotification('Erreur', "Erreur lors de l'enregistrement : " + err.message, 'erreur');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const gererKeyDownFormulaire = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!enTrainDeSauvegarder && !estLectureSeule) {
        enregistrerOperationUnique();
      }
    }
  };

  const selectionnerCompteSaisie = (compteId) => {
    setLigneUnique(prev => ({ ...prev, id_compte: compteId }));
    if (compteId) {
      const compteObj = comptes.find(c => String(c.id) === String(compteId));
      if (compteObj) {
        const sens = determinerTypeMouvementDepuisCompte(compteObj, enteteSaisie.type_mouvement);
        setEnteteSaisie(prev => ({ ...prev, type_mouvement: sens }));
      }
    }
    fermerModaleSelection();
  };

  const selectionnerTiersSaisie = (tiersId) => {
    setLigneUnique(prev => ({ ...prev, id_utilisateur_tiers: tiersId }));
    fermerModaleSelection();
  };

  const preparerModificationOperation = (mvt, indexMvt) => {
    const rawId = mvt.originalId || mvt.id;
    const idString = rawId ? String(rawId) : '';
    const isExternaSource =
      idString.startsWith('vente-') ||
      idString.startsWith('appro-') ||
      idString.startsWith('cloture-') ||
      String(mvt.id).startsWith('vente-') ||
      String(mvt.id).startsWith('appro-') ||
      String(mvt.id).startsWith('cloture-');

    if (rawId && !isExternaSource) {
      const cleanId = idString.replace(/^mvt-/, '').trim();
      setIdOperationEnCoursModif(cleanId);
      const pieceCalc = mvt.piece_physique || genererPieceMouvementManuelle(mouvements, indexMvt);
      setNumeroPieceEnCoursModif(pieceCalc);

      const compteLie = comptes.find(c => String(c.id) === String(mvt.id_compte));
      const sensCorrige = determinerTypeMouvementDepuisCompte(compteLie, mvt.type_mouvement || 'SORTIE');

      const tiersBrut = mvt.id_utilisateur_tiers || mvt.id_tiers || '';
      const tiersValide =
        tiersBrut && utilisateurs.some(u => String(u.id) === String(tiersBrut)) ? tiersBrut : '';

      setEnteteSaisie({
        date: mvt.created_at ? mvt.created_at.split('T')[0] : new Date().toISOString().split('T')[0],
        id_caisse: resoudreIdCaisseCanonique(mvt.id_caisse) || '',
        type_mouvement: sensCorrige
      });
      setLigneUnique({
        id_compte: mvt.id_compte || '',
        montant: mvt.montant || '',
        piece_physique: mvt.piece_physique || '',
        id_utilisateur_tiers: tiersValide
      });
      const { motif } = extraireAuteurEtMotif(mvt.libelle, mvt.utilisateur);
      setUtilisateurMotif(
        motif && !['MOUVEMENT INTERNE', 'MOUV. INT.', 'DEPENSE INTERNE', 'CHARGE INTERNE', '-'].includes(motif)
          ? motif
          : ''
      );
      setModalNouveauOuverte(true);
    } else {
      afficherNotification(
        'Information',
        "Cette opération provient d'un module externe (Vente, Approvisionnement ou Clôture automatique).",
        'info'
      );
    }
  };

  const supprimerOperation = async (id, sourceType = 'mvt', piecePhysique = '') => {
    if (estLectureSeule) return;
    const idBrut = id ? String(id).trim() : '';
    const cleanId = idBrut.replace(/^(mvt-|vente-|appro-|cloture-|cloture-jnl-)/, '');

    if (!cleanId && !piecePhysique) {
      afficherNotification('Erreur', "Identifiant d'opération invalide.", 'erreur');
      return;
    }

    afficherNotification(
      'Confirmation de suppression',
      'Êtes-vous sûr de vouloir supprimer cette opération et libérer le montant associé ?',
      'info',
      async () => {
        try {
          if (sourceType === 'cloture' || idBrut.startsWith('cloture-') || idBrut.startsWith('cloture-jnl-')) {
            await supabase.from('clotures_caisses').delete().eq('id', cleanId);
            setEtatsCaisseList(prev => prev.filter(e => String(e.id) !== String(cleanId)));
            setCloturesCaissesList(prev => prev.filter(cl => String(cl.id) !== String(cleanId)));
          }

          const estUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);
          if (estUuid) {
            await supabase.from('mouvements_caisse').delete().eq('id', cleanId);
          }
          if (piecePhysique && piecePhysique !== '-') {
            await supabase.from('mouvements_caisse').delete().eq('piece_physique', piecePhysique);
            await supabase.from('clotures_caisses').delete().eq('code_cloture', piecePhysique);
            await supabase.from('etats_caisse').delete().eq('code_piece', piecePhysique);
          }

          setMouvements(prev => {
            const listeMaj = prev.filter(
              m =>
                String(m.id) !== String(cleanId) &&
                (!piecePhysique || String(m.piece_physique).trim().toUpperCase() !== String(piecePhysique).trim().toUpperCase())
            );
            localSync.sauvegarderDonneesLocales(cleCacheMouvements, listeMaj);
            return listeMaj;
          });

          afficherNotification('Succès', 'Opération supprimée et caisse libérée avec succès !', 'succes');
        } catch (err) {
          afficherNotification('Erreur', 'Erreur lors de la suppression : ' + err.message, 'erreur');
        }
      },
      true
    );
  };

  const caissesFacturationPourControle = caissesAfficheesListe.filter(
    c => (c.nature || '').toUpperCase() === 'FACTURATION' || !(c.nom_caisse || '').toUpperCase().includes('PRINCIPALE')
  );

  const listeLivreurs = Array.from(
    new Set([
      ...commandesLivraison.map(c => c.vendeur_livreur).filter(Boolean),
      ...emplacementsStock.map(e => e.nom_emplacement || e.responsable_emplacement).filter(Boolean)
    ])
  ).map(l => l.toUpperCase());

  const listeMotifsUniques = useMemo(() => {
    const setMotifs = new Set([...MOTIFS_STANDARDS, ...motifsSauvegardes]);
    mouvements.forEach(m => {
      const { motif } = extraireAuteurEtMotif(m.libelle, m.utilisateur);
      if (motif && motif !== '-' && !motif.startsWith('VERS. CLÔTURE')) {
        const baseMotif = motif.split(' - ')[0].trim().toUpperCase();
        if (baseMotif && baseMotif !== 'MOUV. INT.') setMotifs.add(baseMotif);
      }
    });
    return Array.from(setMotifs);
  }, [mouvements, motifsSauvegardes]);

  const listeTiersDisponibles = useMemo(() => {
    const usersNettoyes = deduplicquerUtilisateursStricts(utilisateurs);
    return usersNettoyes
      .map(u => {
        const idStr = String(u.id || '').trim();
        const nomComplet = `${u.nom_complet || ''} ${u.prenom || ''}`.replace(/\s+/g, ' ').trim() || u.email || '';
        if (!nomComplet) return null;
        const roleLabel =
          u.nom_role ||
          roles.find(r => String(r.id) === String(u.id_role))?.nom_role ||
          'UTILISATEUR';
        return {
          id: idStr || nomComplet,
          nom_complet: nomComplet.toUpperCase(),
          nom_role: String(roleLabel).toUpperCase(),
          source: 'utilisateur'
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.nom_complet.localeCompare(b.nom_complet));
  }, [utilisateurs, roles, deduplicquerUtilisateursStricts]);

  useEffect(() => {
    if (!ligneUnique.id_utilisateur_tiers) return;
    const existe = listeTiersDisponibles.some(t => String(t.id) === String(ligneUnique.id_utilisateur_tiers));
    if (!existe) {
      setLigneUnique(prev => ({ ...prev, id_utilisateur_tiers: '' }));
    }
  }, [listeTiersDisponibles, ligneUnique.id_utilisateur_tiers]);

  const obtenirCaissiersFiltres = (caisseIdSelectionnee = '') => {
    return utilisateurs.filter(u => {
      const roleObj = roles.find(r => String(r.id) === String(u.id_role));
      const nomRole = (roleObj?.nom_role || u.nom_role || '').toLowerCase();
      const estCaissierRole = nomRole.includes('caissier') || nomRole.includes('caissière');
      const aUneCaisseAttribuee = Boolean(u.id_caisse);

      if (caisseIdSelectionnee) {
        const correspondCaisse = resoudreIdCaisseCanonique(u.id_caisse) === resoudreIdCaisseCanonique(caisseIdSelectionnee);
        return (estCaissierRole || aUneCaisseAttribuee) && (correspondCaisse || !u.id_caisse);
      }
      return estCaissierRole || aUneCaisseAttribuee;
    });
  };

  const caissiersFiltresControle = obtenirCaissiersFiltres(caisseControleId);

  const obtenirNomCaissier = (idOuNom) => {
    if (!idOuNom) return '-';
    const utilisateurTrouve = utilisateurs.find(
      u =>
        String(u.id) === String(idOuNom) ||
        String(u.email) === String(idOuNom) ||
        String(u.nom_complet) === String(idOuNom)
    );
    if (utilisateurTrouve) {
      return (utilisateurTrouve.nom_complet || utilisateurTrouve.email || idOuNom).toUpperCase();
    }
    return String(idOuNom).toUpperCase();
  };

  const formaterLibelleMouvement = (motifRaw, mvtObj = null) => {
    let libelleAffichage = motifRaw || 'MOUV. CAISSE';
    if (
      moduleActuel === 'LIVRAISON' &&
      (libelleAffichage.toUpperCase().includes('CLÔTURE LIVRAISON') ||
        libelleAffichage.toUpperCase().includes('VERS. CLÔTURE'))
    ) {
      libelleAffichage = 'Frais Livr.';
    }
    if (mvtObj && estReglementClient(mvtObj)) {
      const clean = libelleAffichage
        .replace(/REGLEMENT_CLIENT\s*—?\s*/i, 'RÈGLEMENT CLIENT : ')
        .replace(/\[MODE:[^\]]+\]/gi, '')
        .replace(/\[PIECE:[^\]]+\]/gi, '')
        .trim();
      return clean || 'RÈGLEMENT CLIENT';
    }
    return libelleAffichage;
  };

  const mouvementsMvtsGrandLivre = mouvements.map((m, idx) => {
    const { auteur, motif } = extraireAuteurEtMotif(m.libelle, m.utilisateur);
    return {
      id: `mvt-${m.id}`,
      originalId: m.id,
      created_at: m.created_at,
      piece_physique: m.piece_physique || m.reference_piece || genererPieceMouvementManuelle(mouvements, idx),
      id_compte: m.id_compte,
      id_caisse: resoudreIdCaisseCanonique(m.id_caisse),
      type_mouvement: obtenirTypeMouvementEffectif(m),
      montant: m.montant,
      libelle: m.libelle,
      id_utilisateur_tiers: m.id_utilisateur_tiers || m.id_tiers || null,
      libelleAffichage: formaterLibelleMouvement(motif, m),
      auteur: auteur || 'UTILISATEUR',
      sourceType: 'mvt'
    };
  });

  const ventesGrandLivre = ventes.map(v => ({
    id: `vente-${v.id}`,
    originalId: v.id,
    created_at: v.created_at,
    piece_physique: v.numero_ticket || `TICK-${v.id}`,
    id_compte: v.id_compte || null,
    id_caisse: resoudreIdCaisseCanonique(v.id_caisse),
    type_mouvement: 'ENTREE',
    montant: Number(v.montant_regle ?? v.total_montant ?? 0),
    libelle: `VT #${v.numero_ticket || '-'} (${v.nom_client || 'DIVERS'})`,
    id_utilisateur_tiers: v.id_utilisateur || null,
    libelleAffichage: `VT #${v.numero_ticket || '-'} (${v.nom_client || 'DIVERS'})`,
    auteur: v.id_utilisateur ? obtenirNomCaissier(v.id_utilisateur) : 'UTILISATEUR',
    sourceType: 'vente'
  }));

  const approsGrandLivre = approvisionnements.map(a => ({
    id: `appro-${a.id}`,
    originalId: a.id,
    created_at: a.created_at || a.date_approvisionnement || new Date().toISOString(),
    piece_physique: a.reference || `APRO-${a.id}`,
    id_compte: a.id_compte || null,
    id_caisse: null,
    type_mouvement: 'SORTIE',
    montant: Number(a.montant_total || a.montant || 0),
    libelle: `APPRO. (${a.nom_fournisseur || 'FOURN.'})`,
    id_utilisateur_tiers: null,
    libelleAffichage: `APPRO. (${a.nom_fournisseur || 'FOURN.'})`,
    auteur: obtenirNomAuteur(a.responsable || a.id_utilisateur),
    sourceType: 'appro'
  }));

  const tousLesMouvementsGrandLivre = [...mouvementsMvtsGrandLivre, ...ventesGrandLivre, ...approsGrandLivre];

  const resultatGrandLivre = tousLesMouvementsGrandLivre.filter(m => {
    if (compteLivreId && String(m.id_compte) !== String(compteLivreId)) return false;
    if (tiersLivreFiltre) {
      const filtreNorm = normaliserTexteRecherche(tiersLivreFiltre);
      const matchTiersId = m.id_utilisateur_tiers && String(m.id_utilisateur_tiers) === String(tiersLivreFiltre);
      const tiersObj = listeTiersDisponibles.find(u => String(u.id) === String(tiersLivreFiltre));
      const nomTiersNorm = tiersObj ? normaliserTexteRecherche(tiersObj.nom_complet) : filtreNorm;
      const libNorm = normaliserTexteRecherche(m.libelle);
      const auteurNorm = normaliserTexteRecherche(m.auteur);
      const matchNom =
        Boolean(nomTiersNorm) &&
        (libNorm.includes(nomTiersNorm) || auteurNorm.includes(nomTiersNorm) || auteurNorm === filtreNorm);
      if (!matchTiersId && !matchNom) return false;
    }
    const dateMvt = m.created_at ? m.created_at.split('T')[0] : '';
    if (dateDebutLivre && dateMvt < dateDebutLivre) return false;
    if (dateFinLivre && dateMvt > dateFinLivre) return false;
    return true;
  });

  const gererTriGrandLivre = (colonne) => {
    if (colonneTriGrandLivre === colonne) {
      setOrdreTriGrandLivre(ordreTriGrandLivre === 'asc' ? 'desc' : 'asc');
    } else {
      setColonneTriGrandLivre(colonne);
      setOrdreTriGrandLivre('asc');
    }
  };

  const resultatGrandLivreTries = [...resultatGrandLivre].sort((a, b) => {
    let valA, valB;
    if (colonneTriGrandLivre === 'created_at') {
      valA = a.created_at || '';
      valB = b.created_at || '';
    } else if (colonneTriGrandLivre === 'piece') {
      valA = a.piece_physique || '';
      valB = b.piece_physique || '';
    } else if (colonneTriGrandLivre === 'compte') {
      const cA = comptes.find(c => String(c.id) === String(a.id_compte));
      valA = cA ? cA.intitule_compte : '';
      const cB = comptes.find(c => String(c.id) === String(b.id_compte));
      valB = cB ? cB.intitule_compte : '';
    } else if (colonneTriGrandLivre === 'libelle') {
      valA = a.libelleAffichage || '';
      valB = b.libelleAffichage || '';
    } else if (colonneTriGrandLivre === 'montant') {
      valA = (a.type_mouvement === 'ENTREE' ? 1 : -1) * Number(a.montant || 0);
      valB = (b.type_mouvement === 'ENTREE' ? 1 : -1) * Number(b.montant || 0);
    }
    if (valA < valB) return ordreTriGrandLivre === 'asc' ? -1 : 1;
    if (valA > valB) return ordreTriGrandLivre === 'asc' ? 1 : -1;
    return 0;
  });

  const totalPagesGrandLivre = Math.max(1, Math.ceil(resultatGrandLivreTries.length / TAILLE_PAGE));
  const pageGrandLivreSure = Math.min(pageGrandLivre, totalPagesGrandLivre);
  const resultatGrandLivreAffiches = resultatGrandLivreTries.slice(
    (pageGrandLivreSure - 1) * TAILLE_PAGE,
    pageGrandLivreSure * TAILLE_PAGE
  );

  const idsCaissesModuleActuel = new Set(caisses.map(c => String(c.id).trim()));

  const mouvementsDeCaisseFiltres = mouvements
    .filter(m => {
      if (!mouvementCorrespondCaisse(m, caisseSelectionneeJournal)) return false;
      const dateMvt = m.created_at ? m.created_at.split('T')[0] : '';
      if (dateDebutJournal && dateMvt < dateDebutJournal) return false;
      if (dateFinJournal && dateMvt > dateFinJournal) return false;
      return true;
    })
    .map((m, idx) => {
      const { auteur, motif } = extraireAuteurEtMotif(m.libelle, m.utilisateur);
      return {
        ...m,
        type_mouvement: obtenirTypeMouvementEffectif(m),
        originalId: m.id,
        piece_physique: m.piece_physique || m.reference_piece || genererPieceMouvementManuelle(mouvements, idx),
        libelleAffichage: formaterLibelleMouvement(motif, m),
        auteur: auteur || 'UTILISATEUR',
        sourceType: 'mvt'
      };
    });

  const piecesDejaPresentesDansJournal = new Set([
    ...listePiecesMouvements,
    ...mouvementsDeCaisseFiltres
      .filter(m => m.piece_physique && m.piece_physique !== '-')
      .map(m => String(m.piece_physique).trim().toUpperCase())
  ]);

  const cloturesLivraisonSupplementairesJournal = (moduleActuel === 'LIVRAISON' ? cloturesCaissesList : [])
    .filter(cl => {
      const codeCl = String(cl.code_cloture || '').trim().toUpperCase();
      if (codeCl && (piecesDejaPresentesDansJournal.has(codeCl) || pieceExisteDejaDansMouvements(codeCl))) {
        return false;
      }
      if (caisseSelectionneeJournal) {
        const destCanon = resoudreIdCaisseCanonique(cl.id_caisse_destination);
        const cibleCanon = resoudreIdCaisseCanonique(caisseSelectionneeJournal);
        const caisseCibleObj = caisses.find(c => String(c.id).trim() === cibleCanon);
        if (destCanon && destCanon !== cibleCanon && !(estCaissePrincipale(caisseCibleObj) && !idsCaissesModuleActuel.has(destCanon))) {
          return false;
        }
        if (!destCanon && !estCaissePrincipale(caisseCibleObj)) return false;
      }
      const dateCl = (cl.date_debut || cl.created_at || '').split('T')[0];
      if (dateDebutJournal && dateCl < dateDebutJournal) return false;
      if (dateFinJournal && dateCl > dateFinJournal) return false;
      return Number(cl.montant_reel_verse || 0) > 0;
    })
    .map(cl => {
      const codeClClean = cl.code_cloture || `LIVR-${cl.id}`;
      piecesDejaPresentesDansJournal.add(String(codeClClean).trim().toUpperCase());
      const dateEffective = cl.date_debut ? `${cl.date_debut}T12:00:00` : cl.created_at;
      return {
        id: `cloture-jnl-${cl.id}`,
        originalId: cl.id,
        id_entreprise: cl.id_entreprise,
        module: cl.module,
        id_caisse: resoudreIdCaisseCanonique(cl.id_caisse_destination) || caisseSelectionneeJournal,
        type_mouvement: 'ENTREE',
        montant: Number(cl.montant_reel_verse || 0),
        libelle: 'Frais Livr.',
        libelleAffichage: 'Frais Livr.',
        auteur: obtenirNomCaissier(cl.responsable),
        id_compte: null,
        piece_physique: codeClClean,
        created_at: dateEffective,
        sourceType: 'cloture'
      };
    });

  const ventesTransformeesEnMouvements = ventes
    .filter(v => {
      if (v.id_caisse && !idsCaissesModuleActuel.has(String(v.id_caisse).trim())) return false;
      if (caisseSelectionneeJournal) {
        if (!v.id_caisse || resoudreIdCaisseCanonique(v.id_caisse) !== resoudreIdCaisseCanonique(caisseSelectionneeJournal)) return false;
      }
      const dateVente = v.created_at ? v.created_at.split('T')[0] : '';
      if (dateDebutJournal && dateVente < dateDebutJournal) return false;
      if (dateFinJournal && dateVente > dateFinJournal) return false;
      return true;
    })
    .map(v => ({
      id: `vente-${v.id}`,
      originalId: v.id,
      id_entreprise: v.id_entreprise,
      module: v.module,
      id_caisse: resoudreIdCaisseCanonique(v.id_caisse),
      type_mouvement: 'ENTREE',
      montant: Number(v.montant_regle ?? v.total_montant ?? 0),
      libelle: `VT #${v.numero_ticket || '-'} (${v.nom_client || 'DIVERS'})`,
      libelleAffichage: `VT #${v.numero_ticket || '-'} (${v.nom_client || 'DIVERS'})`,
      auteur: v.id_utilisateur ? obtenirNomCaissier(v.id_utilisateur) : obtenirNomAuteur('UTILISATEUR'),
      id_compte: v.id_compte || null,
      piece_physique: v.numero_ticket || `TICK-${v.id}`,
      created_at: v.created_at,
      sourceType: 'vente'
    }));

  const elementsBrutsJournal = [
    ...mouvementsDeCaisseFiltres,
    ...cloturesLivraisonSupplementairesJournal,
    ...ventesTransformeesEnMouvements
  ];

  const mapElementsUniquesJournal = new Map();
  elementsBrutsJournal.forEach(item => {
    const cleUnik = item.originalId
      ? `orig_${item.sourceType}_${item.originalId}`
      : item.piece_physique && item.piece_physique !== '-'
        ? `piece_${String(item.piece_physique).trim().toUpperCase()}_${item.type_mouvement}_${item.montant}`
        : `id_${item.id}`;
    if (!mapElementsUniquesJournal.has(cleUnik)) mapElementsUniquesJournal.set(cleUnik, item);
  });

  const mouvementsJournalTries = Array.from(mapElementsUniquesJournal.values()).sort((a, b) => {
    let valA, valB;
    if (colonneTriJournal === 'created_at') {
      valA = a.created_at || '';
      valB = b.created_at || '';
    } else if (colonneTriJournal === 'piece') {
      valA = a.piece_physique || '';
      valB = b.piece_physique || '';
    } else if (colonneTriJournal === 'compte') {
      const cA = comptes.find(c => String(c.id) === String(a.id_compte));
      valA = cA ? cA.intitule_compte : '';
      const cB = comptes.find(c => String(c.id) === String(b.id_compte));
      valB = cB ? cB.intitule_compte : '';
    } else if (colonneTriJournal === 'libelle') {
      valA = a.libelleAffichage || '';
      valB = b.libelleAffichage || '';
    }
    if (valA < valB) return ordreTriJournal === 'asc' ? -1 : 1;
    if (valA > valB) return ordreTriJournal === 'asc' ? 1 : -1;
    return 0;
  });

  const totalPagesJournal = Math.max(1, Math.ceil(mouvementsJournalTries.length / TAILLE_PAGE));
  const pageJournalSure = Math.min(pageJournal, totalPagesJournal);
  const mouvementsJournalAffiches = mouvementsJournalTries.slice(
    (pageJournalSure - 1) * TAILLE_PAGE,
    pageJournalSure * TAILLE_PAGE
  );

  const reportAnterieurMouvements = mouvements
    .filter(m => {
      if (!mouvementCorrespondCaisse(m, caisseSelectionneeJournal)) return false;
      const dateMvt = m.created_at ? m.created_at.split('T')[0] : '';
      return dateDebutJournal && dateMvt < dateDebutJournal;
    })
    .reduce((acc, m) => (obtenirTypeMouvementEffectif(m) === 'ENTREE' ? acc + Number(m.montant) : acc - Number(m.montant)), 0);

  const reportAnterieurCloturesNonDoublonnees = (moduleActuel === 'LIVRAISON' ? cloturesCaissesList : [])
    .filter(cl => {
      const codeCl = String(cl.code_cloture || '').trim().toUpperCase();
      if (codeCl && pieceExisteDejaDansMouvements(codeCl)) return false;
      if (caisseSelectionneeJournal) {
        const destCanon = resoudreIdCaisseCanonique(cl.id_caisse_destination);
        const cibleCanon = resoudreIdCaisseCanonique(caisseSelectionneeJournal);
        const caisseCibleObj = caisses.find(c => String(c.id).trim() === cibleCanon);
        if (destCanon && destCanon !== cibleCanon && !(estCaissePrincipale(caisseCibleObj) && !idsCaissesModuleActuel.has(destCanon))) return false;
        if (!destCanon && !estCaissePrincipale(caisseCibleObj)) return false;
      }
      const dateCl = (cl.date_debut || cl.created_at || '').split('T')[0];
      return dateDebutJournal && dateCl < dateDebutJournal && Number(cl.montant_reel_verse || 0) > 0;
    })
    .reduce((acc, cl) => acc + Number(cl.montant_reel_verse || 0), 0);

  const reportAnterieurVentes = ventes
    .filter(v => {
      if (v.id_caisse && !idsCaissesModuleActuel.has(String(v.id_caisse).trim())) return false;
      if (caisseSelectionneeJournal && (!v.id_caisse || resoudreIdCaisseCanonique(v.id_caisse) !== resoudreIdCaisseCanonique(caisseSelectionneeJournal))) return false;
      const dateVente = v.created_at ? v.created_at.split('T')[0] : '';
      return dateDebutJournal && dateVente < dateDebutJournal;
    })
    .reduce((acc, v) => acc + Number(v.montant_regle ?? v.total_montant ?? 0), 0);

  const reportAntérieur = reportAnterieurMouvements + reportAnterieurCloturesNonDoublonnees + reportAnterieurVentes;

  const totalEntreesJournal = mouvementsJournalTries
    .filter(m => m.type_mouvement === 'ENTREE')
    .reduce((acc, m) => acc + Number(m.montant || 0), 0);

  const totalSortiesJournal = mouvementsJournalTries
    .filter(m => m.type_mouvement === 'SORTIE')
    .reduce((acc, m) => acc + Number(m.montant || 0), 0);

  const soldeJournal = reportAntérieur + totalEntreesJournal - totalSortiesJournal;

  const mouvementsManuelsFiltres = mouvements
    .filter(m => {
      if (caisseHistoriqueId && !mouvementCorrespondCaisse(m, caisseHistoriqueId)) return false;
      const dateMvt = m.created_at ? m.created_at.split('T')[0] : '';
      if (historiqueDateDebut && dateMvt < historiqueDateDebut) return false;
      if (historiqueDateFin && dateMvt > historiqueDateFin) return false;
      return true;
    })
    .map((m, idx) => {
      const { auteur, motif } = extraireAuteurEtMotif(m.libelle, m.utilisateur);
      return {
        ...m,
        type_mouvement: obtenirTypeMouvementEffectif(m),
        originalId: m.id,
        piece_physique: m.piece_physique || m.reference_piece || genererPieceMouvementManuelle(mouvements, idx),
        libelleAffichage: formaterLibelleMouvement(motif, m),
        auteur: auteur || 'UTILISATEUR',
        sourceType: 'mvt'
      };
    });

  const totalPagesHistorique = Math.max(1, Math.ceil(mouvementsManuelsFiltres.length / TAILLE_PAGE));
  const pageHistoriqueSure = Math.min(pageHistorique, totalPagesHistorique);
  const mouvementsManuelsAffiches = mouvementsManuelsFiltres.slice(
    (pageHistoriqueSure - 1) * TAILLE_PAGE,
    pageHistoriqueSure * TAILLE_PAGE
  );

  const commandesLivreurNonCloturees =
    moduleActuel === 'LIVRAISON' && livreurControle
      ? obtenirCommandesNonCloturees(dateControle, livreurControle)
      : [];

  const montantTotalFacture =
    moduleActuel === 'LIVRAISON'
      ? commandesLivreurNonCloturees.reduce((sum, cmd) => sum + (Number(cmd.montant_commande) || 0), 0)
      : caisseControleId
        ? ventes
            .filter(v => {
              if (!v.id_caisse || resoudreIdCaisseCanonique(v.id_caisse) !== resoudreIdCaisseCanonique(caisseControleId)) return false;
              const dateVente = v.created_at ? v.created_at.split('T')[0] : '';
              if (dateControle && dateVente !== dateControle) return false;
              if (caissierFiltre && String(v.id_utilisateur || v.vender) !== String(caissierFiltre)) return false;
              return true;
            })
            .reduce((sum, v) => sum + (Number(v.montant_regle ?? v.total_montant) || 0), 0)
        : 0;

  const montantTotalEncaisse =
    moduleActuel === 'LIVRAISON'
      ? commandesLivreurNonCloturees
          .filter(cmd => (cmd.statut_commande || 'EN ATTENTE') === 'LIVRÉ')
          .reduce((sum, cmd) => sum + (Number(cmd.frais_livraison) || 0), 0)
      : montantTotalFacture;

  const montantAttenduCaisse = montantTotalEncaisse;
  const ecartCaisse = montantVerse !== '' ? Number(montantVerse) - montantAttenduCaisse : 0;

  const validerFormulaireControle = () => {
    if (moduleActuel === 'LIVRAISON') {
      if (!livreurControle) {
        afficherNotification('Champ requis', 'Veuillez obligatoirement sélectionner un livreur.', 'erreur');
        return false;
      }
    } else {
      if (!caisseControleId) {
        afficherNotification('Champ requis', 'Veuillez obligatoirement sélectionner une caisse.', 'erreur');
        return false;
      }
      if (!caissierFiltre) {
        afficherNotification('Champ requis', 'Veuillez obligatoirement sélectionner un caissier.', 'erreur');
        return false;
      }
    }
    if (montantVerse === '' || isNaN(Number(montantVerse))) {
      afficherNotification('Champ requis', 'Veuillez obligatoirement renseigner le montant versé.', 'erreur');
      return false;
    }
    return true;
  };

  const trouverCompteVenteParDefaut = () => {
    if (!comptes || comptes.length === 0) return null;
    return (
      comptes.find(c => (c.intitule_compte || '').toUpperCase().includes('VENTE BOUTIQUE')) ||
      comptes.find(c => (c.intitule_compte || '').toUpperCase().includes('VENTE')) ||
      comptes.find(c => String(c.code_compte || '').startsWith('7')) ||
      comptes.find(c => (c.type_compte || '').toUpperCase().includes('PRODUIT')) ||
      null
    );
  };

  const validerClotureCaisse = async () => {
    if (estLectureSeule || !validerFormulaireControle() || enTrainDeSauvegarder) return;
    setEnTrainDeSauvegarder(true);

    try {
      const montantV = Number(montantVerse);
      const codePieceActuel = genererCodePieceSequentiel(dateControle, etatsCaisseList, cloturesCaissesList);
      const dateIsoCloture = `${dateControle}T12:00:00.000Z`;
      const caissePrincipaleObj = caissesAfficheesListe.find(estCaissePrincipale) || caissesAfficheesListe[0];

      const payloadEtat = {
        id_entreprise: entrepriseId,
        module: moduleActuel,
        id_caisse: moduleActuel === 'LIVRAISON' ? null : resoudreIdCaisseCanonique(caisseControleId),
        date_debut: dateControle,
        date_fin: dateControle,
        caissier: moduleActuel === 'LIVRAISON' ? livreurControle : caissierFiltre,
        montant_attendu: montantAttenduCaisse,
        montant_verse: montantV,
        ecart: ecartCaisse,
        statut_versement: 'VERSE',
        responsable: auteurEffectif,
        code_piece: codePieceActuel,
        created_at: dateIsoCloture
      };

      const { data, error } = await supabase.from('etats_caisse').insert([payloadEtat]).select().single();
      if (error) throw error;

      if (caissePrincipaleObj) {
        const compteVente = trouverCompteVenteParDefaut();
        const payloadMvt = {
          id_entreprise: entrepriseId,
          module: moduleActuel,
          id_caisse: caissePrincipaleObj.id,
          type_mouvement: 'ENTREE',
          montant: montantV,
          libelle:
            moduleActuel === 'LIVRAISON'
              ? `[${auteurEffectif}] Frais Livr. (${livreurControle}) - ${codePieceActuel}`
              : `[${auteurEffectif}] VERS. CLÔTURE ${codePieceActuel}`,
          id_compte: compteVente ? compteVente.id : null,
          piece_physique: codePieceActuel,
          created_at: dateIsoCloture
        };

        const { data: dataMvt } = await supabase.from('mouvements_caisse').insert([payloadMvt]).select().single();
        if (dataMvt) {
          setMouvements(prev => {
            const listeMaj = fusionnerParId(prev, [dataMvt]);
            localSync.sauvegarderDonneesLocales(cleCacheMouvements, listeMaj);
            return listeMaj;
          });
        }
      }

      if (data) {
        setEtatsCaisseList(prev => {
          const listeMaj = fusionnerParId(prev, [data]);
          localSync.sauvegarderDonneesLocales(cleCacheEtatsCaisse, listeMaj);
          return listeMaj;
        });
        setDernierEtatIdValidé(data.id);
      }

      afficherNotification(
        'Clôture validée',
        `Clôture [${codePieceActuel}] validée (${montantV.toLocaleString('fr-FR')} CFA).`,
        'succes'
      );
    } catch (err) {
      afficherNotification('Erreur de clôture', err.message, 'erreur');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const gererTri = (colonne) => {
    if (colonneTri === colonne) setOrdreTri(ordreTri === 'asc' ? 'desc' : 'asc');
    else {
      setColonneTri(colonne);
      setOrdreTri('asc');
    }
  };

  const codesEtatsExistants = new Set(
    etatsCaisseList.filter(e => e.code_piece).map(e => String(e.code_piece).trim().toUpperCase())
  );

  const etatsIssusDesClotures = cloturesCaissesList
    .filter(cl => {
      const codeCl = String(cl.code_cloture || '').trim().toUpperCase();
      return !codeCl || !codesEtatsExistants.has(codeCl);
    })
    .map(cl => {
      const attendu = Number(cl.montant_attendu ?? cl.montant_total_encaisse ?? 0);
      const verse = Number(cl.montant_reel_verse ?? attendu);
      return {
        id: `cl-${cl.id}`,
        id_caisse: resoudreIdCaisseCanonique(cl.id_caisse_destination) || null,
        date_debut: cl.date_debut || (cl.created_at ? cl.created_at.split('T')[0] : ''),
        code_piece: cl.code_cloture || `LIVR-${cl.id}`,
        caissier: cl.livreur || cl.responsable || '-',
        montant_attendu: attendu,
        montant_verse: verse,
        ecart: verse - attendu,
        statut_versement: verse > 0 ? 'VERSE' : 'NON_VERSE'
      };
    });

  const tousLesEtatsCaisse = [...etatsCaisseList, ...etatsIssusDesClotures];

  const etatsCaisseFiltres = tousLesEtatsCaisse.filter(etat => {
    if (etat.id_caisse && !idsCaissesModuleActuel.has(String(etat.id_caisse).trim())) return false;
    const dateEtat = etat.date_debut || '';
    if (filtreDateDebut && dateEtat < filtreDateDebut) return false;
    if (filtreDateFin && dateEtat > filtreDateFin) return false;
    if (filtreCaisseId && resoudreIdCaisseCanonique(etat.id_caisse) !== resoudreIdCaisseCanonique(filtreCaisseId)) return false;
    if (filtreCaissierId && String(etat.caissier) !== String(filtreCaissierId)) return false;
    return true;
  });

  const etatsCaisseTries = [...etatsCaisseFiltres].sort((a, b) => {
    let valeurA, valeurB;
    if (colonneTri === 'date_debut') {
      valeurA = a.date_debut || '';
      valeurB = b.date_debut || '';
    } else if (colonneTri === 'code_piece') {
      valeurA = a.code_piece || '';
      valeurB = b.code_piece || '';
    } else if (colonneTri === 'caissier') {
      valeurA = obtenirNomCaissier(a.caissier).toLowerCase();
      valeurB = obtenirNomCaissier(b.caissier).toLowerCase();
    } else if (colonneTri === 'montant_attendu') {
      valeurA = Number(a.montant_attendu) || 0;
      valeurB = Number(b.montant_attendu) || 0;
    } else if (colonneTri === 'ecart') {
      valeurA = Number(a.ecart) || 0;
      valeurB = Number(b.ecart) || 0;
    } else if (colonneTri === 'montant_verse') {
      valeurA = Number(a.montant_verse) || 0;
      valeurB = Number(b.montant_verse) || 0;
    } else if (colonneTri === 'statut_versement') {
      valeurA = a.statut_versement || '';
      valeurB = b.statut_versement || '';
    }
    if (valeurA < valeurB) return ordreTri === 'asc' ? -1 : 1;
    if (valeurA > valeurB) return ordreTri === 'asc' ? 1 : -1;
    return 0;
  });

  const totalPagesEtatsCaisse = Math.max(1, Math.ceil(etatsCaisseTries.length / TAILLE_PAGE));
  const pageEtatsCaisseSure = Math.min(pageEtatsCaisse, totalPagesEtatsCaisse);
  const etatsCaisseAffiches = etatsCaisseTries.slice(
    (pageEtatsCaisseSure - 1) * TAILLE_PAGE,
    pageEtatsCaisseSure * TAILLE_PAGE
  );

  const caisseSaisieObj = caissesAfficheesListe.find(c => String(c.id) === resoudreIdCaisseCanonique(enteteSaisie.id_caisse));
  const compteSaisieObj = comptes.find(c => String(c.id) === String(ligneUnique.id_compte));
  const sensCompteSaisie = determinerTypeMouvementDepuisCompte(compteSaisieObj, enteteSaisie.type_mouvement);
  const tiersSaisieObj = listeTiersDisponibles.find(u => String(u.id) === String(ligneUnique.id_utilisateur_tiers));
  const compteLivreObj = comptes.find(c => String(c.id) === String(compteLivreId));
  const tiersLivreObj = listeTiersDisponibles.find(u => String(u.id) === String(tiersLivreFiltre));

  const imprimerJournalCaisse = () => {
    const nomCaisse = caisseSelectionneeJournal
      ? caissesAfficheesListe.find(c => String(c.id) === resoudreIdCaisseCanonique(caisseSelectionneeJournal))?.nom_caisse || 'CAISSE'
      : 'TOUTES LES CAISSES';
    const fenetreImpression = window.open('', '_blank', 'width=900,height=700');
    if (!fenetreImpression) return;

    const lignesHtml = mouvementsJournalTries
      .map((m, idx) => {
        const compteObj = comptes.find(c => String(c.id) === String(m.id_compte));
        const estEntree = m.type_mouvement === 'ENTREE';
        const montantNum = Number(m.montant) || 0;
        const pieceAffichee = m.piece_physique || genererPieceMouvementManuelle(mouvements, idx);
        return `
          <tr>
            <td style="padding:8px;border:1px solid #cbd5e1;">${new Date(m.created_at).toLocaleDateString('fr-FR')}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;font-family:monospace;font-weight:bold;color:#ea580c;">${pieceAffichee}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;">${compteObj ? compteObj.intitule_compte : 'NON LIÉ'}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;font-weight:bold;">${m.libelleAffichage}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;color:#047857;">${estEntree ? montantNum.toLocaleString('fr-FR') : '-'}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;color:#dc2626;">${!estEntree ? montantNum.toLocaleString('fr-FR') : '-'}</td>
          </tr>
        `;
      })
      .join('');

    fenetreImpression.document.write(`
      <html><head><title>Journal de Caisse - ${nomCaisse}</title></head>
      <body style="font-family:Arial,sans-serif;padding:24px;">
        <h2>Journal de Caisse — ${nomCaisse}</h2>
        <p>Période : Du ${dateDebutJournal} au ${dateFinJournal} | Édité par : ${auteurEffectif}</p>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead><tr><th>Date</th><th>N° Pièce</th><th>Compte</th><th>Motif</th><th>Entrée</th><th>Sortie</th></tr></thead>
          <tbody>${lignesHtml}</tbody>
        </table>
        <script>window.onload=function(){window.print();window.close();};</script>
      </body></html>
    `);
    fenetreImpression.document.close();
  };

  const imprimerGrandLivre = () => {
    const nomCompte = compteLivreObj
      ? `${compteLivreObj.code_compte ? compteLivreObj.code_compte + ' - ' : ''}${compteLivreObj.intitule_compte}`
      : 'TOUS LES COMPTES';
    const nomTiers = tiersLivreObj ? tiersLivreObj.nom_complet : tiersLivreFiltre || 'TOUS LES TIERS';
    const fenetreImpression = window.open('', '_blank', 'width=900,height=700');
    if (!fenetreImpression) return;

    const lignesHtml = resultatGrandLivreTries
      .map(m => {
        const estEntree = m.type_mouvement === 'ENTREE';
        const compteAssocie = comptes.find(c => String(c.id) === String(m.id_compte));
        const montantNum = Number(m.montant) || 0;
        return `
          <tr>
            <td style="padding:8px;border:1px solid #cbd5e1;">${new Date(m.created_at).toLocaleDateString('fr-FR')}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;font-family:monospace;font-weight:bold;color:#ea580c;">${m.piece_physique}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;">${compteAssocie ? compteAssocie.intitule_compte : 'NON LIÉ'}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;font-weight:bold;">${m.libelleAffichage}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;color:#047857;">${estEntree ? montantNum.toLocaleString('fr-FR') : '-'}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;color:#dc2626;">${!estEntree ? montantNum.toLocaleString('fr-FR') : '-'}</td>
          </tr>
        `;
      })
      .join('');

    fenetreImpression.document.write(`
      <html><head><title>Grand Livre - ${nomCompte}</title></head>
      <body style="font-family:Arial,sans-serif;padding:24px;">
        <h2>Grand Livre — ${nomCompte} (${nomTiers})</h2>
        <p>Période : Du ${dateDebutLivre} au ${dateFinLivre} | Édité par : ${auteurEffectif}</p>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead><tr><th>Date</th><th>N° Pièce</th><th>Compte</th><th>Libellé</th><th>Entrée</th><th>Sortie</th></tr></thead>
          <tbody>${lignesHtml}</tbody>
        </table>
        <script>window.onload=function(){window.print();window.close();};</script>
      </body></html>
    `);
    fenetreImpression.document.close();
  };

  return (
    <div className="space-y-2 text-[11px] font-sans max-w-full overflow-x-clip px-0.5 sm:px-0 pb-12 sm:pb-16 relative">
      {estLectureSeule && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl px-3 py-2 text-[10px] font-bold flex items-center justify-between">
          <span>🔒 Licence expirée : consultation et impression actives, création/modification/suppression désactivées.</span>
        </div>
      )}

      {vueInitiale === 'saisie_operations' && (
        <div className="space-y-2">
          <div className="bg-white p-2.5 rounded-2xl border border-slate-200 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-extrabold text-slate-900 text-[11px] uppercase leading-tight">
                Saisie & Comptabilité
              </h4>
              <div className="flex items-center gap-2">
                {modeSaisie === 'grand_livre' && (
                  <button
                    onClick={imprimerGrandLivre}
                    className="bg-slate-800 hover:bg-slate-700 text-white font-bold py-1.5 px-3 rounded-xl transition shadow-2xs text-[10px] cursor-pointer"
                  >
                    🖨️ Imprimer
                  </button>
                )}
                {modeSaisie === 'journal_caisse' && (
                  <button
                    onClick={imprimerJournalCaisse}
                    className="bg-slate-800 hover:bg-slate-700 text-white font-bold py-1.5 px-3 rounded-xl transition shadow-2xs text-[10px] cursor-pointer"
                  >
                    🖨️ Imprimer
                  </button>
                )}
                <button
                  type="button"
                  disabled={estLectureSeule}
                  onClick={() => {
                    if (estLectureSeule) return;
                    setIdOperationEnCoursModif(null);
                    setNumeroPieceEnCoursModif('');
                    setLigneUnique({ id_compte: '', montant: '', piece_physique: '', id_utilisateur_tiers: '' });
                    setUtilisateurMotif('');
                    setModalNouveauOuverte(true);
                  }}
                  className={`py-1.5 px-3.5 rounded-xl font-black text-[10px] transition shadow-2xs ${
                    estLectureSeule
                      ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      : 'bg-orange-600 hover:bg-orange-500 text-white cursor-pointer'
                  }`}
                >
                  ＋ Nouveau
                </button>
              </div>
            </div>

            <div className="flex flex-row items-center gap-1.5 w-full pt-1.5 border-t border-slate-100 overflow-x-auto scrollbar-none">
              <button
                type="button"
                onClick={() => setModeSaisie('historique')}
                className={`py-1 px-2.5 rounded-xl font-black text-[9px] transition shadow-2xs shrink-0 cursor-pointer ${
                  modeSaisie === 'historique' ? 'bg-slate-900 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                📋 Historique
              </button>
              <button
                type="button"
                onClick={() => setModeSaisie('grand_livre')}
                className={`py-1 px-2.5 rounded-xl font-black text-[9px] transition shadow-2xs shrink-0 cursor-pointer ${
                  modeSaisie === 'grand_livre' ? 'bg-orange-600 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                Grand Livre
              </button>
              <button
                type="button"
                onClick={() => setModeSaisie('journal_caisse')}
                className={`py-1 px-2.5 rounded-xl font-black text-[9px] transition shadow-2xs shrink-0 cursor-pointer ${
                  modeSaisie === 'journal_caisse' ? 'bg-slate-900 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                Journal de Caisse
              </button>
            </div>
          </div>

          {modalNouveauOuverte && (
            <div
              onClick={() => setModalNouveauOuverte(false)}
              className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/70 backdrop-blur-2xs overflow-y-auto"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white text-slate-900 w-[calc(100vw-0.75rem)] sm:w-[92vw] md:w-[82vw] lg:max-w-3xl xl:max-w-4xl min-w-0 rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto"
              >
                <div className="flex items-center justify-between px-3 py-2.5 sm:px-5 sm:py-3.5 border-b border-slate-200 bg-slate-900 text-white">
                  <h3 className="font-extrabold text-[11px] sm:text-xs uppercase tracking-wider text-orange-400 truncate pr-2">
                    {idOperationEnCoursModif ? "💾 Modifier l'opération" : '➕ Nouvelle opération'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setModalNouveauOuverte(false)}
                    className="text-slate-400 hover:text-white font-bold p-1 rounded-lg transition cursor-pointer shrink-0"
                  >
                    ✕
                  </button>
                </div>

                <form
                  onSubmit={async (e) => {
                    await enregistrerOperationUnique(e);
                    setModalNouveauOuverte(false);
                  }}
                  onKeyDown={gererKeyDownFormulaire}
                  className="p-2.5 sm:p-4 md:p-5 space-y-2.5 bg-slate-50 max-h-[84vh] overflow-y-auto"
                >
                  {/* Ligne 1 : Date + N° Pièce forcés sur la même ligne */}
                  <div className="grid grid-cols-[132px_minmax(0,1fr)] sm:grid-cols-[152px_minmax(0,1fr)] gap-2 items-center min-w-0">
                    <input
                      type="date"
                      required
                      disabled={estLectureSeule}
                      value={enteteSaisie.date}
                      onChange={(e) => setEnteteSaisie({ ...enteteSaisie, date: e.target.value })}
                      className="w-full min-w-0 bg-white border border-slate-300 rounded-lg px-2 py-1.5 font-black text-slate-900 text-[10px] sm:text-[11px] shadow-2xs disabled:bg-slate-100"
                    />
                    <input
                      type="text"
                      disabled={estLectureSeule}
                      placeholder="N° PIÈCE"
                      value={ligneUnique.piece_physique}
                      onChange={(e) => setLigneUnique({ ...ligneUnique, piece_physique: e.target.value.toUpperCase() })}
                      className="w-full min-w-0 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[10px] sm:text-[11px] font-mono font-bold text-slate-900 uppercase shadow-2xs disabled:bg-slate-100"
                    />
                  </div>

                  {/* Ligne 2 : Compte + Caisse + Solde forcés sur la même ligne */}
                  <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] gap-1.5 sm:gap-2 items-center min-w-0">
                    <button
                      type="button"
                      disabled={estLectureSeule}
                      onClick={() => ouvrirModaleSelection('compte_saisie')}
                      className="w-full min-w-0 bg-white hover:bg-orange-50/40 border border-slate-300 rounded-lg px-2 sm:px-2.5 py-1.5 font-black text-slate-900 text-[10px] sm:text-[11px] shadow-2xs flex items-center justify-between gap-1 text-left cursor-pointer disabled:opacity-60"
                    >
                      <span className="truncate uppercase">
                        {compteSaisieObj
                          ? `${compteSaisieObj.code_compte ? compteSaisieObj.code_compte + ' - ' : ''}${compteSaisieObj.intitule_compte}`
                          : '-- COMPTE * --'}
                      </span>
                      <span className="text-slate-400 text-[9px] shrink-0">▼</span>
                    </button>

                    <button
                      type="button"
                      disabled={estLectureSeule}
                      onClick={() => ouvrirModaleSelection('caisse_saisie')}
                      className="w-full min-w-0 bg-white hover:bg-orange-50/40 border border-slate-300 rounded-lg px-2 sm:px-2.5 py-1.5 font-black text-slate-900 text-[10px] sm:text-[11px] shadow-2xs flex items-center justify-between gap-1 text-left cursor-pointer disabled:opacity-60"
                    >
                      <span className="truncate uppercase">
                        {caisseSaisieObj ? `💵 ${caisseSaisieObj.nom_caisse || caisseSaisieObj.code_caisse}` : '-- CAISSE * --'}
                      </span>
                      <span className="text-slate-400 text-[9px] shrink-0">▼</span>
                    </button>

                    {enteteSaisie.id_caisse ? (
                      <div
                        className={`px-2 py-1 rounded-lg text-right border shadow-2xs flex flex-col items-end justify-center shrink-0 ${
                          calculerSoldeCaisse(enteteSaisie.id_caisse) < 0
                            ? 'bg-red-50 border-red-200 text-red-700'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        }`}
                      >
                        <span className="text-[7px] uppercase font-black leading-none mb-0.5">SOLDE</span>
                        <span className="text-[9px] sm:text-[10px] font-black leading-none whitespace-nowrap">
                          {calculerSoldeCaisse(enteteSaisie.id_caisse).toLocaleString('fr-FR')} CFA
                        </span>
                      </div>
                    ) : (
                      <div className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-400 text-[9px] font-black shrink-0">
                        SOLDE
                      </div>
                    )}
                  </div>

                  {/* Ligne 3 : Tiers + Motif sur la même ligne */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center min-w-0">
                    <button
                      type="button"
                      disabled={estLectureSeule}
                      onClick={() => ouvrirModaleSelection('tiers_saisie')}
                      className="w-full min-w-0 bg-white hover:bg-orange-50/40 border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-[10px] sm:text-[11px] shadow-2xs flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-60"
                    >
                      <span className="truncate uppercase">
                        {tiersSaisieObj ? tiersSaisieObj.nom_complet : '-- TIERS --'}
                      </span>
                      <span className="text-slate-400 text-[9px] shrink-0">▼</span>
                    </button>

                    <button
                      type="button"
                      disabled={estLectureSeule}
                      onClick={() => ouvrirModaleSelection('motif_saisie')}
                      className="w-full min-w-0 bg-white hover:bg-orange-50/40 border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-[10px] sm:text-[11px] shadow-2xs flex items-center justify-between gap-1.5 text-left cursor-pointer disabled:opacity-60"
                    >
                      <span className="truncate uppercase">
                        {utilisateurMotif ? `📝 ${utilisateurMotif}` : '-- MOTIF * --'}
                      </span>
                      <span className="text-slate-400 text-[9px] shrink-0">🔍</span>
                    </button>
                  </div>

                  {/* Ligne 4 : Montant + bouton Valider sur la même ligne (alignés à droite en bas) */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-2 pt-1 min-w-0">
                    <input
                      type="number"
                      required
                      min="1"
                      disabled={estLectureSeule}
                      placeholder="MONTANT *"
                      value={ligneUnique.montant}
                      onChange={(e) => setLigneUnique({ ...ligneUnique, montant: e.target.value })}
                      onFocus={(e) => e.target.select()}
                      className={`flex-1 sm:flex-none sm:w-44 min-w-0 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] font-black shadow-2xs disabled:bg-slate-100 ${
                        sensCompteSaisie === 'ENTREE' ? 'text-emerald-600' : 'text-orange-600'
                      }`}
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      {idOperationEnCoursModif && (
                        <button
                          type="button"
                          disabled={enTrainDeSauvegarder || estLectureSeule}
                          onClick={async () => {
                            await supprimerOperation(idOperationEnCoursModif, 'mvt', numeroPieceEnCoursModif);
                            setModalNouveauOuverte(false);
                          }}
                          className={`font-black px-3 py-1.5 rounded-lg text-[11px] shrink-0 ${
                            estLectureSeule
                              ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                              : 'bg-red-600 hover:bg-red-500 text-white cursor-pointer'
                          }`}
                          title="Supprimer"
                        >
                          🗑️
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={enTrainDeSauvegarder || estLectureSeule}
                        className={`font-black px-5 py-1.5 rounded-lg shadow-2xs transition text-[10px] sm:text-[11px] uppercase whitespace-nowrap ${
                          estLectureSeule
                            ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                        }`}
                      >
                        {enTrainDeSauvegarder ? '...' : idOperationEnCoursModif ? '💾 Mettre à jour' : '💾 Valider'}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}

          {modeSaisie === 'historique' && (
            <div className="bg-white p-2.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-2.5">
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
                  <span className="text-[9px] font-bold text-slate-600 uppercase">Du :</span>
                  <input
                    type="date"
                    value={historiqueDateDebut}
                    onChange={(e) => setHistoriqueDateDebut(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 font-bold text-slate-900 text-[10px]"
                  />
                </div>
                <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
                  <span className="text-[9px] font-bold text-slate-600 uppercase">Au :</span>
                  <input
                    type="date"
                    value={historiqueDateFin}
                    onChange={(e) => setHistoriqueDateFin(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 font-bold text-slate-900 text-[10px]"
                  />
                </div>
                <div className="flex-1 min-w-[150px]">
                  <button
                    type="button"
                    onClick={() => ouvrirModaleSelection('caisse_historique')}
                    className="w-full bg-white hover:bg-orange-50/40 border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-[10px] shadow-2xs flex items-center justify-between gap-1 text-left cursor-pointer truncate"
                  >
                    <span className="truncate uppercase">
                      💵{' '}
                      {caisseHistoriqueId
                        ? caissesAfficheesListe.find(c => String(c.id) === resoudreIdCaisseCanonique(caisseHistoriqueId))?.nom_caisse || 'CAISSE'
                        : 'TOUTES LES CAISSES'}
                    </span>
                    <span className="text-slate-400 text-[8px] shrink-0">▼</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap justify-between items-center border-b border-slate-100 pb-2 gap-2">
                <h5 className="font-extrabold text-slate-900 text-[11px] uppercase">
                  Historique ({mouvementsManuelsAffiches.length} / {mouvementsManuelsFiltres.length})
                </h5>
                <span className="text-[9px] font-bold text-slate-500">
                  Du {historiqueDateDebut} au {historiqueDateFin}
                </span>
              </div>

              <div className="overflow-x-auto max-h-[42vh] sm:max-h-[50vh] overflow-y-auto border border-slate-200 rounded-xl bg-white shadow-2xs relative">
                <table className="w-full text-left text-[10px]">
                  <thead className="bg-slate-100 text-slate-900 border-b border-slate-200 font-black uppercase text-[9px] sticky top-0 z-10">
                    <tr>
                      <th className="p-1.5 whitespace-nowrap bg-slate-100">Date</th>
                      <th className="p-1.5 font-mono whitespace-nowrap bg-slate-100">N° Pièce</th>
                      <th className="p-1.5 whitespace-nowrap bg-slate-100">Compte</th>
                      <th className="p-1.5 whitespace-nowrap bg-slate-100">Motif</th>
                      <th className="p-1.5 text-right whitespace-nowrap bg-slate-100">Montant</th>
                      <th className="p-1.5 whitespace-nowrap bg-slate-100">User</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-900">
                    {mouvementsManuelsAffiches.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="p-3 text-center text-slate-500 font-bold text-[10px]">
                          Aucune opération trouvée pour cette période.
                        </td>
                      </tr>
                    ) : (
                      mouvementsManuelsAffiches.map((m, indexMvt) => {
                        const compteAssocie = comptes.find(c => String(c.id) === String(m.id_compte));
                        const estEntree = m.type_mouvement === 'ENTREE';
                        const numeroPieceSequence = m.piece_physique || genererPieceMouvementManuelle(mouvements, indexMvt);
                        const nomCompteAffichage = compteAssocie ? compteAssocie.intitule_compte : estReglementClient(m) ? 'CLIENT (411)' : '-';
                        const { auteur, motif } = extraireAuteurEtMotif(m.libelle, m.utilisateur);
                        const motifAffiche = formaterLibelleMouvement(motif, m);

                        return (
                          <tr
                            key={m.id}
                            onClick={() => preparerModificationOperation(m, indexMvt)}
                            className="transition cursor-pointer hover:bg-orange-50"
                          >
                            <td className="p-1.5 font-bold text-slate-800 whitespace-nowrap">{new Date(m.created_at).toLocaleDateString('fr-FR')}</td>
                            <td className="p-1.5 font-mono font-black text-orange-600 whitespace-nowrap">{numeroPieceSequence}</td>
                            <td className="p-1.5 font-bold text-slate-900 uppercase whitespace-nowrap">{nomCompteAffichage}</td>
                            <td className="p-1.5 font-extrabold uppercase whitespace-nowrap">{motifAffiche}</td>
                            <td className={`p-1.5 font-black text-right whitespace-nowrap ${estEntree ? 'text-emerald-600' : 'text-red-600'}`}>
                              {estEntree ? `+ ${Number(m.montant).toLocaleString('fr-FR')}` : `- ${Number(m.montant).toLocaleString('fr-FR')}`}
                            </td>
                            <td className="p-1.5 font-bold text-slate-600 uppercase whitespace-nowrap">{auteur}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-2xs border-t border-slate-100 rounded-b-xl">
                <BarrePagination
                  pageActuelle={pageHistoriqueSure}
                  totalElements={mouvementsManuelsFiltres.length}
                  taillePage={TAILLE_PAGE}
                  onChangerPage={setPageHistorique}
                  libelleElement="opération(s)"
                />
              </div>
            </div>
          )}

          {modeSaisie === 'grand_livre' && (
            <div className="bg-white p-2.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-2.5">
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-1 min-w-[140px]">
                    <span className="text-[9px] font-bold text-slate-600 uppercase">Du :</span>
                    <input
                      type="date"
                      value={dateDebutLivre}
                      onChange={(e) => setDateDebutLivre(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 font-bold text-slate-900 text-[10px]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 flex-1 min-w-[140px]">
                    <span className="text-[9px] font-bold text-slate-600 uppercase">Au :</span>
                    <input
                      type="date"
                      value={dateFinLivre}
                      onChange={(e) => setDateFinLivre(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 font-bold text-slate-900 text-[10px]"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => ouvrirModaleSelection('compte_gl')}
                    className="flex-1 bg-white hover:bg-orange-50/40 border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-[10px] cursor-pointer truncate shadow-2xs text-left"
                  >
                    <span className="uppercase truncate">
                      {compteLivreObj
                        ? `Compte : ${compteLivreObj.code_compte ? compteLivreObj.code_compte + ' - ' : ''}${compteLivreObj.intitule_compte}`
                        : '📂 TOUS LES COMPTES'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => ouvrirModaleSelection('tiers_gl')}
                    className="flex-1 bg-white hover:bg-orange-50/40 border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-[10px] cursor-pointer truncate shadow-2xs text-left"
                  >
                    <span className="uppercase truncate">
                      {tiersLivreObj
                        ? `Tiers : ${tiersLivreObj.nom_complet}`
                        : tiersLivreFiltre
                          ? `Tiers : ${tiersLivreFiltre}`
                          : '👤 TOUS LES TIERS'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[42vh] sm:max-h-[50vh] overflow-y-auto border border-slate-200 rounded-xl bg-white shadow-2xs relative">
                <table className="w-full text-left text-[10px]">
                  <thead className="bg-slate-100 text-slate-800 border-b border-slate-200 font-black text-[9px] uppercase sticky top-0 z-10">
                    <tr>
                      <th onClick={() => gererTriGrandLivre('created_at')} className="p-1.5 cursor-pointer whitespace-nowrap bg-slate-100">Date ↕</th>
                      <th onClick={() => gererTriGrandLivre('piece')} className="p-1.5 cursor-pointer font-mono whitespace-nowrap bg-slate-100">N° Pièce ↕</th>
                      <th onClick={() => gererTriGrandLivre('compte')} className="p-1.5 cursor-pointer whitespace-nowrap bg-slate-100">Compte ↕</th>
                      <th onClick={() => gererTriGrandLivre('libelle')} className="p-1.5 cursor-pointer whitespace-nowrap bg-slate-100">Libellé / Source ↕</th>
                      <th onClick={() => gererTriGrandLivre('montant')} className="p-1.5 text-right cursor-pointer whitespace-nowrap bg-slate-100">Montant ↕</th>
                      <th className="p-1.5 whitespace-nowrap bg-slate-100">User</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {resultatGrandLivreAffiches.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="p-3 text-center text-slate-500 font-bold text-[10px]">
                          Aucun mouvement trouvé dans le grand livre.
                        </td>
                      </tr>
                    ) : (
                      resultatGrandLivreAffiches.map((m, indexGl) => {
                        const estEntree = m.type_mouvement === 'ENTREE';
                        const compteAssocie = comptes.find(c => String(c.id) === String(m.id_compte));
                        return (
                          <tr
                            key={m.id}
                            onClick={() => {
                              if (m.sourceType === 'mvt') preparerModificationOperation(m, indexGl);
                              else afficherNotification('Information', "Origine externe : modification impossible ici.", 'info');
                            }}
                            className="transition cursor-pointer hover:bg-orange-50"
                          >
                            <td className="p-1.5 text-slate-800 font-bold whitespace-nowrap">{new Date(m.created_at).toLocaleDateString('fr-FR')}</td>
                            <td className="p-1.5 font-mono font-black text-orange-600 whitespace-nowrap">{m.piece_physique}</td>
                            <td className="p-1.5 font-bold text-slate-900 uppercase whitespace-nowrap">{compteAssocie ? compteAssocie.intitule_compte : estReglementClient(m) ? 'CLIENT (411)' : 'NON LIÉ'}</td>
                            <td className="p-1.5 font-black text-slate-900 uppercase whitespace-nowrap">{m.libelleAffichage}</td>
                            <td className={`p-1.5 font-black text-right whitespace-nowrap ${estEntree ? 'text-emerald-700' : 'text-red-600'}`}>
                              {estEntree ? `+ ${Number(m.montant).toLocaleString('fr-FR')}` : `- ${Number(m.montant).toLocaleString('fr-FR')}`}
                            </td>
                            <td className="p-1.5 font-bold text-slate-600 uppercase whitespace-nowrap">{m.auteur}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-2xs border-t border-slate-100 rounded-b-xl">
                <BarrePagination
                  pageActuelle={pageGrandLivreSure}
                  totalElements={resultatGrandLivreTries.length}
                  taillePage={TAILLE_PAGE}
                  onChangerPage={setPageGrandLivre}
                  libelleElement="écriture(s)"
                />
              </div>
            </div>
          )}

          {modeSaisie === 'journal_caisse' && (
            <div className="bg-white p-2.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-2.5">
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
                  <span className="text-[9px] font-bold text-slate-600 uppercase">Du :</span>
                  <input
                    type="date"
                    value={dateDebutJournal}
                    onChange={(e) => setDateDebutJournal(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 font-bold text-slate-900 text-[10px]"
                  />
                </div>
                <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
                  <span className="text-[9px] font-bold text-slate-600 uppercase">Au :</span>
                  <input
                    type="date"
                    value={dateFinJournal}
                    onChange={(e) => setDateFinJournal(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 font-bold text-slate-900 text-[10px]"
                  />
                </div>
                <div className="flex-1 min-w-[150px]">
                  <button
                    type="button"
                    onClick={() => ouvrirModaleSelection('caisse_journal')}
                    className="w-full bg-white hover:bg-orange-50/40 border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-[10px] shadow-2xs flex items-center justify-between gap-1 text-left cursor-pointer truncate"
                  >
                    <span className="truncate uppercase">
                      {caisseSelectionneeJournal
                        ? `💵 ${caissesAfficheesListe.find(c => String(c.id) === resoudreIdCaisseCanonique(caisseSelectionneeJournal))?.nom_caisse || 'CAISSE'}`
                        : '💵 TOUTES LES CAISSES'}
                    </span>
                    <span className="text-slate-400 text-[8px] shrink-0">▼</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[42vh] sm:max-h-[50vh] overflow-y-auto border border-slate-200 rounded-xl bg-white shadow-2xs relative">
                <table className="w-full text-left text-[10px]">
                  <thead className="bg-slate-100 text-slate-900 border-b border-slate-200 font-black text-[9px] uppercase sticky top-0 z-10">
                    <tr>
                      <th className="p-1.5 whitespace-nowrap bg-slate-100">Date</th>
                      <th className="p-1.5 font-mono whitespace-nowrap bg-slate-100">N° Pièce</th>
                      <th className="p-1.5 whitespace-nowrap bg-slate-100">Compte</th>
                      <th className="p-1.5 whitespace-nowrap bg-slate-100">Motif</th>
                      <th className="p-1.5 text-right whitespace-nowrap bg-slate-100">Entrée</th>
                      <th className="p-1.5 text-right whitespace-nowrap bg-slate-100">Sortie</th>
                      <th className="p-1.5 whitespace-nowrap bg-slate-100">User</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-900">
                    {reportAntérieur !== 0 && (
                      <tr className="bg-slate-50 italic text-[10px]">
                        <td className="p-1.5 font-bold text-slate-600">-</td>
                        <td className="p-1.5 font-mono font-bold text-slate-600">REPORT</td>
                        <td className="p-1.5 font-bold text-slate-600">Report Antérieur</td>
                        <td className="p-1.5 font-bold text-slate-600">Solde avant {dateDebutJournal}</td>
                        <td className="p-1.5 font-black text-right text-emerald-700">
                          {reportAntérieur >= 0 ? reportAntérieur.toLocaleString('fr-FR') : '-'}
                        </td>
                        <td className="p-1.5 font-black text-right text-red-600">
                          {reportAntérieur < 0 ? Math.abs(reportAntérieur).toLocaleString('fr-FR') : '-'}
                        </td>
                        <td className="p-1.5 font-bold text-slate-600">-</td>
                      </tr>
                    )}
                    {mouvementsJournalAffiches.map((m, idx) => {
                      const compteObj = comptes.find(c => String(c.id) === String(m.id_compte));
                      const estEntree = m.type_mouvement === 'ENTREE';
                      const montantNum = Number(m.montant) || 0;
                      const pieceAffichee = m.piece_physique || genererPieceMouvementManuelle(mouvements, idx);

                      return (
                        <tr
                          key={m.id}
                          onClick={() => {
                            if (m.sourceType === 'mvt') preparerModificationOperation(m, idx);
                            else if (m.sourceType === 'cloture') supprimerOperation(m.originalId || m.id, m.sourceType, m.piece_physique);
                          }}
                          className="transition cursor-pointer hover:bg-orange-50"
                        >
                          <td className="p-1.5 font-bold text-slate-800 whitespace-nowrap">{new Date(m.created_at).toLocaleDateString('fr-FR')}</td>
                          <td className="p-1.5 font-mono font-black text-orange-600 whitespace-nowrap">{pieceAffichee}</td>
                          <td className="p-1.5 font-bold text-slate-900 uppercase whitespace-nowrap">{compteObj ? compteObj.intitule_compte : 'NON LIÉ'}</td>
                          <td className="p-1.5 font-black text-slate-900 uppercase whitespace-nowrap">{m.libelleAffichage}</td>
                          <td className="p-1.5 font-black text-emerald-700 text-right whitespace-nowrap">{estEntree ? montantNum.toLocaleString('fr-FR') : '-'}</td>
                          <td className="p-1.5 font-black text-red-600 text-right whitespace-nowrap">{!estEntree ? montantNum.toLocaleString('fr-FR') : '-'}</td>
                          <td className="p-1.5 font-bold text-slate-600 uppercase whitespace-nowrap">{m.auteur}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-black text-[10px] text-slate-900">
                    <tr>
                      <td colSpan="4" className="p-2 text-right uppercase">TOTAUX PÉRIODE :</td>
                      <td className="p-2 text-right text-emerald-700">{totalEntreesJournal.toLocaleString('fr-FR')}</td>
                      <td className="p-2 text-right text-red-600">{totalSortiesJournal.toLocaleString('fr-FR')}</td>
                      <td className="p-2 text-center">--</td>
                    </tr>
                    <tr className="bg-slate-200 border-t border-slate-300">
                      <td colSpan="4" className="p-2 text-right uppercase">SOLDE FIN :</td>
                      <td colSpan="2" className={`p-2 text-right text-[11px] ${soldeJournal >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                        {soldeJournal.toLocaleString('fr-FR')} CFA
                      </td>
                      <td className="p-2 text-center">{soldeJournal >= 0 ? 'CRÉDITEUR' : 'DÉBITEUR'}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-2xs border-t border-slate-100 rounded-b-xl">
                <BarrePagination
                  pageActuelle={pageJournalSure}
                  totalElements={mouvementsJournalTries.length}
                  taillePage={TAILLE_PAGE}
                  onChangerPage={setPageJournal}
                  libelleElement="ligne(s)"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {vueInitiale === 'controle_cloture' && (
        <div className="bg-white p-2.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-2.5">
          <div className="flex gap-1.5 border-b border-slate-200 pb-1.5">
            <button
              onClick={() => setSousOngletControle('nouveau_controle')}
              className={`px-2.5 py-1 rounded-xl font-black text-[10px] transition cursor-pointer ${
                sousOngletControle === 'nouveau_controle' ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              🛡️ Contrôle & Clôture
            </button>
            <button
              onClick={() => setSousOngletControle('etats_caisse')}
              className={`px-2.5 py-1 rounded-xl font-black text-[10px] transition cursor-pointer ${
                sousOngletControle === 'etats_caisse' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              📋 États ({tousLesEtatsCaisse.length})
            </button>
          </div>

          {sousOngletControle === 'nouveau_controle' ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-1.5 border-b border-slate-100 pb-1.5">
                <div className="flex items-center gap-1">
                  <h4 className="font-extrabold text-slate-900 text-[11px] uppercase">CLÔTURE</h4>
                  <span className="bg-orange-100 text-orange-800 font-mono font-black text-[9px] px-1.5 py-0.5 rounded-md border border-orange-200">
                    {numeroPieceCloture}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={estLectureSeule}
                    onClick={preparerNouvelleCloture}
                    className="bg-orange-600 hover:bg-orange-500 text-white font-black px-2 py-1 rounded-xl text-[9px] uppercase cursor-pointer disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    ＋ Nouvelle
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="bg-slate-800 hover:bg-slate-700 text-white font-bold px-2 py-1 rounded-xl text-[9px] cursor-pointer"
                  >
                    🖨️ Imprimer
                  </button>
                </div>
              </div>

              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-2">
                <div>
                  <label className="block font-black text-slate-800 mb-0.5 text-[9px]">Date de clôture * :</label>
                  <input
                    type="date"
                    required
                    disabled={Boolean(dernierEtatIdValidé) || estLectureSeule}
                    value={dateControle}
                    onChange={(e) => setDateControle(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 font-bold text-slate-900 text-[10px]"
                  />
                </div>

                {moduleActuel === 'LIVRAISON' ? (
                  <div>
                    <label className="block font-black text-slate-800 mb-0.5 text-[9px]">Livreur * :</label>
                    <select
                      required
                      disabled={Boolean(dernierEtatIdValidé) || estLectureSeule}
                      value={livreurControle}
                      onChange={(e) => setLivreurControle(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg p-1.5 font-black text-slate-900 text-[10px] uppercase"
                    >
                      <option value="">-- Sélectionnez --</option>
                      {listeLivreurs.map((l, idx) => (
                        <option key={idx} value={l}>{l}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="block font-black text-slate-800 mb-0.5 text-[9px]">Caisse * :</label>
                      <select
                        required
                        disabled={Boolean(dernierEtatIdValidé) || estLectureSeule}
                        value={caisseControleId}
                        onChange={(e) => setCaisseControleId(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-1.5 font-black text-slate-900 text-[10px]"
                      >
                        <option value="">-- Sélectionnez --</option>
                        {caissesFacturationPourControle.map(c => (
                          <option key={c.id} value={c.id}>💵 {c.nom_caisse}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-black text-slate-800 mb-0.5 text-[9px]">Caissier * :</label>
                      <select
                        required
                        disabled={Boolean(dernierEtatIdValidé) || estLectureSeule}
                        value={caissierFiltre}
                        onChange={(e) => setCaissierFiltre(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-1.5 font-black text-slate-900 text-[10px]"
                      >
                        <option value="">-- Sélectionnez --</option>
                        {caissiersFiltresControle.map(u => (
                          <option key={u.id} value={u.id}>{u.nom_complet || u.email}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  <div className="bg-white p-2 rounded-lg border border-slate-200">
                    <span className="block text-[8px] font-black text-slate-500 uppercase">Attendu</span>
                    <span className="text-xs font-black text-slate-900">{montantAttenduCaisse.toLocaleString('fr-FR')} CFA</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-slate-200">
                    <label className="block text-[8px] font-black text-slate-700 uppercase mb-0.5">Versé *</label>
                    <input
                      type="number"
                      min="0"
                      disabled={Boolean(dernierEtatIdValidé) || estLectureSeule}
                      value={montantVerse}
                      onChange={(e) => setMontantVerse(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      className="w-full bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-[11px] font-black text-emerald-700"
                    />
                  </div>
                  <div className="bg-slate-100 p-2 rounded-lg border border-slate-200">
                    <span className="block text-[8px] font-black uppercase">Écart</span>
                    <span className="text-xs font-black">{ecartCaisse.toLocaleString('fr-FR')} CFA</span>
                  </div>
                </div>

                {!dernierEtatIdValidé ? (
                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      disabled={enTrainDeSauvegarder || estLectureSeule}
                      onClick={validerClotureCaisse}
                      className={`font-black px-4 py-2 rounded-xl text-[11px] uppercase ${
                        estLectureSeule
                          ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                      }`}
                    >
                      {enTrainDeSauvegarder ? 'Validation...' : '✅ Valider la Clôture'}
                    </button>
                  </div>
                ) : (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-2 text-center font-black text-[10px] uppercase">
                    ✅ Clôture validée et enregistrée en caisse principale
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white max-h-[340px]">
                <table className="w-full text-left text-[10px] border-collapse">
                  <thead className="bg-slate-100 text-slate-900 border-b border-slate-200 font-black text-[9px] uppercase sticky top-0 z-10">
                    <tr>
                      <th onClick={() => gererTri('date_debut')} className="p-1.5 cursor-pointer">Date ↕</th>
                      <th onClick={() => gererTri('code_piece')} className="p-1.5 cursor-pointer font-mono">N° ↕</th>
                      <th onClick={() => gererTri('caissier')} className="p-1.5 cursor-pointer">Tiers / Caissier ↕</th>
                      <th onClick={() => gererTri('montant_attendu')} className="p-1.5 text-right cursor-pointer">Attendu ↕</th>
                      <th onClick={() => gererTri('montant_verse')} className="p-1.5 text-right cursor-pointer">Versé ↕</th>
                      <th onClick={() => gererTri('ecart')} className="p-1.5 text-right cursor-pointer">Écart ↕</th>
                      <th onClick={() => gererTri('statut_versement')} className="p-1.5 text-center cursor-pointer">Statut ↕</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {etatsCaisseAffiches.map(etat => (
                      <tr key={etat.id} className="hover:bg-slate-50">
                        <td className="p-1.5 font-bold">{etat.date_debut}</td>
                        <td className="p-1.5 font-mono font-black text-orange-600">{etat.code_piece}</td>
                        <td className="p-1.5 uppercase font-bold">{obtenirNomCaissier(etat.caissier)}</td>
                        <td className="p-1.5 text-right">{Number(etat.montant_attendu || 0).toLocaleString('fr-FR')}</td>
                        <td className="p-1.5 text-right font-black text-emerald-700">{Number(etat.montant_verse || 0).toLocaleString('fr-FR')}</td>
                        <td className="p-1.5 text-right font-black">{Number(etat.ecart || 0).toLocaleString('fr-FR')}</td>
                        <td className="p-1.5 text-center">{etat.statut_versement}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-2xs border-t border-slate-100 rounded-b-xl">
                <BarrePagination
                  pageActuelle={pageEtatsCaisseSure}
                  totalElements={etatsCaisseTries.length}
                  taillePage={TAILLE_PAGE}
                  onChangerPage={setPageEtatsCaisse}
                  libelleElement="état(s)"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {modaleSelection && (
        <div
          onClick={fermerModaleSelection}
          className="fixed inset-0 z-50 flex items-start justify-center pt-8 sm:pt-12 bg-slate-950/70 backdrop-blur-2xs p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white text-slate-900 w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between p-3.5 border-b border-slate-200 bg-slate-900 text-white">
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-orange-400">
                {(modaleSelection === 'caisse_saisie' || modaleSelection === 'caisse_journal' || modaleSelection === 'caisse_historique') && '💵 SÉLECTIONNER UNE CAISSE'}
                {(modaleSelection === 'compte_saisie' || modaleSelection === 'compte_gl') && '📒 SÉLECTIONNER UN COMPTE'}
                {(modaleSelection === 'tiers_saisie' || modaleSelection === 'tiers_gl') && `👤 SÉLECTIONNER UN TIERS (${moduleActuel})`}
                {modaleSelection === 'motif_saisie' && '📝 SÉLECTIONNER UN MOTIF'}
              </h3>
              <button
                type="button"
                onClick={fermerModaleSelection}
                className="text-slate-400 hover:text-white font-bold p-1 rounded-lg transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3.5 space-y-2.5 max-h-[75vh] overflow-y-auto">
              {modaleSelection === 'compte_saisie' && afficherFormulaireNouveauCompte ? (
                <form
                  onSubmit={enregistrerNouveauCompteComptable}
                  className="bg-orange-50/70 p-3.5 rounded-xl border border-orange-200 space-y-3"
                >
                  <div className="space-y-1">
                    <span className="block text-[9px] font-black uppercase text-orange-900">
                      Type de compte *
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setFormNouveauCompte((prev) => ({
                            ...prev,
                            type_compte: 'CHARGE',
                            code_compte: String(prev.code_compte || '').startsWith('7')
                              ? `605${Math.floor(100 + Math.random() * 900)}`
                              : prev.code_compte,
                          }))
                        }
                        className={`py-1.5 px-2.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition ${
                          formNouveauCompte.type_compte === 'CHARGE'
                            ? 'bg-red-600 text-white border-red-700'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        📉 Charge (Classe 6)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormNouveauCompte((prev) => ({
                            ...prev,
                            type_compte: 'PRODUIT',
                            code_compte: String(prev.code_compte || '').startsWith('6')
                              ? `707${Math.floor(100 + Math.random() * 900)}`
                              : prev.code_compte,
                          }))
                        }
                        className={`py-1.5 px-2.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition ${
                          formNouveauCompte.type_compte === 'PRODUIT'
                            ? 'bg-emerald-600 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        📈 Produit (Classe 7)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={formNouveauCompte.code_compte}
                      onChange={(e) =>
                        setFormNouveauCompte({
                          ...formNouveauCompte,
                          code_compte: e.target.value.toUpperCase(),
                        })
                      }
                      className="bg-white border border-orange-300 rounded-lg p-2 font-mono font-black text-orange-600 text-[10px]"
                    />
                    <input
                      type="text"
                      required
                      placeholder="INTITULÉ *"
                      value={formNouveauCompte.intitule}
                      onChange={(e) =>
                        setFormNouveauCompte({
                          ...formNouveauCompte,
                          intitule: e.target.value.toUpperCase(),
                        })
                      }
                      className="bg-white border border-orange-300 rounded-lg p-2 font-black text-slate-900 text-[10px]"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAfficherFormulaireNouveauCompte(false)}
                      className="bg-slate-200 px-3 py-1.5 rounded-lg text-[10px] font-black cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={estLectureSeule}
                      className="bg-emerald-600 text-white px-4 py-1.5 rounded-lg text-[10px] font-black cursor-pointer"
                    >
                      Enregistrer
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <input
                    type="text"
                    autoFocus
                    placeholder="RECHERCHER..."
                    value={rechercheModale}
                    onChange={(e) => setRechercheModale(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 font-bold text-slate-900 text-[11px] uppercase placeholder-slate-400 focus:outline-none focus:border-orange-500"
                  />

                  {modaleSelection === 'compte_saisie' && !estLectureSeule && (
                    <div className="bg-orange-50/70 p-2.5 rounded-xl border border-orange-200 flex items-center justify-between gap-2">
                      <span className="font-black text-orange-900 text-[9px] uppercase">+ CRÉER UN COMPTE :</span>
                      <button
                        type="button"
                        onClick={() => {
                          setFormNouveauCompte({
                            type_compte: 'CHARGE',
                            code_compte: `605${Math.floor(100 + Math.random() * 900)}`,
                            intitule: rechercheModale.trim().toUpperCase()
                          });
                          setAfficherFormulaireNouveauCompte(true);
                        }}
                        className="bg-orange-600 hover:bg-orange-500 text-white font-black px-3 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer"
                      >
                        CRÉER
                      </button>
                    </div>
                  )}
                </>
              )}

              {(modaleSelection === 'tiers_saisie' || modaleSelection === 'tiers_gl') && (() => {
                const qNorm = normaliserTexteRecherche(rechercheModale);
                const tiersFiltres = listeTiersDisponibles.filter(u => {
                  if (!qNorm) return true;
                  return (
                    normaliserTexteRecherche(u.nom_complet).includes(qNorm) ||
                    normaliserTexteRecherche(u.nom_role).includes(qNorm)
                  );
                });
                const tiersAffiches = tiersFiltres.slice(0, limiteModal);
                const valeurActive = modaleSelection === 'tiers_gl' ? tiersLivreFiltre : ligneUnique.id_utilisateur_tiers;

                return (
                  <div className="space-y-1.5 max-h-[60vh] overflow-y-auto">
                    <div
                      onClick={() => {
                        if (modaleSelection === 'tiers_gl') setTiersLivreFiltre('');
                        else selectionnerTiersSaisie('');
                        fermerModaleSelection();
                      }}
                      className="p-3 rounded-xl border cursor-pointer transition flex justify-between items-center bg-slate-50 hover:bg-slate-100 border-slate-200"
                    >
                      <span className="font-black text-slate-700 text-[11px] uppercase">-- TOUS / AUCUN TIERS --</span>
                      <span className="text-[9px] text-slate-500 font-bold border border-slate-200 px-2 py-0.5 rounded-lg">
                        RÉINITIALISER
                      </span>
                    </div>

                    {tiersAffiches.length === 0 ? (
                      <div className="p-3 text-center text-slate-500 font-bold text-[10px] bg-slate-50 rounded-xl border border-slate-200">
                        Aucun tiers trouvé pour &quot;{rechercheModale}&quot;.
                      </div>
                    ) : (
                      tiersAffiches.map(u => {
                        const estSelectionne = String(valeurActive) === String(u.id);
                        return (
                          <div
                            key={`${u.source}_${u.id}`}
                            onClick={() => {
                              if (modaleSelection === 'tiers_gl') setTiersLivreFiltre(u.id);
                              else selectionnerTiersSaisie(u.id);
                              fermerModaleSelection();
                            }}
                            className={`p-3 rounded-xl border cursor-pointer transition flex justify-between items-center ${
                              estSelectionne
                                ? 'bg-orange-50 border-orange-400'
                                : 'bg-white hover:bg-orange-50/60 border-slate-200'
                            }`}
                          >
                            <div className="truncate pr-2">
                              <span className="font-black text-slate-900 text-[11px] uppercase">{u.nom_complet}</span>
                              {u.nom_role && <span className="ml-2 text-[9px] text-orange-600 font-bold">({u.nom_role})</span>}
                            </div>
                            <span className="text-[9px] text-slate-600 font-bold border border-slate-200 px-2 py-0.5 rounded-lg shrink-0">
                              {estSelectionne ? '✓ ACTIF' : 'CHOISIR'}
                            </span>
                          </div>
                        );
                      })
                    )}

                    {limiteModal < tiersFiltres.length && (
                      <div className="pt-2 text-center">
                        <button
                          type="button"
                          onClick={() => setLimiteModal(prev => prev + 50)}
                          className="py-1.5 px-3 bg-slate-900 text-white font-black text-[9px] rounded-xl uppercase cursor-pointer"
                        >
                          📥 Charger 50 de plus ({limiteModal} / {tiersFiltres.length})
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {(!afficherFormulaireNouveauCompte && (modaleSelection === 'compte_saisie' || modaleSelection === 'compte_gl')) && (() => {
                const qNorm = normaliserTexteRecherche(rechercheModale);
                const comptesFiltres = comptes.filter(
                  c =>
                    normaliserTexteRecherche(c.intitule_compte).includes(qNorm) ||
                    normaliserTexteRecherche(c.code_compte).includes(qNorm)
                );
                return (
                  <div className="space-y-1.5">
                    {modaleSelection === 'compte_gl' && (
                      <div
                        onClick={() => {
                          setCompteLivreId('');
                          fermerModaleSelection();
                        }}
                        className="p-3 rounded-xl border cursor-pointer bg-slate-50 hover:bg-slate-100 border-slate-200 flex justify-between items-center"
                      >
                        <span className="font-black text-slate-600 text-[11px] uppercase">-- TOUS LES COMPTES --</span>
                        <span className="text-[9px] text-slate-500 font-bold">TOUS</span>
                      </div>
                    )}
                    {comptesFiltres.slice(0, limiteModal).map(c => (
                      <div
                        key={c.id}
                        onClick={() => {
                          if (modaleSelection === 'compte_gl') {
                            setCompteLivreId(c.id);
                            fermerModaleSelection();
                          } else {
                            selectionnerCompteSaisie(c.id);
                          }
                        }}
                        className="p-3 rounded-xl border cursor-pointer bg-white hover:bg-orange-50/60 border-slate-200 flex justify-between items-center"
                      >
                        <span className="font-black text-slate-900 text-[11px] uppercase">
                          <span className="font-mono text-orange-600 mr-1.5">{c.code_compte}</span>
                          {c.intitule_compte}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {modaleSelection === 'motif_saisie' && (() => {
                const qNorm = normaliserTexteRecherche(rechercheModale);
                const motifsFiltres = listeMotifsUniques.filter((m) =>
                  normaliserTexteRecherche(m).includes(qNorm)
                );
                const motifCandidat = rechercheModale.trim().toUpperCase();
                const existeDeja = listeMotifsUniques.some(
                  (m) => normaliserTexteRecherche(m) === qNorm
                );

                const validerNouveauMotif = () => {
                  if (!motifCandidat || estLectureSeule) return;
                  ajouterMotifPersonnalise(motifCandidat);
                  setUtilisateurMotif(motifCandidat);
                  fermerModaleSelection();
                };

                return (
                  <div className="space-y-2">
                    {!estLectureSeule && (
                      <div className="bg-orange-50/70 p-2.5 rounded-xl border border-orange-200 flex items-center justify-between gap-2">
                        <span className="font-black text-orange-900 text-[9px] uppercase truncate">
                          + CRÉER UN MOTIF {motifCandidat ? `: ${motifCandidat}` : ''}
                        </span>
                        <button
                          type="button"
                          disabled={!motifCandidat}
                          onClick={validerNouveauMotif}
                          className="bg-orange-600 hover:bg-orange-500 disabled:bg-slate-300 text-white font-black px-3 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer shrink-0"
                        >
                          {existeDeja ? 'UTILISER' : 'AJOUTER'}
                        </button>
                      </div>
                    )}

                    <div className="space-y-1.5 max-h-[50vh] overflow-y-auto">
                      {motifsFiltres.length === 0 ? (
                        <div className="p-3 text-center text-slate-500 font-bold text-[10px] bg-slate-50 rounded-xl border border-slate-200">
                          Aucun motif trouvé. Tape un nom dans la recherche puis clique sur AJOUTER.
                        </div>
                      ) : (
                        motifsFiltres.slice(0, limiteModal).map((motif, idx) => (
                          <div
                            key={idx}
                            onClick={() => {
                              setUtilisateurMotif(motif);
                              fermerModaleSelection();
                            }}
                            className="p-3 rounded-xl border cursor-pointer bg-white hover:bg-orange-50/60 border-slate-200 flex justify-between items-center"
                          >
                            <span className="font-black text-slate-900 text-[11px] uppercase">
                              📝 {motif}
                            </span>
                            <span className="text-[9px] text-slate-500 font-bold">CHOISIR</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })()}

              {(modaleSelection === 'caisse_saisie' || modaleSelection === 'caisse_journal' || modaleSelection === 'caisse_historique') && (() => {
                const qNorm = normaliserTexteRecherche(rechercheModale);
                const caissesFiltrees = caissesAfficheesListe.filter(c =>
                  normaliserTexteRecherche(c.nom_caisse || c.code_caisse).includes(qNorm)
                );
                return (
                  <div className="space-y-1.5">
                    {(modaleSelection === 'caisse_journal' || modaleSelection === 'caisse_historique') && (
                      <div
                        onClick={() => {
                          if (modaleSelection === 'caisse_journal') setCaisseSelectionneeJournal('');
                          else setCaisseHistoriqueId('');
                          fermerModaleSelection();
                        }}
                        className="p-3 rounded-xl border cursor-pointer bg-slate-50 hover:bg-slate-100 border-slate-200 flex justify-between items-center"
                      >
                        <span className="font-black text-slate-600 text-[11px] uppercase">-- TOUTES LES CAISSES --</span>
                        <span className="text-[9px] text-slate-500 font-bold">TOUTES</span>
                      </div>
                    )}
                    {caissesFiltrees.slice(0, limiteModal).map(c => (
                      <div
                        key={c.id}
                        onClick={() => {
                          if (modaleSelection === 'caisse_journal') setCaisseSelectionneeJournal(c.id);
                          else if (modaleSelection === 'caisse_historique') setCaisseHistoriqueId(c.id);
                          else setEnteteSaisie(prev => ({ ...prev, id_caisse: c.id }));
                          fermerModaleSelection();
                        }}
                        className="p-3 rounded-xl border cursor-pointer bg-white hover:bg-orange-50/60 border-slate-200 flex justify-between items-center"
                      >
                        <span className="font-black text-slate-900 text-[11px] uppercase">💵 {c.nom_caisse || c.code_caisse}</span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {modalNotification && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-2xs p-4">
          <div className="bg-white text-slate-900 w-full max-w-sm rounded-2xl border border-slate-200 shadow-2xl overflow-hidden p-5 space-y-4 text-center">
            <h3 className="font-black text-slate-900 text-sm uppercase">{modalNotification.titre}</h3>
            <p className="text-slate-600 font-medium text-xs leading-relaxed">{modalNotification.texte}</p>
            <div className="flex gap-2">
              {modalNotification.avecAnnulation && (
                <button
                  type="button"
                  onClick={() => setModalNotification(null)}
                  className="flex-1 py-2.5 px-4 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black text-xs uppercase rounded-xl transition cursor-pointer"
                >
                  Annuler
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const callback = modalNotification.onConfirm;
                  setModalNotification(null);
                  if (typeof callback === 'function') callback();
                }}
                className="flex-1 py-2.5 px-4 bg-orange-600 hover:bg-orange-700 text-white font-black text-xs uppercase rounded-xl transition shadow-md cursor-pointer"
              >
                {modalNotification.avecAnnulation ? 'Confirmer' : 'OK'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}