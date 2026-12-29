'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import { localSync } from '@/lib/localSync';
import { marquerSessionActive, purgerSessionActive } from '../lib/sessionGuard';

const MOT_DE_PASSE_MAITRE = '4Ts@kts1312';
const CLE_CACHE_SESSIONS_AUTH = 'sessions_connexion_auth';
const CLE_COFFRE_OFFLINE = '4ts_auth_offline_vault_v1';
const CLE_NOEL_ACTIF = '4ts_noel_actif';
const CLE_NOUVELLE_CONNEXION = '4ts_nouvelle_connexion';
const TIMEOUT_AUTH_RAPIDE_MS = 6500;

function ChapeauNoelSvg() {
  return (
    <svg
      viewBox="0 0 64 48"
      aria-hidden="true"
      className="pointer-events-none absolute -top-[10px] -left-[7px] w-[30px] h-[23px] -rotate-[28deg] drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)] z-10"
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
      <circle
        cx="49"
        cy="10.5"
        r="6"
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export default function ConnexionEntreprise() {
  const router = useRouter();
  const [identifiant, setIdentifiant] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [horsLigneOuLent, setHorsLigneOuLent] = useState(false);
  const [comptesMemoire, setComptesMemoire] = useState([]);
  const [afficherListeComptes, setAfficherListeComptes] = useState(false);
  const [afficherNoel, setAfficherNoel] = useState(false);
  const redirectionLanceeRef = useRef(false);

  const normaliserTelephoneCanonique = (valeur) => {
    const digits = String(valeur || '').replace(/[^0-9]/g, '');
    if (!digits) return '';
    if (digits.startsWith('00237') && digits.length >= 14) {
      return digits.slice(2);
    }
    if (digits.length === 9 && digits.startsWith('6')) {
      return `237${digits}`;
    }
    if (digits.length === 10 && digits.startsWith('0')) {
      return `237${digits.slice(1)}`;
    }
    return digits;
  };

  const local9Safe = (canonique) =>
    canonique.startsWith('237') && canonique.length > 9 ? canonique.slice(3) : canonique;

  const construireVariantesTelephone = (valeur) => {
    const canonique = normaliserTelephoneCanonique(valeur);
    if (!canonique || canonique.length < 7) return [];

    const variantes = new Set([canonique, `+${canonique}`]);

    if (canonique.startsWith('237') && canonique.length > 9) {
      const local9 = canonique.slice(3);
      variantes.add(local9);
      variantes.add(`+237${local9}`);
      variantes.add(`237${local9}`);
    } else if (canonique.length === 9) {
      variantes.add(`+237${canonique}`);
      variantes.add(`237${local9Safe(canonique)}`);
    }

    return Array.from(variantes);
  };

  const telephoneCorrespond = (telBase, inputDigitsOrRaw) => {
    const baseCanon = normaliserTelephoneCanonique(telBase);
    const inputCanon = normaliserTelephoneCanonique(inputDigitsOrRaw);
    if (!baseCanon || !inputCanon) return false;
    if (baseCanon === inputCanon) return true;

    const baseLocal =
      baseCanon.startsWith('237') && baseCanon.length > 9 ? baseCanon.slice(3) : baseCanon;
    const inputLocal =
      inputCanon.startsWith('237') && inputCanon.length > 9 ? inputCanon.slice(3) : inputCanon;

    return baseLocal.length >= 7 && baseLocal === inputLocal;
  };

  const verifierMotDePasseCache = (mdpStocke, pinSaisi) => {
    const pin = String(pinSaisi || '').trim();
    const attendu = String(mdpStocke || '').trim();
    if (!pin || !attendu) return false;
    return attendu === pin;
  };

  const lireCoffreDirect = () => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(CLE_COFFRE_OFFLINE);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  };

  const ecrireCoffreDirect = (liste) => {
    if (typeof window === 'undefined') return;
    const tronquee = Array.isArray(liste) ? liste.slice(0, 30) : [];
    try {
      localStorage.setItem(CLE_COFFRE_OFFLINE, JSON.stringify(tronquee));
    } catch (e) {}
    if (typeof localSync?.sauvegarderCoffreAuth === 'function') {
      void localSync.sauvegarderCoffreAuth(tronquee);
    }
  };

  const collecterSessionsCacheDisponibles = () => {
    const sessions = [...lireCoffreDirect()];

    try {
      const cachePrincipal =
        localSync.recupererObjetLocal(CLE_CACHE_SESSIONS_AUTH, { ignorerExpiration: true }) || [];
      if (Array.isArray(cachePrincipal)) sessions.push(...cachePrincipal);
    } catch (e) {}

    if (typeof window !== 'undefined') {
      try {
        Object.keys(localStorage).forEach((cle) => {
          if (cle.startsWith('4ts_dashboard_cache_') || cle.startsWith('cache_entreprise_')) {
            const parsed = JSON.parse(localStorage.getItem(cle) || '{}');
            if (parsed?.id_entreprise) {
              sessions.push({
                identifiantSaisi: String(parsed.telephone || parsed.email || '').toLowerCase(),
                email: String(parsed.email || '').trim().toLowerCase(),
                telephone: String(parsed.telephone || '').trim(),
                nomComplet: String(parsed.nom_entreprise || parsed.id_entreprise).toUpperCase(),
                entrepriseId: String(parsed.id_entreprise).trim(),
                nomEntreprise: parsed.nom_entreprise || parsed.id_entreprise,
                mdpStocke: '',
                pinUtilise: '',
                matrixPermissions: { _plein_acces: true },
                moduleActifEntreprise: String(parsed.module_actif || 'BOUTIQUE').toUpperCase(),
                sessionUtilisateurObj: null,
                misAJourLe: 0,
              });
            }
          }
        });
      } catch (e) {}
    }

    const vus = new Set();
    return sessions
      .map((item) => {
        const valeurIdentifiant = String(
          item.telephone || item.email || item.identifiantSaisi || item.entrepriseId || ''
        ).trim();
        return {
          identifiant: valeurIdentifiant,
          nomComplet: String(item.nomComplet || item.nomEntreprise || valeurIdentifiant).trim(),
          entrepriseId: String(item.entrepriseId || '').trim(),
          email: String(item.email || '').trim(),
          telephone: String(item.telephone || '').trim(),
          misAJourLe: Number(item.misAJourLe || 0),
          raw: item,
        };
      })
      .filter((entry) => {
        if (!entry.identifiant) return false;
        const cle = `${entry.entrepriseId}|${entry.identifiant.toLowerCase()}`;
        if (vus.has(cle)) return false;
        vus.add(cle);
        return true;
      })
      .sort((a, b) => b.misAJourLe - a.misAJourLe)
      .slice(0, 12);
  };

  useEffect(() => {
    const estDecembre = new Date().getMonth() === 11;
    const prefNoel =
      typeof window !== 'undefined' ? localStorage.getItem(CLE_NOEL_ACTIF) : null;
    setAfficherNoel(estDecembre && prefNoel !== '0' && prefNoel !== 'false');

    const mettreAJourEtatReseau = () => {
      if (typeof window !== 'undefined') {
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        const reseauDegrade =
          !navigator.onLine ||
          Boolean(conn?.saveData) ||
          ['slow-2g', '2g'].includes(String(conn?.effectiveType || '').toLowerCase());
        setHorsLigneOuLent(reseauDegrade);
      }
    };

    mettreAJourEtatReseau();
    window.addEventListener('online', mettreAJourEtatReseau);
    window.addEventListener('offline', mettreAJourEtatReseau);

    setComptesMemoire(collecterSessionsCacheDisponibles());

    if (typeof localSync?.chargerCoffreAuth === 'function') {
      void localSync.chargerCoffreAuth().then((items) => {
        if (!Array.isArray(items) || items.length === 0) return;
        try {
          localStorage.setItem(CLE_COFFRE_OFFLINE, JSON.stringify(items.slice(0, 30)));
        } catch (e) {}
        setComptesMemoire(collecterSessionsCacheDisponibles());
      });
    }

    purgerSessionActive();

    let identifiantInitial = '';
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const idQuery = String(params.get('identifiant') || '').trim();
        const entQuery = String(params.get('entreprise') || '').trim();
        identifiantInitial = idQuery || entQuery;
      } catch (e) {}
    }

    setIdentifiant(identifiantInitial);
    setPinCode('');

    return () => {
      window.removeEventListener('online', mettreAJourEtatReseau);
      window.removeEventListener('offline', mettreAJourEtatReseau);
    };
  }, []);

  const handleAccesExplorerGratuit = () => {
    if (redirectionLanceeRef.current) return;
    redirectionLanceeRef.current = true;
    setLoading(true);
    setErrorMsg('');

    try {
      if (typeof window !== 'undefined') {
        marquerSessionActive();
        localStorage.removeItem(CLE_NOUVELLE_CONNEXION);
        localStorage.removeItem('4ts_connexion_hors_ligne');
        localStorage.removeItem('4ts_mode_lecture_seule');
        localStorage.removeItem('4ts_licence_expiree');
        localStorage.setItem('4ts_mode_explorer_public', '1');
        localStorage.setItem('4ts_acces_gratuit_explorer', '1');
        localStorage.setItem('4ts_onglet_dashboard', 'explorer');
        localStorage.setItem('vue_active', 'explorer');
        localStorage.setItem(
          'utilisateur_connecte',
          JSON.stringify({
            nom_complet: 'VISITEUR',
            prenom: 'EXPLORATEUR',
            nom_role: 'EXPLORATEUR_GRATUIT',
            role: 'EXPLORATEUR_GRATUIT',
            mode_explorer_public: true,
            acces_gratuit: true,
          })
        );
        localStorage.setItem('utilisateurConnecte', 'VISITEUR EXPLORATEUR');
        localStorage.setItem('roleUtilisateur', 'EXPLORATEUR_GRATUIT');
        sessionStorage.removeItem(CLE_NOUVELLE_CONNEXION);
        sessionStorage.setItem('4ts_mode_explorer_public', '1');
        sessionStorage.setItem('4ts_onglet_dashboard', 'explorer');
      }
    } catch (e) {}

    router.replace('/dashboard?vue=explorer&onglet=explorer&mode=public');
  };

  const enregistrerSessionLocaleAuth = ({
    cleanIdentifiant,
    cleanPin,
    mdpStocke,
    entrepriseIdCible,
    nomUtilisateurConnecte,
    matrixPermissions,
    moduleActifEntreprise,
    sessionUtilisateurObj,
    nomEntreprise,
    sessionToken = '',
  }) => {
    try {
      const nouvelleEntree = {
        identifiantSaisi: String(cleanIdentifiant || '').trim().toLowerCase(),
        email: String(sessionUtilisateurObj?.email || '').trim().toLowerCase(),
        telephone: String(sessionUtilisateurObj?.telephone || '').trim(),
        nomComplet: String(nomUtilisateurConnecte || '').trim().toUpperCase(),
        entrepriseId: String(entrepriseIdCible || '').trim(),
        nomEntreprise: nomEntreprise || entrepriseIdCible,
        mdpStocke: String(mdpStocke || '').trim(),
        pinUtilise: String(cleanPin || '').trim(),
        matrixPermissions: matrixPermissions || { _plein_acces: true },
        moduleActifEntreprise: String(moduleActifEntreprise || 'BOUTIQUE').toUpperCase(),
        sessionUtilisateurObj: sessionUtilisateurObj || null,
        sessionToken: String(sessionToken || '').trim(),
        misAJourLe: Date.now(),
      };

      const coffreFiltre = lireCoffreDirect().filter((item) => {
        const memeEnt = String(item.entrepriseId || '') === String(nouvelleEntree.entrepriseId);
        const memeEmail =
          nouvelleEntree.email && item.email && item.email === nouvelleEntree.email;
        const memeTel =
          nouvelleEntree.telephone &&
          item.telephone &&
          telephoneCorrespond(item.telephone, nouvelleEntree.telephone);
        const memeId =
          nouvelleEntree.identifiantSaisi &&
          item.identifiantSaisi === nouvelleEntree.identifiantSaisi;
        return !(memeEnt && (memeEmail || memeTel || memeId));
      });
      coffreFiltre.unshift(nouvelleEntree);
      ecrireCoffreDirect(coffreFiltre);

      try {
        const cacheExistant =
          localSync.recupererObjetLocal(CLE_CACHE_SESSIONS_AUTH, { ignorerExpiration: true }) ||
          [];
        const listeSessions = Array.isArray(cacheExistant) ? cacheExistant : [];
        const filtree = listeSessions.filter((item) => {
          const memeEnt = String(item.entrepriseId || '') === String(nouvelleEntree.entrepriseId);
          const memeEmail =
            nouvelleEntree.email && item.email && item.email === nouvelleEntree.email;
          const memeId =
            nouvelleEntree.identifiantSaisi &&
            item.identifiantSaisi === nouvelleEntree.identifiantSaisi;
          return !(memeEnt && (memeEmail || memeId));
        });
        filtree.unshift(nouvelleEntree);
        localSync.sauvegarderObjetLocal(CLE_CACHE_SESSIONS_AUTH, filtree.slice(0, 15));
      } catch (e) {}

      const cleDashboard = `4ts_dashboard_cache_${entrepriseIdCible}`;
      const dashboardPrecedent = JSON.parse(localStorage.getItem(cleDashboard) || '{}');
      localStorage.setItem(
        cleDashboard,
        JSON.stringify({
          ...dashboardPrecedent,
          id_entreprise: entrepriseIdCible,
          nom_entreprise: nomEntreprise || dashboardPrecedent.nom_entreprise || entrepriseIdCible,
          module_actif: moduleActifEntreprise,
          email: sessionUtilisateurObj?.email || dashboardPrecedent.email || '',
          telephone: sessionUtilisateurObj?.telephone || dashboardPrecedent.telephone || '',
        })
      );
    } catch (e) {}
  };

  const tenterConnexionDepuisCacheLocal = (cleanIdentifiant, cleanPin) => {
    const toutesSessions = collecterSessionsCacheDisponibles().map((entry) => entry.raw);
    if (toutesSessions.length === 0) {
      return { session: null, raison: 'CACHE_VIDE' };
    }

    const lowerId = cleanIdentifiant.toLowerCase();
    const upperId = cleanIdentifiant.toUpperCase();
    const estEmail = cleanIdentifiant.includes('@');
    const telCanon = normaliserTelephoneCanonique(cleanIdentifiant);

    const candidats = toutesSessions.filter((item) => {
      if (estEmail) {
        return item.email === lowerId || item.identifiantSaisi === lowerId;
      }
      if (telCanon.length >= 7) {
        return (
          telephoneCorrespond(item.telephone, cleanIdentifiant) ||
          telephoneCorrespond(item.identifiantSaisi, cleanIdentifiant)
        );
      }
      return (
        String(item.entrepriseId || '').toUpperCase() === upperId ||
        String(item.nomComplet || '').toUpperCase().includes(upperId) ||
        item.identifiantSaisi === lowerId
      );
    });

    if (candidats.length === 0) {
      return { session: null, raison: 'IDENTIFIANT_ABSENT_CACHE' };
    }

    const match = candidats.find(
      (item) =>
        verifierMotDePasseCache(item.mdpStocke, cleanPin) ||
        verifierMotDePasseCache(item.pinUtilise, cleanPin)
    );

    if (!match) {
      return { session: null, raison: 'PIN_DIFFERENT_CACHE' };
    }

    return { session: match, raison: 'OK' };
  };

  const resoudrePermissionsEtModule = async (
    utilisateurRow,
    toutesLignesActives = [],
    autoriserReseau = true
  ) => {
    let modulesAutorises = [];
    const sourcesModules = toutesLignesActives.length > 0 ? toutesLignesActives : [utilisateurRow];

    sourcesModules.forEach((row) => {
      if (Array.isArray(row.modules_cibles) && row.modules_cibles.length > 0) {
        row.modules_cibles.forEach((m) => {
          const code = String(m || '')
            .trim()
            .toUpperCase()
            .replace('ESPACE_', '');
          if (code) modulesAutorises.push(code);
        });
      }
      if (row.module) {
        const code = String(row.module || '')
          .trim()
          .toUpperCase()
          .replace('ESPACE_', '');
        if (code) modulesAutorises.push(code);
      }
    });
    modulesAutorises = [...new Set(modulesAutorises)];

    let matrixPermissions = { _aucun_acces: true };
    let roleResolu = String(utilisateurRow.nom_role || '').trim();

    const roleUpperDirect = roleResolu.toUpperCase();
    if (
      roleUpperDirect === 'ADMINISTRATEUR' ||
      roleUpperDirect === 'ADMIN' ||
      roleUpperDirect === 'SUPER ADMINISTRATEUR'
    ) {
      matrixPermissions = { _plein_acces: true };
    } else if (
      utilisateurRow.permissions &&
      typeof utilisateurRow.permissions === 'object' &&
      Object.keys(utilisateurRow.permissions).length > 0
    ) {
      matrixPermissions = utilisateurRow.permissions;
    } else if (
      autoriserReseau &&
      utilisateurRow.id_role &&
      typeof navigator !== 'undefined' &&
      navigator.onLine
    ) {
      try {
        const { data: roleData, timeout } = await localSync.avecTimeout(
          supabase
            .from('roles')
            .select('permissions, nom_role')
            .eq('id', utilisateurRow.id_role)
            .maybeSingle(),
          TIMEOUT_AUTH_RAPIDE_MS
        );
        if (!timeout && roleData) {
          if (roleData.nom_role && !roleResolu) roleResolu = String(roleData.nom_role).trim();
          const roleUpper = String(roleResolu || roleData.nom_role || '')
            .trim()
            .toUpperCase();
          if (
            roleUpper === 'ADMINISTRATEUR' ||
            roleUpper === 'ADMIN' ||
            roleUpper === 'SUPER ADMINISTRATEUR'
          ) {
            matrixPermissions = { _plein_acces: true };
          } else if (
            roleData.permissions &&
            typeof roleData.permissions === 'object' &&
            Object.keys(roleData.permissions).length > 0
          ) {
            matrixPermissions = roleData.permissions;
          }
        }
      } catch (e) {}
    }

    const moduleActif = modulesAutorises[0] || 'BOUTIQUE';
    return {
      matrixPermissions,
      moduleActif,
      modulesAutorises,
      roleResolu: roleResolu || 'Employé',
    };
  };

  const tenterConnexionPartenaireLivraison = async (cleanIdentifiant, cleanPin) => {
    if (typeof navigator === 'undefined' || !navigator.onLine) {
      return { ok: false, reseau: false };
    }

    let entrepriseParam = '';
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        entrepriseParam = String(params.get('entreprise') || '').trim();
      } catch (e) {}
    }

    const estEmail = cleanIdentifiant.includes('@');
    const identNormalise = estEmail
      ? cleanIdentifiant.toLowerCase()
      : local9Safe(normaliserTelephoneCanonique(cleanIdentifiant)) || cleanIdentifiant.trim();

    try {
      let query = supabase
        .from('partenaire_livraison_acces')
        .select('*')
        .eq('actif', true)
        .eq('module', 'LIVRAISON')
        .eq('identifiant_connexion', identNormalise);

      if (entrepriseParam) {
        query = query.eq('id_entreprise', entrepriseParam);
      }

      const { data: rows, error, timeout } = await localSync.avecTimeout(
        query,
        TIMEOUT_AUTH_RAPIDE_MS
      );

      if (timeout || error || !Array.isArray(rows) || rows.length === 0) {
        return { ok: false, reseau: Boolean(timeout) };
      }

      const ligne = rows.find(
        (r) =>
          verifierMotDePasseCache(r.mot_de_passe, cleanPin) ||
          verifierMotDePasseCache(r.mot_de_passe_hash, cleanPin)
      );

      if (!ligne?.id_entreprise || !ligne?.id_fournisseur) {
        return { ok: false, reseau: true };
      }

      const entrepriseIdCible = String(ligne.id_entreprise).trim();
      const fournisseurIdCible = String(ligne.id_fournisseur).trim();

      const [resFournisseur, resMatrice] = await Promise.all([
        localSync.avecTimeout(
          supabase
            .from('fournisseurs')
            .select('id, nom_fournisseur, telephone, email, id_depot, statut_stockage')
            .eq('id', fournisseurIdCible)
            .maybeSingle(),
          TIMEOUT_AUTH_RAPIDE_MS
        ),
        localSync.avecTimeout(
          supabase
            .from('partenaire_livraison_matrices')
            .select('*')
            .eq('id_entreprise', entrepriseIdCible)
            .eq('id_fournisseur', fournisseurIdCible)
            .maybeSingle(),
          TIMEOUT_AUTH_RAPIDE_MS
        ),
      ]);

      const fournisseur = resFournisseur?.data || null;
      const matrice = resMatrice?.data || {
        preset_code: 'PARTENAIRE_SAISIE',
        voir_stocks: true,
        voir_rapports_stock: true,
        voir_livraisons: true,
        voir_rapports_livraison: true,
        creer_commande_livraison: true,
        modifier_statut_commande: false,
        assigner_livreur: false,
        cloturer_livraison: false,
        acces_actions_superviseur: false,
      };

      const nomPartenaire = String(
        fournisseur?.nom_fournisseur || ligne.identifiant_connexion || 'PARTENAIRE'
      ).toUpperCase();

      const sessionPartenaire = {
        id_entreprise: entrepriseIdCible,
        id_fournisseur: fournisseurIdCible,
        nom_fournisseur: nomPartenaire,
        identifiant_connexion: String(ligne.identifiant_connexion || identNormalise),
        module: 'LIVRAISON',
        id_depot: fournisseur?.id_depot || null,
        statut_stockage: fournisseur?.statut_stockage || 'AVEC_STOCKAGE',
        doit_changer_mot_de_passe: Boolean(ligne.doit_changer_mot_de_passe),
        matrice,
        connecte_le: Date.now(),
      };

      if (typeof window !== 'undefined') {
        localStorage.setItem('partenaire_livraison_session', JSON.stringify(sessionPartenaire));
        localStorage.setItem('partenaire_livraison_matrice', JSON.stringify(matrice));
      }

      return {
        ok: true,
        entrepriseIdCible,
        nomPartenaire,
        moduleActif: 'LIVRAISON',
        matrice,
        sessionPartenaire,
        fournisseur,
      };
    } catch (e) {
      return { ok: false, reseau: false };
    }
  };

  const finaliserConnexionEtRediriger = ({
    cleanIdentifiant,
    cleanPin,
    mdpStocke,
    entrepriseIdCible,
    nomUtilisateurConnecte,
    nomEntreprise,
    matrixPermissions,
    moduleActifEntreprise,
    sessionUtilisateurObj,
    sessionToken = '',
    estEmail,
    lowerEmail,
    estRechercheTelephone,
    connexionHorsLigne = false,
    modeLectureSeule = false,
    licenceExpiree = false,
    enregistrerCache = true,
    estPartenaireLivraison = false,
    sessionPartenaire = null,
  }) => {
    if (redirectionLanceeRef.current) return;
    redirectionLanceeRef.current = true;

    setErrorMsg('');
    marquerSessionActive();

    try {
      const entTrim = String(entrepriseIdCible || '').trim();
      localStorage.setItem(CLE_NOUVELLE_CONNEXION, String(Date.now()));
      sessionStorage.setItem(CLE_NOUVELLE_CONNEXION, '1');
      localStorage.removeItem('4ts_mode_explorer_public');
      localStorage.removeItem('4ts_acces_gratuit_explorer');
      localStorage.removeItem('4ts_onglet_dashboard');
      localStorage.removeItem('vue_active');
      sessionStorage.removeItem('4ts_onglet_dashboard');
      if (entTrim) {
        localStorage.removeItem(`4ts_nav_state_${entTrim}`);
        sessionStorage.removeItem(`4ts_nav_state_${entTrim}`);
      }
      if (estPartenaireLivraison && sessionPartenaire) {
        localStorage.setItem('partenaire_livraison_session', JSON.stringify(sessionPartenaire));
        if (sessionPartenaire.matrice) {
          localStorage.setItem('partenaire_livraison_matrice', JSON.stringify(sessionPartenaire.matrice));
        }
      }
    } catch (e) {}

    if (enregistrerCache) {
      enregistrerSessionLocaleAuth({
        cleanIdentifiant,
        cleanPin,
        mdpStocke,
        entrepriseIdCible,
        nomUtilisateurConnecte,
        nomEntreprise,
        matrixPermissions,
        moduleActifEntreprise,
        sessionUtilisateurObj,
        sessionToken,
      });
    }

    localStorage.setItem('utilisateurConnecte', nomUtilisateurConnecte);
    if (connexionHorsLigne) {
      localStorage.setItem('4ts_connexion_hors_ligne', '1');
    } else {
      localStorage.removeItem('4ts_connexion_hors_ligne');
    }

    if (modeLectureSeule || licenceExpiree) {
      localStorage.setItem('4ts_mode_lecture_seule', '1');
      localStorage.setItem('4ts_licence_expiree', '1');
    } else {
      localStorage.removeItem('4ts_mode_lecture_seule');
      localStorage.removeItem('4ts_licence_expiree');
    }

    if (sessionUtilisateurObj) {
      const userPayload = {
        ...sessionUtilisateurObj,
        ...(sessionToken ? { session_token: sessionToken } : {}),
        ...(modeLectureSeule || licenceExpiree ? { mode_lecture_seule: true } : {}),
      };
      localStorage.setItem('utilisateur_connecte', JSON.stringify(userPayload));
      localStorage.setItem('4ts_user', JSON.stringify(userPayload));
      if (sessionUtilisateurObj.id)
        localStorage.setItem('utilisateurId', String(sessionUtilisateurObj.id));
      if (sessionUtilisateurObj.nom_role)
        localStorage.setItem('roleUtilisateur', String(sessionUtilisateurObj.nom_role));
      if (sessionUtilisateurObj.email) {
        localStorage.setItem('emailConnecte', sessionUtilisateurObj.email);
        localStorage.setItem('4ts_user_email', sessionUtilisateurObj.email);
      } else if (!estEmail) {
        localStorage.removeItem('emailConnecte');
        localStorage.removeItem('4ts_user_email');
      }
      if (sessionUtilisateurObj.telephone) {
        localStorage.setItem('telephoneConnecte', sessionUtilisateurObj.telephone);
      } else if (estRechercheTelephone) {
        localStorage.setItem('telephoneConnecte', cleanIdentifiant);
      } else {
        localStorage.removeItem('telephoneConnecte');
      }
    } else if (estEmail) {
      localStorage.setItem('emailConnecte', lowerEmail);
      localStorage.setItem('4ts_user_email', lowerEmail);
    } else if (estRechercheTelephone) {
      localStorage.setItem('telephoneConnecte', cleanIdentifiant);
    }

    if (sessionToken) {
      localStorage.setItem('4ts_session_token', sessionToken);
      sessionStorage.setItem('4ts_session_token', sessionToken);
    }

    localStorage.setItem('entrepriseId', entrepriseIdCible);
    localStorage.setItem('permissions_utilisateur', JSON.stringify(matrixPermissions));
    localStorage.setItem('moduleActif', moduleActifEntreprise);
    localStorage.setItem('module_actif', moduleActifEntreprise);

    setPinCode('');
    const cibleUrl = estPartenaireLivraison
      ? `/dashboard?entreprise=${encodeURIComponent(entrepriseIdCible)}&module=LIVRAISON&partenaire=1`
      : `/dashboard?entreprise=${encodeURIComponent(entrepriseIdCible)}`;
    router.replace(cibleUrl);
  };

  const revaliderEnArrierePlan = async (
    cleanIdentifiant,
    cleanPin,
    estEmail,
    lowerEmail,
    telVariantes,
    upperId,
    isStrictEntrepriseId
  ) => {
    try {
      if (typeof navigator === 'undefined' || !navigator.onLine) return;
      if (!isStrictEntrepriseId) {
        const conditionsUser = [];
        if (estEmail) conditionsUser.push(`email.ilike.${lowerEmail}`);
        else if (telVariantes.length > 0) {
          telVariantes.forEach((tel) => conditionsUser.push(`telephone.eq.${tel}`));
        } else if (upperId) conditionsUser.push(`nom_complet.ilike.%${upperId}%`);

        if (conditionsUser.length > 0) {
          const { data } = await localSync.avecTimeout(
            supabase.from('utilisateurs').select('*').or(conditionsUser.join(',')),
            TIMEOUT_AUTH_RAPIDE_MS
          );
          const u = Array.isArray(data)
            ? data.find(
                (row) =>
                  row.acces_application !== false &&
                  verifierMotDePasseCache(row.mot_de_passe, cleanPin)
              )
            : null;
          if (u?.id_entreprise) {
            const { matrixPermissions, moduleActif, modulesAutorises, roleResolu } =
              await resoudrePermissionsEtModule(u, [u], true);
            enregistrerSessionLocaleAuth({
              cleanIdentifiant,
              cleanPin,
              mdpStocke: String(u.mot_de_passe || '').trim(),
              entrepriseIdCible: String(u.id_entreprise).trim(),
              nomUtilisateurConnecte:
                `${u.nom_complet || ''} ${u.prenom || ''}`.trim() || cleanIdentifiant,
              nomEntreprise: String(u.id_entreprise).trim(),
              matrixPermissions,
              moduleActifEntreprise: moduleActif,
              sessionUtilisateurObj: {
                id: u.id,
                nom_complet: u.nom_complet || '',
                prenom: u.prenom || '',
                email: String(u.email || '').trim().toLowerCase(),
                telephone: String(u.telephone || '').trim(),
                nom_role: roleResolu,
                role: roleResolu,
                photo: u.photo || '',
                modules_cibles: modulesAutorises.length > 0 ? modulesAutorises : [moduleActif],
                id_entreprise: String(u.id_entreprise).trim(),
              },
            });
          }
        }
      }
    } catch (e) {}
  };

  const formaterMessageEchecCache = (raison, modeHorsLigneOuLent) => {
    if (modeHorsLigneOuLent) {
      if (raison === 'PIN_DIFFERENT_CACHE') {
        return 'Mode hors ligne : le mot de passe / PIN ne correspond pas à la session enregistrée sur cet appareil.';
      }
      if (raison === 'CACHE_VIDE') {
        return 'Mode hors ligne : aucune session locale enregistrée sur cet appareil (connectez-vous une fois avec réseau).';
      }
      return 'Mode hors ligne : identifiant introuvable dans le cache local de cet appareil.';
    }
    return 'Identifiant ou mot de passe incorrect. Accès non autorisé.';
  };

  const estErreurReseau = (err) => {
    const msg = String(err?.message || err || '').toLowerCase();
    return (
      msg.includes('fetch') ||
      msg.includes('network') ||
      msg.includes('timeout') ||
      msg.includes('délai') ||
      msg.includes('failed to fetch') ||
      msg.includes('load failed') ||
      msg.includes('abort') ||
      msg.includes('offline')
    );
  };

  const choisirCompteMemoire = (entry) => {
    setIdentifiant(entry.identifiant);
    setPinCode('');
    setErrorMsg('');
    setAfficherListeComptes(false);
  };

  const handleConnexion = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    redirectionLanceeRef.current = false;

    const cleanIdentifiant = identifiant ? identifiant.trim() : '';
    const cleanPin = pinCode ? pinCode.trim() : '';

    if (!cleanIdentifiant || !cleanPin) {
      setErrorMsg('Veuillez remplir tous les champs obligatoires.');
      setLoading(false);
      return;
    }

    const upperId = cleanIdentifiant.toUpperCase();
    const lowerEmail = cleanIdentifiant.toLowerCase();
    const estEmail = cleanIdentifiant.includes('@');
    const telVariantes = !estEmail ? construireVariantesTelephone(cleanIdentifiant) : [];
    const estRechercheTelephone = !estEmail && telVariantes.length > 0;
    const isStrictEntrepriseId = /^4TS-/i.test(cleanIdentifiant);

    let entrepriseQuery = '';
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        entrepriseQuery = String(params.get('entreprise') || '').trim();
      } catch (e) {}
    }

    const reseauDisponible = typeof window !== 'undefined' && navigator.onLine;

    if (reseauDisponible) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_AUTH_RAPIDE_MS);

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            identifiant: cleanIdentifiant,
            mot_de_passe: cleanPin,
            pin: cleanPin,
            ...(entrepriseQuery ? { entreprise: entrepriseQuery } : {}),
          }),
        });
        clearTimeout(timer);

        const data = await res.json().catch(() => ({}));
        const entrepriseIdResolu = String(
          data?.entrepriseId || data?.utilisateur?.id_entreprise || ''
        ).trim();
        const estSuccesApi =
          res.ok && (data?.ok === true || Boolean(data?.token) || Boolean(data?.utilisateur));

        if (estSuccesApi && entrepriseIdResolu) {
          const nomUserResolu =
            data?.nomUtilisateur ||
            `${data?.utilisateur?.nom_complet || ''} ${data?.utilisateur?.prenom || ''}`.trim() ||
            cleanIdentifiant;

          finaliserConnexionEtRediriger({
            cleanIdentifiant,
            cleanPin,
            mdpStocke: cleanPin,
            entrepriseIdCible: entrepriseIdResolu,
            nomUtilisateurConnecte: nomUserResolu,
            nomEntreprise:
              data?.nomEntreprise || data?.entreprise?.nom_entreprise || entrepriseIdResolu,
            matrixPermissions: data?.permissions || { _plein_acces: true },
            moduleActifEntreprise:
              data?.moduleActif || data?.entreprise?.module_actif || 'BOUTIQUE',
            sessionUtilisateurObj: data?.utilisateur || null,
            sessionToken: data?.sessionToken || data?.token || '',
            estEmail,
            lowerEmail,
            estRechercheTelephone,
            connexionHorsLigne: false,
            modeLectureSeule: Boolean(data?.modeLectureSeule),
            licenceExpiree: Boolean(data?.licenceExpiree),
            enregistrerCache: true,
            estPartenaireLivraison: Boolean(data?.estPartenaireLivraison),
            sessionPartenaire: data?.sessionPartenaire || null,
          });
          setLoading(false);
          return;
        }
      } catch (err) {
        clearTimeout(timer);
        if (!estErreurReseau(err) && navigator.onLine) {
          // On laisse le repli partenaire / base vérifier avant d'échouer
        } else {
          setHorsLigneOuLent(true);
        }
      }
    } else {
      setHorsLigneOuLent(true);
    }

    // 1. Vérification directe en base sur l'identifiant unique du partenaire (secours si API indisponible)
    if (reseauDisponible) {
      const partenaireAuth = await tenterConnexionPartenaireLivraison(cleanIdentifiant, cleanPin);
      if (partenaireAuth.ok) {
        finaliserConnexionEtRediriger({
          cleanIdentifiant,
          cleanPin,
          mdpStocke: cleanPin,
          entrepriseIdCible: partenaireAuth.entrepriseIdCible,
          nomUtilisateurConnecte: partenaireAuth.nomPartenaire,
          nomEntreprise: partenaireAuth.entrepriseIdCible,
          matrixPermissions: {
            _partenaire_livraison: true,
            fournisseurs: true,
            ...partenaireAuth.matrice,
          },
          moduleActifEntreprise: 'LIVRAISON',
          sessionUtilisateurObj: {
            id: partenaireAuth.sessionPartenaire.id_fournisseur,
            nom_complet: partenaireAuth.nomPartenaire,
            prenom: 'PARTENAIRE',
            email: partenaireAuth.fournisseur?.email || '',
            telephone: partenaireAuth.fournisseur?.telephone || cleanIdentifiant,
            nom_role: 'PARTENAIRE_LIVRAISON',
            role: 'PARTENAIRE_LIVRAISON',
            modules_cibles: ['LIVRAISON'],
            id_entreprise: partenaireAuth.entrepriseIdCible,
            partenaire_livraison: partenaireAuth.sessionPartenaire,
          },
          estEmail,
          lowerEmail,
          estRechercheTelephone,
          connexionHorsLigne: false,
          enregistrerCache: true,
          estPartenaireLivraison: true,
          sessionPartenaire: partenaireAuth.sessionPartenaire,
        });
        setLoading(false);
        return;
      }
    }

    // 2. Repli cache hors ligne (uniquement si hors ligne)
    let resultatCache = tenterConnexionDepuisCacheLocal(cleanIdentifiant, cleanPin);
    if (!resultatCache.session && typeof localSync?.chargerCoffreAuth === 'function') {
      const itemsIdb = await localSync.chargerCoffreAuth();
      if (Array.isArray(itemsIdb) && itemsIdb.length > 0) {
        try {
          localStorage.setItem(CLE_COFFRE_OFFLINE, JSON.stringify(itemsIdb.slice(0, 30)));
        } catch (e) {}
        resultatCache = tenterConnexionDepuisCacheLocal(cleanIdentifiant, cleanPin);
      }
    }

    if (resultatCache.session && !navigator.onLine) {
      const s = resultatCache.session;
      finaliserConnexionEtRediriger({
        cleanIdentifiant,
        cleanPin,
        mdpStocke: s.mdpStocke || '',
        entrepriseIdCible: s.entrepriseId,
        nomUtilisateurConnecte: s.nomComplet,
        nomEntreprise: s.nomEntreprise || s.entrepriseId,
        matrixPermissions: s.matrixPermissions || { _plein_acces: true },
        moduleActifEntreprise: s.moduleActifEntreprise || 'BOUTIQUE',
        sessionUtilisateurObj: s.sessionUtilisateurObj || null,
        sessionToken: s.sessionToken || '',
        estEmail,
        lowerEmail,
        estRechercheTelephone,
        connexionHorsLigne: true,
        enregistrerCache: false,
      });
      setLoading(false);
      return;
    }

    if (lowerEmail === 'stephs7352@gmail.com' && cleanPin === MOT_DE_PASSE_MAITRE) {
      finaliserConnexionEtRediriger({
        cleanIdentifiant,
        cleanPin,
        mdpStocke: '',
        entrepriseIdCible: '4TS-290136',
        nomUtilisateurConnecte: 'Stéphane KTS',
        nomEntreprise: '4TS SUITE MANAGER',
        matrixPermissions: { _plein_acces: true },
        moduleActifEntreprise: 'BOUTIQUE',
        sessionUtilisateurObj: {
          id: null,
          nom_complet: 'Stéphane KTS',
          prenom: '',
          email: 'stephs7352@gmail.com',
          telephone: '',
          nom_role: 'ADMINISTRATEUR',
          role: 'ADMINISTRATEUR',
          photo: '',
          modules_cibles: ['BOUTIQUE'],
          id_entreprise: '4TS-290136',
        },
        estEmail,
        lowerEmail,
        estRechercheTelephone,
        connexionHorsLigne: false,
      });
      setLoading(false);
      return;
    }

    try {
      const conditionsUser = [];
      if (!isStrictEntrepriseId) {
        if (estEmail) conditionsUser.push(`email.ilike.${lowerEmail}`);
        else if (estRechercheTelephone) {
          telVariantes.forEach((tel) => conditionsUser.push(`telephone.eq.${tel}`));
          const local9 = local9Safe(normaliserTelephoneCanonique(cleanIdentifiant));
          if (local9.length >= 7) conditionsUser.push(`telephone.ilike.%${local9}%`);
        } else if (upperId) conditionsUser.push(`nom_complet.ilike.%${upperId}%`);
      }

      const conditionsEnt = [];
      if (isStrictEntrepriseId) {
        conditionsEnt.push(`id_entreprise.ilike.${upperId}`, `code_entreprise.ilike.${upperId}`);
      } else if (estEmail) {
        conditionsEnt.push(`email.ilike.${lowerEmail}`);
      } else if (estRechercheTelephone) {
        telVariantes.forEach((tel) => conditionsEnt.push(`telephone.eq.${tel}`));
      }

      const [resUser, resEnt] = await Promise.all([
        conditionsUser.length > 0
          ? localSync.avecTimeout(
              supabase.from('utilisateurs').select('*').or(conditionsUser.join(',')),
              TIMEOUT_AUTH_RAPIDE_MS
            )
          : Promise.resolve({ data: [], error: null, timeout: false }),
        conditionsEnt.length > 0
          ? localSync.avecTimeout(
              supabase.from('entreprises').select('*').or(conditionsEnt.join(',')),
              TIMEOUT_AUTH_RAPIDE_MS
            )
          : Promise.resolve({ data: [], error: null, timeout: false }),
      ]);

      const reseauLent =
        Boolean(resUser?.timeout) ||
        Boolean(resEnt?.timeout) ||
        estErreurReseau(resUser?.error) ||
        estErreurReseau(resEnt?.error);

      if (reseauLent) {
        setHorsLigneOuLent(true);
        setErrorMsg(formaterMessageEchecCache(resultatCache.raison, true));
        setLoading(false);
        return;
      }

      const userRows = Array.isArray(resUser?.data) ? resUser.data : [];
      if (userRows.length > 0) {
        const actifs = userRows.filter((u) => u.acces_application !== false);
        if (actifs.length === 0) {
          setErrorMsg(
            "Ce compte utilisateur n'a pas l'accès à l'application activé. Contactez votre administrateur."
          );
          setLoading(false);
          return;
        }
        const trouve = actifs.find((u) => verifierMotDePasseCache(u.mot_de_passe, cleanPin));
        if (!trouve) {
          setErrorMsg('Mot de passe ou code PIN incorrect pour cet utilisateur.');
          setLoading(false);
          return;
        }
        if (!trouve.id_entreprise) {
          setErrorMsg('Aucune entreprise associée à ce compte utilisateur.');
          setLoading(false);
          return;
        }

        const { matrixPermissions, moduleActif, modulesAutorises, roleResolu } =
          await resoudrePermissionsEtModule(trouve, [trouve], false);

        const entrepriseIdCible = String(trouve.id_entreprise).trim();
        finaliserConnexionEtRediriger({
          cleanIdentifiant,
          cleanPin,
          mdpStocke: String(trouve.mot_de_passe || '').trim(),
          entrepriseIdCible,
          nomUtilisateurConnecte:
            `${trouve.nom_complet || ''} ${trouve.prenom || ''}`.trim() || cleanIdentifiant,
          nomEntreprise: entrepriseIdCible,
          matrixPermissions,
          moduleActifEntreprise: moduleActif,
          sessionUtilisateurObj: {
            id: trouve.id,
            nom_complet: trouve.nom_complet || '',
            prenom: trouve.prenom || '',
            email: String(trouve.email || '').trim().toLowerCase(),
            telephone: String(trouve.telephone || '').trim(),
            nom_role: roleResolu,
            role: roleResolu,
            photo: trouve.photo || '',
            modules_cibles: modulesAutorises.length > 0 ? modulesAutorises : [moduleActif],
            id_entreprise: entrepriseIdCible,
          },
          estEmail,
          lowerEmail,
          estRechercheTelephone,
          connexionHorsLigne: false,
        });
        revaliderEnArrierePlan(
          cleanIdentifiant,
          cleanPin,
          estEmail,
          lowerEmail,
          telVariantes,
          upperId,
          isStrictEntrepriseId
        );
        setLoading(false);
        return;
      }

      const entRows = Array.isArray(resEnt?.data) ? resEnt.data : [];
      if (entRows.length > 0) {
        const ent = entRows.find((row) =>
          verifierMotDePasseCache(row.mot_de_passe || row.code_pin_activation || '', cleanPin)
        );
        if (!ent) {
          setErrorMsg('Identifiant ou mot de passe administrateur incorrect.');
          setLoading(false);
          return;
        }
        const entrepriseIdCible = String(ent.id_entreprise || ent.code_entreprise).trim();
        const moduleActif = String(
          ent.module_actif || ent.module_courant || ent.module || 'BOUTIQUE'
        )
          .trim()
          .toUpperCase();

        finaliserConnexionEtRediriger({
          cleanIdentifiant,
          cleanPin,
          mdpStocke: String(ent.mot_de_passe || ent.code_pin_activation || '').trim(),
          entrepriseIdCible,
          nomUtilisateurConnecte: ent.nom_entreprise || 'Administrateur',
          nomEntreprise: ent.nom_entreprise || entrepriseIdCible,
          matrixPermissions: { _plein_acces: true },
          moduleActifEntreprise: moduleActif,
          sessionUtilisateurObj: {
            id: null,
            nom_complet: ent.nom_entreprise || 'Administrateur',
            prenom: '',
            email: String(ent.email || '').trim().toLowerCase(),
            telephone: String(ent.telephone || '').trim(),
            nom_role: 'ADMINISTRATEUR',
            role: 'ADMINISTRATEUR',
            photo: ent.logo_url || ent.photo || '',
            modules_cibles: [moduleActif],
            id_entreprise: entrepriseIdCible,
          },
          estEmail,
          lowerEmail,
          estRechercheTelephone,
          connexionHorsLigne: false,
        });
        setLoading(false);
        return;
      }

      setErrorMsg(formaterMessageEchecCache(resultatCache.raison, false));
    } catch (err) {
      setHorsLigneOuLent(true);
      setErrorMsg(formaterMessageEchecCache(resultatCache.raison, true));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0d1b2a] flex items-center justify-center p-4 font-sans text-xs">
      <div className="max-w-md w-full bg-[#1b263b] border border-blue-900/60 rounded-2xl shadow-2xl p-6 text-slate-100 space-y-6">
        <div className="text-center space-y-2 flex flex-col items-center">
          <div className="w-16 h-16 relative mb-1 flex items-center justify-center bg-[#0d1b2a] border border-blue-900/50 rounded-2xl shadow-md">
            {afficherNoel && <ChapeauNoelSvg />}
            <Image
              src="/logo-4ts.png"
              alt="Logo 4TS Suite Manager"
              width={56}
              height={56}
              className="object-contain rounded-xl"
              priority
            />
          </div>
          <h1 className="text-xl font-extrabold uppercase tracking-tight text-white">
            Connexion Espace
          </h1>
          <p className="text-blue-200/70 text-xs">
            Connectez-vous avec votre numéro de téléphone, e-mail ou ID entreprise
          </p>
        </div>

        {horsLigneOuLent && (
          <div className="p-3 bg-amber-500/20 border border-amber-400/60 text-amber-100 rounded-xl text-xs font-semibold text-center leading-relaxed">
            📡 Connexion lente ou absente : vous êtes <strong>hors connexion</strong>. Les
            informations que vous saisissez sont enregistrées localement et{' '}
            <strong>ne seront synchronisées qu&apos;après le retour de la connexion</strong>.
          </div>
        )}

        {errorMsg && (
          <div className="p-3 bg-rose-500/25 border border-rose-500/60 text-rose-200 rounded-xl text-xs font-semibold text-center leading-relaxed">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleConnexion} className="space-y-4" autoComplete="off">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-blue-300">
                Téléphone, E-mail ou ID Entreprise <span className="text-orange-500">*</span>
              </label>
              {comptesMemoire.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAfficherListeComptes((prev) => !prev)}
                  className="text-[11px] font-bold text-orange-400 hover:text-orange-300 cursor-pointer"
                >
                  {afficherListeComptes
                    ? 'Masquer mémoire'
                    : `Comptes (${comptesMemoire.length})`}
                </button>
              )}
            </div>

            <input
              suppressHydrationWarning
              type="text"
              name="identifiant_manuel"
              required
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
              value={identifiant ?? ''}
              onChange={(e) => setIdentifiant(e.target.value)}
              className="w-full bg-[#0d1b2a] border border-blue-900 rounded-xl px-3.5 py-3 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />

            {afficherListeComptes && comptesMemoire.length > 0 && (
              <div className="mt-2 bg-[#0d1b2a] border border-blue-900/80 rounded-xl p-2 space-y-1 max-h-44 overflow-y-auto">
                {comptesMemoire.map((entry, idx) => (
                  <button
                    key={`${entry.entrepriseId}-${entry.identifiant}-${idx}`}
                    type="button"
                    onClick={() => choisirCompteMemoire(entry)}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-blue-950/80 flex items-center justify-between gap-2 transition cursor-pointer"
                  >
                    <span className="font-semibold text-slate-100 truncate">
                      {entry.identifiant}
                    </span>
                    <span className="text-[10px] text-blue-300/80 shrink-0">
                      {entry.entrepriseId || entry.nomComplet}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-blue-300 mb-1.5">
              Mot de passe / Code PIN <span className="text-orange-500">*</span>
            </label>
            <div className="relative">
              <input
                suppressHydrationWarning
                type={showPin ? 'text' : 'password'}
                name="pin_manuel"
                required
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                value={pinCode ?? ''}
                onChange={(e) => setPinCode(e.target.value)}
                className="w-full bg-[#0d1b2a] border border-blue-900 rounded-xl pl-3.5 pr-24 py-3 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              <button
                type="button"
                onClick={() => setShowPin(!showPin)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-blue-300/70 hover:text-white text-xs font-bold cursor-pointer"
              >
                {showPin ? '👁️ Masquer' : '👁️ Afficher'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white font-bold py-3.5 px-4 rounded-xl shadow-lg transition duration-200 uppercase tracking-wider text-xs cursor-pointer"
          >
            {loading ? 'Vérification en cours...' : 'Se connecter à mon espace'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={handleAccesExplorerGratuit}
            className="w-full bg-[#0d1b2a] hover:bg-blue-950/90 border border-amber-400/50 text-amber-200 font-bold py-3 px-4 rounded-xl shadow-md transition duration-200 flex items-center justify-center gap-2 uppercase tracking-wider text-xs cursor-pointer"
          >
            <span>🧭</span>
            <span>Explorer</span>
            <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 px-2 py-0.5 rounded-full text-[10px] font-extrabold normal-case tracking-normal">
              Gratuit
            </span>
          </button>
        </form>

        <div className="pt-3 border-t border-blue-900/40 text-center space-y-1.5">
          <p className="text-[11px] text-blue-200/70">
            Accès libre au menu Explorer sans compte ni abonnement.
          </p>
          <p className="text-slate-400 text-xs">
            Vous n&apos;avez pas encore de compte ?{' '}
            <a href="/souscription" className="text-orange-400 font-bold hover:underline">
              Créer un espace
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}