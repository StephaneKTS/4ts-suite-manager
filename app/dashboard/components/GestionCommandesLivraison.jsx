'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const EMAIL_SUPER_ADMIN = 'stephs7352@gmail.com';

export default function GestionCommandesLivraison({ entrepriseId: propEntrepriseId = '4TS-234321' }) {
  const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');
      if (entParam) {
        setEntrepriseId(entParam);
      } else if (!entrepriseId && propEntrepriseId) {
        setEntrepriseId(propEntrepriseId);
      }
    }
  }, [propEntrepriseId]);

  const obtenirDateLocaleStr = () => {
    const d = new Date();
    const annee = d.getFullYear();
    const mois = String(d.getMonth() + 1).padStart(2, '0');
    const jour = String(d.getDate()).padStart(2, '0');
    return `${annee}-${mois}-${jour}`;
  };

  const dateDuJourStr = obtenirDateLocaleStr();

  const normaliserDateISO = (dateStr) => {
    if (!dateStr) return '';
    let normalisee = String(dateStr).split('T')[0].trim();
    if (normalisee.includes('/')) {
      const parts = normalisee.split('/');
      if (parts.length === 3) {
        normalisee = parts[2].length === 4
          ? `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`
          : `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      }
    }
    return normalisee;
  };

  // Blocage sur date antérieure désactivé
  const estDateAnterieure = () => false;

  const [commandes, setCommandes] = useState([]);
  const [lignesCommandesMap, setLignesCommandesMap] = useState({});
  const [partenaires, setPartenaires] = useState([]);
  const [articles, setArticles] = useState([]);
  const [depots, setDepots] = useState([]);
  const [emplacements, setEmplacements] = useState([]);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [rolesList, setRolesList] = useState([]);
  const [grilleTarifaire, setGrilleTarifaire] = useState([]);
  const [mouvements, setMouvements] = useState([]);
  const [approvisionnements, setApprovisionnements] = useState([]);
  const [caisses, setCaisses] = useState([]);
  const [comptesComptables, setComptesComptables] = useState([]);
  const [cloturesEffectuees, setCloturesEffectuees] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [validationEnteteEnCours, setValidationEnteteEnCours] = useState(false);

  // État réseau & file d'attente hors-ligne
  const [estConnecteReseau, setEstConnecteReseau] = useState(
    typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true
  );
  const [livraisonsNonSynchronisees, setLivraisonsNonSynchronisees] = useState(0);

  // Pagination illimitée (suppression du plafond PostgREST à 1000 lignes et du plafond 50)
  const [limiteCommandes, setLimiteCommandes] = useState(50);
  const [nombreMaxServeur, setNombreMaxServeur] = useState(null);

  const [roleUtilisateur, setRoleUtilisateur] = useState(null);
  const [utilisateurCourantObj, setUtilisateurCourantObj] = useState(null);
  const [emailUtilisateurConnecte, setEmailUtilisateurConnecte] = useState('');
  const [permissions, setPermissions] = useState({
    peut_creer: true,
    peut_modifier: true,
    peut_supprimer: true,
    peut_valider: true
  });

  const extraireNomUtilisateurDepuisSession = () => {
    if (typeof window === 'undefined') return '';
    try {
      const rawUser = localStorage.getItem('utilisateur_connecte');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        const nomObj = parsed?.nom_complet || parsed?.nom_utilisateur || parsed?.nom || parsed?.prenom || parsed?.name || '';
        if (nomObj && String(nomObj).trim()) {
          return String(nomObj).trim().toUpperCase();
        }
      }
    } catch (e) {}

    const directKeys = ['utilisateurConnecte', 'nomUtilisateurConnecte', 'nom_utilisateur', 'utilisateur_nom', 'nomConnecte'];
    for (const key of directKeys) {
      const val = localStorage.getItem(key);
      if (val && String(val).trim()) {
        return String(val).trim().toUpperCase();
      }
    }

    const emailLS = localStorage.getItem('emailConnecte') || localStorage.getItem('utilisateur_email') || localStorage.getItem('email') || '';
    if (emailLS && emailLS.includes('@')) {
      return emailLS.split('@')[0].trim().toUpperCase();
    }

    return '';
  };

  const [nomUtilisateurConnecteReel, setNomUtilisateurConnecteReel] = useState(() => extraireNomUtilisateurDepuisSession());

  const resoudreUtilisateurSaisie = async () => {
    const nomCourant = (
      nomUtilisateurConnecteReel ||
      utilisateurCourantObj?.nom_complet ||
      utilisateurCourantObj?.nom_utilisateur ||
      utilisateurCourantObj?.nom ||
      extraireNomUtilisateurDepuisSession() ||
      ''
    ).trim().toUpperCase();

    if (nomCourant) {
      return nomCourant;
    }

    const emailCourant = (
      emailUtilisateurConnecte ||
      utilisateurCourantObj?.email ||
      (typeof window !== 'undefined'
        ? (localStorage.getItem('emailConnecte') || localStorage.getItem('utilisateur_email') || localStorage.getItem('email') || '')
        : '')
    ).trim().toLowerCase();

    if (emailCourant) {
      const userMatch = utilisateurs.find(u => String(u.email || '').trim().toLowerCase() === emailCourant);
      const nomMatch = (userMatch?.nom_complet || userMatch?.nom_utilisateur || userMatch?.nom || '').trim().toUpperCase();
      if (nomMatch) {
        setNomUtilisateurConnecteReel(nomMatch);
        return nomMatch;
      }
      if (emailCourant.includes('@')) {
        const prefixe = emailCourant.split('@')[0].trim().toUpperCase();
        setNomUtilisateurConnecteReel(prefixe);
        return prefixe;
      }
    }

    try {
      if (supabase?.auth?.getUser) {
        const { data: authData } = await supabase.auth.getUser();
        const authUser = authData?.user;
        if (authUser) {
          const metaNom = String(
            authUser.user_metadata?.nom_complet ||
            authUser.user_metadata?.full_name ||
            authUser.user_metadata?.name ||
            ''
          ).trim().toUpperCase();
          if (metaNom) {
            setNomUtilisateurConnecteReel(metaNom);
            return metaNom;
          }
          if (authUser.email) {
            const prefixeAuth = String(authUser.email).split('@')[0].trim().toUpperCase();
            setNomUtilisateurConnecteReel(prefixeAuth);
            return prefixeAuth;
          }
        }
      }
    } catch (e) {}

    return 'UTILISATEUR';
  };

  // États conservés pour compatibilité sans blocage sur date antérieure
  const [identifiantDateAnterieureValide, setIdentifiantDateAnterieureValide] = useState(true);
  const [modalValidationIdentifiantOuverte, setModalValidationIdentifiantOuverte] = useState(false);
  const [identifiantSaisiValidation, setIdentifiantSaisiValidation] = useState('');
  const [motDePasseSaisiValidation, setMotDePasseSaisiValidation] = useState('');
  const [erreurValidationIdentifiant, setErreurValidationIdentifiant] = useState('');
  const [verificationMotDePasseEnCours, setVerificationMotDePasseEnCours] = useState(false);
  const [commandeEnAttenteValidation, setCommandeEnAttenteValidation] = useState(null);
  const [actionEnAttenteValidation, setActionEnAttenteValidation] = useState(null);

  const [stocksArticlesCache, setStocksArticlesCache] = useState({});
  const [commandesAppelees, setCommandesAppelees] = useState({});

  const [commandeSelectionneeStatut, setCommandeSelectionneeStatut] = useState(null);
  const [modalStatutCreationOuverte, setModalStatutCreationOuverte] = useState(false);

  const [vueActive, setVueActive] = useState('LISTE');
  const [sousOngletCloture, setSousOngletCloture] = useState('nouveau');
  const [commandeEnEdition, setCommandeEnEdition] = useState(null);
  const [snapshotCommandeInitiale, setSnapshotCommandeInitiale] = useState(null);
  const [documentEnLectureSeule, setDocumentEnLectureSeule] = useState(false);

  // État pour la modification / suppression d'une clôture existante
  const [clotureEnEdition, setClotureEnEdition] = useState(null);
  const [modalModificationClotureOuverte, setModalModificationClotureOuverte] = useState(false);
  const [verseModifieCloture, setVerseModifieCloture] = useState('');

  // État pour la modale plein écran de récapitulatif de clôture
  const [modalEtatClotureOuverte, setModalEtatClotureOuverte] = useState(false);

  const [numeroCommande, setNumeroCommande] = useState('1');
  const [dateCommande, setDateCommande] = useState(dateDuJourStr);
  const [idPartenaire, setIdPartenaire] = useState('');
  const [depotId, setDepotId] = useState('AUCUN_DEPOT');
  const [montantSaisi, setMontantSaisi] = useState('');

  const inputNumeroClientRef = useRef(null);
  const inputAdresseRef = useRef(null);
  const inputMontantRef = useRef(null);
  const inputNumeroCmdRef = useRef(null);

  const [pointADepart, setPointADepart] = useState('');
  const [adresseLivraison, setAdresseLivraison] = useState('');
  const [numeroClient, setNumeroClient] = useState('');
  const [natureColis, setNatureColis] = useState('');
  const [zoneGrilleSelectionnee, setZoneGrilleSelectionnee] = useState('');
  const [fraisLivraisonSaisi, setFraisLivraisonSaisi] = useState('');
  const [livreurAssigne, setLivreurAssigne] = useState('');
  const [statutCommandeSaisi, setStatutCommandeSaisi] = useState('LIVRÉ');

  const [modalPanierOuverte, setModalPanierOuverte] = useState(false);
  const [modalConfirmationOuverte, setModalConfirmationOuverte] = useState(false);
  const [modalConfirmationSuppressionOuverte, setModalConfirmationSuppressionOuverte] = useState(false);
  const [modalPostSuccesOuverte, setModalPostSuccesOuverte] = useState(false);
  const [modalDoublonMessage, setModalDoublonMessage] = useState(null);

  const [modalPartenaireOuverte, setModalPartenaireOuverte] = useState(false);
  const [recherchePartenaireInput, setRecherchePartenaireInput] = useState('');

  const [modalLivreurOuverte, setModalLivreurOuverte] = useState(false);
  const [rechercheLivreurInput, setRechercheLivreurInput] = useState('');

  const [modalArticleOuverte, setModalArticleOuverte] = useState(false);
  const [rechercheArticleInput, setRechercheArticleInput] = useState('');

  const [partenaireSansStockage, setPartenaireSansStockage] = useState(false);

  const [totalVerseRecetteGlobal, setTotalVerseRecetteGlobal] = useState('');
  const [totalVerseFraisLivraison, setTotalVerseFraisLivraison] = useState('');
  const [modalCaisseClotureOuverte, setModalCaisseClotureOuverte] = useState(false);
  const [caisseSelectionneeCloture, setCaisseSelectionneeCloture] = useState('');
  const [caisseEnAttenteConfirmation, setCaisseEnAttenteConfirmation] = useState(null);
  const [dateDeversementCloture, setDateDeversementCloture] = useState(dateDuJourStr);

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

  const [filtrePartenaire, setFiltrePartenaire] = useState('');
  const [modalFiltrePartenaireOuverte, setModalFiltrePartenaireOuverte] = useState(false);
  const [rechercheFiltrePartenaireInput, setRechercheFiltrePartenaireInput] = useState('');

  const [filtreLivreur, setFiltreLivreur] = useState('');
  const [modalFiltreLivreurOuverte, setModalFiltreLivreurOuverte] = useState(false);
  const [rechercheFiltreLivreurInput, setRechercheFiltreLivreurInput] = useState('');

  const [filtreZone, setFiltreZone] = useState('');
  const [modalFiltreZoneOuverte, setModalFiltreZoneOuverte] = useState(false);
  const [rechercheFiltreZoneInput, setRechercheFiltreZoneInput] = useState('');

  const [filtreDateDebut, setFiltreDateDebut] = useState(dateDuJourStr);
  const [filtreDateFin, setFiltreDateFin] = useState(dateDuJourStr);
  const [filtreStatut, setFiltreStatut] = useState('');

  const [rapportDateDebut, setRapportDateDebut] = useState(premierJourMoisStr);
  const [rapportDateFin, setRapportDateFin] = useState(dernierJourMoisStr);

  const [rapportLivreur, setRapportLivreur] = useState('');
  const [modalRapportLivreurOuverte, setModalRapportLivreurOuverte] = useState(false);
  const [rechercheRapportLivreurInput, setRechercheRapportLivreurInput] = useState('');

  const [rapportPartenaire, setRapportPartenaire] = useState('');
  const [modalRapportPartenaireOuverte, setModalRapportPartenaireOuverte] = useState(false);
  const [rechercheRapportPartenaireInput, setRechercheRapportPartenaireInput] = useState('');

  const [clotureDateDebut, setClotureDateDebut] = useState(dateDuJourStr);
  const [clotureDateFin, setClotureDateFin] = useState(dateDuJourStr);
  const [clotureLivreur, setClotureLivreur] = useState('');
  const [modalClotureLivreurOuverte, setModalClotureLivreurOuverte] = useState(false);
  const [rechercheClotureLivreurInput, setRechercheClotureLivreurInput] = useState('');

  const [colonneTri, setColonneTri] = useState('numero');
  const [ordreTri, setOrdreTri] = useState('asc');

  const rapportRef = useRef(null);
  const [lignesSaisies, setLignesSaisies] = useState([]);
  const moduleActuel = 'LIVRAISON';

  const rafraichirCompteurNonSynchro = (entId = entrepriseId || propEntrepriseId || '4TS-234321') => {
    if (typeof localSync.compterLivraisonsNonSynchronisees === 'function') {
      setLivraisonsNonSynchronisees(localSync.compterLivraisonsNonSynchronisees(entId));
    } else if (typeof localSync.compterFileAttente === 'function') {
      setLivraisonsNonSynchronisees(localSync.compterFileAttente(entId));
    } else {
      setLivraisonsNonSynchronisees(0);
    }
  };

  // --- VÉRIFICATION SUPER ADMINISTRATEUR & RÔLE ADMINISTRATEUR ---
  const obtenirEmailsConnectes = () => {
    const emails = new Set();
    if (emailUtilisateurConnecte) emails.add(String(emailUtilisateurConnecte).trim().toLowerCase());
    if (utilisateurCourantObj?.email) emails.add(String(utilisateurCourantObj.email).trim().toLowerCase());
    if (typeof window !== 'undefined') {
      ['emailConnecte', 'utilisateur_email', 'email'].forEach((cle) => {
        const val = localStorage.getItem(cle);
        if (val && val.trim()) emails.add(val.trim().toLowerCase());
      });
      try {
        const rawUser = localStorage.getItem('utilisateur_connecte');
        if (rawUser) {
          const parsed = JSON.parse(rawUser);
          if (parsed?.email) emails.add(String(parsed.email).trim().toLowerCase());
        }
      } catch (e) {}
    }
    return emails;
  };

  const estSuperAdministrateurActif = () => {
    const emails = obtenirEmailsConnectes();
    if (emails.has(EMAIL_SUPER_ADMIN)) return true;
    if (String(utilisateurCourantObj?.email || '').trim().toLowerCase() === EMAIL_SUPER_ADMIN) return true;
    const nomRoleEtat = String(roleUtilisateur?.nom_role || roleUtilisateur?.nom || '').trim().toUpperCase();
    if (nomRoleEtat === 'SUPER ADMINISTRATEUR' || nomRoleEtat === 'SUPER_ADMIN') return true;
    return false;
  };

  const estAdministrateurActif = () => {
    if (estSuperAdministrateurActif()) return true;

    const nomRoleEtat = String(roleUtilisateur?.nom_role || roleUtilisateur?.nom || '').trim().toUpperCase();
    if (nomRoleEtat === 'ADMINISTRATEUR' || nomRoleEtat === 'ADMIN') return true;

    const nomRoleUserObj = String(utilisateurCourantObj?.nom_role || utilisateurCourantObj?.role || '').trim().toUpperCase();
    if (nomRoleUserObj === 'ADMINISTRATEUR' || nomRoleUserObj === 'ADMIN' || nomRoleUserObj === 'SUPER ADMINISTRATEUR') return true;

    if (utilisateurCourantObj?.id_role) {
      const roleMatch = rolesList.find((r) => String(r.id) === String(utilisateurCourantObj.id_role));
      if (roleMatch && ['ADMINISTRATEUR', 'ADMIN', 'SUPER ADMINISTRATEUR'].includes(String(roleMatch.nom_role || '').trim().toUpperCase())) {
        return true;
      }
    }

    const emails = obtenirEmailsConnectes();
    if (emails.size > 0 && Array.isArray(utilisateurs)) {
      const userEnBase = utilisateurs.find((u) => {
        const uEmail = String(u.email || '').trim().toLowerCase();
        return uEmail && emails.has(uEmail);
      });
      if (userEnBase) {
        if (['ADMINISTRATEUR', 'ADMIN', 'SUPER ADMINISTRATEUR'].includes(String(userEnBase.nom_role || '').trim().toUpperCase())) return true;
        const rMatch = rolesList.find((r) => String(r.id) === String(userEnBase.id_role));
        if (rMatch && ['ADMINISTRATEUR', 'ADMIN', 'SUPER ADMINISTRATEUR'].includes(String(rMatch.nom_role || '').trim().toUpperCase())) return true;
      }
    }

    if (typeof window !== 'undefined') {
      try {
        const rawUser = localStorage.getItem('utilisateur_connecte');
        if (rawUser) {
          const parsed = JSON.parse(rawUser);
          const roleLocal = String(parsed?.nom_role || parsed?.role || '').trim().toUpperCase();
          if (['ADMINISTRATEUR', 'ADMIN', 'SUPER ADMINISTRATEUR'].includes(roleLocal)) return true;
        }
      } catch (e) {}
    }

    return false;
  };

  const peutModifierDateAnterieure = true;

  const obtenirEmailsAdminsAutorises = () => {
    const autorises = new Set([EMAIL_SUPER_ADMIN]);
    const emailsConnectes = obtenirEmailsConnectes();
    emailsConnectes.forEach((e) => {
      if (peutModifierDateAnterieure) autorises.add(e);
    });

    if (Array.isArray(utilisateurs)) {
      utilisateurs.forEach((u) => {
        const uEmail = String(u.email || '').trim().toLowerCase();
        if (!uEmail) return;
        const roleUser = String(u.nom_role || u.role || '').trim().toUpperCase();
        const roleObj = rolesList.find((r) => String(r.id) === String(u.id_role));
        const roleNom = String(roleObj?.nom_role || roleObj?.nom || roleUser || '').trim().toUpperCase();
        if (
          uEmail === EMAIL_SUPER_ADMIN ||
          ['ADMINISTRATEUR', 'ADMIN', 'SUPER ADMINISTRATEUR', 'SUPER_ADMIN'].includes(roleNom)
        ) {
          autorises.add(uEmail);
        }
      });
    }

    return autorises;
  };

  const verifierMotDePasseAdmin = async () => ({ ok: true });

  const demanderValidationIdentifiantDateAnterieure = async (_cmdCible = null, callbackApresValidation = null) => {
    if (typeof callbackApresValidation === 'function') {
      await callbackApresValidation();
    }
  };

  const confirmerValidationIdentifiantDateAnterieure = async (e) => {
    if (e) e.preventDefault();
    setModalValidationIdentifiantOuverte(false);
    setErreurValidationIdentifiant('');
    setIdentifiantSaisiValidation('');
    setMotDePasseSaisiValidation('');
    const cmdAouvrir = commandeEnAttenteValidation;
    const actionAExecuter = actionEnAttenteValidation;
    setCommandeEnAttenteValidation(null);
    setActionEnAttenteValidation(null);
    if (cmdAouvrir) {
      await ouvrirCommandePourModification(cmdAouvrir, true);
    }
    if (typeof actionAExecuter === 'function') {
      await actionAExecuter();
    }
  };

  const formaterDateCourte = (dateStr) => {
    if (!dateStr) return '';
    try {
      const [annee, mois, jour] = normaliserDateISO(dateStr).split('-');
      const dateObj = new Date(parseInt(annee, 10), parseInt(mois, 10) - 1, parseInt(jour, 10));
      const options = { weekday: 'short' };
      let nomJour = dateObj.toLocaleDateString('fr-FR', options).replace('.', '').toUpperCase();
      return `${nomJour} ${jour}/${mois}/${annee}`;
    } catch (e) {
      return dateStr;
    }
  };

  const formaterDateEnFrancais = (dateStr) => {
    if (!dateStr) return '';
    try {
      const [annee, mois, jour] = normaliserDateISO(dateStr).split('-');
      const dateObj = new Date(parseInt(annee, 10), parseInt(mois, 10) - 1, parseInt(jour, 10));
      const options = { weekday: 'long' };
      let nomJour = dateObj.toLocaleDateString('fr-FR', options);
      nomJour = nomJour.charAt(0).toUpperCase() + nomJour.slice(1);
      return `${nomJour} ${jour}/${mois}/${annee}`;
    } catch (e) {
      return dateStr;
    }
  };

  const formaterDateJJMMAAAA = (dateStr) => {
    if (!dateStr) return '';
    try {
      const [annee, mois, jour] = normaliserDateISO(dateStr).split('-');
      if (!annee || !mois || !jour) return dateStr;
      return `${jour}-${mois}-${annee}`;
    } catch (e) {
      return dateStr;
    }
  };

  const chargerDroitsUtilisateur = async () => {
    try {
      const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
      let emailConnecte = typeof window !== 'undefined'
        ? (localStorage.getItem('emailConnecte') || localStorage.getItem('utilisateur_email') || localStorage.getItem('email') || '')
        : '';
      let nomConnecteLocalStorage = extraireNomUtilisateurDepuisSession();

      if (typeof window !== 'undefined') {
        try {
          const rawUser = localStorage.getItem('utilisateur_connecte');
          if (rawUser) {
            const parsedUser = JSON.parse(rawUser);
            if (!emailConnecte && parsedUser?.email) emailConnecte = parsedUser.email;
            const nomParsed = parsedUser?.nom_complet || parsedUser?.nom_utilisateur || parsedUser?.nom || parsedUser?.prenom || parsedUser?.name || '';
            if (nomParsed) {
              nomConnecteLocalStorage = String(nomParsed).trim().toUpperCase();
            }
          }
        } catch (e) {}
      }

      if (!emailConnecte && supabase?.auth?.getUser) {
        try {
          const { data: authData } = await supabase.auth.getUser();
          if (authData?.user?.email) {
            emailConnecte = authData.user.email;
          }
          const metaNom = authData?.user?.user_metadata?.nom_complet || authData?.user?.user_metadata?.full_name || authData?.user?.user_metadata?.name || '';
          if (!nomConnecteLocalStorage && metaNom) {
            nomConnecteLocalStorage = String(metaNom).trim().toUpperCase();
          }
        } catch (e) {}
      }

      if (nomConnecteLocalStorage) {
        setNomUtilisateurConnecteReel(nomConnecteLocalStorage);
      }

      if (emailConnecte) {
        setEmailUtilisateurConnecte(emailConnecte.trim().toLowerCase());
      }

      if (emailConnecte || nomConnecteLocalStorage) {
        let queryUser = supabase
          .from('utilisateurs')
          .select('*')
          .eq('id_entreprise', currentEntId);

        if (emailConnecte && nomConnecteLocalStorage) {
          queryUser = queryUser.or(`email.eq.${emailConnecte},nom_complet.ilike.${nomConnecteLocalStorage}`);
        } else if (emailConnecte) {
          queryUser = queryUser.eq('email', emailConnecte);
        } else {
          queryUser = queryUser.ilike('nom_complet', nomConnecteLocalStorage);
        }

        const { data: userRecords, error: errUser } = await queryUser;

        if (!errUser && userRecords && userRecords.length > 0) {
          const userRecord = userRecords.find(u =>
            emailConnecte && String(u.email || '').trim().toLowerCase() === emailConnecte.trim().toLowerCase()
          ) || userRecords[0];

          setUtilisateurCourantObj(userRecord);
          if (userRecord.email) {
            setEmailUtilisateurConnecte(String(userRecord.email).trim().toLowerCase());
          }
          const nomTrouve = (userRecord.nom_complet || userRecord.nom_utilisateur || userRecord.nom || '').trim().toUpperCase();
          if (nomTrouve) {
            setNomUtilisateurConnecteReel(nomTrouve);
          } else if (emailConnecte && emailConnecte.includes('@')) {
            setNomUtilisateurConnecteReel(emailConnecte.split('@')[0].trim().toUpperCase());
          }

          if (userRecord.id_role) {
            const { data: roleRecord } = await supabase
              .from('roles')
              .select('*')
              .eq('id', userRecord.id_role)
              .single();

            if (roleRecord) {
              setRoleUtilisateur(roleRecord);
              setPermissions({
                peut_creer: roleRecord.peut_creer ?? true,
                peut_modifier: roleRecord.peut_modifier ?? true,
                peut_supprimer: roleRecord.peut_supprimer ?? true,
                peut_valider: roleRecord.peut_valider ?? true
              });
            }
          } else if (userRecord.nom_role) {
            setRoleUtilisateur({ nom_role: String(userRecord.nom_role).trim().toUpperCase() });
          }
        } else if (nomConnecteLocalStorage) {
          setNomUtilisateurConnecteReel(nomConnecteLocalStorage.toUpperCase());
        } else if (emailConnecte && emailConnecte.includes('@')) {
          setNomUtilisateurConnecteReel(emailConnecte.split('@')[0].trim().toUpperCase());
        }
      }
    } catch (err) {
      console.error('Erreur chargement des droits :', err?.message || err);
    }
  };

  // Récupération paginée par tranches de 1000 lignes pour contourner la limite serveur PostgREST (max_rows = 1000)
  // avec réessai automatique en cas de coupure réseau ("Failed to fetch")
  const recupererToutSansLimite = async (construireRequete, limiteMaxOptionnelle = null) => {
    const taillePage = 1000;
    let toutesLesLignes = [];
    let debut = 0;

    while (true) {
      const fin = limiteMaxOptionnelle !== null
        ? Math.min(debut + taillePage - 1, limiteMaxOptionnelle - 1)
        : debut + taillePage - 1;

      let data = null;
      let error = null;
      const maxTentatives = 3;

      for (let tentative = 1; tentative <= maxTentatives; tentative++) {
        try {
          const res = await construireRequete().range(debut, fin);
          data = res?.data ?? null;
          error = res?.error ?? null;
          if (!error) break;
        } catch (err) {
          error = err;
        }

        if (tentative < maxTentatives) {
          await new Promise((resolve) => setTimeout(resolve, 250 * tentative));
        }
      }

      if (error) {
        const msgErreur = error?.message || (typeof error === 'string' ? error : 'Erreur réseau ou fetch interrompu');
        console.warn('Erreur pagination Supabase :', msgErreur);
        break;
      }
      if (!data || data.length === 0) break;

      toutesLesLignes = toutesLesLignes.concat(data);

      if (data.length < taillePage) break;
      if (limiteMaxOptionnelle !== null && toutesLesLignes.length >= limiteMaxOptionnelle) break;

      debut += taillePage;
    }

    return { data: toutesLesLignes };
  };

  const chargerDonnees = async (limiteSupabase = nombreMaxServeur) => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    if (!entrepriseId && currentEntId) {
      setEntrepriseId(currentEntId);
    }

    const nomSession = extraireNomUtilisateurDepuisSession();
    if (nomSession) {
      setNomUtilisateurConnecteReel(nomSession);
    }

    rafraichirCompteurNonSynchro(currentEntId);

    const commandesLocales = localSync.recupererDonneesLocales(`commandes_livraison_${currentEntId}`, { ignorerExpiration: true });
    const lignesLocales = localSync.recupererDonneesLocales(`lignes_commandes_${currentEntId}`, { ignorerExpiration: true });
    const partenairesLocaux = localSync.recupererDonneesLocales(`partenaires_livraison_${currentEntId}`, { ignorerExpiration: true });
    const articlesLocaux = localSync.recupererDonneesLocales(`articles_livraison_${currentEntId}`, { ignorerExpiration: true }) || localSync.recupererDonneesLocales(`4ts_local_cache_articles_livraison_${currentEntId}`, { ignorerExpiration: true });
    const depotsLocaux = localSync.recupererDonneesLocales(`depots_livraison_${currentEntId}`, { ignorerExpiration: true });
    const emplacementsLocaux = localSync.recupererDonneesLocales(`emplacements_livraison_${currentEntId}`, { ignorerExpiration: true });
    const grilleLocale = localSync.recupererDonneesLocales(`grille_tarifaire_${currentEntId}`, { ignorerExpiration: true });
    const mouvementsLocaux = localSync.recupererDonneesLocales(`mouvements_stock_${currentEntId}`, { ignorerExpiration: true });
    const approLocaux = localSync.recupererDonneesLocales(`approvisionnements_${currentEntId}`, { ignorerExpiration: true });
    const caissesLocales = localSync.recupererDonneesLocales(`caisses_${currentEntId}_${moduleActuel}`, { ignorerExpiration: true });
    const cloturesLocales = localSync.recupererDonneesLocales(`clotures_livraison_${currentEntId}`, { ignorerExpiration: true });

    const cacheCmdList = Array.isArray(commandesLocales) ? commandesLocales : [];
    const cacheLignesObj = (lignesLocales && typeof lignesLocales === 'object' && !Array.isArray(lignesLocales)) ? lignesLocales : {};

    const aCacheLocal = cacheCmdList.length > 0;
    if (cacheCmdList.length > 0) setCommandes(cacheCmdList);
    if (Object.keys(cacheLignesObj).length > 0) setLignesCommandesMap(cacheLignesObj);
    if (Array.isArray(partenairesLocaux) && partenairesLocaux.length > 0) setPartenaires(partenairesLocaux);
    if (Array.isArray(articlesLocaux) && articlesLocaux.length > 0) setArticles(articlesLocaux);
    if (Array.isArray(depotsLocaux) && depotsLocaux.length > 0) setDepots(depotsLocaux);
    if (Array.isArray(emplacementsLocaux) && emplacementsLocaux.length > 0) setEmplacements(emplacementsLocaux);
    if (Array.isArray(grilleLocale) && grilleLocale.length > 0) setGrilleTarifaire(grilleLocale);
    if (Array.isArray(mouvementsLocaux)) setMouvements(mouvementsLocaux);
    if (Array.isArray(approLocaux)) setApprovisionnements(approLocaux);
    if (Array.isArray(caissesLocales) && caissesLocales.length > 0) setCaisses(caissesLocales);
    if (Array.isArray(cloturesLocales) && cloturesLocales.length > 0) setCloturesEffectuees(cloturesLocales);

    if (!aCacheLocal) {
      setChargement(true);
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setChargement(false);
      return;
    }

    try {
      await chargerDroitsUtilisateur();

      // Lot 1 : Commandes, lignes et référentiels principaux
      const [resCmd, resLignesAll, resPart, resArt, resDep, resEmp, resUser] = await Promise.all([
        recupererToutSansLimite(
          () => supabase.from('commandes_livraison_en_tete')
            .select('*')
            .eq('id_entreprise', currentEntId)
            .eq('module', moduleActuel)
            .order('created_at', { ascending: false }),
          limiteSupabase
        ),

        recupererToutSansLimite(
          () => supabase.from('commandes_livraison_lignes')
            .select('*, commandes_livraison_en_tete!inner(id_entreprise)')
            .eq('commandes_livraison_en_tete.id_entreprise', currentEntId)
            .order('id', { ascending: true })
        ),

        recupererToutSansLimite(
          () => supabase.from('fournisseurs').select('*').eq('id_entreprise', currentEntId).eq('module', moduleActuel)
        ),
        recupererToutSansLimite(
          () => supabase.from('articles_stock').select('*').eq('id_entreprise', currentEntId).eq('module', moduleActuel).order('created_at', { ascending: false })
        ),
        recupererToutSansLimite(
          () => supabase.from('depots_stock').select('*').eq('id_entreprise', currentEntId)
        ),
        recupererToutSansLimite(
          () => supabase.from('emplacements_stock').select('*').eq('id_entreprise', currentEntId)
        ),
        recupererToutSansLimite(
          () => supabase.from('utilisateurs').select('*').eq('id_entreprise', currentEntId)
        )
      ]);

      // Lot 2 : Rôles, tarifs, stocks, caisses et clôtures
      const [resRoles, resTarif, resMouv, resAppro, resCaisses, resComptes, resClotures] = await Promise.all([
        recupererToutSansLimite(
          () => supabase.from('roles').select('*')
        ),
        recupererToutSansLimite(
          () => supabase.from('grille_tarifaire_livraison').select('*').eq('id_entreprise', currentEntId).eq('module', moduleActuel)
        ),
        recupererToutSansLimite(
          () => supabase.from('mouvements_stock').select('*').eq('id_entreprise', currentEntId).order('created_at', { ascending: true })
        ),
        recupererToutSansLimite(
          () => supabase.from('approvisionnements').select('*').eq('id_entreprise', currentEntId).order('created_at', { ascending: true })
        ),
        recupererToutSansLimite(
          () => supabase.from('caisses').select('*').eq('id_entreprise', currentEntId)
        ),
        recupererToutSansLimite(
          () => supabase.from('comptes_comptables').select('*').eq('id_entreprise', currentEntId)
        ),
        recupererToutSansLimite(
          () => supabase.from('clotures_caisses').select('*').eq('id_entreprise', currentEntId).eq('module', moduleActuel).order('created_at', { ascending: false })
        )
      ]);

      const commandesData = resCmd.data || [];
      const fileAttenteActive = (typeof localSync.compterFileAttente === 'function' ? localSync.compterFileAttente(currentEntId) : 0) > 0;

      // Fusionne les commandes locales non encore présentes côté cloud afin qu'une commande validée ne disparaisse jamais après synchro
      const commandesCloudIds = new Set(commandesData.map(c => String(c.id)));
      const commandesCloudSignatures = new Set(
        commandesData.map(c => `${String(c.id_partenaire)}|${normaliserDateISO(c.date_commande)}|${String(c.numero_commande || '').trim().toUpperCase()}`)
      );

      const commandesLocalesNonRefletees = cacheCmdList.filter(c => {
        const estLoc = String(c.id || '').startsWith('local_') || String(c.id || '').startsWith('temp_');
        const sig = `${String(c.id_partenaire)}|${normaliserDateISO(c.date_commande)}|${String(c.numero_commande || '').trim().toUpperCase()}`;
        if (commandesCloudIds.has(String(c.id)) || commandesCloudSignatures.has(sig)) {
          return false;
        }
        return fileAttenteActive || estLoc;
      });

      const commandesFusionnees = [...commandesLocalesNonRefletees, ...commandesData];

      if (commandesFusionnees.length > 0 || !fileAttenteActive) {
        if (commandesFusionnees.length > 0) {
          setCommandes(commandesFusionnees);
          localSync.sauvegarderDonneesLocales(`commandes_livraison_${currentEntId}`, commandesFusionnees);
        }
      }

      const mapLignes = { ...cacheLignesObj };
      if (resLignesAll.data) {
        const lignesParCmdCloud = {};
        resLignesAll.data.forEach(l => {
          if (!lignesParCmdCloud[l.id_commande]) {
            lignesParCmdCloud[l.id_commande] = [];
          }
          lignesParCmdCloud[l.id_commande].push(l);
        });
        Object.keys(lignesParCmdCloud).forEach(cmdIdKey => {
          mapLignes[cmdIdKey] = lignesParCmdCloud[cmdIdKey];
        });
        setLignesCommandesMap(mapLignes);
        localSync.sauvegarderDonneesLocales(`lignes_commandes_${currentEntId}`, mapLignes);
      }

      if (resMouv.data && !fileAttenteActive) {
        setMouvements(resMouv.data);
        localSync.sauvegarderDonneesLocales(`mouvements_stock_${currentEntId}`, resMouv.data);
      }

      if (resPart.data && resPart.data.length > 0) {
        setPartenaires(resPart.data);
        localSync.sauvegarderDonneesLocales(`partenaires_livraison_${currentEntId}`, resPart.data);
      }
      if (resArt.data && resArt.data.length > 0) {
        setArticles(resArt.data);
        localSync.sauvegarderDonneesLocales(`articles_livraison_${currentEntId}`, resArt.data);
      }
      if (resDep.data && resDep.data.length > 0) {
        setDepots(resDep.data);
        localSync.sauvegarderDonneesLocales(`depots_livraison_${currentEntId}`, resDep.data);
      }
      if (resEmp.data && resEmp.data.length > 0) {
        setEmplacements(resEmp.data);
        localSync.sauvegarderDonneesLocales(`emplacements_livraison_${currentEntId}`, resEmp.data);
      }
      if (resUser.data) setUtilisateurs(resUser.data);
      if (resRoles.data) setRolesList(resRoles.data);
      if (resTarif.data && resTarif.data.length > 0) {
        setGrilleTarifaire(resTarif.data);
        localSync.sauvegarderDonneesLocales(`grille_tarifaire_${currentEntId}`, resTarif.data);
      }
      if (resAppro.data) {
        setApprovisionnements(resAppro.data);
        localSync.sauvegarderDonneesLocales(`approvisionnements_${currentEntId}`, resAppro.data);
      }
      if (resCaisses.data) {
        setCaisses(resCaisses.data);
        localSync.sauvegarderDonneesLocales(`caisses_${currentEntId}_${moduleActuel}`, resCaisses.data);
      }
      if (resComptes.data) {
        setComptesComptables(resComptes.data);
      }
      if (resClotures.data) {
        setCloturesEffectuees(resClotures.data);
        localSync.sauvegarderDonneesLocales(`clotures_livraison_${currentEntId}`, resClotures.data);
      }

      setStocksArticlesCache({});
      calculerNumeroAutomatique(commandesFusionnees, idPartenaire, dateCommande);

    } catch (err) {
      console.error('Mode hors-ligne actif ou erreur réseau :', err?.message || err);
    } finally {
      setChargement(false);
      rafraichirCompteurNonSynchro(currentEntId);
    }
  };

  const calculerNumeroAutomatique = (listeCmds, partId, dateCible) => {
    if (!partId) {
      setNumeroCommande('1');
      return;
    }
    const cmdsJourPart = listeCmds.filter(c =>
      String(c.id_partenaire) === String(partId) &&
      c.date_commande === dateCible &&
      (!commandeEnEdition || c.id !== commandeEnEdition.id)
    );

    let maxNum = 0;
    cmdsJourPart.forEach(c => {
      if (c.numero_commande) {
        const match = c.numero_commande.match(/\d+/);
        if (match) {
          const parsed = parseInt(match[0], 10);
          if (!isNaN(parsed) && parsed > maxNum) {
            maxNum = parsed;
          }
        }
      }
    });

    setNumeroCommande(String(maxNum + 1));
  };

  useEffect(() => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    if (!currentEntId) return;

    if (!entrepriseId) setEntrepriseId(currentEntId);
    const nomSession = extraireNomUtilisateurDepuisSession();
    if (nomSession) setNomUtilisateurConnecteReel(nomSession);
    rafraichirCompteurNonSynchro(currentEntId);
    chargerDonnees(nombreMaxServeur);

    const mettreAJourEtatReseau = () => {
      const online = typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true;
      setEstConnecteReseau(online);
      rafraichirCompteurNonSynchro(currentEntId);
    };

    const handleQueueUpdated = () => {
      rafraichirCompteurNonSynchro(currentEntId);
      const cmdsCache = localSync.recupererDonneesLocales(`commandes_livraison_${currentEntId}`, { ignorerExpiration: true });
      if (Array.isArray(cmdsCache) && cmdsCache.length > 0) {
        setCommandes(cmdsCache);
      }
    };

    const handleSyncComplete = async (event) => {
      rafraichirCompteurNonSynchro(currentEntId);
      const restants = event?.detail?.restants ?? (typeof localSync.compterFileAttente === 'function' ? localSync.compterFileAttente(currentEntId) : 0);
      if (restants === 0 && typeof navigator !== 'undefined' && navigator.onLine) {
        await chargerDonnees(nombreMaxServeur);
      }
    };

    window.addEventListener('online', mettreAJourEtatReseau);
    window.addEventListener('offline', mettreAJourEtatReseau);
    window.addEventListener('4ts:queue-updated', handleQueueUpdated);
    window.addEventListener('4ts:sync-complete', handleSyncComplete);

    const cleanupAutoSync = typeof localSync.activerSynchronisationAutomatique === 'function'
      ? localSync.activerSynchronisationAutomatique(supabase, {
          idEntreprise: currentEntId,
          cooldownMs: 2000,
          timeoutMs: 10000,
        })
      : () => {};

    if (typeof navigator !== 'undefined' && navigator.onLine && (typeof localSync.compterFileAttente === 'function' ? localSync.compterFileAttente(currentEntId) : 0) > 0) {
      localSync.forcerSynchronisationVersCloud(supabase, { idEntreprise: currentEntId });
    }

    return () => {
      window.removeEventListener('online', mettreAJourEtatReseau);
      window.removeEventListener('offline', mettreAJourEtatReseau);
      window.removeEventListener('4ts:queue-updated', handleQueueUpdated);
      window.removeEventListener('4ts:sync-complete', handleSyncComplete);
      cleanupAutoSync();
    };
  }, [entrepriseId, propEntrepriseId]);

  const listeZonesUniques = () => {
    const setZones = new Set();
    commandes.forEach(c => {
      const zone = (c.zone_effective_livraison || c.adresse_livraison || '').trim().toUpperCase();
      if (zone) setZones.add(zone);
    });
    grilleTarifaire.forEach(t => {
      const nomZ = (t.nom_zone || '').trim().toUpperCase();
      if (nomZ) setZones.add(nomZ);
    });
    return Array.from(setZones).sort();
  };

  const zonesFiltresFiltrees = listeZonesUniques().filter(z => z.toLowerCase().includes(rechercheFiltreZoneInput.toLowerCase()));

  const estUnSuperviseur = (nomLivreur) => {
    if (!nomLivreur) return false;
    const nomNorm = nomLivreur.trim().toUpperCase();
    const userObj = utilisateurs.find(u => {
      let uNom = (u.nom_complet || u.nom_utilisateur || u.nom || u.prenom || u.name || '').trim().toUpperCase();
      if (!uNom && u.email) uNom = u.email.split('@')[0].toUpperCase();
      return uNom === nomNorm || uNom.includes(nomNorm) || nomNorm.includes(uNom);
    });
    if (!userObj) return false;

    const roleObj = rolesList.find(r => String(r.id) === String(userObj.id_role));
    if (roleObj) {
      const nomRole = (roleObj.nom_role || roleObj.nom || roleObj.libelle || '').toUpperCase();
      if (nomRole.includes('SUPERVISEUR') || nomRole.includes('SUPERVISOR')) {
        return true;
      }
    }
    if (userObj.role && String(userObj.role).toUpperCase().includes('SUPERVISEUR')) {
      return true;
    }
    return false;
  };

  const trouverIdEmplacementLivreur = (nomLivreur) => {
    if (!nomLivreur) return null;
    if (estUnSuperviseur(nomLivreur)) {
      return null;
    }
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const nomLivreurNorm = nomLivreur.trim().toUpperCase();
    const empObj = emplacements.find(e => {
      if (String(e.id_entreprise || '').trim() !== String(currentEntId || '').trim()) return false;
      const nomEmp = (e.nom_emplacement || e.libelle || e.nom || '').trim().toUpperCase();
      const respEmp = (e.responsable_emplacement || '').trim().toUpperCase();
      return nomEmp === nomLivreurNorm || respEmp === nomLivreurNorm || nomEmp.includes(nomLivreurNorm);
    });
    return empObj ? empObj.id : null;
  };

  const trouverIdUtilisateurLivreur = (nomLivreur) => {
    if (!nomLivreur || nomLivreur.trim().toUpperCase() === 'TOUS') return null;
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const nomNorm = nomLivreur.trim().toUpperCase();

    const userMatch = utilisateurs.find(u => {
      if (u.id_entreprise && String(u.id_entreprise).trim() !== String(currentEntId).trim()) return false;
      const candidats = [
        u.nom_complet,
        u.nom_utilisateur,
        `${u.nom || ''} ${u.prenom || ''}`,
        `${u.prenom || ''} ${u.nom || ''}`,
        u.nom,
        u.prenom,
        u.email ? u.email.split('@')[0] : ''
      ]
        .filter(Boolean)
        .map(s => String(s).trim().toUpperCase());

      return candidats.some(c => c === nomNorm || c.includes(nomNorm) || nomNorm.includes(c));
    });

    return userMatch ? userMatch.id : null;
  };

  const trouverCompteSystemeLivraison = async (currentEntId) => {
    const chercherDansListe = (liste) => {
      if (!Array.isArray(liste) || liste.length === 0) return null;
      const comptesModule = liste.filter(c => !c.module || String(c.module).toUpperCase() === moduleActuel);
      const pool = comptesModule.length > 0 ? comptesModule : liste;

      return (
        pool.find(c => (c.intitule_compte || '').trim().toUpperCase() === 'LIVRAISON') ||
        pool.find(c => Boolean(c.est_systeme || c.systeme) && (c.intitule_compte || '').toUpperCase().includes('LIVRAISON')) ||
        pool.find(c => (c.intitule_compte || '').toUpperCase().includes('LIVRAISON')) ||
        null
      );
    };

    let compteTrouve = chercherDansListe(comptesComptables);
    if (compteTrouve) return compteTrouve;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return null;
    }

    try {
      const { data: comptesCloud } = await supabase
        .from('comptes_comptables')
        .select('*')
        .eq('id_entreprise', currentEntId);

      if (comptesCloud && comptesCloud.length > 0) {
        setComptesComptables(comptesCloud);
        compteTrouve = chercherDansListe(comptesCloud);
        if (compteTrouve) return compteTrouve;
      }
    } catch (e) {}

    return null;
  };

  const calculerStockStrictLivreurMagasin = (articleId, depotCible = 'TOUS', emplacementCible = null) => {
    const artObj = articles.find(a => String(a.id_article) === String(articleId));

    let stockBaseDirect = 0;
    if (artObj && !emplacementCible) {
      stockBaseDirect = Number(artObj.Quantite_Stock ?? artObj.quantite_stock ?? artObj.stock_actuel ?? artObj.stock ?? 0);
    }

    let totalEntrees = stockBaseDirect;
    let totalSorties = 0;

    mouvements.forEach(m => {
      if (String(m.id_article) !== String(articleId)) return;

      const qte = parseInt(m.quantite || 0, 10);
      const typeMvt = (m.type_mouvement || '').toUpperCase();
      const mDepotSrc = String(m.id_depot_source || '');
      const mDepotDest = String(m.id_depot_destination || '');
      const mEmpSrc = String(m.id_emplacement_source || '');
      const mEmpDest = String(m.id_emplacement_destination || '');

      if (emplacementCible) {
        const matchEmpDest = mEmpDest === String(emplacementCible);
        const matchEmpSrc = mEmpSrc === String(emplacementCible);

        if (!matchEmpDest && !matchEmpSrc) return;

        if (typeMvt === 'INVENTAIRE' && matchEmpSrc) {
          totalEntrees = qte;
          totalSorties = 0;
          return;
        }
        if (typeMvt === 'TRANSFERT' || typeMvt === 'TR') {
          if (matchEmpDest) totalEntrees += qte;
          if (matchEmpSrc) totalSorties += qte;
          return;
        }
        if (matchEmpDest) totalEntrees += qte;
        if (matchEmpSrc) totalSorties += qte;
      } else {
        if (depotCible && depotCible !== 'TOUS' && depotCible !== 'AUCUN_DEPOT') {
          const matchDepotDest = mDepotDest === String(depotCible);
          const matchDepotSrc = mDepotSrc === String(depotCible);

          if (!matchDepotDest && !matchDepotSrc) {
            const artPartId = String(artObj?.id_partenaire || artObj?.id_fournisseur || '').trim();
            const partId = String(idPartenaire || '').trim();
            if (partId && artPartId && artPartId === partId) {
              if (typeMvt === 'ENTREE' || typeMvt === 'APPROVISIONNEMENT' || mDepotDest) {
                totalEntrees += qte;
              } else {
                totalSorties += qte;
              }
            }
            return;
          }

          if (matchDepotSrc && mEmpDest) {
            totalSorties += qte;
            return;
          }

          if (matchDepotDest) totalEntrees += qte;
          if (matchDepotSrc) totalSorties += qte;
          return;
        }

        if (typeMvt === 'ENTREE' || typeMvt === 'APPROVISIONNEMENT') {
          totalEntrees += qte;
        } else if (typeMvt === 'SORTIE' || typeMvt === 'AVARIES') {
          totalSorties += qte;
        }
      }
    });

    approvisionnements.forEach(app => {
      const appDepotDest = String(app.id_depot_destination || app.id_depot || '');
      const appEmpDest = String(app.id_emplacement_destination || app.id_emplacement || '');

      if (depotCible && depotCible !== 'TOUS' && depotCible !== 'AUCUN_DEPOT') {
        if (!emplacementCible && appDepotDest !== String(depotCible)) {
          const artPartId = String(artObj?.id_partenaire || '').trim();
          if (!(idPartenaire && artPartId && artPartId === String(idPartenaire))) {
            return;
          }
        }
      }

      if (emplacementCible) {
        if (appEmpDest !== String(emplacementCible)) return;
      }

      let listArt = [];
      if (app.id_article && app.quantite) {
        listArt.push({
          id_article: app.id_article,
          quantite: app.quantite
        });
      }
      if (typeof app.details_articles === 'string') {
        try {
          const parsed = JSON.parse(app.details_articles);
          if (Array.isArray(parsed)) listArt = listArt.concat(parsed);
          else if (parsed) listArt.push(parsed);
        } catch (e) {}
      } else if (Array.isArray(app.details_articles)) {
        listArt = listArt.concat(app.details_articles);
      }

      listArt.forEach(item => {
        if (String(item.id_article || item.article_id) === String(articleId)) {
          totalEntrees += parseInt(item.quantite || 0, 10);
        }
      });
    });

    let stockCalcule = Math.max(0, totalEntrees - totalSorties);

    if (commandeEnEdition) {
      const statutCmdActuel = (commandeEnEdition.statut || commandeEnEdition.statut_commande || '').trim().toUpperCase();
      const etaitEffectifLivre = statutCmdActuel === 'LIVRE' || statutCmdActuel === 'LIVRÉ';

      if (etaitEffectifLivre) {
        const lignesOrigine = (snapshotCommandeInitiale && snapshotCommandeInitiale.lignes) ? snapshotCommandeInitiale.lignes : (lignesCommandesMap[commandeEnEdition.id] || []);
        lignesOrigine.forEach(l => {
          if (String(l.id_article) === String(articleId)) {
            stockCalcule += Number(l.quantite || 0);
          }
        });
      }
    }

    return stockCalcule;
  };

  const recupererStockReelRPC = async (articleId, livreurNomParam = '') => {
    const livreurActuel = livreurNomParam || livreurAssigne;
    const estSuperviseurActuel = estUnSuperviseur(livreurActuel);
    const empIdCible = estSuperviseurActuel ? null : trouverIdEmplacementLivreur(livreurActuel);
    const partObj = partenaires.find(p => String(p.id) === String(idPartenaire));

    const depotCibleEffectif = (depotId && depotId !== 'AUCUN_DEPOT')
      ? depotId
      : (partObj?.id_depot || (depots.length > 0 ? depots[0]?.id : null));

    const stockLocal = calculerStockStrictLivreurMagasin(articleId, depotCibleEffectif, empIdCible);

    if (typeof window !== 'undefined' && !navigator.onLine) {
      return stockLocal;
    }

    try {
      const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
      const { data, error } = await localSync.avecTimeout(
        supabase.rpc('calculer_stock_reel', {
          p_article_id: String(articleId),
          p_entreprise_id: currentEntId,
          p_depot_id: (depotCibleEffectif && depotCibleEffectif !== 'AUCUN_DEPOT') ? depotCibleEffectif : null,
          p_emplacement_id: empIdCible
        }),
        4000
      );

      if (!error && data !== null && data !== undefined) {
        let stockRpc = parseInt(data, 10);
        if (!isNaN(stockRpc)) {
          if (commandeEnEdition) {
            const statutCmdActuel = (commandeEnEdition.statut || commandeEnEdition.statut_commande || '').trim().toUpperCase();
            const etaitEffectifLivre = statutCmdActuel === 'LIVRE' || statutCmdActuel === 'LIVRÉ';
            if (etaitEffectifLivre) {
              const lignesOrigine = (snapshotCommandeInitiale && snapshotCommandeInitiale.lignes) ? snapshotCommandeInitiale.lignes : (lignesCommandesMap[commandeEnEdition.id] || []);
              lignesOrigine.forEach(l => {
                if (String(l.id_article) === String(articleId)) {
                  stockRpc += Number(l.quantite || 0);
                }
              });
            }
          }
          return stockRpc;
        }
      }
    } catch (err) {}

    return stockLocal;
  };

  const executerChangementStatutRapide = async (cmd, nouveauStatut) => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const dateCmdNorm = normaliserDateISO(cmd.date_commande || dateDuJourStr);
    const estEnLigne = typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true;

    const statutActuelBrut = cmd.statut || cmd.statut_commande || 'EN ATTENTE';
    const statutActuelNorm = statutActuelBrut.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const nouveauStatutNorm = nouveauStatut.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

    if (statutActuelNorm === nouveauStatutNorm) return;

    if (!permissions.peut_modifier) {
      setModalDoublonMessage('Accès refusé : Votre profil ne dispose pas des droits de modification.');
      return;
    }

    setSauvegardeEnCours(true);
    try {
      const estLivreVerif = nouveauStatutNorm === 'LIVRE' || nouveauStatutNorm === 'LIVRÉ';
      const etaitDejaLivre = statutActuelNorm === 'LIVRE' || statutActuelNorm === 'LIVRÉ';

      const lignesCmd = lignesCommandesMap[cmd.id] || [];
      const partObj = partenaires.find(p => String(p.id) === String(cmd.id_partenaire));
      const estSansStockage = !partObj || (partObj.statut_stockage || partObj.statut || '').toString().trim().toUpperCase() === 'SANS_STOCKAGE';

      if (!estSansStockage && estLivreVerif && !etaitDejaLivre) {
        for (const item of lignesCmd) {
          const articleConcerne = articles.find(a => String(a.id_article) === String(item.id_article));
          const estSuiviArticle = articleConcerne ? (articleConcerne.suivi_stock ?? articleConcerne.Suivi_Stock ?? true) : true;

          if (estSuiviArticle !== false && estSuiviArticle !== 0) {
            const stockEmp = await recupererStockReelRPC(item.id_article, cmd.vendeur_livreur);
            if (stockEmp < item.quantite) {
              setModalDoublonMessage(`ACTION BLOQUÉE (RUPTURE DE STOCK) :\n\nStock insuffisant pour l'article "${item.designation}".\n(Stock disponible : ${stockEmp} | Quantité commandée : ${item.quantite})`);
              setSauvegardeEnCours(false);
              return;
            }
          }
        }
      }

      const payloadStatut = { id: cmd.id, id_entreprise: currentEntId, statut: nouveauStatut, statut_commande: nouveauStatut };
      let syncDifferee = !estEnLigne;

      if (estEnLigne) {
        const resUp = await localSync.avecTimeout(
          supabase
            .from('commandes_livraison_en_tete')
            .update({ statut: nouveauStatut, statut_commande: nouveauStatut })
            .eq('id', cmd.id),
          6000
        );
        if (resUp?.timeout || resUp?.error) {
          syncDifferee = true;
          localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_en_tete', payloadStatut, { idEntreprise: currentEntId });
        }
      } else {
        localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_en_tete', payloadStatut, { idEntreprise: currentEntId });
      }

      const commandesMaj = commandes.map(c => c.id === cmd.id ? { ...c, statut: nouveauStatut, statut_commande: nouveauStatut } : c);
      setCommandes(commandesMaj);
      localSync.sauvegarderDonneesLocales(`commandes_livraison_${currentEntId}`, commandesMaj);

      let nouveauxMouvements = [...mouvements];

      if (!estSansStockage && etaitDejaLivre && !estLivreVerif) {
        const estSuperviseurCmd = estUnSuperviseur(cmd.vendeur_livreur);
        const empIdTrouve = estSuperviseurCmd ? null : trouverIdEmplacementLivreur(cmd.vendeur_livreur);
        const depotRestitution = cmd.id_depot || (depotId !== 'AUCUN_DEPOT' ? depotId : (partObj?.id_depot || null));

        for (const item of lignesCmd) {
          const articleConcerne = articles.find(a => String(a.id_article) === String(item.id_article));
          const estSuiviArticle = articleConcerne ? (articleConcerne.suivi_stock ?? articleConcerne.Suivi_Stock ?? true) : true;

          if (estSuiviArticle !== false && estSuiviArticle !== 0) {
            const payloadRestitution = {
              id: `local_mvt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              id_entreprise: currentEntId,
              module: moduleActuel,
              type_mouvement: 'ENTREE',
              id_depot_source: null,
              id_emplacement_source: null,
              id_depot_destination: depotRestitution,
              id_emplacement_destination: empIdTrouve,
              id_article: String(item.id_article),
              quantite: Math.round(Number(item.quantite || 0)),
              motif_remarque: `RESTITUTION STOCK CHANGEMENT STATUT ${cmd.numero_commande}`,
              created_at: `${dateCmdNorm}T12:00:00`,
            };

            nouveauxMouvements.push(payloadRestitution);

            if (!syncDifferee && estEnLigne) {
              const resRestit = await localSync.avecTimeout(
                supabase.from('mouvements_stock').insert([payloadRestitution]),
                6000
              );
              if (resRestit?.timeout || resRestit?.error) {
                syncDifferee = true;
                localSync.ajouterFileAttente('UPSERT', 'mouvements_stock', payloadRestitution, { idEntreprise: currentEntId });
              }
            } else {
              localSync.ajouterFileAttente('UPSERT', 'mouvements_stock', payloadRestitution, { idEntreprise: currentEntId });
            }
          }
        }
      }

      if (!estSansStockage && estLivreVerif && !etaitDejaLivre) {
        const estSuperviseurCmd = estUnSuperviseur(cmd.vendeur_livreur);
        const empIdTrouve = estSuperviseurCmd ? null : trouverIdEmplacementLivreur(cmd.vendeur_livreur);
        const depotSourceMvt = cmd.id_depot || (depotId !== 'AUCUN_DEPOT' ? depotId : (partObj?.id_depot || (depots[0]?.id || null)));

        for (const item of lignesCmd) {
          const articleConcerne = articles.find(a => String(a.id_article) === String(item.id_article));
          const estSuiviArticle = articleConcerne ? (articleConcerne.suivi_stock ?? articleConcerne.Suivi_Stock ?? true) : true;

          if (estSuiviArticle !== false && estSuiviArticle !== 0) {
            const payloadMouvement = {
              id: `local_mvt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              id_entreprise: currentEntId,
              module: moduleActuel,
              type_mouvement: 'SORTIE',
              id_depot_source: depotSourceMvt,
              id_emplacement_source: empIdTrouve,
              id_depot_destination: null,
              id_article: String(item.id_article),
              quantite: Math.round(Number(item.quantite || 0)),
              motif_remarque: `LIVRAISON EFFECTIVE ${cmd.numero_commande} (${partObj ? (partObj.nom_fournisseur || partObj.nom) : ''})`,
              created_at: `${dateCmdNorm}T12:00:00`,
            };

            nouveauxMouvements.push(payloadMouvement);

            if (!syncDifferee && estEnLigne) {
              const resMvt = await localSync.avecTimeout(
                supabase.from('mouvements_stock').insert([payloadMouvement]),
                6000
              );
              if (resMvt?.timeout || resMvt?.error) {
                syncDifferee = true;
                localSync.ajouterFileAttente('UPSERT', 'mouvements_stock', payloadMouvement, { idEntreprise: currentEntId });
              }
            } else {
              localSync.ajouterFileAttente('UPSERT', 'mouvements_stock', payloadMouvement, { idEntreprise: currentEntId });
            }
          }
        }
      }

      setMouvements(nouveauxMouvements);
      localSync.sauvegarderDonneesLocales(`mouvements_stock_${currentEntId}`, nouveauxMouvements);
      rafraichirCompteurNonSynchro(currentEntId);

      if (syncDifferee) {
        setModalDoublonMessage(`Statut mis à jour en local (${nouveauStatut}). La synchronisation cloud s'effectuera automatiquement dès le rétablissement du réseau.`);
      }
    } catch (err) {
      setModalDoublonMessage('Erreur lors du changement de statut : ' + err.message);
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const changerStatutRapide = async (cmd, nouveauStatut) => {
    setCommandeSelectionneeStatut(null);
    await executerChangementStatutRapide(cmd, nouveauStatut);
  };

  const handleChangementPartenaire = (partenaireId, conserverNumero = false, lectureSeuleForcee = null) => {
    const estLectureSeule = lectureSeuleForcee !== null ? lectureSeuleForcee : documentEnLectureSeule;
    if (estLectureSeule) return;
    setIdPartenaire(partenaireId);
    if (!commandeEnEdition) setLignesSaisies([]);
    setStocksArticlesCache({});

    if (!conserverNumero) {
      calculerNumeroAutomatique(commandes, partenaireId, dateCommande);
    }

    if (!partenaireId) {
      setPartenaireSansStockage(false);
      setDepotId('AUCUN_DEPOT');
      return;
    }

    const partObj = partenaires.find(p => String(p.id) === String(partenaireId));
    if (partObj) {
      const statutStock = (partObj.statut_stockage || partObj.statut || '').toString().trim().toUpperCase();
      const sansStock = statutStock === 'SANS_STOCKAGE';

      setPartenaireSansStockage(Boolean(sansStock));

      if (sansStock && partObj.adresse && !conserverNumero) {
        setPointADepart(partObj.adresse);
      }

      const nomPartenaireClean = (partObj.nom_fournisseur || partObj.nom || '').trim().toUpperCase();
      const depotAssocie = depots.find(d => {
        const nomDep = (d.nom_depot || d.Nom_Depot || d.nom || '').trim().toUpperCase();
        return nomDep === nomPartenaireClean || String(d.id) === String(partObj.id_depot);
      });

      if (depotAssocie && !conserverNumero) {
        setDepotId(depotAssocie.id || depotAssocie.ID);
      } else if (partObj.id_depot && !conserverNumero) {
        setDepotId(partObj.id_depot);
      } else if (depots.length > 0 && !conserverNumero) {
        setDepotId(depots[0].id);
      } else if (!conserverNumero) {
        setDepotId('AUCUN_DEPOT');
      }
    } else {
      setPartenaireSansStockage(false);
      setDepotId('AUCUN_DEPOT');
    }

    if (!conserverNumero) {
      setTimeout(() => {
        if (inputNumeroClientRef.current) {
          inputNumeroClientRef.current.focus();
          inputNumeroClientRef.current.select();
        }
      }, 50);
    }
  };

  const handleChangementDate = (nouvelleDate) => {
    if (documentEnLectureSeule) {
      setModalDoublonMessage('Modification interdite : ce document est en consultation seule.');
      return;
    }
    if (!nouvelleDate) return;
    const dateNorm = normaliserDateISO(nouvelleDate);
    setDateCommande(dateNorm);
    calculerNumeroAutomatique(commandes, idPartenaire, dateNorm);
  };

  const handleChangementAdresse = (valeur) => {
    if (documentEnLectureSeule) return;
    setAdresseLivraison(valeur);
    const zoneCorrespondante = grilleTarifaire.find(
      t => (t.nom_zone || '').trim().toUpperCase() === valeur.trim().toUpperCase()
    );
    if (zoneCorrespondante) {
      setZoneGrilleSelectionnee(zoneCorrespondante.nom_zone);
      setFraisLivraisonSaisi(String(zoneCorrespondante.frais));
    }
  };

  const listeLivreursUniques = () => {
    const setLivreurs = new Set();
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';

    utilisateurs
      .filter(u => String(u.id_entreprise || '').trim() === String(currentEntId || '').trim())
      .forEach(u => {
        let nom = (u.nom_complet || u.nom_utilisateur || u.nom || u.prenom || u.name || '').trim().toUpperCase();
        if (!nom && u.email) nom = u.email.split('@')[0].toUpperCase();
        if (nom) setLivreurs.add(nom);
      });

    emplacements
      .filter(e => String(e.id_entreprise || '').trim() === String(currentEntId || '').trim())
      .forEach(e => {
        let nomEmp = (e.nom_emplacement || e.responsable_emplacement || '').trim().toUpperCase();
        if (nomEmp) setLivreurs.add(nomEmp);
      });

    return Array.from(setLivreurs).sort();
  };

  const partenairesFiltres = partenaires.filter(p => {
    const nom = (p.nom_fournisseur || p.nom || '').toLowerCase();
    return nom.includes(recherchePartenaireInput.toLowerCase());
  });

  const filtrePartenairesFiltres = partenaires.filter(p => {
    const nom = (p.nom_fournisseur || p.nom || '').toLowerCase();
    return nom.includes(rechercheFiltrePartenaireInput.toLowerCase());
  });

  const rapportPartenairesFiltres = partenaires.filter(p => {
    const nom = (p.nom_fournisseur || p.nom || '').toLowerCase();
    return nom.includes(rechercheRapportPartenaireInput.toLowerCase());
  });

  const livreursFiltres = listeLivreursUniques().filter(l => l.toLowerCase().includes(rechercheLivreurInput.toLowerCase()));
  const filtreLivreursFiltres = listeLivreursUniques().filter(l => l.toLowerCase().includes(rechercheFiltreLivreurInput.toLowerCase()));
  const rapportLivreursFiltres = listeLivreursUniques().filter(l => l.toLowerCase().includes(rechercheRapportLivreurInput.toLowerCase()));
  const clotureLivreursFiltres = listeLivreursUniques().filter(l => l.toLowerCase().includes(rechercheClotureLivreurInput.toLowerCase()));

  const articlesFiltres = articles.filter((a) => {
    const designation = (a.Designation || a.designation || a.nom || '').toUpperCase();
    const matchNom = designation.includes(rechercheArticleInput.toUpperCase());

    if (!idPartenaire) return false;

    const estSuivi = a.suivi_stock ?? a.Suivi_Stock ?? true;
    if (estSuivi === false || estSuivi === 0) {
      return matchNom;
    }

    const partObj = partenaires.find(p => String(p.id) === String(idPartenaire));
    if (!partObj) return false;

    const artPartId = String(a.id_partenaire || a.id_fournisseur || a.partenaire_id || a.fournisseur_id || '').trim();
    const artDepotId = String(a.id_depot || a.depot_id || '').trim();

    const partDepotId = String(partObj.id_depot || '').trim();
    const nomPartenaireClean = (partObj.nom_fournisseur || partObj.nom || '').trim().toUpperCase();

    const depotAssocie = depots.find(d => {
      const nomDep = (d.nom_depot || d.Nom_Depot || d.nom || '').trim().toUpperCase();
      return nomDep === nomPartenaireClean || String(d.id) === partDepotId;
    });
    const depotAssocieId = depotAssocie ? String(depotAssocie.id || '').trim() : '';

    let matchPartenaire = false;

    if (artPartId && artPartId === String(idPartenaire)) {
      matchPartenaire = true;
    } else if (artDepotId && (artDepotId === partDepotId || (depotAssocieId && artDepotId === depotAssocieId))) {
      matchPartenaire = true;
    } else {
      const dejaMouvementeParPartenaire = commandes.some(c => {
        if (String(c.id_partenaire) !== String(idPartenaire)) return false;
        const lignesCmd = lignesCommandesMap[c.id] || [];
        return lignesCmd.some(l => String(l.id_article) === String(a.id_article));
      });

      if (dejaMouvementeParPartenaire) {
        matchPartenaire = true;
      } else {
        const mvtStockPartenaire = mouvements.some(m => {
          if (String(m.id_article) !== String(a.id_article)) return false;
          const mDepotSrc = String(m.id_depot_source || '');
          const mDepotDest = String(m.id_depot_destination || '');
          return (partDepotId && (mDepotSrc === partDepotId || mDepotDest === partDepotId)) ||
                 (depotAssocieId && (mDepotSrc === depotAssocieId || mDepotDest === depotAssocieId));
        });
        if (mvtStockPartenaire) {
          matchPartenaire = true;
        }
      }
    }

    return matchNom && matchPartenaire;
  });

  const partObjActive = partenaires.find(p => String(p.id) === String(idPartenaire));
  const depotValideEffectif = (depotId && depotId !== 'AUCUN_DEPOT') || (partObjActive && partObjActive.id_depot);

  const dateSaisieEstAnterieureEtAutorisee = true;

  const livreurNorm = (livreurAssigne || '').trim().toUpperCase();
  const livreurEstRenseigne = Boolean(livreurNorm && livreurNorm !== 'TOUS' && livreurNorm !== 'NON ASSIGNÉ');

  const enteteValide = livreurEstRenseigne && (partenaireSansStockage
    ? (idPartenaire && numeroClient.trim().length === 9 && numeroCommande.trim() !== '' && montantSaisi !== '' && pointADepart.trim() !== '' && adresseLivraison.trim() !== '')
    : (idPartenaire && numeroClient.trim().length === 9 && numeroCommande.trim() !== '' && montantSaisi !== '' && adresseLivraison.trim() !== '' && Boolean(depotValideEffectif)));

  const panierValidePourValidation = partenaireSansStockage || lignesSaisies.length > 0;

  const aEteModifie = (() => {
    if (!commandeEnEdition || !snapshotCommandeInitiale) return true;
    if (dateCommande !== snapshotCommandeInitiale.dateCommande) return true;
    if (String(idPartenaire) !== String(snapshotCommandeInitiale.idPartenaire)) return true;
    if (numeroCommande.trim() !== snapshotCommandeInitiale.numeroCommande.trim()) return true;
    if (numeroClient.trim() !== snapshotCommandeInitiale.numeroClient.trim()) return true;
    if (adresseLivraison.trim().toUpperCase() !== snapshotCommandeInitiale.adresseLivraison.trim().toUpperCase()) return true;
    if (parseFloat(montantSaisi || 0) !== parseFloat(snapshotCommandeInitiale.montantSaisi || 0)) return true;
    if (pointADepart.trim().toUpperCase() !== snapshotCommandeInitiale.pointADepart.trim().toUpperCase()) return true;
    if (natureColis.trim().toUpperCase() !== snapshotCommandeInitiale.natureColis.trim().toUpperCase()) return true;
    if (parseFloat(fraisLivraisonSaisi || 0) !== parseFloat(snapshotCommandeInitiale.fraisLivraisonSaisi || 0)) return true;
    if ((livreurAssigne || '').trim().toUpperCase() !== (snapshotCommandeInitiale.livreurAssigne || '').trim().toUpperCase()) return true;
    if ((statutCommandeSaisi || '').trim().toUpperCase() !== (snapshotCommandeInitiale.statutCommandeSaisi || '').trim().toUpperCase()) return true;

    const lignesActuelles = lignesSaisies || [];
    const lignesInit = snapshotCommandeInitiale.lignes || [];
    if (lignesActuelles.length !== lignesInit.length) return true;

    const mapInit = {};
    lignesInit.forEach(l => { mapInit[l.id_article] = l.quantite; });
    for (const l of lignesActuelles) {
      if (mapInit[l.id_article] === undefined) return true;
      if (Number(mapInit[l.id_article]) !== Number(l.quantite)) return true;
    }

    return false;
  })();

  const napGlobal = parseFloat(montantSaisi) || 0;

  const validerEnteteEtOuvrirPanier = async () => {
    if (documentEnLectureSeule || validationEnteteEnCours) return;

    const dateNormalisee = normaliserDateISO(dateCommande);

    if (!permissions.peut_creer) {
      setModalDoublonMessage('Accès refusé : Votre profil ne dispose pas des droits de création.');
      return;
    }

    if (!livreurEstRenseigne) {
      setModalDoublonMessage('La sélection du livreur est obligatoire avant de continuer.');
      return;
    }

    if (!numeroClient.trim() || numeroClient.trim().length !== 9) {
      setModalDoublonMessage('Le numéro du client est obligatoire et doit comporter exactement 9 caractères.');
      if (inputNumeroClientRef.current) {
        inputNumeroClientRef.current.focus();
        inputNumeroClientRef.current.select();
      }
      return;
    }

    if (!numeroCommande.trim() || !idPartenaire || montantSaisi === '' || !adresseLivraison.trim()) {
      setModalDoublonMessage("Veuillez d'abord remplir tous les champs obligatoires de l'en-tête.");
      return;
    }

    const partObj = partenaires.find(p => String(p.id) === String(idPartenaire));
    const depotSourceEffectif = (depotId && depotId !== 'AUCUN_DEPOT') ? depotId : (partObj?.id_depot || null);

    if (!partenaireSansStockage && !depotSourceEffectif) {
      setModalDoublonMessage('ACTION BLOQUÉE : Veuillez sélectionner obligatoirement un dépôt d’origine ou associer un dépôt au partenaire.');
      return;
    }

    const numeroComplet = `CMD-${numeroCommande.trim().toUpperCase()}`;

    if (!commandeEnEdition) {
      const doublonLocal = commandes.find(c =>
        (c.numero_commande || '').trim().toUpperCase() === numeroComplet &&
        c.date_commande === dateNormalisee &&
        String(c.id_partenaire) === String(idPartenaire)
      );

      if (doublonLocal) {
        setModalDoublonMessage(`Cette commande (${numeroComplet}) existe déjà pour ce partenaire à la date du ${formaterDateEnFrancais(dateNormalisee)}.`);
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
          const { data: doublonCloud } = await localSync.avecTimeout(
            supabase
              .from('commandes_livraison_en_tete')
              .select('id')
              .eq('id_entreprise', currentEntId)
              .eq('module', moduleActuel)
              .eq('numero_commande', numeroComplet)
              .eq('date_commande', dateNormalisee)
              .eq('id_partenaire', idPartenaire)
              .maybeSingle(),
            4000
          );

          if (doublonCloud) {
            setModalDoublonMessage(`DOUBLE SÉCURITÉ : La commande (${numeroComplet}) est déjà enregistrée en base de données pour ce partenaire à cette date.`);
            return;
          }
        } catch (err) {}
      }
    }

    setModalPanierOuverte(true);
  };

  const ajouterArticleAuPanier = async (artObj) => {
    if (documentEnLectureSeule) return;
    if (!livreurEstRenseigne) {
      setModalDoublonMessage('La sélection du livreur est obligatoire.');
      return;
    }
    if (!numeroClient.trim() || numeroClient.trim().length !== 9) {
      setModalDoublonMessage('Veuillez saisir un numéro de client valide à exactement 9 chiffres.');
      if (inputNumeroClientRef.current) {
        inputNumeroClientRef.current.focus();
        inputNumeroClientRef.current.select();
      }
      return;
    }

    if (!enteteValide) {
      setModalDoublonMessage("Veuillez d'abord remplir tous les champs obligatoires avant d'ajouter des articles.");
      return;
    }

    const idArt = artObj.id_article;
    const estSuivi = artObj.suivi_stock ?? artObj.Suivi_Stock ?? true;
    let stockDisp = 999999;

    if (estSuivi !== false && estSuivi !== 0) {
      stockDisp = await recupererStockReelRPC(idArt, livreurAssigne);
      if (stockDisp <= 0) {
        setModalDoublonMessage('Cet article est épuisé ou indisponible pour ce dépôt/livreur.');
        return;
      }
    }

    const designation = (artObj.Designation || artObj.designation || artObj.nom || '').toUpperCase();
    const prixVente = Number(artObj.Prix_Vente || artObj.prix_vente || artObj.p_v || artObj.prix_unitaire || 0);

    const ligneExistante = lignesSaisies.find(l => String(l.id_article) === String(idArt));
    if (ligneExistante) {
      if (estSuivi !== false && estSuivi !== 0 && (ligneExistante.quantite + 1 > stockDisp)) {
        setModalDoublonMessage(`Quantité supérieure au stock disponible (${stockDisp}) !`);
        return;
      }
      setLignesSaisies(lignesSaisies.map(l =>
        String(l.id_article) === String(idArt)
          ? { ...l, quantite: l.quantite + 1 }
          : l
      ));
    } else {
      setLignesSaisies([
        ...lignesSaisies,
        {
          id_article: idArt,
          designation,
          quantite: 1,
          prix_unitaire: prixVente,
          stock_dispo: stockDisp
        }
      ]);
    }
  };

  const modifierQuantiteLigne = async (index, delta) => {
    if (documentEnLectureSeule) return;
    const nouvellesLignes = [...lignesSaisies];
    const nouvelleQte = nouvellesLignes[index].quantite + delta;
    if (nouvelleQte <= 0) {
      setLignesSaisies(nouvellesLignes.filter((_, i) => i !== index));
    } else {
      const artId = nouvellesLignes[index].id_article;
      const articleConcerne = articles.find(a => String(a.id_article) === String(artId));
      const estSuivi = articleConcerne ? (articleConcerne.suivi_stock ?? articleConcerne.Suivi_Stock ?? true) : true;

      if (estSuivi !== false && estSuivi !== 0) {
        const stockDisp = await recupererStockReelRPC(artId, livreurAssigne);
        if (nouvelleQte > stockDisp) {
          setModalDoublonMessage(`Quantité supérieure au stock disponible (${stockDisp}) !`);
          return;
        }
      }

      nouvellesLignes[index].quantite = nouvelleQte;
      setLignesSaisies(nouvellesLignes);
    }
  };

  const supprimerLignePanier = (index) => {
    if (documentEnLectureSeule) return;
    setLignesSaisies(lignesSaisies.filter((_, i) => i !== index));
  };

  const ouvrirCommandePourModification = async (cmd) => {
    const dateCmdStr = normaliserDateISO(cmd.date_commande || dateDuJourStr);
    setDocumentEnLectureSeule(false);

    setCommandeEnEdition(cmd);
    setNumeroCommande(cmd.numero_commande ? cmd.numero_commande.replace('CMD-', '') : '1');
    setDateCommande(dateCmdStr);
    setIdPartenaire(cmd.id_partenaire || '');
    setDepotId(cmd.id_depot || 'AUCUN_DEPOT');
    setMontantSaisi(cmd.montant_commande !== undefined && cmd.montant_commande !== null ? String(cmd.montant_commande) : '0');
    setPointADepart(cmd.point_a || '');
    setAdresseLivraison(cmd.adresse_livraison || '');
    setNumeroClient(cmd.numero_client || '');
    setNatureColis(cmd.nature_colis || '');
    setZoneGrilleSelectionnee(cmd.zone_effective_livraison || cmd.adresse_livraison || '');
    setFraisLivraisonSaisi(cmd.frais_livraison !== undefined && cmd.frais_livraison !== null ? String(cmd.frais_livraison) : '');
    setLivreurAssigne(cmd.vendeur_livreur || '');
    setStatutCommandeSaisi(cmd.statut || cmd.statut_commande || 'LIVRÉ');
    setStocksArticlesCache({});

    if (cmd.id_partenaire) {
      handleChangementPartenaire(cmd.id_partenaire, true, false);
      if (cmd.id_depot) setDepotId(cmd.id_depot);
    }

    let lignesInit = lignesCommandesMap[cmd.id] || [];
    if (lignesInit.length === 0 && typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        const { data: resLignes } = await localSync.avecTimeout(
          supabase
            .from('commandes_livraison_lignes')
            .select('*')
            .eq('id_commande', cmd.id),
          4000
        );
        if (resLignes && resLignes.length > 0) {
          lignesInit = resLignes;
          setLignesCommandesMap(prev => ({ ...prev, [cmd.id]: resLignes }));
        }
      } catch (e) {}
    }

    setLignesSaisies(lignesInit);

    const numClean = cmd.numero_commande ? cmd.numero_commande.replace('CMD-', '') : '1';
    setSnapshotCommandeInitiale({
      dateCommande: dateCmdStr,
      idPartenaire: cmd.id_partenaire || '',
      numeroCommande: numClean,
      numeroClient: cmd.numero_client || '',
      adresseLivraison: cmd.adresse_livraison || '',
      montantSaisi: cmd.montant_commande !== undefined && cmd.montant_commande !== null ? String(cmd.montant_commande) : '0',
      pointADepart: cmd.point_a || '',
      natureColis: cmd.nature_colis || '',
      fraisLivraisonSaisi: cmd.frais_livraison !== undefined && cmd.frais_livraison !== null ? String(cmd.frais_livraison) : '',
      livreurAssigne: cmd.vendeur_livreur || '',
      statutCommandeSaisi: cmd.statut || cmd.statut_commande || 'LIVRÉ',
      lignes: lignesInit
    });

    setVueActive('CREATION');
  };

  const supprimerCommandeActuelle = async () => {
    if (!commandeEnEdition || sauvegardeEnCours || documentEnLectureSeule) return;

    if (!permissions.peut_supprimer) {
      setModalDoublonMessage('Accès refusé : Votre profil ne dispose pas des droits de suppression.');
      return;
    }

    setModalConfirmationSuppressionOuverte(true);
  };

  const confirmerSuppressionCommande = async () => {
    if (!commandeEnEdition || sauvegardeEnCours) return;
    setModalConfirmationSuppressionOuverte(false);
    setSauvegardeEnCours(true);

    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const estEnLigne = typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true;
    const cmdId = commandeEnEdition.id;
    const numeroComplet = commandeEnEdition.numero_commande;

    try {
      const commandesMaj = commandes.filter(c => c.id !== cmdId);
      setCommandes(commandesMaj);
      localSync.sauvegarderDonneesLocales(`commandes_livraison_${currentEntId}`, commandesMaj);

      const mapLignesMaj = { ...lignesCommandesMap };
      delete mapLignesMaj[cmdId];
      setLignesCommandesMap(mapLignesMaj);
      localSync.sauvegarderDonneesLocales(`lignes_commandes_${currentEntId}`, mapLignesMaj);

      const mouvementsMaj = mouvements.filter(m => !(m.motif_remarque && m.motif_remarque.includes(numeroComplet)));
      setMouvements(mouvementsMaj);
      localSync.sauvegarderDonneesLocales(`mouvements_stock_${currentEntId}`, mouvementsMaj);

      const estIdLocal = String(cmdId).startsWith('local_') || String(cmdId).startsWith('temp_');
      if (!estIdLocal) {
        if (estEnLigne) {
          const resEntete = await localSync.avecTimeout(
            supabase.from('commandes_livraison_en_tete').delete().eq('id', cmdId),
            6000
          );
          if (resEntete?.timeout || resEntete?.error) {
            localSync.ajouterFileAttente('DELETE', 'commandes_livraison_en_tete', { id: cmdId }, { idEntreprise: currentEntId });
          }
          await localSync.avecTimeout(
            supabase.from('commandes_livraison_lignes').delete().eq('id_commande', cmdId),
            6000
          );
          if (numeroComplet) {
            await localSync.avecTimeout(
              supabase
                .from('mouvements_stock')
                .delete()
                .eq('id_entreprise', currentEntId)
                .eq('module', moduleActuel)
                .ilike('motif_remarque', `LIVRAISON EFFECTIVE ${numeroComplet} (%`),
              6000
            );
          }
        } else {
          localSync.ajouterFileAttente('DELETE', 'commandes_livraison_en_tete', { id: cmdId }, { idEntreprise: currentEntId });
          localSync.ajouterFileAttente('DELETE', 'commandes_livraison_lignes', { id_commande: cmdId }, { idEntreprise: currentEntId });
        }
      }

      rafraichirCompteurNonSynchro(currentEntId);

      setModalDoublonMessage(
        estEnLigne
          ? 'Commande et mouvements de stock associés supprimés avec succès.'
          : 'Commande supprimée en local. La suppression cloud sera synchronisée au retour du réseau.'
      );
      setNumeroCommande('1');
      setIdPartenaire('');
      setDepotId('AUCUN_DEPOT');
      setPartenaireSansStockage(false);
      setPointADepart('');
      setNumeroClient('');
      setNatureColis('');
      setLignesSaisies([]);
      setMontantSaisi('');
      setAdresseLivraison('');
      setZoneGrilleSelectionnee('');
      setFraisLivraisonSaisi('');
      setLivreurAssigne('');
      setStatutCommandeSaisi('LIVRÉ');
      setCommandeEnEdition(null);
      setSnapshotCommandeInitiale(null);
      setDocumentEnLectureSeule(false);
      setStocksArticlesCache({});
      setVueActive('LISTE');
      if (estEnLigne) {
        await chargerDonnees(nombreMaxServeur);
      }
    } catch (err) {
      setModalDoublonMessage('Erreur lors de la suppression : ' + err.message);
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const sauvegarderCommande = async (e) => {
    if (e) e.preventDefault();
    if (sauvegardeEnCours || documentEnLectureSeule) return;

    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const dateNormalisee = normaliserDateISO(dateCommande);
    const estEnLigne = typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true;

    if (commandeEnEdition && !permissions.peut_modifier) {
      setModalDoublonMessage('Accès refusé : Votre profil ne dispose pas des droits de modification.');
      return;
    }
    if (!commandeEnEdition && !permissions.peut_creer) {
      setModalDoublonMessage('Accès refusé : Votre profil ne dispose pas des droits de création.');
      return;
    }

    if (!livreurEstRenseigne) {
      setModalDoublonMessage('La sélection du livreur est obligatoire pour valider la commande.');
      return;
    }

    if (!numeroClient.trim() || numeroClient.trim().length !== 9) {
      setModalDoublonMessage('Le numéro du client est obligatoire et doit comporter exactement 9 caractères.');
      if (inputNumeroClientRef.current) {
        inputNumeroClientRef.current.focus();
        inputNumeroClientRef.current.select();
      }
      return;
    }

    if (!numeroCommande.trim() || !idPartenaire || montantSaisi === '' || !adresseLivraison.trim()) {
      setModalDoublonMessage('Veuillez remplir tous les champs obligatoires.');
      return;
    }

    const partObj = partenaires.find(p => String(p.id) === String(idPartenaire));
    const depotSourceEffectif = (depotId && depotId !== 'AUCUN_DEPOT') ? depotId : (partObj?.id_depot || null);

    if (!partenaireSansStockage && !depotSourceEffectif) {
      setModalDoublonMessage('ACTION BLOQUÉE : Veuillez sélectionner obligatoirement un dépôt d’origine ou associer un dépôt au partenaire.');
      return;
    }

    if (partenaireSansStockage && !pointADepart.trim()) {
      setModalDoublonMessage('Pour un partenaire sans stockage, veuillez préciser le Point A.');
      return;
    }

    if (!partenaireSansStockage && lignesSaisies.length === 0) {
      setModalDoublonMessage('Le panier est vide. Veuillez ajouter au moins un article.');
      return;
    }

    setSauvegardeEnCours(true);
    try {
      const numeroComplet = `CMD-${numeroCommande.trim().toUpperCase()}`;

      if (!commandeEnEdition) {
        const doublonTrouve = commandes.find(c =>
          (c.numero_commande || '').trim().toUpperCase() === numeroComplet &&
          c.date_commande === dateNormalisee &&
          String(c.id_partenaire) === String(idPartenaire)
        );

        if (doublonTrouve) {
          setModalDoublonMessage(`Cette commande (${numeroComplet}) a déjà été créée pour ce partenaire à la date du ${formaterDateEnFrancais(dateNormalisee)}.`);
          setSauvegardeEnCours(false);
          return;
        }
      }

      const statutNormVerif = (statutCommandeSaisi || '').trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const estLivreVerif = statutNormVerif === 'LIVRE' || statutNormVerif === 'LIVRÉ';
      const depotSourceMvt = depotSourceEffectif;

      if (!partenaireSansStockage && estLivreVerif) {
        for (const item of lignesSaisies) {
          const articleConcerne = articles.find(a => String(a.id_article) === String(item.id_article));
          const estSuiviArticle = articleConcerne ? (articleConcerne.suivi_stock ?? articleConcerne.Suivi_Stock ?? true) : true;

          if (estSuiviArticle !== false && estSuiviArticle !== 0) {
            const stockEmp = await recupererStockReelRPC(item.id_article, livreurAssigne);
            if (stockEmp < item.quantite) {
              setModalDoublonMessage(`ACTION BLOQUÉE (RUPTURE DE STOCK) :\n\nStock insuffisant pour l'article "${item.designation}".\n(Stock disponible : ${stockEmp} | Quantité commandée : ${item.quantite})`);
              setSauvegardeEnCours(false);
              return;
            }
          }
        }
      }

      const emailActif = Array.from(obtenirEmailsConnectes())[0] || emailUtilisateurConnecte || '';
      const roleActif = estSuperAdministrateurActif()
        ? 'SUPER ADMINISTRATEUR'
        : (estAdministrateurActif() ? 'ADMINISTRATEUR' : '');

      const utilisateurSaisieActif = await resoudreUtilisateurSaisie();
      const idCommandeEffectif = commandeEnEdition ? commandeEnEdition.id : `local_cmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      const payloadEnTete = {
        id: commandeEnEdition ? commandeEnEdition.id : null,
        id_entreprise: currentEntId,
        module: moduleActuel,
        numero_commande: numeroComplet,
        date_commande: dateNormalisee,
        id_partenaire: idPartenaire,
        nom_partenaire: partObj ? (partObj.nom_fournisseur || partObj.nom) : '',
        id_depot: depotSourceMvt,
        montant_commande: napGlobal,
        point_a: partenaireSansStockage ? pointADepart : null,
        adresse_livraison: adresseLivraison,
        numero_client: numeroClient.trim(),
        nature_colis: partenaireSansStockage ? natureColis : null,
        zone_effective_livraison: zoneGrilleSelectionnee || adresseLivraison,
        frais_livraison: parseFloat(fraisLivraisonSaisi) || 0,
        vendeur_livreur: livreurAssigne,
        statut: statutCommandeSaisi,
        statut_commande: statutCommandeSaisi,
        utilisateur_saisie: utilisateurSaisieActif,
        email_utilisateur: emailActif,
        role_utilisateur: roleActif
      };

      const payloadLignes = partenaireSansStockage ? [] : lignesSaisies.map(l => ({
        id_article: String(l.id_article),
        designation: l.designation,
        quantite: Number(l.quantite || 0),
        prix_unitaire: Number(l.prix_unitaire || 0)
      }));

      const commandeLocaleObj = {
        ...payloadEnTete,
        id: idCommandeEffectif,
        created_at: commandeEnEdition?.created_at || new Date().toISOString(),
        _horsLigne: !estEnLigne,
      };

      const commandesMaj = commandeEnEdition
        ? commandes.map(c => c.id === commandeEnEdition.id ? commandeLocaleObj : c)
        : [commandeLocaleObj, ...commandes];

      setCommandes(commandesMaj);
      localSync.sauvegarderDonneesLocales(`commandes_livraison_${currentEntId}`, commandesMaj);

      const lignesMapMaj = {
        ...lignesCommandesMap,
        [idCommandeEffectif]: payloadLignes.map((l, idx) => ({
          id: `local_ligne_${Date.now()}_${idx}`,
          id_commande: idCommandeEffectif,
          ...l,
        })),
      };
      setLignesCommandesMap(lignesMapMaj);
      localSync.sauvegarderDonneesLocales(`lignes_commandes_${currentEntId}`, lignesMapMaj);

      const nouveauxMouvements = [...mouvements];
      const mouvementsAInserer = [];

      if (!partenaireSansStockage && estLivreVerif) {
        const estSuperviseurCmd = estUnSuperviseur(livreurAssigne);
        const empIdTrouve = estSuperviseurCmd ? null : trouverIdEmplacementLivreur(livreurAssigne);

        for (const item of lignesSaisies) {
          const articleConcerne = articles.find(a => String(a.id_article) === String(item.id_article));
          const estSuiviArticle = articleConcerne ? (articleConcerne.suivi_stock ?? articleConcerne.Suivi_Stock ?? true) : true;

          if (estSuiviArticle !== false && estSuiviArticle !== 0) {
            const payloadMouvement = {
              id: `local_mvt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              id_entreprise: currentEntId,
              module: moduleActuel,
              type_mouvement: 'SORTIE',
              id_depot_source: depotSourceMvt,
              id_emplacement_source: empIdTrouve,
              id_depot_destination: null,
              id_article: String(item.id_article),
              quantite: Math.round(Number(item.quantite || 0)),
              motif_remarque: `LIVRAISON EFFECTIVE ${numeroComplet} (${partObj ? (partObj.nom_fournisseur || partObj.nom) : ''})`,
              created_at: `${dateNormalisee}T12:00:00`,
            };
            mouvementsAInserer.push(payloadMouvement);
            nouveauxMouvements.push(payloadMouvement);
          }
        }
      }

      setMouvements(nouveauxMouvements);
      localSync.sauvegarderDonneesLocales(`mouvements_stock_${currentEntId}`, nouveauxMouvements);

      if (estEnLigne) {
        const resRpc = await localSync.avecTimeout(
          supabase.rpc('sauvegarder_commande_livraison_atomique', {
            p_commande: payloadEnTete,
            p_lignes: payloadLignes,
            p_admin_email: emailActif,
            p_bypass_verrouillage_journee: true
          }),
          8000
        );

        const rpcErr = resRpc?.error || (resRpc?.data && resRpc.data.success === false ? new Error(resRpc.data.error || 'Erreur sauvegarde') : null);
        if (resRpc?.timeout || rpcErr) {
          localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_en_tete', commandeLocaleObj, { idEntreprise: currentEntId });
          if (payloadLignes.length > 0) {
            localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_lignes', lignesMapMaj[idCommandeEffectif], { idEntreprise: currentEntId });
          }
          mouvementsAInserer.forEach((mvt) => {
            localSync.ajouterFileAttente('UPSERT', 'mouvements_stock', mvt, { idEntreprise: currentEntId });
          });
        } else {
          if (commandeEnEdition) {
            await localSync.avecTimeout(
              supabase
                .from('mouvements_stock')
                .delete()
                .eq('id_entreprise', currentEntId)
                .eq('module', moduleActuel)
                .ilike('motif_remarque', `LIVRAISON EFFECTIVE ${numeroComplet} (%`),
              6000
            );
          }
          if (mouvementsAInserer.length > 0) {
            const resMvt = await localSync.avecTimeout(
              supabase.from('mouvements_stock').insert(mouvementsAInserer),
              6000
            );
            if (resMvt?.timeout || resMvt?.error) {
              mouvementsAInserer.forEach((mvt) => {
                localSync.ajouterFileAttente('UPSERT', 'mouvements_stock', mvt, { idEntreprise: currentEntId });
              });
            }
          }
        }
      } else {
        localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_en_tete', commandeLocaleObj, { idEntreprise: currentEntId });
        if (payloadLignes.length > 0) {
          localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_lignes', lignesMapMaj[idCommandeEffectif], { idEntreprise: currentEntId });
        }
        mouvementsAInserer.forEach((mvt) => {
          localSync.ajouterFileAttente('UPSERT', 'mouvements_stock', mvt, { idEntreprise: currentEntId });
        });
      }

      // S'assure que la liste affiche immédiatement et conserve la commande même si des filtres de date sont actifs
      if (dateNormalisee < filtreDateDebut) {
        setFiltreDateDebut(dateNormalisee);
      }
      if (dateNormalisee > filtreDateFin) {
        setFiltreDateFin(dateNormalisee);
      }
      if (filtreStatut) {
        const statutNormCmd = (statutCommandeSaisi || 'LIVRÉ').trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const filtreNorm = filtreStatut.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (statutNormCmd !== filtreNorm) {
          setFiltreStatut('');
        }
      }

      rafraichirCompteurNonSynchro(currentEntId);
      setModalConfirmationOuverte(false);
      setModalPostSuccesOuverte(true);

      if (estEnLigne && (typeof localSync.compterFileAttente === 'function' ? localSync.compterFileAttente(currentEntId) : 0) === 0) {
        await chargerDonnees(nombreMaxServeur);
      }
    } catch (err) {
      setModalDoublonMessage('Erreur technique : ' + (err.message || err));
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const commandesFiltrees = commandes.filter((cmd) => {
    let matchPartenaire = true;
    let matchLivreur = true;
    let matchZone = true;
    let matchDate = true;
    let matchStatut = true;

    const cmdDateNorm = normaliserDateISO(cmd.date_commande);

    if (filtrePartenaire) {
      matchPartenaire = String(cmd.id_partenaire) === String(filtrePartenaire);
    }
    if (filtreLivreur) {
      matchLivreur = (cmd.vendeur_livreur || '').trim().toUpperCase() === filtreLivreur.trim().toUpperCase();
    }
    if (filtreZone) {
      const zoneCmd = (cmd.zone_effective_livraison || cmd.adresse_livraison || '').trim().toUpperCase();
      matchZone = zoneCmd === filtreZone.trim().toUpperCase() || zoneCmd.includes(filtreZone.trim().toUpperCase());
    }
    if (filtreDateDebut && filtreDateFin) {
      matchDate = cmdDateNorm >= filtreDateDebut && cmdDateNorm <= filtreDateFin;
    } else if (filtreDateDebut) {
      matchDate = cmdDateNorm >= filtreDateDebut;
    } else if (filtreDateFin) {
      matchDate = cmdDateNorm <= filtreDateFin;
    }
    if (filtreStatut) {
      const statutCMDReel = (cmd.statut || cmd.statut_commande || 'LIVRÉ').trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const filtreStatutNorm = filtreStatut.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      matchStatut = statutCMDReel === filtreStatutNorm;
    }

    return matchPartenaire && matchLivreur && matchZone && matchDate && matchStatut;
  }).sort((a, b) => {
    const partA = (a.nom_partenaire || '').toUpperCase();
    const partB = (b.nom_partenaire || '').toUpperCase();
    if (partA !== partB) {
      return partA.localeCompare(partB);
    }

    const extraireNumero = (numStr) => {
      if (!numStr) return 0;
      const match = numStr.match(/\d+/);
      return match ? parseInt(match[0], 10) : 0;
    };

    const numA = extraireNumero(a.numero_commande);
    const numB = extraireNumero(b.numero_commande);
    return numA - numB;
  });

  const commandesAffichees = commandesFiltrees.slice(0, limiteCommandes);

  const commandesRapport = commandes.filter((cmd) => {
    const statutBrut = cmd.statut || cmd.statut_commande || '';
    const statutCmd = (statutBrut).trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (statutCmd !== 'LIVRE') return false;

    let matchIntervalle = true;
    let matchLivreur = true;
    let matchPartenaire = true;

    const cmdDateNorm = normaliserDateISO(cmd.date_commande);

    if (rapportDateDebut && rapportDateFin) {
      matchIntervalle = cmdDateNorm >= rapportDateDebut && cmdDateNorm <= rapportDateFin;
    } else if (rapportDateDebut) {
      matchIntervalle = cmdDateNorm >= rapportDateDebut;
    } else if (rapportDateFin) {
      matchIntervalle = cmdDateNorm <= rapportDateFin;
    }

    if (rapportLivreur) {
      matchLivreur = (cmd.vendeur_livreur || '').trim().toUpperCase() === rapportLivreur.trim().toUpperCase();
    }
    if (rapportPartenaire) {
      matchPartenaire = String(cmd.id_partenaire) === String(rapportPartenaire);
    }

    return matchIntervalle && matchLivreur && matchPartenaire;
  });

  const commandesClotureToutesJournee = commandes.filter((cmd) => {
    const statutBrut = cmd.statut || cmd.statut_commande || '';
    const statutCmd = (statutBrut).trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (statutCmd !== 'LIVRE') return false;

    let matchIntervalle = true;
    let matchLivreur = true;

    const dateCmdStr = normaliserDateISO(cmd.date_commande);

    if (clotureDateDebut && clotureDateFin) {
      matchIntervalle = dateCmdStr >= clotureDateDebut && dateCmdStr <= clotureDateFin;
    } else if (clotureDateDebut) {
      matchIntervalle = dateCmdStr >= clotureDateDebut;
    } else if (clotureDateFin) {
      matchIntervalle = dateCmdStr <= clotureDateFin;
    }

    if (clotureLivreur) {
      const livreurCmd = (cmd.vendeur_livreur || '').trim().toUpperCase();
      const livreurFiltre = clotureLivreur.trim().toUpperCase();
      matchLivreur = livreurCmd === livreurFiltre || livreurCmd.includes(livreurFiltre) || livreurFiltre.includes(livreurCmd);
    }

    return matchIntervalle && matchLivreur;
  });

  const estCommandeDejaCloturee = (cmd) => {
    const dateCmdStr = normaliserDateISO(cmd.date_commande);

    return cloturesEffectuees.some(cl => {
      const livCloture = (cl.caissier || '').trim().toUpperCase();
      const cmdLivreur = (cmd.vendeur_livreur || '').trim().toUpperCase();

      if (livCloture && cmdLivreur && livCloture !== 'TOUS' && livCloture !== cmdLivreur) return false;

      const dateDebutCl = cl.date_debut || cl.created_at?.split('T')[0];
      const dateFinCl = cl.date_fin || dateDebutCl;
      if (dateDebutCl && dateFinCl) {
        return dateCmdStr >= dateDebutCl && dateCmdStr <= dateFinCl;
      }
      return false;
    });
  };

  const commandesCloture = commandesClotureToutesJournee.filter((cmd) => !estCommandeDejaCloturee(cmd));

  const resumeClotureParLivreur = {};
  commandesCloture.forEach(cmd => {
    const livreurNom = (cmd.vendeur_livreur || 'NON ASSIGNÉ').trim().toUpperCase();
    if (!resumeClotureParLivreur[livreurNom]) {
      resumeClotureParLivreur[livreurNom] = {
        nom: livreurNom,
        nombreCommandes: 0,
        montantTotalEncaisse: 0,
        totalFraisLivraison: 0,
      };
    }
    resumeClotureParLivreur[livreurNom].nombreCommandes += 1;
    resumeClotureParLivreur[livreurNom].montantTotalEncaisse += Number(cmd.montant_commande || 0);
    resumeClotureParLivreur[livreurNom].totalFraisLivraison += Number(cmd.frais_livraison || 0);
  });

  const listeResumeCloture = Object.values(resumeClotureParLivreur);
  const totalEncaisseGlobalCloture = listeResumeCloture.reduce((acc, item) => acc + item.montantTotalEncaisse, 0);
  const totalFraisLivraisonGlobalCloture = listeResumeCloture.reduce((acc, item) => acc + item.totalFraisLivraison, 0);

  const totalNetGlobalCloture = totalEncaisseGlobalCloture - totalFraisLivraisonGlobalCloture;
  const totalAttenduRecettePartenaire = totalNetGlobalCloture;

  const resumeEtatCompletParLivreur = {};
  commandesClotureToutesJournee.forEach(cmd => {
    const livreurNom = (cmd.vendeur_livreur || 'NON ASSIGNÉ').trim().toUpperCase();
    const cmdCloturee = estCommandeDejaCloturee(cmd);
    if (!resumeEtatCompletParLivreur[livreurNom]) {
      resumeEtatCompletParLivreur[livreurNom] = {
        nom: livreurNom,
        nombreCommandes: 0,
        montantTotalEncaisse: 0,
        totalFraisLivraison: 0,
        estCloture: true,
      };
    }
    resumeEtatCompletParLivreur[livreurNom].nombreCommandes += 1;
    resumeEtatCompletParLivreur[livreurNom].montantTotalEncaisse += Number(cmd.montant_commande || 0);
    resumeEtatCompletParLivreur[livreurNom].totalFraisLivraison += Number(cmd.frais_livraison || 0);
    if (!cmdCloturee) {
      resumeEtatCompletParLivreur[livreurNom].estCloture = false;
    }
  });

  const listeEtatCompletCloture = Object.values(resumeEtatCompletParLivreur);
  const totalEncaisseCompletCloture = listeEtatCompletCloture.reduce((acc, item) => acc + item.montantTotalEncaisse, 0);
  const totalFraisCompletCloture = listeEtatCompletCloture.reduce((acc, item) => acc + item.totalFraisLivraison, 0);
  const totalNetCompletCloture = totalEncaisseCompletCloture - totalFraisCompletCloture;
  const totalCommandesCompletCloture = listeEtatCompletCloture.reduce((acc, item) => acc + item.nombreCommandes, 0);

  const numericVerseRecette = parseFloat(totalVerseRecetteGlobal) || 0;
  const numericVerseFrais = parseFloat(totalVerseFraisLivraison) || 0;

  const ecartRecetteGlobale = numericVerseRecette - totalAttenduRecettePartenaire;
  const ecartFraisLivraison = numericVerseFrais - totalFraisLivraisonGlobalCloture;

  const imprimerEtatCloturesJournee = () => {
    const periodeLibelle = clotureDateDebut === clotureDateFin
      ? formaterDateJJMMAAAA(clotureDateDebut)
      : `Du ${formaterDateJJMMAAAA(clotureDateDebut)} au ${formaterDateJJMMAAAA(clotureDateFin)}`;

    const lignesLivreursHtml = listeEtatCompletCloture.map((item) => {
      const resteAVerser = item.montantTotalEncaisse - item.totalFraisLivraison;
      const badgeStatutHtml = item.estCloture
        ? `<span class="status-badge status-done">✓ Clôturé</span>`
        : `<span class="status-badge status-pending">En attente</span>`;
      return `
        <div class="driver-card">
          <div class="driver-header">
            <span class="driver-name">🛵 ${item.nom}</span>
            <div class="driver-badges">
              ${badgeStatutHtml}
              <span class="driver-badge">${item.nombreCommandes} cmd(s)</span>
            </div>
          </div>
          <div class="driver-grid">
            <div class="metric-box">
              <span class="metric-label">ENCAISSÉ</span>
              <span class="metric-val text-green">${item.montantTotalEncaisse.toLocaleString('fr-FR')} F</span>
            </div>
            <div class="metric-box">
              <span class="metric-label">FRAIS</span>
              <span class="metric-val text-dark">${item.totalFraisLivraison.toLocaleString('fr-FR')} F</span>
            </div>
            <div class="metric-box net-box">
              <span class="metric-label text-emerald">TOTAL / NET</span>
              <span class="metric-val text-emerald-bold">${resteAVerser.toLocaleString('fr-FR')} F</span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    const fenetreImpression = window.open('', '_blank', 'width=850,height=900');
    if (fenetreImpression) {
      fenetreImpression.document.write(`
        <html>
          <head>
            <title>État des clôtures des livraisons - ${periodeLibelle}</title>
            <style>
              * { box-sizing: border-box; }
              body {
                font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
                background: #f8fafc;
                color: #0f172a;
                margin: 0;
                padding: 20px;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
              .container {
                max-width: 680px;
                margin: 0 auto;
                background: #ffffff;
                border: 1px solid #cbd5e1;
                border-radius: 14px;
                padding: 20px;
              }
              .header {
                border-bottom: 2px solid #065f46;
                padding-bottom: 12px;
                margin-bottom: 16px;
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
              }
              .header-title {
                font-size: 16px;
                font-weight: 900;
                color: #064e3b;
                text-transform: uppercase;
                margin: 0 0 4px 0;
              }
              .header-sub {
                font-size: 12px;
                font-weight: 800;
                color: #334155;
                margin: 0;
                text-transform: uppercase;
              }
              .header-meta {
                text-align: right;
                font-size: 11px;
                font-weight: 800;
                color: #475569;
              }
              .driver-card {
                border: 1px solid #e2e8f0;
                border-radius: 12px;
                padding: 12px;
                margin-bottom: 10px;
                background: #ffffff;
                page-break-inside: avoid;
              }
              .driver-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                border-bottom: 1px solid #f1f5f9;
                padding-bottom: 6px;
                margin-bottom: 8px;
              }
              .driver-name {
                font-size: 13px;
                font-weight: 900;
                color: #1d4ed8;
                text-transform: uppercase;
              }
              .driver-badges {
                display: flex;
                align-items: center;
                gap: 6px;
              }
              .status-badge {
                font-size: 9.5px;
                font-weight: 800;
                padding: 2px 7px;
                border-radius: 999px;
                text-transform: uppercase;
              }
              .status-done {
                background: #d1fae5;
                color: #065f46;
              }
              .status-pending {
                background: #fef3c7;
                color: #92400e;
              }
              .driver-badge {
                background: #ffedd5;
                color: #9a3412;
                font-size: 10px;
                font-weight: 800;
                padding: 2px 8px;
                border-radius: 999px;
              }
              .driver-grid {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 8px;
                text-align: center;
              }
              .metric-box {
                background: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 8px;
                padding: 8px 6px;
              }
              .net-box {
                background: #ecfdf5;
                border-color: #a7f3d0;
              }
              .metric-label {
                display: block;
                font-size: 9px;
                font-weight: 800;
                color: #64748b;
                text-transform: uppercase;
                margin-bottom: 2px;
              }
              .metric-val {
                font-family: monospace;
                font-size: 13px;
                font-weight: 900;
              }
              .text-green { color: #047857; }
              .text-dark { color: #334155; }
              .text-emerald { color: #065f46; }
              .text-emerald-bold { color: #064e3b; }
              .global-band {
                margin-top: 14px;
                background: #e2e8f0;
                color: #0f172a;
                border: 1px solid #cbd5e1;
                border-radius: 12px;
                padding: 14px;
                page-break-inside: avoid;
              }
              .global-title {
                font-size: 10px;
                font-weight: 900;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                color: #1e293b;
                margin-bottom: 10px;
                border-bottom: 1px solid #cbd5e1;
                padding-bottom: 6px;
                display: flex;
                justify-content: space-between;
              }
              .global-grid {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 10px;
                text-align: center;
              }
              .global-item {
                background: #ffffff;
                border: 1px solid #cbd5e1;
                border-radius: 8px;
                padding: 8px;
              }
              .global-item-net {
                background: #ecfdf5;
                border: 1px solid #6ee7b7;
              }
              .global-label {
                display: block;
                font-size: 8.5px;
                font-weight: 800;
                color: #475569;
                text-transform: uppercase;
                margin-bottom: 3px;
              }
              .global-val {
                font-family: monospace;
                font-size: 13.5px;
                font-weight: 900;
              }
              .val-encaisse { color: #0369a1; }
              .val-frais { color: #b45309; }
              .val-net { color: #047857; }
            </style>
          </head>
          <body>
            <div class="container">
              <div class="header">
                <div>
                  <h1 class="header-title">CLÔTURE — ÉTAT DES CLÔTURES</h1>
                  <p class="header-sub">État des clôtures des livraisons • ${periodeLibelle}</p>
                </div>
                <div class="header-meta">
                  <div>4TS : ISMA LOGISTIQUE</div>
                  <div>${listeEtatCompletCloture.length} livreur(s) • ${totalCommandesCompletCloture} cmd(s)</div>
                </div>
              </div>

              ${lignesLivreursHtml}

              <div class="global-band">
                <div class="global-title">
                  <span>SITUATION RÉCAPITULATIVE GLOBALE</span>
                  <span>${periodeLibelle}</span>
                </div>
                <div class="global-grid">
                  <div class="global-item">
                    <span class="global-label">Total Encaissé</span>
                    <span class="global-val val-encaisse">${totalEncaisseCompletCloture.toLocaleString('fr-FR')} F</span>
                  </div>
                  <div class="global-item">
                    <span class="global-label">Total Frais</span>
                    <span class="global-val val-frais">${totalFraisCompletCloture.toLocaleString('fr-FR')} F</span>
                  </div>
                  <div class="global-item global-item-net">
                    <span class="global-label" style="color:#065f46;">Total Net à Reverser</span>
                    <span class="global-val val-net">${totalNetCompletCloture.toLocaleString('fr-FR')} F</span>
                  </div>
                </div>
              </div>
            </div>
            <script>
              window.onload = function() {
                setTimeout(() => {
                  window.print();
                  window.close();
                }, 350);
              };
            </script>
          </body>
        </html>
      `);
      fenetreImpression.document.close();
    }
  };

  const validerEtVerserCloture = async (caisseId, nomCaisse) => {
    if (sauvegardeEnCours) return;
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const estEnLigne = typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true;
    const montantFraisVerséNum = parseFloat(totalVerseFraisLivraison) || 0;
    if (montantFraisVerséNum <= 0 && totalVerseRecetteGlobal === '') {
      setModalDoublonMessage('Veuillez renseigner au moins un montant versé.');
      return;
    }
    if (!caisseId) {
      setModalDoublonMessage('Veuillez sélectionner une caisse de destination.');
      return;
    }
    if (!dateDeversementCloture) {
      setModalDoublonMessage('Veuillez sélectionner la date de déversement en comptabilité.');
      return;
    }

    const parsedBigInt = parseInt(caisseId, 10);
    const finalCaisseId = isNaN(parsedBigInt) ? caisseId : parsedBigInt;

    const dateDeversementNorm = dateDeversementCloture.split('T')[0];
    const dateDeversementIso = `${dateDeversementNorm}T12:00:00.000Z`;

    const livreurEffectifNom = clotureLivreur
      ? clotureLivreur.trim().toUpperCase()
      : (listeResumeCloture.length === 1 && listeResumeCloture[0].nom !== 'NON ASSIGNÉ'
          ? listeResumeCloture[0].nom
          : '');

    const idTiersLivreur = trouverIdUtilisateurLivreur(livreurEffectifNom);

    setSauvegardeEnCours(true);
    try {
      const nomUtilisateurCloture = await resoudreUtilisateurSaisie();
      const compteLivraisonSysteme = await trouverCompteSystemeLivraison(currentEntId);
      const idCompteLivraison = compteLivraisonSysteme ? compteLivraisonSysteme.id : null;
      const intituleCompteLivraison = compteLivraisonSysteme ? compteLivraisonSysteme.intitule_compte : 'LIVRAISON';

      let maxNum = 0;
      cloturesEffectuees.forEach(cl => {
        const code = cl.code_cloture || '';
        const matchNum = code.match(/LIVR-(\d+)/);
        if (matchNum) {
          const numPart = parseInt(matchNum[1], 10);
          if (!isNaN(numPart) && numPart > maxNum) {
            maxNum = numPart;
          }
        }
      });
      let prochainNum = maxNum + 1;
      let codePieceCloture = '';
      let doublonExiste = true;

      while (doublonExiste) {
        const baseCodePiece = `LIVR-${String(prochainNum).padStart(2, '0')}`;
        const prefixLivreur = livreurEffectifNom ? `${livreurEffectifNom} - ` : '';
        codePieceCloture = `${prefixLivreur}${baseCodePiece}`;

        const existeLocal = cloturesEffectuees.some(
          (cl) => String(cl.code_cloture || '').trim().toUpperCase() === codePieceCloture.toUpperCase()
        );

        if (existeLocal) {
          prochainNum++;
          continue;
        }

        if (estEnLigne) {
          const { data: existCloture } = await localSync.avecTimeout(
            supabase
              .from('clotures_caisses')
              .select('id')
              .eq('id_entreprise', currentEntId)
              .eq('code_cloture', codePieceCloture)
              .maybeSingle(),
            4000
          );

          if (!existCloture) {
            doublonExiste = false;
          } else {
            prochainNum++;
          }
        } else {
          doublonExiste = false;
        }
      }

      const periodeTxt = clotureDateDebut === clotureDateFin ? clotureDateDebut : `Du ${clotureDateDebut} au ${clotureDateFin}`;
      const libelleCloture = `[${nomUtilisateurCloture}] VERS. CLÔTURE LIVRAISON ${livreurEffectifNom ? `- ${livreurEffectifNom}` : ''} (${periodeTxt})`.trim().toUpperCase();

      const payloadCloture = {
        id_entreprise: currentEntId,
        module: moduleActuel,
        code_cloture: codePieceCloture,
        date_debut: clotureDateDebut,
        date_fin: clotureDateFin,
        caissier: livreurEffectifNom || 'TOUS',
        montant_total_encaisse: totalEncaisseGlobalCloture,
        montant_reel_verse: montantFraisVerséNum,
        ecart_caisse: ecartFraisLivraison,
        id_caisse_destination: finalCaisseId,
        created_at: dateDeversementIso
      };

      const clotureLocaleObj = { id: `local_cloture_${Date.now()}`, ...payloadCloture };
      let clotureAjoutee = clotureLocaleObj;

      if (estEnLigne) {
        const resCloture = await localSync.avecTimeout(
          supabase.from('clotures_caisses').insert([payloadCloture]).select().single(),
          6000
        );
        if (resCloture?.data) {
          clotureAjoutee = resCloture.data;
        } else if (resCloture?.timeout || resCloture?.error) {
          localSync.ajouterFileAttente('UPSERT', 'clotures_caisses', clotureLocaleObj, { idEntreprise: currentEntId });
        }
      } else {
        localSync.ajouterFileAttente('UPSERT', 'clotures_caisses', clotureLocaleObj, { idEntreprise: currentEntId });
      }

      const nouvellesClotures = [clotureAjoutee, ...cloturesEffectuees];
      setCloturesEffectuees(nouvellesClotures);
      localSync.sauvegarderDonneesLocales(`clotures_livraison_${currentEntId}`, nouvellesClotures);

      const payloadMvtCaisse = {
        id_entreprise: currentEntId,
        module: moduleActuel,
        id_caisse: finalCaisseId,
        id_compte: idCompteLivraison,
        id_utilisateur_tiers: idTiersLivreur,
        type_mouvement: 'ENTREE',
        montant: montantFraisVerséNum > 0 ? montantFraisVerséNum : totalFraisLivraisonGlobalCloture,
        libelle: libelleCloture,
        piece_physique: codePieceCloture,
        created_at: dateDeversementIso
      };

      if (estEnLigne) {
        const resMvtCaisse = await localSync.avecTimeout(
          supabase.from('mouvements_caisse').insert([payloadMvtCaisse]),
          6000
        );
        if (resMvtCaisse?.timeout || resMvtCaisse?.error) {
          localSync.ajouterFileAttente('INSERT', 'mouvements_caisse', payloadMvtCaisse, { idEntreprise: currentEntId });
        }
      } else {
        localSync.ajouterFileAttente('INSERT', 'mouvements_caisse', payloadMvtCaisse, { idEntreprise: currentEntId });
      }

      const payloadGrandLivreEncaisse = {
        id_entreprise: currentEntId,
        module: moduleActuel,
        compte: intituleCompteLivraison,
        type_mouvement: 'ENTREE',
        montant: totalEncaisseGlobalCloture,
        libelle: libelleCloture,
        piece_physique: codePieceCloture,
        created_at: dateDeversementIso
      };

      if (estEnLigne) {
        const resGLEnc = await localSync.avecTimeout(
          supabase.from('grand_livre').insert([payloadGrandLivreEncaisse]),
          6000
        );
        if (resGLEnc?.timeout || resGLEnc?.error) {
          localSync.ajouterFileAttente('INSERT', 'grand_livre', payloadGrandLivreEncaisse, { idEntreprise: currentEntId });
        }
      } else {
        localSync.ajouterFileAttente('INSERT', 'grand_livre', payloadGrandLivreEncaisse, { idEntreprise: currentEntId });
      }

      const totalManquantRecette = ecartRecetteGlobale < 0 ? Math.abs(ecartRecetteGlobale) : 0;
      const totalManquantFrais = ecartFraisLivraison < 0 ? Math.abs(ecartFraisLivraison) : 0;
      const totalEcartsManquants = totalManquantRecette + totalManquantFrais;

      if (totalEcartsManquants > 0 || ecartRecetteGlobale !== 0 || ecartFraisLivraison !== 0) {
        const payloadGrandLivreManquant = {
          id_entreprise: currentEntId,
          module: moduleActuel,
          compte: intituleCompteLivraison,
          type_mouvement: 'MANQUANT',
          montant: totalEcartsManquants > 0 ? totalEcartsManquants : Math.abs(ecartRecetteGlobale + ecartFraisLivraison),
          libelle: `MANQUANT / ÉCART CLÔTURE ${livreurEffectifNom ? `- ${livreurEffectifNom}` : ''} (${codePieceCloture})`.trim().toUpperCase(),
          piece_physique: codePieceCloture,
          created_at: dateDeversementIso
        };

        if (estEnLigne) {
          const resGLManq = await localSync.avecTimeout(
            supabase.from('grand_livre').insert([payloadGrandLivreManquant]),
            6000
          );
          if (resGLManq?.timeout || resGLManq?.error) {
            localSync.ajouterFileAttente('INSERT', 'grand_livre', payloadGrandLivreManquant, { idEntreprise: currentEntId });
          }
        } else {
          localSync.ajouterFileAttente('INSERT', 'grand_livre', payloadGrandLivreManquant, { idEntreprise: currentEntId });
        }
      }

      rafraichirCompteurNonSynchro(currentEntId);

      setModalDoublonMessage(
        `Clôture enregistrée sous le numéro ${codePieceCloture}.\n` +
        `Date de déversement comptable : ${formaterDateJJMMAAAA(dateDeversementNorm)}\n` +
        `Compte général : ${intituleCompteLivraison}` +
        (livreurEffectifNom ? `\nCompte tiers : ${livreurEffectifNom}` : '') +
        (!estEnLigne ? `\n(Enregistrée hors-ligne : synchronisation auto au retour du réseau)` : '')
      );

      setCaisseSelectionneeCloture(caisseId);
      setCaisseEnAttenteConfirmation(null);
      setModalCaisseClotureOuverte(false);
      setTotalVerseRecetteGlobal('');
      setTotalVerseFraisLivraison('');
      if (estEnLigne) {
        await chargerDonnees(nombreMaxServeur);
      }
    } catch (err) {
      setModalDoublonMessage('Erreur lors du versement : ' + (err.message || JSON.stringify(err)));
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const sauvegarderModificationCloture = async () => {
    if (!clotureEnEdition || sauvegardeEnCours) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const estEnLigne = typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true;

    try {
      const nouveauVerse = parseFloat(verseModifieCloture) || 0;
      const attendu = Number(clotureEnEdition.montant_total_encaisse || 0);
      const nouvelEcart = nouveauVerse - attendu;

      const payloadUpdate = {
        montant_reel_verse: nouveauVerse,
        ecart_caisse: nouvelEcart
      };

      if (estEnLigne) {
        const resUp = await localSync.avecTimeout(
          supabase
            .from('clotures_caisses')
            .update(payloadUpdate)
            .eq('id', clotureEnEdition.id),
          6000
        );
        if (resUp?.timeout || resUp?.error) {
          localSync.ajouterFileAttente('UPSERT', 'clotures_caisses', { id: clotureEnEdition.id, ...payloadUpdate }, { idEntreprise: currentEntId });
        }
      } else {
        localSync.ajouterFileAttente('UPSERT', 'clotures_caisses', { id: clotureEnEdition.id, ...payloadUpdate }, { idEntreprise: currentEntId });
      }

      const cloturesMaj = cloturesEffectuees.map(cl => cl.id === clotureEnEdition.id ? { ...cl, ...payloadUpdate } : cl);
      setCloturesEffectuees(cloturesMaj);
      localSync.sauvegarderDonneesLocales(`clotures_livraison_${currentEntId}`, cloturesMaj);
      rafraichirCompteurNonSynchro(currentEntId);

      setModalModificationClotureOuverte(false);
      setClotureEnEdition(null);
      setModalDoublonMessage('Clôture modifiée avec succès.');
      if (estEnLigne) {
        await chargerDonnees(nombreMaxServeur);
      }
    } catch (err) {
      setModalDoublonMessage('Erreur lors de la modification de la clôture : ' + err.message);
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const supprimerClotureActuelle = async () => {
    if (!clotureEnEdition || sauvegardeEnCours) return;
    setSauvegardeEnCours(true);
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const estEnLigne = typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true;
    const codePiece = clotureEnEdition.code_cloture;

    try {
      const cloturesMaj = cloturesEffectuees.filter(cl => cl.id !== clotureEnEdition.id);
      setCloturesEffectuees(cloturesMaj);
      localSync.sauvegarderDonneesLocales(`clotures_livraison_${currentEntId}`, cloturesMaj);

      if (estEnLigne) {
        await localSync.avecTimeout(
          supabase
            .from('clotures_caisses')
            .delete()
            .eq('id', clotureEnEdition.id),
          6000
        );

        await localSync.avecTimeout(
          supabase
            .from('mouvements_caisse')
            .delete()
            .eq('id_entreprise', currentEntId)
            .eq('piece_physique', codePiece),
          6000
        );

        await localSync.avecTimeout(
          supabase
            .from('grand_livre')
            .delete()
            .eq('id_entreprise', currentEntId)
            .eq('piece_physique', codePiece),
          6000
        );
      } else {
        localSync.ajouterFileAttente('DELETE', 'clotures_caisses', { id: clotureEnEdition.id }, { idEntreprise: currentEntId });
      }

      rafraichirCompteurNonSynchro(currentEntId);

      setModalModificationClotureOuverte(false);
      setClotureEnEdition(null);
      setModalDoublonMessage('Clôture supprimée avec succès, et les écritures associées ont été retirées du journal de caisse et du grand livre.');
      if (estEnLigne) {
        await chargerDonnees(nombreMaxServeur);
      }
    } catch (err) {
      setModalDoublonMessage('Erreur lors de la suppression de la clôture : ' + err.message);
    } finally {
      setSauvegardeEnCours(false);
    }
  };

  const gererTri = (colonne) => {
    if (colonneTri === colonne) {
      setOrdreTri(ordreTri === 'asc' ? 'desc' : 'asc');
    } else {
      setColonneTri(colonne);
      setOrdreTri('asc');
    }
  };

  const extraireNumero = (numStr) => {
    if (!numStr) return 0;
    const match = numStr.match(/\d+/);
    return match ? parseInt(match[0], 10) : 0;
  };

  const commandesRapportTriees = [...commandesRapport].sort((a, b) => {
    let valA, valB;

    if (colonneTri === 'numero') {
      const numA = extraireNumero(a.numero_commande);
      const numB = extraireNumero(b.numero_commande);
      return ordreTri === 'asc' ? numA - numB : numB - numA;
    } else if (colonneTri === 'date') {
      valA = a.date_commande || '';
      valB = b.date_commande || '';
      if (valA !== valB) return ordreTri === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
      return extraireNumero(a.numero_commande) - extraireNumero(b.numero_commande);
    } else if (colonneTri === 'partenaire') {
      valA = (a.nom_partenaire || '').toUpperCase();
      valB = (b.nom_partenaire || '').toUpperCase();
      if (valA !== valB) return ordreTri === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
      return extraireNumero(a.numero_commande) - extraireNumero(b.numero_commande);
    } else if (colonneTri === 'article') {
      const lignesA = lignesCommandesMap[a.id] || [];
      valA = lignesA.length > 0 ? lignesA.map(l => `${l.designation} x${l.quantite}`).join(', ') : (a.nature_colis || '');
      const lignesB = lignesCommandesMap[b.id] || [];
      valB = lignesB.length > 0 ? lignesB.map(l => `${l.designation} x${l.quantite}`).join(', ') : (b.nature_colis || '');
      if (valA !== valB) return ordreTri === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
      return extraireNumero(a.numero_commande) - extraireNumero(b.numero_commande);
    } else if (colonneTri === 'montant') {
      valA = Number(a.montant_commande || 0);
      valB = Number(b.montant_commande || 0);
      if (valA !== valB) return ordreTri === 'asc' ? valA - valB : valB - valA;
      return extraireNumero(a.numero_commande) - extraireNumero(b.numero_commande);
    } else if (colonneTri === 'frais') {
      valA = Number(a.frais_livraison || 0);
      valB = Number(b.frais_livraison || 0);
      if (valA !== valB) return ordreTri === 'asc' ? valA - valB : valB - valA;
      return extraireNumero(a.numero_commande) - extraireNumero(b.numero_commande);
    } else {
      return extraireNumero(a.numero_commande) - extraireNumero(b.numero_commande);
    }
  });

  const totalMontantRapport = commandesRapport.reduce((acc, cmd) => acc + Number(cmd.montant_commande || 0), 0);
  const totalFraisRapport = commandesRapport.reduce((acc, cmd) => acc + Number(cmd.frais_livraison || 0), 0);
  const resteAVerserRapport = totalMontantRapport - totalFraisRapport;

  const nomPartenaireRapport = rapportPartenaire ? (partenaires.find(p => String(p.id) === String(rapportPartenaire))?.nom_fournisseur || partenaires.find(p => String(p.id) === String(rapportPartenaire))?.nom || 'TOUS LES PARTENAIRES') : 'TOUS LES PARTENAIRES';
  const nomLivreurRapport = rapportLivreur || 'TOUS LES LIVREURS';

  const libellePeriode = rapportDateDebut === rapportDateFin
    ? formaterDateJJMMAAAA(rapportDateDebut)
    : `Du ${formaterDateJJMMAAAA(rapportDateDebut)} au ${formaterDateJJMMAAAA(rapportDateFin)}`;

  const titrePrincipalRapport = `RAPPORT DE LIVRAISON - ${nomPartenaireRapport.toUpperCase()} - ${libellePeriode}`;

  const imprimerRapport = () => {
    setTimeout(() => {
      if (!rapportRef.current) return;
      const fenetreImpression = window.open('', '_blank', 'width=900,height=700');
      if (fenetreImpression) {
        fenetreImpression.document.write(`
          <html>
            <head>
              <title>${titrePrincipalRapport}</title>
              <style>
                body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; padding: 25px; background: white; color: #111827; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .print-header { border-bottom: 2px solid #ea580c; padding-bottom: 12px; margin-bottom: 20px; }
                .print-header h1 { font-size: 18px; font-weight: 900; color: #ea580c; text-transform: uppercase; margin: 0 0 5px 0; }
                .print-header p { font-size: 12px; font-weight: bold; color: #334155; margin: 2px 0; text-transform: uppercase; }
                table { width: 100%; border-collapse: collapse; margin-top: 15px; background: white; }
                th, td { border: 1px solid #cbd5e1; padding: 8px 10px; font-size: 11px; text-align: left; }
                th { background-color: #f1f5f9 !important; color: #334155; font-weight: bold; text-transform: uppercase; }
                .print-footer {
                  background-color: #064e3b !important;
                  color: white !important;
                  padding: 15px !important;
                  margin-top: 20px !important;
                  border-radius: 8px !important;
                  display: flex !important;
                  justify-content: space-between !important;
                  align-items: center !important;
                }
                .print-footer > div { text-align: center; flex: 1; border-right: 1px solid #047857; }
                .print-footer > div:last-child { border-right: none; }
                .print-footer .label { color: #a7f3d0 !important; font-size: 9px; text-transform: uppercase; font-weight: bold; display: block; margin-bottom: 4px; }
                .print-footer .valeur { color: #6ee7b7 !important; font-family: monospace; font-size: 14px; font-weight: 900; }
                .print-footer .valeur-orange { color: #fde047 !important; font-family: monospace; font-size: 14px; font-weight: 900; }
                button, .print-hide { display: none !important; }
              </style>
            </head>
            <body>
              <div class="print-header">
                <h1>RAPPORT DE LIVRAISON (COMMANDES LIVRÉES)</h1>
                <p>Partenaire : ${nomPartenaireRapport}</p>
                <p>Livreur : ${nomLivreurRapport}</p>
                <p>Période : ${libellePeriode}</p>
              </div>

              ${rapportRef.current.querySelector('.overflow-x-auto') ? rapportRef.current.querySelector('.overflow-x-auto').innerHTML : ''}

              <div class="print-footer">
                <div>
                  <span class="label">Total Commandes</span>
                  <span class="valeur">${commandesRapport.length}</span>
                </div>
                <div>
                  <span class="label">Montant Total</span>
                  <span class="valeur">${totalMontantRapport.toLocaleString('fr-FR')} CFA</span>
                </div>
                <div>
                  <span class="label">Total Frais</span>
                  <span class="valeur">${totalFraisRapport.toLocaleString('fr-FR')} CFA</span>
                </div>
                <div>
                  <span class="label">Reste à verser</span>
                  <span class="valeur-orange">${resteAVerserRapport.toLocaleString('fr-FR')} CFA</span>
                </div>
              </div>

              <script>
                window.onload = function() {
                  setTimeout(() => {
                    window.print();
                    window.close();
                  }, 400);
                };
              </script>
            </body>
          </html>
        `);
        fenetreImpression.document.close();
      }
    }, 150);
  };

  const formaterLienAppel = (telBrut) => {
    if (!telBrut) return '';
    const nettoyé = String(telBrut).replace(/[^\d+]/g, '');
    return nettoyé ? `tel:${nettoyé}` : '';
  };

  const formaterLienWhatsApp = (telBrut) => {
    if (!telBrut) return '';
    let chiffres = String(telBrut).replace(/\D/g, '');
    if (!chiffres) return '';
    if (chiffres.length === 9) {
      chiffres = `237${chiffres}`;
    }
    return `https://wa.me/${chiffres}`;
  };

  const commandePourModaleStatut = commandeSelectionneeStatut
    ? commandes.find(c => c.id === commandeSelectionneeStatut)
    : null;

  return (
    <div className="space-y-2 text-[10px] font-sans px-0.5 max-w-full overflow-x-hidden">

      <style jsx global>{`
        @keyframes clignoteRouge {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.3; transform: scale(1.03); }
        }
        @keyframes clignoteBleu {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.3; transform: scale(1.03); }
        }
        .animate-clignote-rouge {
          animation: clignoteRouge 1s infinite ease-in-out;
        }
        .animate-clignote-bleu {
          animation: clignoteBleu 1.4s infinite ease-in-out;
        }
      `}</style>

      {/* Barre de navigation supérieure */}
      <div className="bg-white px-2 py-1.5 rounded-xl border border-slate-200 shadow-2xs flex flex-row justify-between items-center gap-1 overflow-hidden">
        <div className="flex items-center gap-1 min-w-0 shrink-0">
          <h3 className="font-extrabold text-slate-900 uppercase text-[9px] flex items-center gap-0.5 shrink-0">
            <span>📦</span> LIVRAISON
          </h3>
          {(estSuperAdministrateurActif() || roleUtilisateur) && (
            <span className="text-[7px] bg-slate-100 text-slate-700 px-1 py-0.2 rounded-full font-bold border border-slate-200 truncate max-w-[75px]">
              {estSuperAdministrateurActif()
                ? 'SUPER ADMIN'
                : (roleUtilisateur?.nom_role || roleUtilisateur?.nom || 'Employé')}
            </span>
          )}
          {!estConnecteReseau && (
            <span className="text-[7px] bg-amber-100 text-amber-800 px-1 py-0.2 rounded-full font-black border border-amber-300 shrink-0">
              HORS-LIGNE
            </span>
          )}
          {livraisonsNonSynchronisees > 0 && (
            <button
              type="button"
              onClick={async () => {
                if (estConnecteReseau) {
                  await localSync.forcerSynchronisationVersCloud(supabase, {
                    idEntreprise: entrepriseId || propEntrepriseId || '4TS-234321',
                  });
                  rafraichirCompteurNonSynchro();
                } else {
                  setModalDoublonMessage(
                    `${livraisonsNonSynchronisees} livraison(s) enregistrée(s) en local en attente de connexion réseau pour synchronisation automatique.`
                  );
                }
              }}
              title="Livraisons non synchronisées (cliquez pour synchroniser si en ligne)"
              className="text-[7px] bg-orange-100 hover:bg-orange-200 text-orange-800 px-1.5 py-0.2 rounded-full font-black border border-orange-300 shrink-0 transition"
            >
              ⏳ {livraisonsNonSynchronisees} non synchro
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setVueActive('LISTE');
              setDocumentEnLectureSeule(false);
            }}
            className={`font-bold px-2 py-1 rounded-lg transition shadow-2xs text-[8.5px] border whitespace-nowrap ${
              vueActive === 'LISTE'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
            }`}
          >
            Liste
          </button>

          {permissions.peut_creer && (
            <button
              type="button"
              onClick={() => {
                setCommandeEnEdition(null);
                setSnapshotCommandeInitiale(null);
                setDocumentEnLectureSeule(false);
                setDateCommande(dateDuJourStr);
                setNumeroCommande('1');
                setIdPartenaire('');
                setDepotId('AUCUN_DEPOT');
                setPartenaireSansStockage(false);
                setPointADepart('');
                setNumeroClient('');
                setNatureColis('');
                setMontantSaisi('');
                setAdresseLivraison('');
                setZoneGrilleSelectionnee('');
                setFraisLivraisonSaisi('');
                setLivreurAssigne('');
                setStatutCommandeSaisi('LIVRÉ');
                setLignesSaisies([]);
                setStocksArticlesCache({});
                setVueActive('CREATION');
              }}
              className={`font-bold px-2 py-1 rounded-lg transition shadow-2xs text-[8.5px] border whitespace-nowrap ${
                vueActive === 'CREATION'
                  ? 'bg-orange-600 text-white border-orange-600'
                  : 'bg-orange-100 hover:bg-orange-200 text-orange-800 border-orange-300'
              }`}
            >
              Créer
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setVueActive('RAPPORT');
              setDocumentEnLectureSeule(false);
            }}
            className={`font-bold px-2 py-1 rounded-lg transition shadow-2xs text-[8.5px] border whitespace-nowrap ${
              vueActive === 'RAPPORT'
                ? 'bg-blue-900 text-white border-blue-900'
                : 'bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-200'
            }`}
          >
            Rapport
          </button>

          <button
            type="button"
            onClick={() => {
              setVueActive('CLOTURE');
              setDocumentEnLectureSeule(false);
            }}
            className={`font-bold px-2 py-1 rounded-lg transition shadow-2xs text-[8.5px] border whitespace-nowrap ${
              vueActive === 'CLOTURE'
                ? 'bg-emerald-900 text-white border-emerald-900'
                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
            }`}
          >
            Clôture
          </button>
        </div>
      </div>

      {/* MODALE DE VALIDATION (EMAIL + MOT DE PASSE) POUR MODIFICATION DATE ANTÉRIEURE */}
      {modalValidationIdentifiantOuverte && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border-2 border-amber-400 w-full max-w-sm overflow-hidden p-4 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                <span>🔐</span> VÉRIFICATION ADMIN (DATE ANTÉRIEURE)
              </h4>
              <button
                type="button"
                onClick={() => {
                  setModalValidationIdentifiantOuverte(false);
                  setCommandeEnAttenteValidation(null);
                  setActionEnAttenteValidation(null);
                  setErreurValidationIdentifiant('');
                  setIdentifiantSaisiValidation('');
                  setMotDePasseSaisiValidation('');
                }}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md"
              >
                ✕
              </button>
            </div>

            <form onSubmit={confirmerValidationIdentifiantDateAnterieure} className="space-y-2.5">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-[9px] text-amber-950 font-bold leading-relaxed">
                La modification d&apos;une commande à une date antérieure requiert l&apos;adresse email et le mot de passe de l&apos;
                <span className="font-black uppercase">Administrateur</span> ou du{' '}
                <span className="font-black uppercase">Super Administrateur</span>.
              </div>

              <div>
                <label className="block font-black mb-1 text-[8.5px] text-slate-700 uppercase">
                  Adresse Email (Admin / Super Admin) *
                </label>
                <input
                  type="email"
                  autoFocus
                  required
                  value={identifiantSaisiValidation}
                  onChange={(e) => {
                    setIdentifiantSaisiValidation(e.target.value);
                    if (erreurValidationIdentifiant) setErreurValidationIdentifiant('');
                  }}
                  placeholder="stephs7352@gmail.com"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-mono font-bold text-slate-900 text-[10px] focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block font-black mb-1 text-[8.5px] text-slate-700 uppercase">
                  Mot de passe *
                </label>
                <input
                  type="password"
                  required
                  value={motDePasseSaisiValidation}
                  onChange={(e) => {
                    setMotDePasseSaisiValidation(e.target.value);
                    if (erreurValidationIdentifiant) setErreurValidationIdentifiant('');
                  }}
                  placeholder="••••••••"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-mono font-bold text-slate-900 text-[10px] focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                {erreurValidationIdentifiant && (
                  <p className="text-[8.5px] font-bold text-rose-600 mt-1">
                    {erreurValidationIdentifiant}
                  </p>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setModalValidationIdentifiantOuverte(false);
                    setCommandeEnAttenteValidation(null);
                    setActionEnAttenteValidation(null);
                    setErreurValidationIdentifiant('');
                    setIdentifiantSaisiValidation('');
                    setMotDePasseSaisiValidation('');
                  }}
                  className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2 rounded-xl text-[9px] uppercase transition"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={verificationMotDePasseEnCours}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black py-2 rounded-xl text-[9px] uppercase transition shadow-md"
                >
                  {verificationMotDePasseEnCours ? 'Vérification...' : 'Valider ✓'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {vueActive === 'CLOTURE' && (
        <div className="space-y-2 w-full max-w-full overflow-hidden">
          <div className="flex gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 w-full">
            <button
              type="button"
              onClick={() => setSousOngletCloture('nouveau')}
              className={`flex-1 min-w-0 py-1 px-1 rounded font-black text-[clamp(7px,2.2vw,8.5px)] uppercase transition shadow-2xs truncate text-center ${
                sousOngletCloture === 'nouveau' ? 'bg-emerald-900 text-white' : 'bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              Nouvelle Clôture
            </button>
            <button
              type="button"
              onClick={() => setSousOngletCloture('liste')}
              className={`flex-1 min-w-0 py-1 px-1 rounded font-black text-[clamp(7px,2.2vw,8.5px)] uppercase transition shadow-2xs truncate text-center ${
                sousOngletCloture === 'liste' ? 'bg-slate-900 text-white' : 'bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              Liste Clôture ({cloturesEffectuees.length})
            </button>
          </div>

          {sousOngletCloture === 'nouveau' && (
            <div className="space-y-2 w-full max-w-full overflow-hidden">
              <div className="bg-white p-[clamp(6px,2vw,10px)] rounded-xl border border-slate-200 shadow-2xs space-y-1.5 w-full overflow-hidden">
                <div className="flex justify-between items-center border-b border-slate-100 pb-1 gap-1 min-w-0">
                  <span className="font-black text-emerald-900 uppercase text-[clamp(7px,2.2vw,8.5px)] flex items-center gap-1 min-w-0 truncate">
                    🔐 CLÔTURE DE CAISSE DES LIVREURS
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {(clotureDateDebut !== dateDuJourStr || clotureDateFin !== dateDuJourStr || clotureLivreur) && (
                      <button
                        type="button"
                        onClick={() => {
                          setClotureDateDebut(dateDuJourStr);
                          setClotureDateFin(dateDuJourStr);
                          setClotureLivreur('');
                        }}
                        className="text-emerald-600 hover:text-emerald-700 font-bold text-[clamp(6.5px,2vw,8px)] underline whitespace-nowrap"
                      >
                        Réinit.
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setModalEtatClotureOuverte(true)}
                      title="Afficher l'état récapitulatif de la clôture en plein écran"
                      className="bg-emerald-900 hover:bg-emerald-800 text-white font-black px-[clamp(5px,1.8vw,8px)] py-0.5 rounded text-[clamp(6.5px,2vw,8px)] uppercase shadow-2xs shrink-0 flex items-center gap-0.5 border border-emerald-950 transition whitespace-nowrap"
                    >
                      <span>📋</span>
                      <span>État</span>
                    </button>
                  </div>
                </div>

                {/* EN-TÊTE : DÉBUT | FIN | LIVREUR */}
                <div className="grid grid-cols-3 gap-1 items-end w-full">
                  <div className="min-w-0">
                    <label className="block font-black mb-0.5 text-[clamp(6.5px,1.9vw,7.5px)] text-slate-700 uppercase truncate">Début</label>
                    <input
                      type="date"
                      value={clotureDateDebut}
                      onChange={(e) => setClotureDateDebut(e.target.value)}
                      className="w-full min-w-0 bg-slate-50 border border-slate-300 rounded px-[clamp(3px,1vw,6px)] py-1 font-bold text-slate-900 text-[clamp(7px,2.2vw,9px)]"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block font-black mb-0.5 text-[clamp(6.5px,1.9vw,7.5px)] text-slate-700 uppercase truncate">Fin</label>
                    <input
                      type="date"
                      value={clotureDateFin}
                      onChange={(e) => setClotureDateFin(e.target.value)}
                      className="w-full min-w-0 bg-slate-50 border border-slate-300 rounded px-[clamp(3px,1vw,6px)] py-1 font-bold text-slate-900 text-[clamp(7px,2.2vw,9px)]"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block font-black mb-0.5 text-[clamp(6.5px,1.9vw,7.5px)] text-slate-700 uppercase truncate">Livreur</label>
                    <button
                      type="button"
                      onClick={() => { setRechercheClotureLivreurInput(''); setModalClotureLivreurOuverte(true); }}
                      className="w-full min-w-0 bg-slate-50 border border-slate-300 rounded px-[clamp(4px,1.2vw,6px)] py-1 font-bold text-slate-900 text-[clamp(7px,2.1vw,8.5px)] uppercase text-left flex justify-between items-center gap-0.5 truncate"
                    >
                      <span className="truncate min-w-0">{clotureLivreur || 'TOUS'}</span>
                      <span className="text-slate-400 shrink-0 text-[7px]">🔍</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center bg-slate-100 p-[clamp(5px,1.8vw,8px)] rounded-lg border border-slate-200 gap-1 w-full overflow-hidden">
                <div className="min-w-0 flex-1">
                  <h4 className="font-black text-[clamp(7.5px,2.3vw,9px)] uppercase tracking-wider text-slate-900 truncate">
                    EN ATTENTE DE CLOTURE
                  </h4>
                  <p className="text-[clamp(6.5px,2vw,8px)] text-slate-600 font-bold mt-0.5 truncate">
                    Période : <span className="text-slate-900">{clotureDateDebut === clotureDateFin ? formaterDateJJMMAAAA(clotureDateDebut) : `Du ${formaterDateJJMMAAAA(clotureDateDebut)} au ${formaterDateJJMMAAAA(clotureDateFin)}`}</span>
                  </p>
                </div>
                <div className="bg-white px-1.5 py-0.5 rounded-lg border border-slate-200 text-[clamp(6.5px,2vw,8px)] font-bold text-slate-800 shrink-0 whitespace-nowrap shadow-2xs">
                  Livreurs : <strong className="text-emerald-700">{listeResumeCloture.length}</strong>
                </div>
              </div>

              {listeResumeCloture.length === 0 ? (
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs text-center text-slate-400 font-bold italic text-[9px]">
                  Aucune commande livrée en attente de clôture pour cette période.
                </div>
              ) : (
                <div className="space-y-1.5 w-full max-w-full overflow-hidden">
                  {listeResumeCloture.map((item, index) => {
                    const resteAVerser = item.montantTotalEncaisse - item.totalFraisLivraison;
                    return (
                      <div key={index} className="bg-white rounded-xl p-[clamp(6px,2.2vw,10px)] border border-slate-200 shadow-sm space-y-1.5 text-slate-900 w-full overflow-hidden">
                        <div className="flex justify-between items-center border-b border-slate-100 pb-1 gap-1 min-w-0">
                          <span className="font-black text-[clamp(8.5px,2.6vw,10px)] uppercase text-blue-700 flex items-center gap-1 min-w-0 truncate">
                            🛵 <span className="truncate">{item.nom}</span>
                          </span>
                          <span className="bg-orange-100 text-orange-800 font-extrabold px-1.5 py-0.2 rounded-full text-[clamp(6.5px,2vw,8px)] shrink-0 whitespace-nowrap">
                            {item.nombreCommandes} cmd(s)
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-1 text-center pt-0.5 w-full">
                          <div className="bg-slate-50 p-[clamp(4px,1.5vw,6px)] rounded-lg border border-slate-100 min-w-0">
                            <span className="block text-[clamp(6px,1.8vw,7.5px)] text-slate-500 uppercase font-bold truncate">Encaissé</span>
                            <span className="block font-mono font-black text-emerald-700 text-[clamp(8px,2.5vw,10px)] truncate">{item.montantTotalEncaisse.toLocaleString('fr-FR')} F</span>
                          </div>
                          <div className="bg-slate-50 p-[clamp(4px,1.5vw,6px)] rounded-lg border border-slate-100 min-w-0">
                            <span className="block text-[clamp(6px,1.8vw,7.5px)] text-slate-500 uppercase font-bold truncate">Frais</span>
                            <span className="block font-mono font-bold text-slate-700 text-[clamp(8px,2.5vw,10px)] truncate">{item.totalFraisLivraison.toLocaleString('fr-FR')} F</span>
                          </div>
                          <div className="bg-emerald-50 p-[clamp(4px,1.5vw,6px)] rounded-lg border border-emerald-200 min-w-0">
                            <span className="block text-[clamp(6px,1.8vw,7.5px)] text-emerald-800 uppercase font-bold truncate">Total / Net</span>
                            <span className="block font-mono font-black text-emerald-900 text-[clamp(8px,2.5vw,10px)] truncate">{resteAVerser.toLocaleString('fr-FR')} F</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <div className="bg-slate-100 text-slate-900 p-[clamp(6px,2.2vw,10px)] rounded-xl border border-slate-300 space-y-1.5 shadow-sm w-full max-w-full overflow-hidden">
                    <div className="flex justify-between items-center border-b border-slate-200 pb-1 gap-1 min-w-0">
                      <span className="font-black text-[clamp(7.5px,2.3vw,9px)] uppercase tracking-wider text-slate-900 flex items-center gap-1 min-w-0 truncate">
                        📋 CLÔTURE & VERSEMENT GLOBAL
                      </span>
                      {caisseSelectionneeCloture && (
                        <span className="bg-white text-slate-800 px-1.5 py-0.2 rounded text-[clamp(6.5px,1.9vw,7.5px)] font-bold border border-slate-300 truncate max-w-[85px] shrink-0">
                          {caisses.find(c => String(c.id) === String(caisseSelectionneeCloture))?.nom_caisse || caisseSelectionneeCloture}
                        </span>
                      )}
                    </div>

                    {/* LIGNE 1 : RECETTE PARTENAIRE */}
                    <div className="bg-white p-[clamp(4px,1.5vw,6px)] rounded-lg border border-slate-200 flex items-center justify-between gap-1 w-full min-w-0 overflow-hidden">
                      <div className="min-w-0 flex-1 pr-0.5">
                        <span className="block font-black text-[clamp(6.5px,2.1vw,8px)] text-slate-800 uppercase truncate">1. Recette Partenaire (Net)</span>
                        <span className="block font-mono text-[clamp(6.5px,2vw,8px)] text-slate-500 font-bold truncate">Att: {totalAttenduRecettePartenaire.toLocaleString('fr-FR')} F</span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <div className="w-[clamp(54px,18vw,80px)] shrink-0">
                          <input
                            type="number"
                            value={totalVerseRecetteGlobal}
                            onChange={(e) => setTotalVerseRecetteGlobal(e.target.value)}
                            placeholder=""
                            className="w-full min-w-0 bg-slate-50 border border-slate-300 rounded px-1 py-1 text-center font-mono text-[clamp(8px,2.5vw,10px)] font-black text-slate-900 focus:outline-none focus:border-slate-500"
                          />
                        </div>
                        <div className="text-right min-w-[clamp(44px,14vw,58px)] shrink-0">
                          <span className="block text-[clamp(6px,1.7vw,7px)] text-slate-500 uppercase font-bold">Écart</span>
                          <span className="block font-mono text-[clamp(7px,2.2vw,9px)] font-black text-slate-900 whitespace-nowrap">{ecartRecetteGlobale.toLocaleString('fr-FR')} F</span>
                        </div>
                      </div>
                    </div>

                    {/* LIGNE 2 : FRAIS DE LIVRAISON */}
                    <div className="bg-white p-[clamp(4px,1.5vw,6px)] rounded-lg border border-slate-200 flex items-center justify-between gap-1 w-full min-w-0 overflow-hidden">
                      <div className="min-w-0 flex-1 pr-0.5">
                        <span className="block font-black text-[clamp(6.5px,2.1vw,8px)] text-slate-800 uppercase truncate">2. Frais de Livraison</span>
                        <span className="block font-mono text-[clamp(6.5px,2vw,8px)] text-slate-500 font-bold truncate">Att: {totalFraisLivraisonGlobalCloture.toLocaleString('fr-FR')} F</span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <div className="w-[clamp(54px,18vw,80px)] shrink-0">
                          <input
                            type="number"
                            value={totalVerseFraisLivraison}
                            onChange={(e) => setTotalVerseFraisLivraison(e.target.value)}
                            placeholder=""
                            className="w-full min-w-0 bg-slate-50 border border-slate-300 rounded px-1 py-1 text-center font-mono text-[clamp(8px,2.5vw,10px)] font-black text-slate-900 focus:outline-none focus:border-slate-500"
                          />
                        </div>
                        <div className="text-right min-w-[clamp(44px,14vw,58px)] shrink-0">
                          <span className="block text-[clamp(6px,1.7vw,7px)] text-slate-500 uppercase font-bold">Écart</span>
                          <span className="block font-mono text-[clamp(7px,2.2vw,9px)] font-black text-slate-900 whitespace-nowrap">{ecartFraisLivraison.toLocaleString('fr-FR')} F</span>
                        </div>
                      </div>
                    </div>

                    {/* LIGNE FLUIDE : DATE DÉVERSEMENT + BOUTON VALIDER ET CLÔTURER */}
                    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-1 pt-0.5 items-stretch w-full min-w-0">
                      <div className="bg-white border border-slate-300 rounded-lg px-[clamp(4px,1.2vw,6px)] py-1 flex items-center justify-between gap-1 shadow-2xs min-w-0 overflow-hidden">
                        <label htmlFor="date-deversement-cloture" className="font-black text-[clamp(6px,1.8vw,7.5px)] text-slate-800 uppercase flex items-center gap-0.5 min-w-0 shrink">
                          <span className="shrink-0">📅</span>
                          <span className="truncate">Date :</span>
                        </label>
                        <input
                          id="date-deversement-cloture"
                          type="date"
                          value={dateDeversementCloture}
                          onChange={(e) => setDateDeversementCloture(e.target.value)}
                          className="min-w-0 flex-1 max-w-full bg-slate-50 border border-slate-300 rounded px-[clamp(2px,0.8vw,4px)] py-0.5 font-mono font-black text-slate-900 text-[clamp(6.5px,2vw,8.5px)] focus:outline-none focus:border-orange-500"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={sauvegardeEnCours}
                        onClick={() => {
                          const caisseInit = caisses.find(c => String(c.id) === String(caisseSelectionneeCloture)) || null;
                          setCaisseEnAttenteConfirmation(caisseInit);
                          setModalCaisseClotureOuverte(true);
                        }}
                        className="w-full min-w-0 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-black py-1.5 px-[clamp(4px,1.5vw,8px)] rounded-lg text-[clamp(6.2px,2vw,8.5px)] uppercase tracking-tight transition shadow-sm border border-slate-900 flex items-center justify-center overflow-hidden"
                      >
                        <span className="truncate block w-full text-center">
                          {sauvegardeEnCours ? 'Enregistrement...' : 'Valider et clôturer ➔'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {sousOngletCloture === 'liste' && (
            <div className="space-y-2">
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs space-y-1.5">
                <h4 className="font-black text-slate-900 uppercase text-[9px]">
                  📋 HISTORIQUE DES CLÔTURES ({cloturesEffectuees.length}) - Cliquez sur une ligne pour la modifier ou la supprimer
                </h4>
              </div>

              {cloturesEffectuees.length === 0 ? (
                <div className="bg-white p-6 text-center text-slate-400 font-bold italic rounded-xl border border-slate-200 text-[9px]">
                  Aucune clôture de caisse enregistrée.
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 uppercase text-[8px] font-black border-b border-slate-200">
                          <th className="p-1.5">Date</th>
                          <th className="p-1.5 font-mono">N° Pièce</th>
                          <th className="p-1.5 text-right">Attendu</th>
                          <th className="p-1.5 text-right">Versé</th>
                          <th className="p-1.5 text-right">Écart</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-[9px]">
                        {cloturesEffectuees.map((cl) => {
                          const dateObj = new Date(cl.created_at || cl.date_debut);
                          const dateFormatee = !isNaN(dateObj.getTime()) ? dateObj.toLocaleDateString('fr-FR') : '-';
                          const atten = Number(cl.montant_total_encaisse || cl.montant_attendu || 0);
                          const verse = Number(cl.montant_reel_verse || cl.montant_verse || 0);
                          const ecart = Number(cl.ecart_caisse || cl.ecart || 0);

                          return (
                            <tr
                              key={cl.id}
                              onClick={() => {
                                setClotureEnEdition(cl);
                                setVerseModifieCloture(String(verse));
                                setModalModificationClotureOuverte(true);
                              }}
                              className="hover:bg-amber-50 cursor-pointer transition"
                            >
                              <td className="p-1.5 font-bold text-slate-700 whitespace-nowrap">{dateFormatee}</td>
                              <td className="p-1.5 font-mono font-black text-orange-600 whitespace-nowrap">{cl.code_cloture || 'LIVR-00'}</td>
                              <td className="p-1.5 text-right font-mono font-bold text-slate-700">{atten.toLocaleString('fr-FR')}</td>
                              <td className="p-1.5 text-right font-mono font-black text-emerald-700">{verse.toLocaleString('fr-FR')}</td>
                              <td className={`p-1.5 text-right font-mono font-bold ${ecart === 0 ? 'text-slate-600' : 'text-slate-900'}`}>
                                {ecart.toLocaleString('fr-FR')}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODALE PLEIN ÉCRAN : ÉTAT RÉCAPITULATIF DES CLÔTURES DES LIVRAISONS */}
      {modalEtatClotureOuverte && (
        <div className="fixed inset-0 bg-slate-200 z-50 overflow-y-auto p-2.5 sm:p-4">
          <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-300 shadow-xl overflow-hidden">
            <div className="bg-slate-900 text-white px-3.5 py-3 border-b border-slate-800 flex justify-between items-center gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider">
                    CLÔTURE
                  </span>
                  <span className="text-slate-300 text-[9px] font-bold truncate">
                    {clotureDateDebut === clotureDateFin
                      ? formaterDateJJMMAAAA(clotureDateDebut)
                      : `Du ${formaterDateJJMMAAAA(clotureDateDebut)} au ${formaterDateJJMMAAAA(clotureDateFin)}`}
                  </span>
                </div>
                <h2 className="font-black text-white text-[11px] sm:text-xs uppercase tracking-wide mt-0.5 truncate">
                  ÉTAT DES CLÔTURES DES LIVRAISONS —{' '}
                  <span className="text-amber-400">
                    {clotureDateDebut === clotureDateFin
                      ? formaterDateJJMMAAAA(clotureDateDebut)
                      : `Du ${formaterDateJJMMAAAA(clotureDateDebut)} au ${formaterDateJJMMAAAA(clotureDateFin)}`}
                  </span>
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={imprimerEtatCloturesJournee}
                  disabled={listeEtatCompletCloture.length === 0}
                  className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-black px-2.5 py-1.5 rounded-lg text-[9px] uppercase flex items-center gap-1 shadow-sm border border-emerald-400/30 transition"
                >
                  <span>🖨️</span>
                  <span>Imprimer</span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalEtatClotureOuverte(false)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-black px-2.5 py-1.5 rounded-lg text-[9px] uppercase border border-slate-700 transition"
                >
                  ✕ Fermer
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-4 bg-slate-50 space-y-2.5">
              <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs flex justify-between items-center gap-2">
                <div className="min-w-0">
                  <span className="block font-black text-slate-900 uppercase text-[10px] truncate">
                    ÉTAT DES CLÔTURES • {clotureDateDebut === clotureDateFin ? formaterDateJJMMAAAA(clotureDateDebut) : `Du ${formaterDateJJMMAAAA(clotureDateDebut)} au ${formaterDateJJMMAAAA(clotureDateFin)}`}
                  </span>
                  <span className="text-[8.5px] font-bold text-slate-500 block truncate">
                    Situation complète de tous les livreurs de la journée
                  </span>
                </div>
                <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full font-black text-[8.5px] shrink-0">
                  {listeEtatCompletCloture.length} livreur(s)
                </span>
              </div>

              {listeEtatCompletCloture.length === 0 ? (
                <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-slate-400 font-bold italic text-[10px]">
                  Aucune livraison enregistrée pour cette période.
                </div>
              ) : (
                <div className="space-y-2">
                  {listeEtatCompletCloture.map((item, index) => {
                    const resteAVerser = item.montantTotalEncaisse - item.totalFraisLivraison;
                    return (
                      <div key={index} className="bg-white rounded-xl p-3 border border-slate-200 shadow-2xs space-y-2 text-slate-900">
                        <div className="flex justify-between items-center border-b border-slate-100 pb-1.5 gap-2">
                          <span className="font-black text-[11px] uppercase text-blue-700 flex items-center gap-1.5 truncate">
                            🛵 {item.nom}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.estCloture ? (
                              <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 font-extrabold px-1.5 py-0.5 rounded-full text-[8px] uppercase">
                                ✓ Clôturé
                              </span>
                            ) : (
                              <span className="bg-amber-100 text-amber-800 border border-amber-200 font-extrabold px-1.5 py-0.5 rounded-full text-[8px] uppercase">
                                En attente
                              </span>
                            )}
                            <span className="bg-orange-100 text-orange-800 font-extrabold px-2 py-0.5 rounded-full text-[8.5px]">
                              {item.nombreCommandes} cmd(s)
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80">
                            <span className="block text-[8px] text-slate-500 uppercase font-bold">Encaissé</span>
                            <span className="font-mono font-black text-emerald-700 text-[11px]">
                              {item.montantTotalEncaisse.toLocaleString('fr-FR')} F
                            </span>
                          </div>
                          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80">
                            <span className="block text-[8px] text-slate-500 uppercase font-bold">Frais</span>
                            <span className="font-mono font-bold text-slate-700 text-[11px]">
                              {item.totalFraisLivraison.toLocaleString('fr-FR')} F
                            </span>
                          </div>
                          <div className="bg-emerald-50 p-2 rounded-lg border border-emerald-200">
                            <span className="block text-[8px] text-emerald-800 uppercase font-bold">Total / Net</span>
                            <span className="font-mono font-black text-emerald-900 text-[11px]">
                              {resteAVerser.toLocaleString('fr-FR')} F
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="bg-slate-200/90 text-slate-900 p-3 rounded-xl border border-slate-300 shadow-2xs space-y-2 mt-1">
                <div className="flex justify-between items-center text-[8.5px] font-black uppercase tracking-wider text-slate-800 border-b border-slate-300 pb-1.5">
                  <span className="flex items-center gap-1">
                    <span>📊</span>
                    <span>SITUATION RÉCAPITULATIVE GLOBALE</span>
                  </span>
                  <span className="bg-white text-slate-800 border border-slate-300 px-2 py-0.5 rounded-full font-mono text-[8.5px]">
                    {totalCommandesCompletCloture} CMD(S)
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-white border border-slate-300/90 rounded-lg p-2">
                    <span className="block text-[7.5px] text-slate-500 uppercase font-bold">Total Encaissé</span>
                    <span className="font-mono font-black text-sky-700 text-[11px] sm:text-xs">
                      {totalEncaisseCompletCloture.toLocaleString('fr-FR')} F
                    </span>
                  </div>

                  <div className="bg-white border border-slate-300/90 rounded-lg p-2">
                    <span className="block text-[7.5px] text-slate-500 uppercase font-bold">Total Frais</span>
                    <span className="font-mono font-black text-amber-700 text-[11px] sm:text-xs">
                      {totalFraisCompletCloture.toLocaleString('fr-FR')} F
                    </span>
                  </div>

                  <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-2">
                    <span className="block text-[7.5px] text-emerald-800 uppercase font-bold">Net à Reverser</span>
                    <span className="font-mono font-black text-emerald-900 text-[11px] sm:text-xs">
                      {totalNetCompletCloture.toLocaleString('fr-FR')} F
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de modification / suppression d'une clôture */}
      {modalModificationClotureOuverte && clotureEnEdition && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-4 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs">MODIFIER OU SUPPRIMER LA CLÔTURE</h4>
              <button type="button" onClick={() => setModalModificationClotureOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm">✕</button>
            </div>

            <div className="space-y-2 text-[9.5px]">
              <p className="font-bold text-slate-700">Pièce : <span className="font-mono text-orange-600 font-black">{clotureEnEdition.code_cloture}</span></p>
              <p className="font-bold text-slate-700">Montant Attendu : <span className="font-mono font-black text-slate-900">{Number(clotureEnEdition.montant_total_encaisse || 0).toLocaleString('fr-FR')} F</span></p>

              <div>
                <label className="block font-black mb-1 uppercase text-slate-700">Nouveau Montant Versé</label>
                <input
                  type="number"
                  value={verseModifieCloture}
                  onChange={(e) => setVerseModifieCloture(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded p-1.5 font-mono font-black text-xs text-slate-900"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={sauvegardeEnCours}
                onClick={supprimerClotureActuelle}
                className="bg-red-600 hover:bg-red-700 text-white font-black py-2 px-3 rounded-xl text-[9px] uppercase shadow-md"
              >
                Supprimer 🗑️
              </button>
              <button
                type="button"
                onClick={() => setModalModificationClotureOuverte(false)}
                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2 rounded-xl text-[9px] uppercase"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={sauvegardeEnCours}
                onClick={sauvegarderModificationCloture}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black py-2 rounded-xl text-[9px] uppercase shadow-md"
              >
                {sauvegardeEnCours ? 'Patientez...' : 'Enregistrer ✓'}
              </button>
            </div>
          </div>
        </div>
      )}

      {vueActive === 'RAPPORT' && (
        <div className="space-y-2">
          <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs space-y-1.5">
            <div className="flex justify-between items-center border-b border-slate-100 pb-1">
              <span className="font-black text-blue-900 uppercase text-[9px] flex items-center gap-1">
                📊 RAPPORT DE LIVRAISON : COMMANDES LIVRÉES
              </span>
              {(rapportDateDebut !== premierJourMoisStr || rapportDateFin !== dernierJourMoisStr || rapportLivreur || rapportPartenaire) && (
                <button
                  type="button"
                  onClick={() => {
                    setRapportDateDebut(premierJourMoisStr);
                    setRapportDateFin(dernierJourMoisStr);
                    setRapportLivreur('');
                    setRapportPartenaire('');
                  }}
                  className="text-blue-600 hover:text-blue-700 font-bold text-[8.5px] underline"
                >
                  Réinitialiser
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">Début</label>
                  <input
                    type="date"
                    value={rapportDateDebut}
                    onChange={(e) => setRapportDateDebut(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px]"
                  />
                </div>

                <div>
                  <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">Fin</label>
                  <input
                    type="date"
                    value={rapportDateFin}
                    onChange={(e) => setRapportDateFin(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">Livreur</label>
                  <button
                    type="button"
                    onClick={() => { setRechercheRapportLivreurInput(''); setModalRapportLivreurOuverte(true); }}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-bold text-slate-900 text-[9px] uppercase text-left flex justify-between items-center truncate"
                  >
                    <span className="truncate">{rapportLivreur || 'TOUS'}</span>
                    <span className="text-slate-400 shrink-0 text-[7px]">🔍</span>
                  </button>
                </div>

                <div>
                  <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">Partenaire</label>
                  <button
                    type="button"
                    onClick={() => { setRechercheRapportPartenaireInput(''); setModalRapportPartenaireOuverte(true); }}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-bold text-slate-900 text-[9px] text-left flex justify-between items-center truncate"
                  >
                    <span className="truncate">
                      {rapportPartenaire ? (partenaires.find(p => String(p.id) === String(rapportPartenaire))?.nom_fournisseur || partenaires.find(p => String(p.id) === String(rapportPartenaire))?.nom || 'TOUS') : 'TOUS'}
                    </span>
                    <span className="text-slate-400 shrink-0 text-[7px]">🔍</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div ref={rapportRef} className="space-y-1.5">
            <div className="bg-slate-900 text-white px-2.5 py-1.5 rounded-xl border border-slate-800 shadow-sm flex flex-col gap-1">
              <div className="flex flex-row justify-between items-center gap-1">
                <h4 className="titre-rapport-principal font-black text-[9px] uppercase tracking-wider text-orange-400 truncate">
                  RAPPORT DE LIVRAISON
                </h4>

                <div className="flex items-center gap-1 shrink-0">
                  <div className="bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700 text-[8px] font-bold whitespace-nowrap">
                    Total: <strong className="text-emerald-400">{commandesRapport.length}</strong>
                  </div>

                  <button
                    type="button"
                    onClick={imprimerRapport}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-black px-1.5 py-0.5 rounded text-[8px] transition flex items-center gap-0.5 shadow-2xs print-hide whitespace-nowrap"
                  >
                    🖨️ Imprimer
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-800 pt-0.5 flex items-center text-[8.5px] text-slate-300 font-extrabold truncate">
                Livreur : <span className="text-blue-400 uppercase ml-1">{nomLivreurRapport}</span>
              </div>
            </div>

            {chargement && commandes.length === 0 ? (
              <div className="p-6 text-center text-slate-400 font-bold bg-white rounded-xl border border-slate-200">Chargement...</div>
            ) : commandesRapport.length === 0 ? (
              <div className="p-6 text-center text-slate-400 font-bold italic bg-white rounded-xl border border-slate-200 text-[9px]">
                Aucune livraison validée ne correspond à vos critères.
              </div>
            ) : (
              <div className="bg-white rounded-xl overflow-hidden shadow-sm border border-slate-200">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 uppercase text-[8px] font-black border-b border-slate-200">
                        <th className="p-1.5 cursor-pointer hover:bg-slate-200 transition select-none" onClick={() => gererTri('date')}>
                          Date {colonneTri === 'date' && (ordreTri === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="p-1.5 cursor-pointer hover:bg-slate-200 transition select-none" onClick={() => gererTri('numero')}>
                          N° Cmd {colonneTri === 'numero' && (ordreTri === 'asc' ? '▲' : '▼')}
                        </th>
                        {!rapportPartenaire && (
                          <th className="p-1.5 cursor-pointer hover:bg-slate-200 transition select-none" onClick={() => gererTri('partenaire')}>
                            Partenaire {colonneTri === 'partenaire' && (ordreTri === 'asc' ? '▲' : '▼')}
                          </th>
                        )}
                        <th className="p-1.5 cursor-pointer hover:bg-slate-200 transition select-none" onClick={() => gererTri('article')}>
                          Article {colonneTri === 'article' && (ordreTri === 'asc' ? '▲' : '▼')}
                        </th>
                        {!rapportLivreur && <th className="p-1.5">Livreur</th>}
                        <th className="p-1.5 text-right cursor-pointer hover:bg-slate-200 transition select-none" onClick={() => gererTri('montant')}>
                          Montant {colonneTri === 'montant' && (ordreTri === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="p-1.5 text-right cursor-pointer hover:bg-slate-200 transition select-none" onClick={() => gererTri('frais')}>
                          Frais {colonneTri === 'frais' && (ordreTri === 'asc' ? '▲' : '▼')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-[9px]">
                      {commandesRapportTriees.map((cmd) => {
                        const lignesCmd = lignesCommandesMap[cmd.id] || [];
                        return (
                          <tr key={cmd.id} className="hover:bg-slate-50 transition">
                            <td className="p-1.5 font-bold text-slate-600 whitespace-nowrap">{formaterDateJJMMAAAA(cmd.date_commande)}</td>
                            <td className="p-1.5 font-mono font-black text-orange-600 whitespace-nowrap">{cmd.numero_commande}</td>
                            {!rapportPartenaire && <td className="p-1.5 font-extrabold text-slate-900 truncate max-w-[80px]">{cmd.nom_partenaire}</td>}
                            <td className="p-1.5">
                              {lignesCmd.length > 0 ? (
                                <div className="flex flex-wrap gap-0.5">
                                  {lignesCmd.map((l, idx) => (
                                    <span key={idx} className="bg-slate-100 text-slate-800 font-bold px-1 py-0.2 rounded text-[8px]">
                                      {l.designation} <span className="text-orange-600 font-black">x{l.quantite}</span>
                                    </span>
                                  ))}
                                </div>
                              ) : cmd.point_a ? (
                                <span className="text-slate-800 font-bold text-[8px]">
                                  📍 <strong className="text-slate-900">{cmd.point_a}</strong> ➔ <strong className="text-orange-600">{cmd.adresse_livraison}</strong>
                                </span>
                              ) : cmd.nature_colis ? (
                                <span className="text-blue-700 font-bold text-[8px]">📦 {cmd.nature_colis}</span>
                              ) : (
                                <span className="text-slate-400 italic">Sans stockage</span>
                              )}
                            </td>
                            {!rapportLivreur && <td className="p-1.5 font-bold text-blue-700 uppercase truncate max-w-[70px]">{cmd.vendeur_livreur || '-'}</td>}
                            <td className="p-1.5 text-right font-mono font-black text-emerald-700 whitespace-nowrap">
                              {Number(cmd.montant_commande || 0).toLocaleString('fr-FR')}
                            </td>
                            <td className="p-1.5 text-right font-mono font-bold text-slate-600 whitespace-nowrap">
                              {Number(cmd.frais_livraison || 0).toLocaleString('fr-FR')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="bg-emerald-900 text-white p-2 border-t border-emerald-800 grid grid-cols-4 gap-1 text-[9px] font-black text-center">
                  <div>
                    <span className="block text-[7px] text-emerald-200 uppercase">Total Cmds</span>
                    <span className="text-emerald-300 font-mono">{commandesRapport.length}</span>
                  </div>
                  <div className="border-x border-emerald-700 px-0.5">
                    <span className="block text-[7px] text-emerald-200 uppercase">Montant</span>
                    <span className="text-emerald-300 font-mono">{totalMontantRapport.toLocaleString('fr-FR')} F</span>
                  </div>
                  <div className="border-r border-emerald-700 pr-0.5">
                    <span className="block text-[7px] text-emerald-200 uppercase">Frais</span>
                    <span className="text-emerald-300 font-mono">{totalFraisRapport.toLocaleString('fr-FR')} F</span>
                  </div>
                  <div>
                    <span className="block text-[7px] text-emerald-200 uppercase">À verser</span>
                    <span className="text-orange-300 font-mono">{resteAVerserRapport.toLocaleString('fr-FR')} F</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {vueActive === 'CREATION' && (
        <div className="space-y-2">
          <div className="bg-white p-2.5 rounded-xl shadow-md border border-slate-200 space-y-2">
            <div className="grid grid-cols-12 gap-1.5">
              <div className="col-span-3">
                <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">Date *</label>
                <input
                  type="date"
                  required
                  disabled={documentEnLectureSeule}
                  value={dateCommande}
                  onChange={(e) => handleChangementDate(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  className="w-full bg-white border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs disabled:opacity-70 disabled:bg-slate-100"
                />
              </div>

              <div className="col-span-6">
                <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">Partenaire *</label>
                <button
                  type="button"
                  disabled={documentEnLectureSeule}
                  onClick={() => { if (documentEnLectureSeule) return; setRecherchePartenaireInput(''); setModalPartenaireOuverte(true); }}
                  className="w-full bg-white border border-slate-300 rounded p-1 font-extrabold text-slate-900 text-[10px] shadow-xs text-left flex justify-between items-center truncate disabled:opacity-70"
                >
                  <span className="truncate">
                    {idPartenaire ? (partenaires.find(p => String(p.id) === String(idPartenaire))?.nom_fournisseur || partenaires.find(p => String(p.id) === String(idPartenaire))?.nom || '') : ''}
                  </span>
                  <span className="text-slate-400 shrink-0 text-[8px]">🔍</span>
                </button>
              </div>

              <div className="col-span-3">
                <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">N° CMD *</label>
                <div className="flex items-center bg-white border border-slate-300 rounded overflow-hidden shadow-xs">
                  <span className="bg-slate-100 px-1 py-1 text-[8px] font-black text-orange-600 border-r border-slate-300 shrink-0">
                    CMD-
                  </span>
                  <input
                    ref={inputNumeroCmdRef}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    disabled={documentEnLectureSeule}
                    value={numeroCommande}
                    onChange={(e) => setNumeroCommande(e.target.value.replace(/[^0-9]/g, ''))}
                    onFocus={(e) => e.target.select()}
                    placeholder=""
                    className="w-full p-1 font-mono text-[9px] font-black text-slate-900 bg-white focus:outline-none disabled:opacity-70 text-center"
                  />
                </div>
              </div>
            </div>

            <div className="hidden">
              <select
                disabled
                value={depotId}
                className="w-full bg-slate-100 border border-slate-300 rounded p-1 font-extrabold text-orange-700 text-xs shadow-xs cursor-not-allowed"
              >
                <option value="AUCUN_DEPOT"></option>
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom_depot || d.nom || d.libelle}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase truncate">
                  N° Client * <span className={`text-[7px] font-bold ${numeroClient.trim().length === 9 ? 'text-emerald-600' : 'text-rose-600'}`}>({numeroClient.trim().length}/9)</span>
                </label>
                <input
                  ref={inputNumeroClientRef}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  required
                  maxLength={9}
                  disabled={documentEnLectureSeule}
                  value={numeroClient}
                  onChange={(e) => setNumeroClient(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (numeroClient.trim().length !== 9) {
                        setModalDoublonMessage('Le numéro du client doit comporter exactement 9 chiffres.');
                        return;
                      }
                      if (inputAdresseRef.current) {
                        inputAdresseRef.current.focus();
                        inputAdresseRef.current.select();
                      }
                    }
                  }}
                  onFocus={(e) => e.target.select()}
                  placeholder=""
                  className={`w-full bg-white border rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs font-mono disabled:opacity-70 ${
                    numeroClient.trim().length === 9 ? 'border-emerald-500' : 'border-rose-300 focus:border-rose-500'
                  }`}
                />
              </div>

              <div>
                <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase truncate">Adresse *</label>
                <input
                  ref={inputAdresseRef}
                  type="text"
                  required
                  list="liste-zones-commandes"
                  disabled={documentEnLectureSeule}
                  value={adresseLivraison}
                  onChange={(e) => handleChangementAdresse(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder=""
                  className="w-full bg-white border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs uppercase disabled:opacity-70"
                />
                <datalist id="liste-zones-commandes">
                  {grilleTarifaire.map((tarif) => (
                    <option key={tarif.id} value={tarif.nom_zone}>
                      {tarif.nom_zone} ({Number(tarif.frais).toLocaleString('fr-FR')} F)
                    </option>
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase truncate">Montant *</label>
                <input
                  ref={inputMontantRef}
                  type="number"
                  inputMode="numeric"
                  step="0.01"
                  required
                  disabled={documentEnLectureSeule}
                  value={montantSaisi}
                  onChange={(e) => setMontantSaisi(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder=""
                  className="w-full bg-white border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs disabled:opacity-70"
                />
              </div>
            </div>

            {partenaireSansStockage && (
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <div>
                  <label className="block font-black mb-0.5 text-[8px] text-orange-700 uppercase">Point A (Départ) *</label>
                  <input
                    type="text"
                    required
                    disabled={documentEnLectureSeule}
                    value={pointADepart}
                    onChange={(e) => setPointADepart(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    placeholder=""
                    className="w-full bg-orange-50/50 border border-orange-300 rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs uppercase disabled:opacity-70"
                  />
                </div>

                <div>
                  <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">Nature colis</label>
                  <input
                    type="text"
                    disabled={documentEnLectureSeule}
                    value={natureColis}
                    onChange={(e) => setNatureColis(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    placeholder=""
                    className="w-full bg-white border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs uppercase disabled:opacity-70"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="bg-blue-50/70 border-2 border-blue-200 p-2.5 rounded-xl shadow-md space-y-1.5">
            <div className="flex items-center justify-between border-b border-blue-200 pb-1">
              <span className="font-black text-blue-900 text-[9px] uppercase flex items-center gap-1">
                🔒 ZONE RÉSERVÉE AU SUPERVISEUR
              </span>
              <span className="bg-blue-900 text-blue-100 px-2 py-0.5 rounded text-[8px] font-mono font-black tracking-wider uppercase">
                USER : {nomUtilisateurConnecteReel || 'UTILISATEUR'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block font-black mb-0.5 text-[8px] text-blue-900 uppercase truncate">Frais</label>
                <input
                  type="number"
                  inputMode="numeric"
                  step="0.01"
                  disabled={documentEnLectureSeule}
                  value={fraisLivraisonSaisi}
                  onChange={(e) => setFraisLivraisonSaisi(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder=""
                  className="w-full bg-white border border-blue-300 rounded p-1 font-bold text-blue-900 text-[10px] shadow-xs disabled:opacity-70"
                />
              </div>

              <div>
                <label className="block font-black mb-0.5 text-[8px] text-blue-900 uppercase truncate">
                  Livreur * <span className={`text-[7px] font-bold ${livreurEstRenseigne ? 'text-emerald-600' : 'text-rose-600'}`}>({livreurEstRenseigne ? 'OK' : 'Obligatoire'})</span>
                </label>
                <button
                  type="button"
                  disabled={documentEnLectureSeule}
                  onClick={() => { if (documentEnLectureSeule) return; setRechercheLivreurInput(''); setModalLivreurOuverte(true); }}
                  className={`w-full bg-white border rounded p-1 font-extrabold text-[9px] shadow-xs uppercase text-left flex justify-between items-center truncate disabled:opacity-70 ${
                    livreurEstRenseigne ? 'border-emerald-500 text-blue-900' : 'border-rose-400 text-rose-500'
                  }`}
                >
                  <span className="truncate">{livreurEstRenseigne ? livreurAssigne : 'Choisir...'}</span>
                  <span className="text-slate-400 shrink-0 text-[7px]">🔍</span>
                </button>
              </div>

              <div>
                <label className="block font-black mb-0.5 text-[8px] text-blue-900 uppercase truncate">Statut *</label>
                <button
                  type="button"
                  disabled={documentEnLectureSeule}
                  onClick={() => { if (documentEnLectureSeule) return; setModalStatutCreationOuverte(true); }}
                  className="w-full bg-white border border-blue-300 rounded p-1 font-extrabold text-blue-900 text-[9px] shadow-xs uppercase text-left flex justify-between items-center truncate disabled:opacity-70"
                >
                  <span className="truncate">{statutCommandeSaisi}</span>
                  <span className="text-slate-400 shrink-0 text-[7px]">▼</span>
                </button>
              </div>
            </div>
          </div>

          {!partenaireSansStockage && (
            <div className="bg-white p-2.5 rounded-xl shadow-md border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-black text-slate-900 uppercase text-[9.5px]">Articles & Panier ({lignesSaisies.length})</span>
                <button
                  type="button"
                  disabled={!enteteValide || documentEnLectureSeule || validationEnteteEnCours}
                  onClick={validerEnteteEtOuvrirPanier}
                  className="bg-orange-600 hover:bg-orange-700 text-white font-black px-3 py-1.5 rounded-lg text-[9px] shadow-xs transition disabled:opacity-50"
                >
                  {validationEnteteEnCours ? 'Chargement...' : '➕ Ajouter les articles'}
                </button>
              </div>

              {lignesSaisies.length > 0 && (
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {lignesSaisies.map((l, index) => (
                    <div key={index} className="flex justify-between items-center bg-slate-50 border border-slate-200 p-1.5 rounded-md text-[9px]">
                      <span className="font-black text-slate-900 uppercase truncate max-w-[180px]">{l.designation}</span>
                      <span className="font-black text-orange-600">x{l.quantite}</span>
                      <span className="font-mono font-bold text-slate-700">{(l.prix_unitaire * l.quantite).toLocaleString('fr-FR')} F</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="bg-white p-2.5 rounded-xl shadow-md space-y-2">
            {partenaireSansStockage && (
              <div className="bg-orange-50 border border-orange-200 p-2 rounded-lg text-[9.5px] space-y-0.5">
                <span className="block font-black text-orange-900 uppercase">Résumé du Trajet :</span>
                <p className="font-bold text-slate-800 truncate">
                  📍 Départ : <strong className="text-slate-900">{pointADepart || 'Non défini'}</strong>
                </p>
                <p className="font-bold text-slate-800 truncate">
                  🎯 Arrivée : <strong className="text-orange-600">{adresseLivraison || 'Non défini'}</strong>
                </p>
                {numeroClient && (
                  <p className="font-bold text-slate-800 truncate">
                    📞 Client : <strong className="text-blue-700 font-mono">{numeroClient}</strong>
                  </p>
                )}
                {natureColis && (
                  <p className="font-bold text-slate-800 truncate">
                    📦 Colis : <strong className="text-blue-700">{natureColis}</strong>
                  </p>
                )}
                <p className="font-bold text-slate-800 truncate">
                  🛵 Livreur : <strong className="text-blue-600 uppercase">{livreurAssigne || 'Non assigné'}</strong>
                </p>
              </div>
            )}

            <div className="w-full bg-slate-100 px-2 py-1.5 rounded-lg border border-slate-200 flex items-center justify-between text-[10px]">
              <span className="font-black text-slate-900 uppercase">Net à payer :</span>
              <span className="font-black text-emerald-700 font-mono">{napGlobal.toLocaleString('fr-FR')} CFA</span>
            </div>

            <div className="flex gap-1.5 w-full pt-0.5 items-center">
              {commandeEnEdition && !documentEnLectureSeule && permissions.peut_supprimer ? (
                <button
                  type="button"
                  disabled={sauvegardeEnCours}
                  onClick={supprimerCommandeActuelle}
                  className="bg-red-600 hover:bg-red-700 text-white font-black px-3 py-1.5 rounded-lg text-[9px] transition shadow-xs disabled:opacity-50 flex items-center justify-center gap-1 shrink-0"
                  title="Supprimer la commande"
                >
                  <span>🗑️</span>
                  <span>Supprimer</span>
                </button>
              ) : (
                <div />
              )}

              <button
                type="button"
                disabled={sauvegardeEnCours}
                onClick={() => {
                  setLignesSaisies([]);
                  setStocksArticlesCache({});
                  setVueActive('LISTE');
                  setCommandeEnEdition(null);
                  setSnapshotCommandeInitiale(null);
                  setDocumentEnLectureSeule(false);
                }}
                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-1.5 px-2 rounded-lg text-[9px] transition text-center disabled:opacity-50"
              >
                Fermer
              </button>

              {!documentEnLectureSeule && ((commandeEnEdition && permissions.peut_modifier) || (!commandeEnEdition && permissions.peut_creer)) && (
                <button
                  type="button"
                  disabled={
                    sauvegardeEnCours ||
                    !enteteValide ||
                    !panierValidePourValidation ||
                    (commandeEnEdition && !aEteModifie)
                  }
                  onClick={() => setModalConfirmationOuverte(true)}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black py-1.5 px-2 rounded-lg text-[9px] transition shadow-xs text-center truncate"
                >
                  {commandeEnEdition ? 'Mettre à jour ➔' : 'Valider la commande ➔'}
                </button>
              )}
            </div>
          </div>

          {modalPanierOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-3">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
                <div className="flex justify-between items-center bg-slate-900 text-white p-3">
                  <h4 className="font-black uppercase text-xs flex items-center gap-1.5">
                    <span>🛒</span> SÉLECTION DES ARTICLES & PANIER
                  </h4>
                  <button type="button" onClick={() => setModalPanierOuverte(false)} className="text-slate-300 hover:text-white font-black text-sm px-1.5 py-0.5 rounded-md">✕</button>
                </div>

                <div className="p-3 grid grid-cols-2 gap-3 flex-1 overflow-hidden">
                  <div className="flex flex-col space-y-2 overflow-hidden border-r border-slate-200 pr-2">
                    <div className="flex justify-between items-center">
                      <span className="font-black text-slate-800 text-[9px] uppercase">Articles disponibles</span>
                      <button
                        type="button"
                        onClick={() => setModalArticleOuverte(true)}
                        className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-2 py-0.5 rounded text-[8px]"
                      >
                        🔍 Rechercher
                      </button>
                    </div>

                    <div className="overflow-y-auto flex-1 space-y-1">
                      {articlesFiltres.length === 0 ? (
                        <div className="p-4 text-center text-slate-400 font-bold italic text-[9px]">Aucun article disponible.</div>
                      ) : (
                        articlesFiltres.map((art) => {
                          const idArt = art.id_article;
                          return (
                            <ArticleItemStockCard
                              key={`${idArt}_${livreurAssigne}_${depotId}`}
                              art={art}
                              onSelect={() => ajouterArticleAuPanier(art)}
                              chargerStock={async () => await recupererStockReelRPC(idArt, livreurAssigne)}
                            />
                          );
                        })
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col space-y-2 overflow-hidden">
                    <span className="font-black text-slate-800 text-[9px] uppercase">Panier en cours</span>

                    <div className="overflow-y-auto flex-1 space-y-1.5">
                      {lignesSaisies.length === 0 ? (
                        <div className="p-6 text-center text-slate-400 font-bold italic text-[9px] flex items-center justify-center h-full">Panier vide.</div>
                      ) : (
                        lignesSaisies.map((l, index) => (
                          <div key={index} className="flex justify-between items-center bg-slate-50 border border-slate-200 p-1.5 rounded-lg text-[9px]">
                            <div className="truncate pr-1">
                              <p className="font-black uppercase text-slate-900 text-[9px] truncate">{l.designation}</p>
                              <span className="font-mono font-bold text-slate-500">{l.prix_unitaire} F</span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button type="button" onClick={() => modifierQuantiteLigne(index, -1)} className="bg-slate-200 text-slate-800 font-black w-4 h-4 rounded flex items-center justify-center text-[9px]">-</button>
                              <span className="font-black text-orange-600 w-4 text-center">{l.quantite}</span>
                              <button type="button" onClick={() => modifierQuantiteLigne(index, 1)} className="bg-slate-200 text-slate-800 font-black w-4 h-4 rounded flex items-center justify-center text-[9px]">+</button>
                              <button type="button" onClick={() => supprimerLignePanier(index)} className="text-red-600 font-bold ml-1 text-xs">✕</button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-slate-100 p-3 border-t border-slate-200 flex justify-between items-center">
                  <span className="font-black text-slate-900 text-[9px]">Total articles : <strong className="text-orange-600">{lignesSaisies.reduce((acc, l) => acc + l.quantite, 0)}</strong></span>
                  <button
                    type="button"
                    disabled={lignesSaisies.length === 0}
                    onClick={() => setModalPanierOuverte(false)}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black px-4 py-2 rounded-xl text-[9.5px] uppercase shadow-md transition"
                  >
                    Valider le panier ✓
                  </button>
                </div>
              </div>
            </div>
          )}

          {modalConfirmationOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden space-y-3 p-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                    <span>⚠️</span> CONFIRMATION DE VALIDATION
                  </h4>
                  <button type="button" onClick={() => setModalConfirmationOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md">✕</button>
                </div>

                <div className="space-y-2 text-[9.5px] bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div className="flex justify-between border-b border-slate-200 pb-1">
                    <span className="font-bold text-slate-500 uppercase">Date :</span>
                    <span className="font-black text-slate-900 font-mono">{formaterDateJJMMAAAA(dateCommande)}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200 pb-1">
                    <span className="font-bold text-slate-500 uppercase">N° Commande :</span>
                    <span className="font-black text-orange-600 font-mono">CMD-{numeroCommande}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200 pb-1">
                    <span className="font-bold text-slate-500 uppercase">Livreur :</span>
                    <span className="font-black text-blue-700 uppercase">{livreurAssigne || 'Non assigné'}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200 pb-1">
                    <span className="font-bold text-slate-500 uppercase">Client (Tel) :</span>
                    <span className="font-black text-slate-900 font-mono">{numeroClient}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200 pb-1">
                    <span className="font-bold text-slate-500 uppercase">Adresse / Zone :</span>
                    <span className="font-black text-slate-900 uppercase">{adresseLivraison}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-200 pb-1">
                    <span className="font-bold text-slate-500 uppercase">Montant Total :</span>
                    <span className="font-black text-emerald-700 font-mono">{napGlobal.toLocaleString('fr-FR')} CFA</span>
                  </div>

                  <div>
                    <span className="block font-bold text-slate-500 uppercase mb-1">Articles commandés :</span>
                    {lignesSaisies.length === 0 ? (
                      <span className="italic text-slate-400">Aucun article (Sans stockage / Trajet direct)</span>
                    ) : (
                      <div className="space-y-0.5 max-h-28 overflow-y-auto">
                        {lignesSaisies.map((l, idx) => (
                          <div key={idx} className="flex justify-between text-[9px] bg-white p-1 rounded border border-slate-200">
                            <span className="font-black uppercase text-slate-800">{l.designation}</span>
                            <span className="font-black text-orange-600">x{l.quantite}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setModalConfirmationOuverte(false)}
                    className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2 rounded-xl text-[9px] uppercase transition"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={sauvegardeEnCours}
                    onClick={sauvegarderCommande}
                    className="flex-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black py-2 rounded-xl text-[9px] uppercase transition shadow-md"
                  >
                    {sauvegardeEnCours ? 'Enregistrement...' : 'Confirmer et Enregistrer ✓'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {modalConfirmationSuppressionOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden space-y-3 p-4 text-center">
                <div className="w-10 h-10 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto text-lg font-black">
                  🗑️
                </div>
                <div>
                  <h4 className="font-black text-slate-900 uppercase text-xs">CONFIRMER LA SUPPRESSION</h4>
                  <p className="text-[10px] text-slate-700 font-bold mt-1.5">
                    Voulez-vous vraiment supprimer la commande <strong className="text-red-600">{commandeEnEdition?.numero_commande}</strong> ?
                  </p>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalConfirmationSuppressionOuverte(false)}
                    className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2 rounded-xl text-[9px] uppercase transition"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={sauvegardeEnCours}
                    onClick={confirmerSuppressionCommande}
                    className="flex-1 bg-red-600 hover:bg-red-700 text-white font-black py-2 rounded-xl text-[9px] uppercase transition shadow-md"
                  >
                    {sauvegardeEnCours ? 'Suppression...' : 'Supprimer ✓'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {modalPostSuccesOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden space-y-3 p-4 text-center">
                <div className="w-10 h-10 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto text-lg font-black">
                  ✓
                </div>
                <div>
                  <h4 className="font-black text-slate-900 uppercase text-xs">COMMANDE ENREGISTRÉE !</h4>
                  <p className="text-[9px] text-slate-600 font-bold mt-1">Que souhaitez-vous faire maintenant ?</p>
                </div>

                <div className="space-y-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setModalPostSuccesOuverte(false);
                      setCommandeEnEdition(null);
                      setSnapshotCommandeInitiale(null);
                      setDocumentEnLectureSeule(false);
                      setDateCommande(dateDuJourStr);
                      setNumeroCommande('1');
                      setIdPartenaire('');
                      setDepotId('AUCUN_DEPOT');
                      setPartenaireSansStockage(false);
                      setPointADepart('');
                      setNumeroClient('');
                      setNatureColis('');
                      setMontantSaisi('');
                      setAdresseLivraison('');
                      setZoneGrilleSelectionnee('');
                      setFraisLivraisonSaisi('');
                      setLivreurAssigne('');
                      setStatutCommandeSaisi('LIVRÉ');
                      setLignesSaisies([]);
                      setStocksArticlesCache({});
                      calculerNumeroAutomatique(commandes, '', dateDuJourStr);
                    }}
                    className="w-full bg-orange-600 hover:bg-orange-700 text-white font-black py-2 rounded-xl text-[9px] uppercase transition shadow-md"
                  >
                    ➕ Saisir une nouvelle commande
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalPostSuccesOuverte(false);
                      setVueActive('LISTE');
                      setCommandeEnEdition(null);
                      setSnapshotCommandeInitiale(null);
                      setDocumentEnLectureSeule(false);
                    }}
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-2 rounded-xl text-[9px] uppercase transition shadow-md"
                  >
                    📂 Aller dans la liste
                  </button>
                </div>
              </div>
            </div>
          )}

          {modalPartenaireOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                    <span>🔍</span> PARTENAIRE
                  </h4>
                  <button type="button" onClick={() => setModalPartenaireOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
                </div>
                <div>
                  <input
                    type="text"
                    value={recherchePartenaireInput}
                    onChange={(e) => setRecherchePartenaireInput(e.target.value)}
                    placeholder=""
                    autoFocus
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
                  <div onClick={() => { handleChangementPartenaire(''); setModalPartenaireOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">
                    -- Réinitialiser --
                  </div>
                  {partenairesFiltres.map((p) => (
                    <div key={p.id} onClick={() => { handleChangementPartenaire(p.id); setModalPartenaireOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                      <span className="font-black text-xs text-slate-900 uppercase truncate">{p.nom_fournisseur || p.nom}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {modalLivreurOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                    <span>🔍</span> LIVREUR (OBLIGATOIRE) *
                  </h4>
                  <button type="button" onClick={() => setModalLivreurOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
                </div>
                <div>
                  <input
                    type="text"
                    value={rechercheLivreurInput}
                    onChange={(e) => setRechercheLivreurInput(e.target.value)}
                    placeholder=""
                    autoFocus
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
                  {livreursFiltres.map((nomEmp, idx) => (
                    <div key={idx} onClick={() => { setLivreurAssigne(nomEmp); setStocksArticlesCache({}); setModalLivreurOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                      <div className="w-7 h-7 bg-slate-200 rounded-full flex items-center justify-center shrink-0 text-slate-500 font-bold text-[10px]">
                        {nomEmp.charAt(0)}
                      </div>
                      <span className="font-black text-xs text-slate-900 uppercase truncate">{nomEmp}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {modalArticleOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                    <span>🔍</span> ARTICLE
                  </h4>
                  <button type="button" onClick={() => setModalArticleOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
                </div>
                <div>
                  <input
                    type="text"
                    value={rechercheArticleInput}
                    onChange={(e) => setRechercheArticleInput(e.target.value)}
                    placeholder=""
                    autoFocus
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
                  {articlesFiltres.length === 0 ? (
                    <div className="col-span-2 py-6 text-center text-slate-400 font-bold italic text-xs">Aucun article trouvé pour ce partenaire.</div>
                  ) : (
                    articlesFiltres.map((art) => {
                      const idArt = art.id_article;

                      return (
                        <ArticleModalItemCard
                          key={`${idArt}_${livreurAssigne}_${depotId}`}
                          art={art}
                          onSelect={() => { ajouterArticleAuPanier(art); setModalArticleOuverte(false); }}
                          chargerStock={async () => await recupererStockReelRPC(idArt, livreurAssigne)}
                        />
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {vueActive === 'LISTE' && (
        <div className="space-y-2">
          <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs space-y-1.5">
            <div className="flex justify-between items-center border-b border-slate-100 pb-1">
              <span className="font-black text-slate-900 uppercase text-[9px] flex items-center gap-1">
                🔍 FILTRER LES COMMANDES
              </span>
              {(filtrePartenaire || filtreLivreur || filtreZone || filtreDateDebut !== dateDuJourStr || filtreDateFin !== dateDuJourStr || filtreStatut) && (
                <button
                  type="button"
                  onClick={() => {
                    setFiltrePartenaire('');
                    setFiltreLivreur('');
                    setFiltreZone('');
                    setFiltreDateDebut(dateDuJourStr);
                    setFiltreDateFin(dateDuJourStr);
                    setFiltreStatut('');
                  }}
                  className="text-orange-600 hover:text-orange-700 font-bold text-[8.5px] underline"
                >
                  Réinitialiser
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-1">
                <div>
                  <label className="block font-black mb-0.5 text-[7.5px] text-slate-700 uppercase truncate">Début</label>
                  <input
                    type="date"
                    value={filtreDateDebut}
                    onChange={(e) => setFiltreDateDebut(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-1 py-0.5 font-bold text-slate-900 text-[9px]"
                  />
                </div>

                <div>
                  <label className="block font-black mb-0.5 text-[7.5px] text-slate-700 uppercase truncate">Fin</label>
                  <input
                    type="date"
                    value={filtreDateFin}
                    onChange={(e) => setFiltreDateFin(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-1 py-0.5 font-bold text-slate-900 text-[9px]"
                  />
                </div>

                <div>
                  <label className="block font-black mb-0.5 text-[7.5px] text-slate-700 uppercase truncate">Statut</label>
                  <select
                    value={filtreStatut}
                    onChange={(e) => setFiltreStatut(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-1 py-0.5 font-bold text-slate-900 text-[8.5px] uppercase"
                  >
                    <option value="">TOUS</option>
                    <option value="LIVRÉ">LIVRÉ</option>
                    <option value="EN ATTENTE">EN ATTENTE</option>
                    <option value="ANNULÉ">ANNULÉ</option>
                    <option value="REPORTE">REPORTE</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1">
                <div>
                  <label className="block font-black mb-0.5 text-[7.5px] text-slate-700 uppercase truncate">Partenaire</label>
                  <button
                    type="button"
                    onClick={() => { setRechercheFiltrePartenaireInput(''); setModalFiltrePartenaireOuverte(true); }}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-1 py-0.5 font-bold text-slate-900 text-[8.5px] text-left flex justify-between items-center truncate"
                  >
                    <span className="truncate">
                      {filtrePartenaire ? (partenaires.find(p => String(p.id) === String(filtrePartenaire))?.nom_fournisseur || partenaires.find(p => String(p.id) === String(filtrePartenaire))?.nom || 'TOUS') : 'TOUS'}
                    </span>
                    <span className="text-slate-400 shrink-0 text-[7px]">🔍</span>
                  </button>
                </div>

                <div>
                  <label className="block font-black mb-0.5 text-[7.5px] text-slate-700 uppercase truncate">Livreur</label>
                  <button
                    type="button"
                    onClick={() => { setRechercheFiltreLivreurInput(''); setModalFiltreLivreurOuverte(true); }}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-1 py-0.5 font-bold text-slate-900 text-[8.5px] uppercase text-left flex justify-between items-center truncate"
                  >
                    <span className="truncate">{filtreLivreur || 'TOUS'}</span>
                    <span className="text-slate-400 shrink-0 text-[7px]">🔍</span>
                  </button>
                </div>

                <div>
                  <label className="block font-black mb-0.5 text-[7.5px] text-slate-700 uppercase truncate">Zone</label>
                  <button
                    type="button"
                    onClick={() => { setRechercheFiltreZoneInput(''); setModalFiltreZoneOuverte(true); }}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-1 py-0.5 font-bold text-slate-900 text-[8.5px] uppercase text-left flex justify-between items-center truncate"
                  >
                    <span className="truncate">{filtreZone || 'TOUTES'}</span>
                    <span className="text-slate-400 shrink-0 text-[7px]">🔍</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between items-center bg-slate-100 p-2 rounded-lg border border-slate-200 gap-1">
              <h4 className="font-black text-[9px] uppercase tracking-wider text-slate-900 truncate">
                COMMANDES ENREGISTRÉES
              </h4>
              <div className="flex items-center gap-1 shrink-0">
                <div className="bg-white px-2 py-0.5 rounded-lg border border-slate-200 text-[8px] font-bold text-slate-800 whitespace-nowrap shadow-2xs">
                  Total : <strong className="text-orange-600">{commandesFiltrees.length}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => chargerDonnees(nombreMaxServeur)}
                  disabled={chargement}
                  title="Actualiser la liste"
                  className="bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-black px-2 py-0.5 rounded-lg text-[8px] shadow-2xs transition flex items-center gap-0.5 border border-slate-900 whitespace-nowrap"
                >
                  <span>{chargement ? '⏳' : '🔄'}</span>
                  <span>{chargement ? 'MAJ...' : 'Actualiser'}</span>
                </button>
              </div>
            </div>

            {chargement && commandes.length === 0 ? (
              <div className="p-6 text-center text-slate-400 font-bold bg-white rounded-xl border border-slate-200">Chargement...</div>
            ) : commandesFiltrees.length === 0 ? (
              <div className="p-6 text-center text-slate-400 font-bold italic bg-white rounded-xl border border-slate-200 text-[9px]">Aucune commande trouvée.</div>
            ) : (
              <>
                <div className="space-y-1.5">
                  {commandesAffichees.map((cmd) => {
                    const lignesCmd = lignesCommandesMap[cmd.id] || [];
                    const statutBrut = cmd.statut || cmd.statut_commande || 'LIVRÉ';
                    const statutNorm = statutBrut.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

                    let badgeStyle = 'bg-orange-100 text-orange-800 border-orange-200';
                    if (statutNorm === 'LIVRE') {
                      badgeStyle = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                    } else if (statutNorm === 'ANNULE') {
                      badgeStyle = 'bg-red-100 text-red-800 border-red-200 animate-clignote-rouge';
                    } else if (statutNorm === 'REPORTE') {
                      badgeStyle = 'bg-blue-100 text-blue-800 border-blue-200 animate-clignote-bleu';
                    }

                    const lienAppel = formaterLienAppel(cmd.numero_client);
                    const lienWhatsApp = formaterLienWhatsApp(cmd.numero_client);
                    const estDejaAppele = Boolean(commandesAppelees[cmd.id]);
                    const auteurSaisie = (cmd.utilisateur_saisie || '').trim().toUpperCase();

                    return (
                      <div
                        key={cmd.id}
                        onClick={() => {
                          if (!permissions.peut_modifier) return;
                          ouvrirCommandePourModification(cmd);
                        }}
                        className="bg-white rounded-xl p-2.5 shadow-sm border border-slate-200 space-y-1.5 text-slate-900 cursor-pointer hover:border-orange-500 transition"
                      >
                        <div className="flex justify-between items-center border-b border-slate-100 pb-1 gap-1">
                          <span className="font-mono font-black text-orange-600 text-[9.5px] shrink-0">{cmd.numero_commande}</span>
                          <span className="font-extrabold text-[9.5px] text-slate-900 truncate flex-1">{cmd.nom_partenaire}</span>
                          <span className="text-slate-500 font-bold text-[8px] shrink-0">{formaterDateCourte(cmd.date_commande)}</span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 text-[8.5px]">
                          <div className="flex flex-wrap items-center gap-1 min-w-0">
                            <span className="font-bold text-slate-700 truncate">
                              📍 {cmd.zone_effective_livraison || cmd.adresse_livraison}
                            </span>

                            {cmd.numero_client && (
                              <span className="inline-flex items-center gap-0.5 shrink-0">
                                <a
                                  href={lienAppel || undefined}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCommandesAppelees(prev => ({ ...prev, [cmd.id]: true }));
                                  }}
                                  title={`Appeler directement ${cmd.numero_client}`}
                                  className="font-mono font-extrabold text-blue-700 hover:text-blue-900 hover:underline bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200 inline-flex items-center gap-0.5 transition"
                                >
                                  <span>📞</span>
                                  <span>{cmd.numero_client}</span>
                                </a>

                                {lienWhatsApp && (
                                  <a
                                    href={lienWhatsApp}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCommandesAppelees(prev => ({ ...prev, [cmd.id]: true }));
                                    }}
                                    title="Contacter sur WhatsApp"
                                    className="px-1 py-0.2 rounded text-[8px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition flex items-center justify-center shrink-0"
                                  >
                                    💬
                                  </a>
                                )}

                                {estDejaAppele && (
                                  <span
                                    title="Appel / contact effectué"
                                    className="px-1 py-0.2 rounded text-[7px] font-black bg-sky-100 text-sky-800 border border-sky-200 uppercase shrink-0"
                                  >
                                    Appel ✓
                                  </span>
                                )}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0 ml-auto">
                            {auteurSaisie && (
                              <span
                                title={`Saisi par ${auteurSaisie}`}
                                className="bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.2 rounded-full text-[7.5px] font-bold uppercase truncate max-w-[90px]"
                              >
                                👤 {auteurSaisie}
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setCommandeSelectionneeStatut(cmd.id); }}
                              className={`text-[7.5px] font-extrabold px-1.5 py-0.2 rounded-full uppercase border shrink-0 cursor-pointer hover:opacity-80 transition ${badgeStyle}`}
                            >
                              {statutBrut} ▾
                            </button>
                          </div>
                        </div>

                        {lignesCmd.length > 0 && (
                          <div className="border-t border-slate-100 pt-1 flex flex-wrap items-center justify-start gap-1">
                            {lignesCmd.map((l, idx) => (
                              <span key={idx} className="bg-slate-100 text-slate-800 font-bold px-1.5 py-0.2 rounded text-[8px]">
                                {l.designation} <span className="text-orange-600 font-black">x{l.quantite}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {commandesFiltrees.length > commandesAffichees.length && (
                  <div className="pt-1 flex flex-col items-center gap-1.5">
                    <span className="text-[8px] text-slate-500 font-bold">
                      Affichage de {commandesAffichees.length} sur {commandesFiltrees.length} commande(s)
                    </span>
                    <button
                      type="button"
                      onClick={() => setLimiteCommandes(prev => prev + 50)}
                      className="bg-slate-800 hover:bg-slate-700 text-white font-black px-4 py-1.5 rounded-lg text-[8.5px] uppercase shadow-sm transition"
                    >
                      Afficher plus (+50)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {commandePourModaleStatut && (
        <div onClick={() => setCommandeSelectionneeStatut(null)} className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xs overflow-hidden space-y-2.5 p-3.5 text-center">
            <h4 className="font-black text-slate-900 uppercase text-xs flex items-center justify-center gap-1.5">
              <span>🔄</span> STATUT : <span className="text-orange-600 font-mono">{commandePourModaleStatut.numero_commande}</span>
            </h4>
            <p className="text-[9px] text-slate-500 font-bold">Choisir un nouveau statut :</p>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => changerStatutRapide(commandePourModaleStatut, 'LIVRÉ')}
                className="bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-black py-2 rounded-xl text-[9px] uppercase transition shadow-2xs"
              >
                ✓ LIVRÉ
              </button>
              <button
                type="button"
                onClick={() => changerStatutRapide(commandePourModaleStatut, 'EN ATTENTE')}
                className="bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-800 font-black py-2 rounded-xl text-[9px] uppercase transition shadow-2xs"
              >
                ⏳ EN ATTENTE
              </button>
              <button
                type="button"
                onClick={() => changerStatutRapide(commandePourModaleStatut, 'ANNULÉ')}
                className="bg-red-50 hover:bg-red-100 border border-red-200 text-red-800 font-black py-2 rounded-xl text-[9px] uppercase transition shadow-2xs animate-clignote-rouge"
              >
                ✕ ANNULÉ
              </button>
              <button
                type="button"
                onClick={() => changerStatutRapide(commandePourModaleStatut, 'REPORTE')}
                className="bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-black py-2 rounded-xl text-[9px] uppercase transition shadow-2xs animate-clignote-bleu"
              >
                ↩ REPORTE
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCommandeSelectionneeStatut(null)}
              className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-1.5 rounded-xl text-[9px] uppercase transition mt-1"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Modale de sélection de la caisse pour déversement de clôture */}
      {modalCaisseClotureOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden p-4 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                <span>🏦</span> SÉLECTIONNER LA CAISSE DE DESTINATION
              </h4>
              <button
                type="button"
                onClick={() => {
                  setCaisseEnAttenteConfirmation(null);
                  setModalCaisseClotureOuverte(false);
                }}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md"
              >
                ✕
              </button>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-[9.5px] font-bold text-emerald-950 space-y-1">
              <div className="flex justify-between">
                <span>Recette nette attendue :</span>
                <span className="font-mono font-black">{totalAttenduRecettePartenaire.toLocaleString('fr-FR')} F</span>
              </div>
              <div className="flex justify-between">
                <span>Frais de livraison attendus :</span>
                <span className="font-mono font-black">{totalFraisLivraisonGlobalCloture.toLocaleString('fr-FR')} F</span>
              </div>
              <div className="flex justify-between border-t border-emerald-200 pt-1">
                <span>Date de déversement :</span>
                <span className="font-mono font-black">{formaterDateJJMMAAAA(dateDeversementCloture)}</span>
              </div>
            </div>

            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {caisses.length === 0 ? (
                <p className="text-center text-slate-400 italic text-[10px] py-4">Aucune caisse trouvée.</p>
              ) : (
                caisses.map((caisse) => {
                  const nomC = caisse.nom_caisse || caisse.nom || caisse.libelle || `Caisse #${caisse.id}`;
                  const estSelectionnee = caisseEnAttenteConfirmation && String(caisseEnAttenteConfirmation.id) === String(caisse.id);
                  return (
                    <div
                      key={caisse.id}
                      onClick={() => setCaisseEnAttenteConfirmation(caisse)}
                      className={`p-2.5 rounded-xl border cursor-pointer flex justify-between items-center transition ${
                        estSelectionnee
                          ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-200'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                      }`}
                    >
                      <div>
                        <span className="font-black text-slate-900 uppercase text-[10px] block">{nomC}</span>
                        {caisse.mode_paiement && (
                          <span className="text-[8px] font-bold text-slate-500 uppercase">{caisse.mode_paiement}</span>
                        )}
                      </div>
                      <span className="text-emerald-700 font-black text-xs">{estSelectionnee ? '✓' : '➔'}</span>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCaisseEnAttenteConfirmation(null);
                  setModalCaisseClotureOuverte(false);
                }}
                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2 rounded-xl text-[9px] uppercase transition"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!caisseEnAttenteConfirmation || sauvegardeEnCours}
                onClick={() => {
                  if (!caisseEnAttenteConfirmation) return;
                  const nomC = caisseEnAttenteConfirmation.nom_caisse || caisseEnAttenteConfirmation.nom || caisseEnAttenteConfirmation.libelle || `Caisse #${caisseEnAttenteConfirmation.id}`;
                  validerEtVerserCloture(caisseEnAttenteConfirmation.id, nomC);
                }}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black py-2 rounded-xl text-[9px] uppercase transition shadow-md"
              >
                {sauvegardeEnCours ? 'Validation...' : 'Confirmer le versement ✓'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale filtre partenaire */}
      {modalFiltrePartenaireOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                <span>🔍</span> FILTRE PARTENAIRE
              </h4>
              <button type="button" onClick={() => setModalFiltrePartenaireOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md">✕</button>
            </div>
            <div>
              <input
                type="text"
                value={rechercheFiltrePartenaireInput}
                onChange={(e) => setRechercheFiltrePartenaireInput(e.target.value)}
                placeholder=""
                autoFocus
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              <div onClick={() => { setFiltrePartenaire(''); setModalFiltrePartenaireOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">
                -- Tous les partenaires --
              </div>
              {filtrePartenairesFiltres.map((p) => (
                <div key={p.id} onClick={() => { setFiltrePartenaire(p.id); setModalFiltrePartenaireOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                  <span className="font-black text-xs text-slate-900 uppercase truncate">{p.nom_fournisseur || p.nom}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modale filtre livreur */}
      {modalFiltreLivreurOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                <span>🔍</span> FILTRE LIVREUR
              </h4>
              <button type="button" onClick={() => setModalFiltreLivreurOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md">✕</button>
            </div>
            <div>
              <input
                type="text"
                value={rechercheFiltreLivreurInput}
                onChange={(e) => setRechercheFiltreLivreurInput(e.target.value)}
                placeholder=""
                autoFocus
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              <div onClick={() => { setFiltreLivreur(''); setModalFiltreLivreurOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">
                -- Tous les livreurs --
              </div>
              {filtreLivreursFiltres.map((nomEmp, idx) => (
                <div key={idx} onClick={() => { setFiltreLivreur(nomEmp); setModalFiltreLivreurOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                  <div className="w-7 h-7 bg-slate-200 rounded-full flex items-center justify-center shrink-0 text-slate-500 font-bold text-[10px]">
                    {nomEmp.charAt(0)}
                  </div>
                  <span className="font-black text-xs text-slate-900 uppercase truncate">{nomEmp}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modale filtre zone */}
      {modalFiltreZoneOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                <span>🔍</span> FILTRE ZONE
              </h4>
              <button type="button" onClick={() => setModalFiltreZoneOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md">✕</button>
            </div>
            <div>
              <input
                type="text"
                value={rechercheFiltreZoneInput}
                onChange={(e) => setRechercheFiltreZoneInput(e.target.value)}
                placeholder=""
                autoFocus
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              <div onClick={() => { setFiltreZone(''); setModalFiltreZoneOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">
                -- Toutes les zones --
              </div>
              {zonesFiltresFiltrees.map((nomZone, idx) => (
                <div key={idx} onClick={() => { setFiltreZone(nomZone); setModalFiltreZoneOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                  <div className="w-7 h-7 bg-orange-100 rounded-full flex items-center justify-center shrink-0 text-orange-600 font-bold text-[10px]">
                    📍
                  </div>
                  <span className="font-black text-xs text-slate-900 uppercase truncate">{nomZone}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modale rapport livreur */}
      {modalRapportLivreurOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                <span>🔍</span> RAPPORT LIVREUR
              </h4>
              <button type="button" onClick={() => setModalRapportLivreurOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md">✕</button>
            </div>
            <div>
              <input
                type="text"
                value={rechercheRapportLivreurInput}
                onChange={(e) => setRechercheRapportLivreurInput(e.target.value)}
                placeholder=""
                autoFocus
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              <div onClick={() => { setRapportLivreur(''); setModalRapportLivreurOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">
                -- Tous les livreurs --
              </div>
              {rapportLivreursFiltres.map((nomEmp, idx) => (
                <div key={idx} onClick={() => { setRapportLivreur(nomEmp); setModalRapportLivreurOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                  <div className="w-7 h-7 bg-slate-200 rounded-full flex items-center justify-center shrink-0 text-slate-500 font-bold text-[10px]">
                    {nomEmp.charAt(0)}
                  </div>
                  <span className="font-black text-xs text-slate-900 uppercase truncate">{nomEmp}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modale rapport partenaire */}
      {modalRapportPartenaireOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                <span>🔍</span> RAPPORT PARTENAIRE
              </h4>
              <button type="button" onClick={() => setModalRapportPartenaireOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md">✕</button>
            </div>
            <div>
              <input
                type="text"
                value={rechercheRapportPartenaireInput}
                onChange={(e) => setRechercheRapportPartenaireInput(e.target.value)}
                placeholder=""
                autoFocus
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              <div onClick={() => { setRapportPartenaire(''); setModalRapportPartenaireOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">
                -- Tous les partenaires --
              </div>
              {rapportPartenairesFiltres.map((p) => (
                <div key={p.id} onClick={() => { setRapportPartenaire(p.id); setModalRapportPartenaireOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                  <span className="font-black text-xs text-slate-900 uppercase truncate">{p.nom_fournisseur || p.nom}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modale clôture livreur */}
      {modalClotureLivreurOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                <span>🔍</span> CLÔTURE LIVREUR
              </h4>
              <button type="button" onClick={() => setModalClotureLivreurOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md">✕</button>
            </div>
            <div>
              <input
                type="text"
                value={rechercheClotureLivreurInput}
                onChange={(e) => setRechercheClotureLivreurInput(e.target.value)}
                placeholder=""
                autoFocus
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              <div onClick={() => { setClotureLivreur(''); setModalClotureLivreurOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">
                -- Tous les livreurs --
              </div>
              {clotureLivreursFiltres.map((nomEmp, idx) => (
                <div key={idx} onClick={() => { setClotureLivreur(nomEmp); setModalClotureLivreurOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                  <div className="w-7 h-7 bg-slate-200 rounded-full flex items-center justify-center shrink-0 text-slate-500 font-bold text-[10px]">
                    {nomEmp.charAt(0)}
                  </div>
                  <span className="font-black text-xs text-slate-900 uppercase truncate">{nomEmp}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modale sélection statut lors de la création */}
      {modalStatutCreationOuverte && (
        <div onClick={() => setModalStatutCreationOuverte(false)} className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xs overflow-hidden space-y-2.5 p-3.5 text-center">
            <h4 className="font-black text-slate-900 uppercase text-xs">STATUT DE LA COMMANDE</h4>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => { setStatutCommandeSaisi('LIVRÉ'); setModalStatutCreationOuverte(false); }}
                className="bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-black py-2 rounded-xl text-[9px] uppercase transition shadow-2xs"
              >
                ✓ LIVRÉ
              </button>
              <button
                type="button"
                onClick={() => { setStatutCommandeSaisi('EN ATTENTE'); setModalStatutCreationOuverte(false); }}
                className="bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-800 font-black py-2 rounded-xl text-[9px] uppercase transition shadow-2xs"
              >
                ⏳ EN ATTENTE
              </button>
              <button
                type="button"
                onClick={() => { setStatutCommandeSaisi('ANNULÉ'); setModalStatutCreationOuverte(false); }}
                className="bg-red-50 hover:bg-red-100 border border-red-200 text-red-800 font-black py-2 rounded-xl text-[9px] uppercase transition shadow-2xs"
              >
                ✕ ANNULÉ
              </button>
              <button
                type="button"
                onClick={() => { setStatutCommandeSaisi('REPORTE'); setModalStatutCreationOuverte(false); }}
                className="bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-black py-2 rounded-xl text-[9px] uppercase transition shadow-2xs"
              >
                ↩ REPORTE
              </button>
            </div>
            <button
              type="button"
              onClick={() => setModalStatutCreationOuverte(false)}
              className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-1.5 rounded-xl text-[9px] uppercase transition mt-1"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale message / alerte / doublon */}
      {modalDoublonMessage && (
        <div onClick={() => setModalDoublonMessage(null)} className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden space-y-3 p-4 text-center">
            <div className="w-10 h-10 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mx-auto text-lg font-black">
              ℹ️
            </div>
            <p className="text-[10px] font-bold text-slate-800 whitespace-pre-line leading-relaxed">
              {modalDoublonMessage}
            </p>
            <button
              type="button"
              onClick={() => setModalDoublonMessage(null)}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-2 rounded-xl text-[9px] uppercase transition shadow-md"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ArticleItemStockCard({ art, onSelect, chargerStock }) {
  const [stock, setStock] = useState(null);
  const designation = (art.Designation || art.designation || art.nom || '').toUpperCase();
  const prixVente = Number(art.Prix_Vente || art.prix_vente || art.p_v || art.prix_unitaire || 0);
  const estSuivi = art.suivi_stock ?? art.Suivi_Stock ?? true;

  useEffect(() => {
    let active = true;
    if (estSuivi === false || estSuivi === 0) {
      setStock(null);
      return;
    }
    chargerStock().then((val) => {
      if (active) setStock(val);
    });
    return () => { active = false; };
  }, [art, chargerStock, estSuivi]);

  return (
    <div
      onClick={onSelect}
      className="p-2 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex justify-between items-center gap-1 transition shadow-2xs"
    >
      <div className="min-w-0">
        <p className="font-black text-[9px] text-slate-900 uppercase truncate">{designation}</p>
        <p className="font-mono font-bold text-[8.5px] text-emerald-700">{prixVente.toLocaleString('fr-FR')} F</p>
      </div>
      <div className="text-right shrink-0">
        {estSuivi === false || estSuivi === 0 ? (
          <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded text-[7.5px] font-bold">Libre</span>
        ) : stock === null ? (
          <span className="text-[7.5px] text-slate-400 font-bold">...</span>
        ) : (
          <span className={`px-1.5 py-0.5 rounded text-[8px] font-black font-mono ${stock > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'}`}>
            {stock}
          </span>
        )}
      </div>
    </div>
  );
}

function ArticleModalItemCard({ art, onSelect, chargerStock }) {
  const [stock, setStock] = useState(null);
  const designation = (art.Designation || art.designation || art.nom || '').toUpperCase();
  const prixVente = Number(art.Prix_Vente || art.prix_vente || art.p_v || art.prix_unitaire || 0);
  const estSuivi = art.suivi_stock ?? art.Suivi_Stock ?? true;

  useEffect(() => {
    let active = true;
    if (estSuivi === false || estSuivi === 0) {
      setStock(null);
      return;
    }
    chargerStock().then((val) => {
      if (active) setStock(val);
    });
    return () => { active = false; };
  }, [art, chargerStock, estSuivi]);

  return (
    <div
      onClick={onSelect}
      className="p-2.5 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex flex-col justify-between gap-1 transition shadow-2xs"
    >
      <span className="font-black text-[10px] text-slate-900 uppercase truncate">{designation}</span>
      <div className="flex justify-between items-center pt-1 border-t border-slate-100">
        <span className="font-mono font-bold text-[9px] text-emerald-700">{prixVente.toLocaleString('fr-FR')} F</span>
        {estSuivi === false || estSuivi === 0 ? (
          <span className="text-[8px] font-bold text-slate-500">Sans stock</span>
        ) : stock === null ? (
          <span className="text-[8px] text-slate-400 font-bold">...</span>
        ) : (
          <span className={`text-[8px] font-black font-mono ${stock > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
            Stock : {stock}
          </span>
        )}
      </div>
    </div>
  );
}