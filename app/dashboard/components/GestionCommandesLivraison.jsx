'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';
import {
  getPartenaireScope,
  appliquerScopePartenaireQuery,
  filtrerListePartenaire,
} from '../../lib/partenaireScope';

const EMAIL_SUPER_ADMIN = 'stephs7352@gmail.com';

export default function GestionCommandesLivraison({
  entrepriseId: propEntrepriseId = '4TS-234321',
  lectureSeuleLicence = false,
}) {
 const [entrepriseId, setEntrepriseId] = useState(propEntrepriseId);
const [partenaireScope, setPartenaireScope] = useState(() =>
    getPartenaireScope(propEntrepriseId)
  );
  const estPartenaireConnecte = Boolean(partenaireScope?.estPartenaire);


  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const entParam = params.get('entreprise');
      const entEffective = entParam || entrepriseId || propEntrepriseId;
      if (entParam) {
        setEntrepriseId(entParam);
      } else if (!entrepriseId && propEntrepriseId) {
        setEntrepriseId(propEntrepriseId);
      }
      setPartenaireScope(getPartenaireScope(entEffective));
    }
  }, [propEntrepriseId, entrepriseId]);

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
  const [validationEnteteEnCours] = useState(false);

  const commandesSupprimeesIdsRef = useRef(new Set());

  const [estConnecteReseau, setEstConnecteReseau] = useState(
    typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true
  );
  const [livraisonsNonSynchronisees, setLivraisonsNonSynchronisees] = useState(0);

  const [limiteCommandes, setLimiteCommandes] = useState(50);
  const [nombreMaxServeur] = useState(null);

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

  const [modalValidationIdentifiantOuverte, setModalValidationIdentifiantOuverte] = useState(false);
  const [identifiantSaisiValidation, setIdentifiantSaisiValidation] = useState('');
  const [motDePasseSaisiValidation, setMotDePasseSaisiValidation] = useState('');
  const [erreurValidationIdentifiant, setErreurValidationIdentifiant] = useState('');
  const [verificationMotDePasseEnCours] = useState(false);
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
  const estLectureSeuleGlobale = Boolean(documentEnLectureSeule || lectureSeuleLicence);

  const [clotureEnEdition, setClotureEnEdition] = useState(null);
  const [modalModificationClotureOuverte, setModalModificationClotureOuverte] = useState(false);
  const [verseModifieCloture, setVerseModifieCloture] = useState('');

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
useEffect(() => {
    if (!partenaireScope?.estPartenaire) return;
    setIdPartenaire(partenaireScope.id_fournisseur);
    setFiltrePartenaire(partenaireScope.id_fournisseur);
    setRapportPartenaire(partenaireScope.id_fournisseur);
  }, [partenaireScope]);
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

  const obtenirCleLigne = (ligne) => {
    const rawId = ligne?.id_article ?? ligne?.article_id ?? ligne?.idArticle ?? '';
    const idNorm = String(rawId).trim();
    if (idNorm) return `ID:${idNorm}`;
    const desNorm = String(ligne?.designation || ligne?.Designation || ligne?.nom || '').trim().toUpperCase();
    return `DES:${desNorm}`;
  };

  const clonerLignesNormalisees = (liste) =>
    (Array.isArray(liste) ? liste : []).map((l) => ({
      ...l,
      id_article: String(l?.id_article ?? l?.article_id ?? l?.idArticle ?? '').trim(),
      designation: String(l?.designation ?? l?.Designation ?? l?.nom ?? '').toUpperCase(),
      quantite: Number(l?.quantite ?? 0),
      prix_unitaire: Number(l?.prix_unitaire ?? l?.prixVente ?? 0),
    }));

  const rafraichirCompteurNonSynchro = (entId = entrepriseId || propEntrepriseId || '4TS-234321') => {
    if (typeof localSync.compterLivraisonsNonSynchronisees === 'function') {
      setLivraisonsNonSynchronisees(localSync.compterLivraisonsNonSynchronisees(entId));
    } else if (typeof localSync.compterFileAttente === 'function') {
      setLivraisonsNonSynchronisees(localSync.compterFileAttente(entId));
    } else {
      setLivraisonsNonSynchronisees(0);
    }
  };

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

  const confirmerValidationIdentifiantDateAnterieure = async (e) => {
    if (e) e.preventDefault();
    const emailSaisi = (identifiantSaisiValidation || '').trim().toLowerCase();
    const mdpSaisi = motDePasseSaisiValidation || '';

    if (!emailSaisi || !mdpSaisi) {
      setErreurValidationIdentifiant('Email et mot de passe requis.');
      return;
    }

    const userAdminMatch = utilisateurs.find((u) => {
      const uEmail = String(u.email || '').trim().toLowerCase();
      if (uEmail !== emailSaisi) return false;
      if (uEmail === EMAIL_SUPER_ADMIN) return true;
      const roleNom = String(
        u.nom_role ||
        u.role ||
        rolesList.find((r) => String(r.id) === String(u.id_role))?.nom_role ||
        ''
      ).trim().toUpperCase();
      return ['ADMINISTRATEUR', 'ADMIN', 'SUPER ADMINISTRATEUR', 'SUPER_ADMIN'].includes(roleNom);
    });

    if (!userAdminMatch) {
      setErreurValidationIdentifiant("Compte non autorisé (Administrateur ou Super Administrateur requis).");
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine && supabase?.auth?.signInWithPassword) {
      try {
        const { error: authErr } = await supabase.auth.signInWithPassword({
          email: emailSaisi,
          password: mdpSaisi,
        });
        if (authErr) {
          setErreurValidationIdentifiant('Identifiants invalides.');
          return;
        }
      } catch (err) {
        setErreurValidationIdentifiant('Vérification impossible pour le moment.');
        return;
      }
    }

    setModalValidationIdentifiantOuverte(false);
    setErreurValidationIdentifiant('');
    setIdentifiantSaisiValidation('');
    setMotDePasseSaisiValidation('');
    const cmdAouvrir = commandeEnAttenteValidation;
    const actionAExecuter = actionEnAttenteValidation;
    setCommandeEnAttenteValidation(null);
    setActionEnAttenteValidation(null);
    if (cmdAouvrir) {
      await ouvrirCommandePourModification(cmdAouvrir);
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
      const nomJour = dateObj.toLocaleDateString('fr-FR', options).replace('.', '').toUpperCase();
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

    const cacheCmdList = (Array.isArray(commandesLocales) ? commandesLocales : []).filter(
      c => !commandesSupprimeesIdsRef.current.has(String(c.id))
    );
    const cacheLignesObj = (lignesLocales && typeof lignesLocales === 'object' && !Array.isArray(lignesLocales)) ? lignesLocales : {};

    const cacheCmdFiltrees = filtrerListePartenaire(
  cacheCmdList,
  partenaireScope,
  'id_partenaire'
);
const partenairesLocauxFiltres = filtrerListePartenaire(
  partenairesLocaux,
  partenaireScope,
  'id'
);

const aCacheLocal = cacheCmdFiltrees.length > 0;
if (cacheCmdFiltrees.length > 0) setCommandes(cacheCmdFiltrees);
if (Object.keys(cacheLignesObj).length > 0) setLignesCommandesMap(cacheLignesObj);
if (Array.isArray(partenairesLocauxFiltres) && partenairesLocauxFiltres.length > 0) {
  setPartenaires(partenairesLocauxFiltres);
}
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

      const [resCmd, resLignesAll, resPart, resArt, resDep, resEmp, resUser] = await Promise.all([
        recupererToutSansLimite(
          () =>
            appliquerScopePartenaireQuery(
              supabase
                .from('commandes_livraison_en_tete')
                .select('*')
                .eq('id_entreprise', currentEntId)
                .eq('module', moduleActuel)
                .order('created_at', { ascending: false }),
              partenaireScope,
              'id_partenaire'
            ),
          limiteSupabase
        ),
        recupererToutSansLimite(
          () => supabase.from('commandes_livraison_lignes')
            .select('*, commandes_livraison_en_tete!inner(id_entreprise)')
            .eq('commandes_livraison_en_tete.id_entreprise', currentEntId)
            .order('id', { ascending: true })
        ),
        recupererToutSansLimite(
          () => appliquerScopePartenaireQuery(supabase.from('fournisseurs').select('*').eq('id_entreprise', currentEntId).eq('module', moduleActuel), partenaireScope, 'id')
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

      const [resRoles, resTarif, resMouv, resAppro, resCaisses, resComptes, resClotures] = await Promise.all([
        recupererToutSansLimite(() => supabase.from('roles').select('*')),
        recupererToutSansLimite(() => supabase.from('grille_tarifaire_livraison').select('*').eq('id_entreprise', currentEntId).eq('module', moduleActuel)),
        recupererToutSansLimite(() => supabase.from('mouvements_stock').select('*').eq('id_entreprise', currentEntId).order('created_at', { ascending: true })),
recupererToutSansLimite(() => supabase.from('mouvements_stock').select('*').eq('id_entreprise', currentEntId).in('type_mouvement', ['ENTREE', 'ENTREE_STOCK', 'APPROVISIONNEMENT']).order('created_at', { ascending: true })),
        recupererToutSansLimite(() => supabase.from('caisses').select('*').eq('id_entreprise', currentEntId)),
        recupererToutSansLimite(() => supabase.from('comptes_comptables').select('*').eq('id_entreprise', currentEntId)),
        recupererToutSansLimite(() => supabase.from('clotures_caisses').select('*').eq('id_entreprise', currentEntId).eq('module', moduleActuel).order('created_at', { ascending: false }))
      ]);

      const commandesData = (resCmd.data || []).filter(c => !commandesSupprimeesIdsRef.current.has(String(c.id)));
      const fileAttenteActive = (typeof localSync.compterFileAttente === 'function' ? localSync.compterFileAttente(currentEntId) : 0) > 0;

      const commandesCloudIds = new Set(commandesData.map(c => String(c.id)));
      const commandesCloudSignatures = new Set(
        commandesData.map(c => `${String(c.id_partenaire)}|${normaliserDateISO(c.date_commande)}|${String(c.numero_commande || '').trim().toUpperCase()}`)
      );

      const commandesLocalesNonRefletees = cacheCmdList.filter(c => {
        if (commandesSupprimeesIdsRef.current.has(String(c.id))) return false;
        const estLoc = String(c.id || '').startsWith('local_') || String(c.id || '').startsWith('temp_');
        const sig = `${String(c.id_partenaire)}|${normaliserDateISO(c.date_commande)}|${String(c.numero_commande || '').trim().toUpperCase()}`;
        if (commandesCloudIds.has(String(c.id)) || commandesCloudSignatures.has(sig)) {
          return false;
        }
        return fileAttenteActive || estLoc;
      });

      const commandesFusionneesBrutes = [...commandesLocalesNonRefletees, ...commandesData];
const commandesFusionnees = filtrerListePartenaire(
  commandesFusionneesBrutes,
  partenaireScope,
  'id_partenaire'
);

if (commandesFusionnees.length > 0 || !fileAttenteActive) {
  setCommandes(commandesFusionnees);
  localSync.sauvegarderDonneesLocales(
    `commandes_livraison_${currentEntId}`,
    commandesFusionnees
  );
}

      const mapLignes = {};
      Object.keys(cacheLignesObj).forEach(k => {
        if (!commandesSupprimeesIdsRef.current.has(String(k))) {
          mapLignes[k] = cacheLignesObj[k];
        }
      });
      if (resLignesAll.data) {
        const lignesParCmdCloud = {};
        resLignesAll.data.forEach(l => {
          if (commandesSupprimeesIdsRef.current.has(String(l.id_commande))) return;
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

      if (Array.isArray(resMouv.data)) {
        const cloudIds = new Set(resMouv.data.map((m) => String(m?.id ?? '')));
        const locauxNonSynchro = (Array.isArray(mouvementsLocaux) ? mouvementsLocaux : []).filter((m) => {
          const idStr = String(m?.id ?? '');
          const estLocal = idStr.startsWith('local_') || idStr.startsWith('temp_');
          return estLocal && !cloudIds.has(idStr);
        });
        const mouvementsFusionnes = fileAttenteActive
          ? [...resMouv.data, ...locauxNonSynchro]
          : resMouv.data;

        setMouvements(mouvementsFusionnes);
        localSync.sauvegarderDonneesLocales(`mouvements_stock_${currentEntId}`, mouvementsFusionnes);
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
        const cmdsFiltrees = filtrerListePartenaire(
          cmdsCache.filter(c => !commandesSupprimeesIdsRef.current.has(String(c.id))),
          partenaireScope,
          'id_partenaire'
        );
        setCommandes(cmdsFiltrees);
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
let realtimeDebounceTimer = null;
    const declencherRefreshStockRealtime = () => {
      if (realtimeDebounceTimer) clearTimeout(realtimeDebounceTimer);
      realtimeDebounceTimer = setTimeout(() => {
        setStocksArticlesCache({});
        if (typeof navigator !== 'undefined' && navigator.onLine && typeof chargerDonnees === 'function') {
          chargerDonnees(nombreMaxServeur);
        }
      }, 400);
    };

   const nomCanalStock = `4ts-stock-realtime-${currentEntId}`;
    let estActifRealtime = true;

    const canauxExistants = typeof supabase?.getChannels === 'function' ? supabase.getChannels() : [];
    canauxExistants.forEach((ch) => {
      if (ch?.topic === `realtime:${nomCanalStock}` && typeof supabase?.removeChannel === 'function') {
        supabase.removeChannel(ch);
      }
    });

    const channelStockRealtime = supabase
      .channel(nomCanalStock)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'articles_stock',
          filter: `id_entreprise=eq.${currentEntId}`,
        },
        () => {
          if (estActifRealtime) declencherRefreshStockRealtime();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'mouvements_stock',
          filter: `id_entreprise=eq.${currentEntId}`,
        },
        () => {
          if (estActifRealtime) declencherRefreshStockRealtime();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'commandes_livraison_en_tete',
          filter: `id_entreprise=eq.${currentEntId}`,
        },
        () => {
          if (estActifRealtime) declencherRefreshStockRealtime();
        }
      );

    channelStockRealtime.subscribe();
    if (typeof navigator !== 'undefined' && navigator.onLine && (typeof localSync.compterFileAttente === 'function' ? localSync.compterFileAttente(currentEntId) : 0) > 0) {
      localSync.forcerSynchronisationVersCloud(supabase, { idEntreprise: currentEntId });
    }

    return () => {
      window.removeEventListener('online', mettreAJourEtatReseau);
      window.removeEventListener('offline', mettreAJourEtatReseau);
      window.removeEventListener('4ts:queue-updated', handleQueueUpdated);
      window.removeEventListener('4ts:sync-complete', handleSyncComplete);
      cleanupAutoSync();
estActifRealtime = false;
if (realtimeDebounceTimer) clearTimeout(realtimeDebounceTimer);
      if (channelStockRealtime && typeof supabase?.removeChannel === 'function') {
        supabase.removeChannel(channelStockRealtime);
      }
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

  const calculerStockStrictLivreurMagasin = (
    articleId,
    depotCible = 'TOUS',
    emplacementCible = null,
    partenaireCibleId = idPartenaire,
    livreurNom = ''
  ) => {
    const artIdStr = String(articleId || '').trim();
    if (!artIdStr) return 0;

    const empCibleStr = emplacementCible ? String(emplacementCible).trim() : '';
    const depCibleNorm = depotCible ? String(depotCible).trim() : 'TOUS';
    const partCibleNorm = String(partenaireCibleId || '').trim();
    const livNomNorm = String(livreurNom || '').trim().toUpperCase();

    let solde = 0;

    mouvements.forEach((m) => {
      const mArtId = String(m.id_article ?? m.article_id ?? '').trim();
      if (mArtId !== artIdStr) return;

      const qte = Math.abs(parseInt(m.quantite ?? m.qte ?? 0, 10) || 0);
      if (!qte) return;

      const typeMvt = String(m.type_mouvement || '').toUpperCase();
      const mDepotSrc = String(m.id_depot_source || '').trim();
      const mDepotDest = String(m.id_depot_destination || '').trim();
      const mEmpSrc = String(m.id_emplacement_source || '').trim();
      const mEmpDest = String(m.id_emplacement_destination || '').trim();
      const mPartId = String(m.id_partenaire ?? m.id_fournisseur ?? '').trim();

if (partCibleNorm && mPartId && mPartId !== partCibleNorm && depCibleNorm === 'TOUS' && !empCibleStr) return;
      const obsNorm = String(
        m.nom_emplacement_destination ?? m.livreur ?? m.beneficiaire ?? ''
      )
        .trim()
        .toUpperCase();

      const estEntree =
        (empCibleStr && mEmpDest === empCibleStr) ||
        (!empCibleStr && depCibleNorm !== 'TOUS' && mDepotDest === depCibleNorm) ||
        (!empCibleStr && depCibleNorm === 'TOUS' && Boolean(mDepotDest || mEmpDest)) ||
        (!mEmpDest && !mDepotDest && livNomNorm && obsNorm.includes(livNomNorm));

      const estSortie =
        (empCibleStr && mEmpSrc === empCibleStr) ||
        (!empCibleStr && depCibleNorm !== 'TOUS' && mDepotSrc === depCibleNorm) ||
        (!empCibleStr && livNomNorm && String(m.nom_emplacement_source || '').toUpperCase().includes(livNomNorm));

      if (estEntree && typeMvt !== 'SORTIE') solde += qte;
      if (estSortie || typeMvt === 'SORTIE') solde -= qte;
    });

    return Math.max(0, solde);
  };

  const recupererStockReelRPC = async (
    articleId,
    livreurNomParam = '',
    partenaireIdParam = idPartenaire,
    depotIdParam = depotId
  ) => {
    const livreurActuel = (livreurNomParam || livreurAssigne || '').trim();
    const livreurRenseigne = Boolean(
      livreurActuel &&
      livreurActuel.toUpperCase() !== 'TOUS' &&
      livreurActuel.toUpperCase() !== 'NON ASSIGNÉ'
    );

    const estSuperviseurActuel = estUnSuperviseur(livreurActuel);
    const empIdCible = (livreurRenseigne && !estSuperviseurActuel)
      ? trouverIdEmplacementLivreur(livreurActuel)
      : null;

    const partObj = partenaires.find(p => String(p.id) === String(partenaireIdParam));
    const depotCibleEffectif = (depotIdParam && depotIdParam !== 'AUCUN_DEPOT')
      ? depotIdParam
      : (partObj?.id_depot || null);

    const stockLocal = calculerStockStrictLivreurMagasin(
      articleId,
      empIdCible ? null : depotCibleEffectif,
      empIdCible,
      partenaireIdParam,
      livreurActuel
    );

const cleCache = `${String(articleId || '').trim()}|${depotCibleEffectif || ''}|${empIdCible || ''}`;  
    if (typeof window !== 'undefined' && !navigator.onLine) {
      return stocksArticlesCache[cleCache] ?? stockLocal;
    }

   try {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const artIdStr = String(articleId || '').trim();
    const { data, error } = await localSync.avecTimeout(
      supabase.rpc('calculer_stock_reel', {
        p_article_id: artIdStr,
        p_entreprise_id: currentEntId,
        p_depot_id: depotCibleEffectif || null,
        p_emplacement_id: empIdCible || null,
        p_module: 'LIVRAISON',
      }),
      4000
    );

    if (!error && data !== null && data !== undefined) {
      let stockRpc = parseInt(data, 10);
      if (!isNaN(stockRpc)) {
        stockRpc = Math.max(0, stockRpc);
        if (commandeEnEdition) {
          const statutCmdActuel = (commandeEnEdition.statut || commandeEnEdition.statut_commande || '').trim().toUpperCase();
          const etaitEffectifLivre = statutCmdActuel === 'LIVRE' || statutCmdActuel === 'LIVRÉ';
          if (etaitEffectifLivre) {
            const lignesOrigine = (snapshotCommandeInitiale && snapshotCommandeInitiale.lignes)
              ? snapshotCommandeInitiale.lignes
              : (lignesCommandesMap[commandeEnEdition.id] || []);
            lignesOrigine.forEach((l) => {
              if (String(l.id_article ?? l.article_id ?? '').trim() === artIdStr) {
                stockRpc += Number(l.quantite || 0);
              }
            });
          }
        }
        setStocksArticlesCache((prev) => (prev[cleCache] === stockRpc ? prev : { ...prev, [cleCache]: stockRpc }));
        return stockRpc;
      }
    }
  } catch (err) {}

  return stocksArticlesCache[cleCache] ?? stockLocal;
  };
const notifierStockArticles = (entId, listeMouvements, payload = {}) => {
  if (typeof window === 'undefined') return;

  const opts =
    entId && typeof entId === 'object' && !Array.isArray(entId)
      ? entId
      : payload && typeof payload === 'object'
        ? payload
        : {};

  const idEntrepriseFinal = String(
    (entId && typeof entId === 'object' && !Array.isArray(entId) ? opts.idEntreprise : entId) ||
      entrepriseId ||
      propEntrepriseId ||
      '4TS-234321'
  ).trim();
  if (!idEntrepriseFinal) return;

  const moduleFinal = String(opts.module || moduleActuel || 'LIVRAISON')
    .trim()
    .toUpperCase();

  const mouvementsFinal = Array.isArray(listeMouvements)
    ? listeMouvements
    : Array.isArray(opts.mouvements)
      ? opts.mouvements
      : null;

  const cleMouvModule = `mouvements_stock_${idEntrepriseFinal}_${moduleFinal}`;
  const cleArticlesCache = `articles_${idEntrepriseFinal}_${moduleFinal}`;
  const cleArticlesStockCache = `articles_stock_${idEntrepriseFinal}_${moduleFinal}`;
  const canalSync = `sync-stock-articles-${idEntrepriseFinal}-${moduleFinal}`;

  if (mouvementsFinal) {
    try {
      localStorage.setItem(
        cleMouvModule,
        JSON.stringify({ data: mouvementsFinal, ts: Date.now() })
      );
    } catch (e) {}
  }

  const lignes = Array.isArray(opts.lignes) ? opts.lignes : [];
  const statut = opts.statut ?? null;
  const idsCibles = new Set(
    (Array.isArray(opts.articleIds) ? opts.articleIds : [])
      .concat(lignes.map((l) => l && (l.id_article ?? l.article_id ?? l.id)))
      .filter(Boolean)
      .map((v) => String(v))
  );

  let articlesMaj = null;
  try {
    const brutArticles =
      localStorage.getItem(cleArticlesStockCache) || localStorage.getItem(cleArticlesCache);
    const parsedArticles = brutArticles ? JSON.parse(brutArticles) : null;
    const listeArticles = Array.isArray(parsedArticles)
      ? parsedArticles
      : parsedArticles && Array.isArray(parsedArticles.data)
        ? parsedArticles.data
        : null;

    if (
      listeArticles &&
      lignes.length > 0 &&
      String(statut || '').toUpperCase() === 'LIVRÉ'
    ) {
      const deltaParArticle = new Map();
      lignes.forEach((l) => {
        const aid = String((l && (l.id_article ?? l.article_id ?? l.id)) || '').trim();
        const qte = Number((l && (l.quantite ?? l.qte)) || 0);
        if (aid && !Number.isNaN(qte) && qte > 0) {
          deltaParArticle.set(aid, (deltaParArticle.get(aid) || 0) + qte);
        }
      });

      articlesMaj = listeArticles.map((art) => {
        const aid = String((art && (art.id_article ?? art.id)) || '').trim();
        const delta = deltaParArticle.get(aid);
        if (!delta) return art;
        const stockActuel = Number((art && (art.Quantite_Stock ?? art.quantite_stock)) || 0);
        const nouveauStock = Math.max(0, stockActuel - delta);
        const maj = Object.assign({}, art);
        if ('Quantite_Stock' in maj || !('quantite_stock' in maj)) {
          maj.Quantite_Stock = nouveauStock;
        }
        if ('quantite_stock' in maj || !('Quantite_Stock' in maj)) {
          maj.quantite_stock = nouveauStock;
        }
        return maj;
      });

      localStorage.setItem(cleArticlesCache, JSON.stringify(articlesMaj));
      localStorage.setItem(cleArticlesStockCache, JSON.stringify(articlesMaj));
    }
  } catch (e) {}

  const detailEvent = Object.assign({}, opts, {
    idEntreprise: idEntrepriseFinal,
    module: moduleFinal,
    articleIds: Array.from(idsCibles),
    ts: Date.now(),
  });

  try {
    localStorage.setItem(
      `dernier_sync_stock_${idEntrepriseFinal}_${moduleFinal}`,
      JSON.stringify(detailEvent)
    );
    window.dispatchEvent(
      new CustomEvent('4ts:commande-livraison-updated', { detail: detailEvent })
    );

    if (articlesMaj) {
      const payloadArticles = {
        type: 'ARTICLES_STOCK_UPDATED',
        entrepriseId: idEntrepriseFinal,
        module: moduleFinal,
        articles: articlesMaj,
        articleIds: Array.from(idsCibles),
        ts: Date.now(),
      };
      window.dispatchEvent(
        new CustomEvent('articles-stock-updated', { detail: payloadArticles })
      );
      window.dispatchEvent(
        new CustomEvent('mouvement-stock-mis-a-jour', { detail: payloadArticles })
      );
    }
  } catch (e) {}

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(canalSync);
      bc.postMessage({
        type: 'ARTICLES_STOCK_UPDATED',
        entrepriseId: idEntrepriseFinal,
        module: moduleFinal,
        articles: articlesMaj || undefined,
        commande: detailEvent,
        articleIds: Array.from(idsCibles),
        ts: Date.now(),
      });
      bc.close();
    } catch (e) {}
  }
};

  const executerChangementStatutRapide = async (cmd, nouveauStatut) => {
    const currentEntId = entrepriseId || propEntrepriseId || '4TS-234321';
    const dateCmdNorm = normaliserDateISO(cmd.date_commande || dateDuJourStr);
    const estEnLigne = typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true;

    const statutActuelBrut = cmd.statut || cmd.statut_commande || 'EN ATTENTE';
    const statutActuelNorm = statutActuelBrut.trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const nouveauStatutNorm = nouveauStatut.trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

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
          const itemArtId = String(item.id_article ?? item.article_id ?? '').trim();
          const articleConcerne = articles.find(a => String(a.id_article ?? a.id) === itemArtId);
          const estSuiviArticle = articleConcerne ? (articleConcerne.suivi_stock ?? articleConcerne.Suivi_Stock ?? true) : true;

          if (estSuiviArticle !== false && estSuiviArticle !== 0) {
            const stockEmp = await recupererStockReelRPC(itemArtId, cmd.vendeur_livreur, cmd.id_partenaire, cmd.id_depot || depotId);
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

      const estIdLocalCmd =
        !cmd?.id ||
        String(cmd.id).startsWith('local_') ||
        String(cmd.id).startsWith('temp_');

      if (estEnLigne && !estIdLocalCmd) {
        const resUp = await localSync.avecTimeout(
          supabase
            .from('commandes_livraison_en_tete')
            .update({ statut: nouveauStatut, statut_commande: nouveauStatut })
            .eq('id', cmd.id),
          6000
        );
        console.warn('[DIAG_STATUT_RAPIDE]', {
          cmdId: cmd.id,
          currentEntId,
          nouveauStatut,
          timeout: Boolean(resUp?.timeout),
          error: resUp?.error || null,
          status: resUp?.status ?? null,
        });
        if (resUp?.timeout || resUp?.error) {
          syncDifferee = true;
          localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_en_tete', payloadStatut, { idEntreprise: currentEntId });
        }
      } else {
        syncDifferee = true;
        localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_en_tete', payloadStatut, { idEntreprise: currentEntId });
      }

      const commandesMaj = commandes.map(c => c.id === cmd.id ? { ...c, statut: nouveauStatut, statut_commande: nouveauStatut } : c);
      setCommandes(commandesMaj);
      localSync.sauvegarderDonneesLocales(`commandes_livraison_${currentEntId}`, commandesMaj);

      let nouveauxMouvements = [...mouvements];

     if (!estSansStockage && etaitDejaLivre && !estLivreVerif) {
    nouveauxMouvements = nouveauxMouvements.filter((m) => {
      const memeModule = !m.module || String(m.module).toUpperCase() === moduleActuel;
      const estSortieLiee =
        String(m.type_mouvement || '').toUpperCase() === 'SORTIE' &&
        !estIdLocalCmd &&
        String(m.id_commande || '') === String(cmd.id);
      return !(memeModule && estSortieLiee);
    });

    if (estEnLigne && !estIdLocalCmd) {
      const resDel = await localSync.avecTimeout(
        supabase
          .from('mouvements_stock')
          .delete()
          .eq('id_entreprise', currentEntId)
          .eq('module', moduleActuel)
          .eq('id_commande', cmd.id)
          .eq('type_mouvement', 'SORTIE'),
        6000
      );
      if (resDel?.timeout || resDel?.error) {
        syncDifferee = true;
        localSync.ajouterFileAttente(
          'DELETE_SORTIE_COMMANDE',
          'mouvements_stock',
          { id_entreprise: currentEntId, module: moduleActuel, id_commande: cmd.id },
          { idEntreprise: currentEntId }
        );
      }
    } else if (!estIdLocalCmd) {
      syncDifferee = true;
      localSync.ajouterFileAttente(
        'DELETE_SORTIE_COMMANDE',
        'mouvements_stock',
        { id_entreprise: currentEntId, module: moduleActuel, id_commande: cmd.id },
        { idEntreprise: currentEntId }
      );
    }
  }

      if (!estSansStockage && estLivreVerif && !etaitDejaLivre) {
    const estSuperviseurCmd = estUnSuperviseur(cmd.vendeur_livreur);
    const empIdTrouve = estSuperviseurCmd ? null : trouverIdEmplacementLivreur(cmd.vendeur_livreur);
    const depotSourceMvt = cmd.id_depot || (depotId !== 'AUCUN_DEPOT' ? depotId : (partObj?.id_depot || (depots[0]?.id || null)));
    const estIdCmdLocal =
      !cmd?.id ||
      String(cmd.id).startsWith('local_') ||
      String(cmd.id).startsWith('temp_');

    for (const item of lignesCmd) {
      const itemArtId = String(item.id_article ?? item.article_id ?? '').trim();
      const articleConcerne = articles.find(a => String(a.id_article ?? a.id) === itemArtId);
      const estSuiviArticle = articleConcerne ? (articleConcerne.suivi_stock ?? articleConcerne.Suivi_Stock ?? true) : true;

      if (estSuiviArticle !== false && estSuiviArticle !== 0) {
        const payloadMouvement = {
          id_entreprise: currentEntId,
          id_commande: estIdCmdLocal ? null : cmd.id,
          id_partenaire: cmd.id_partenaire || null,
          module: moduleActuel,
          type_mouvement: 'SORTIE',
          id_depot_source: depotSourceMvt,
          id_emplacement_source: empIdTrouve,
          id_depot_destination: null,
          id_article: itemArtId,
          quantite: Math.abs(Math.round(Number(item.quantite || 0))),
          reference: cmd.numero_commande || null,
          motif_remarque: `LIVRAISON EFFECTIVE ${cmd.numero_commande} (${partObj ? (partObj.nom_fournisseur || partObj.nom) : ''})`,
          created_at: `${dateCmdNorm}T12:00:00`,
        };

        if (estEnLigne && !estIdCmdLocal) {
          await localSync.avecTimeout(
            supabase
              .from('mouvements_stock')
              .delete()
              .eq('id_entreprise', currentEntId)
              .eq('module', moduleActuel)
              .eq('id_commande', cmd.id)
              .eq('id_article', itemArtId)
              .eq('type_mouvement', 'SORTIE'),
            6000
          );

          const resIns = await localSync.avecTimeout(
            supabase
              .from('mouvements_stock')
              .insert(payloadMouvement)
              .select()
              .single(),
            6000
          );

          if (resIns?.data) {
            nouveauxMouvements.push(resIns.data);
          } else {
            syncDifferee = true;
            localSync.ajouterFileAttente('UPSERT', 'mouvements_stock', {
              id: `local_mvt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              ...payloadMouvement,
            }, { idEntreprise: currentEntId });
          }
        } else {
          const mvtLocal = {
            id: `local_mvt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            ...payloadMouvement,
          };
          nouveauxMouvements.push(mvtLocal);
          localSync.ajouterFileAttente('UPSERT', 'mouvements_stock', mvtLocal, { idEntreprise: currentEntId });
        }
      }
    }
  }

      setMouvements(nouveauxMouvements);
      localSync.sauvegarderDonneesLocales(`mouvements_stock_${currentEntId}`, nouveauxMouvements);
      rafraichirCompteurNonSynchro(currentEntId);
setStocksArticlesCache({});
      notifierStockArticles(currentEntId, nouveauxMouvements, {
        source: 'changement-statut-rapide',
        commandeId: cmd.id,
        statut: nouveauStatut,
      });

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
    const estLectureSeule = lectureSeuleForcee !== null ? lectureSeuleForcee : estLectureSeuleGlobale;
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
    if (estLectureSeuleGlobale) {
      setModalDoublonMessage('Modification interdite : ce document est en consultation seule.');
      return;
    }
    if (!nouvelleDate) return;
    const dateNorm = normaliserDateISO(nouvelleDate);
    setDateCommande(dateNorm);
    calculerNumeroAutomatique(commandes, idPartenaire, dateNorm);
  };

  const handleChangementAdresse = (valeur) => {
    if (estLectureSeuleGlobale) return;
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

    const artId = String(a.id_article ?? a.id ?? '').trim();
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
        return lignesCmd.some(l => String(l.id_article ?? l.article_id ?? '') === artId);
      });

      if (dejaMouvementeParPartenaire) {
        matchPartenaire = true;
      } else {
        const mvtStockPartenaire = mouvements.some(m => {
          if (String(m.id_article ?? m.article_id ?? '') !== artId) return false;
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

  const livreurNorm = (livreurAssigne || '').trim().toUpperCase();
  const livreurEstRenseigne = Boolean(livreurNorm && livreurNorm !== 'TOUS' && livreurNorm !== 'NON ASSIGNÉ');

  const enteteValide = livreurEstRenseigne && (partenaireSansStockage
    ? (idPartenaire && numeroClient.trim().length === 9 && numeroCommande.trim() !== '' && montantSaisi !== '' && pointADepart.trim() !== '' && adresseLivraison.trim() !== '')
    : (idPartenaire && numeroClient.trim().length === 9 && numeroCommande.trim() !== '' && montantSaisi !== '' && adresseLivraison.trim() !== '' && Boolean(depotValideEffectif)));

  const panierValidePourValidation = partenaireSansStockage || lignesSaisies.length > 0;

  const aEteModifie = (() => {
    if (!commandeEnEdition || !snapshotCommandeInitiale) return true;
    if (normaliserDateISO(dateCommande) !== normaliserDateISO(snapshotCommandeInitiale.dateCommande)) return true;
    if (String(idPartenaire) !== String(snapshotCommandeInitiale.idPartenaire)) return true;
    if (numeroCommande.trim() !== String(snapshotCommandeInitiale.numeroCommande || '').trim()) return true;
    if (numeroClient.trim() !== String(snapshotCommandeInitiale.numeroClient || '').trim()) return true;
    if (adresseLivraison.trim().toUpperCase() !== String(snapshotCommandeInitiale.adresseLivraison || '').trim().toUpperCase()) return true;
    if (Number(montantSaisi || 0) !== Number(snapshotCommandeInitiale.montantSaisi || 0)) return true;
    if (pointADepart.trim().toUpperCase() !== String(snapshotCommandeInitiale.pointADepart || '').trim().toUpperCase()) return true;
    if (natureColis.trim().toUpperCase() !== String(snapshotCommandeInitiale.natureColis || '').trim().toUpperCase()) return true;
    if (Number(fraisLivraisonSaisi || 0) !== Number(snapshotCommandeInitiale.fraisLivraisonSaisi || 0)) return true;
    if ((livreurAssigne || '').trim().toUpperCase() !== String(snapshotCommandeInitiale.livreurAssigne || '').trim().toUpperCase()) return true;
    if ((statutCommandeSaisi || '').trim().toUpperCase() !== String(snapshotCommandeInitiale.statutCommandeSaisi || '').trim().toUpperCase()) return true;

    const lignesActuelles = lignesSaisies || [];
    const lignesInit = snapshotCommandeInitiale.lignes || [];
    if (lignesActuelles.length !== lignesInit.length) return true;

    const agregerLignes = (liste) => {
      const map = new Map();
      liste.forEach((l) => {
        const cle = obtenirCleLigne(l);
        const qte = Number(l?.quantite ?? 0);
        map.set(cle, (map.get(cle) || 0) + (Number.isFinite(qte) ? qte : 0));
      });
      return map;
    };

    const mapInit = agregerLignes(lignesInit);
    const mapAct = agregerLignes(lignesActuelles);

    if (mapInit.size !== mapAct.size) return true;

    for (const [cle, qteInit] of mapInit.entries()) {
      if (!mapAct.has(cle)) return true;
      if (Number(mapAct.get(cle)) !== Number(qteInit)) return true;
    }

    return false;
  })();

  const napGlobal = parseFloat(montantSaisi) || 0;

  const validerEnteteEtOuvrirPanier = async () => {
    if (estLectureSeuleGlobale || validationEnteteEnCours) return;

  const dateNormalisee = normaliserDateISO(dateCommande);

  if (!permissions.peut_creer) {
    setModalDoublonMessage('Accès refusé : Votre profil ne dispose pas des droits de création.');
    return;
  }

  const roleEffectif = String(
    permissions?.nom_role ||
    permissions?.role ||
    ''
  ).trim().toUpperCase();

  const estPartenaireActif = Boolean(
    estPartenaireConnecte ||
    permissions?.est_partenaire ||
    roleEffectif === 'PARTENAIRE'
  );

  if (!estPartenaireActif && !livreurEstRenseigne) {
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
    if (estLectureSeuleGlobale) return;

  const roleEffectif = String(
    permissions?.nom_role ||
    permissions?.role ||
    ''
  ).trim().toUpperCase();

  const estPartenaireConnecte = Boolean(
    permissions?.est_partenaire ||
    roleEffectif === 'PARTENAIRE'
  );

  if (!estPartenaireConnecte && !livreurEstRenseigne) {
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

    const idArt = String(artObj.id_article ?? artObj.id ?? '').trim();
    const estSuivi = artObj.suivi_stock ?? artObj.Suivi_Stock ?? true;
    let stockDisp = 999999;

    if (estSuivi !== false && estSuivi !== 0) {
      const livreurPourStock = estPartenaireConnecte ? null : livreurAssigne;
stockDisp = await recupererStockReelRPC(idArt, livreurPourStock, idPartenaire, depotId);
      if (stockDisp <= 0) {
        setModalDoublonMessage('Cet article est épuisé ou indisponible pour ce dépôt/livreur.');
        return;
      }
    }

    const designation = (artObj.Designation || artObj.designation || artObj.nom || '').toUpperCase();
    const prixVente = Number(artObj.Prix_Vente || artObj.prix_vente || artObj.p_v || artObj.prix_unitaire || 0);

    const ligneExistante = lignesSaisies.find(l => String(l.id_article ?? l.article_id ?? '').trim() === idArt);
    if (ligneExistante) {
      const qteActuelle = Number(ligneExistante.quantite || 0);
      if (estSuivi !== false && estSuivi !== 0 && (qteActuelle + 1 > stockDisp)) {
        setModalDoublonMessage(`Quantité supérieure au stock disponible (${stockDisp}) !`);
        return;
      }
      setLignesSaisies(lignesSaisies.map(l =>
        String(l.id_article ?? l.article_id ?? '').trim() === idArt
          ? { ...l, id_article: idArt, quantite: qteActuelle + 1 }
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
  if (estLectureSeuleGlobale) return;
  const nouvellesLignes = [...lignesSaisies];
  const nouvelleQte = Number(nouvellesLignes[index].quantite || 0) + delta;
  if (nouvelleQte <= 0) {
    setLignesSaisies(nouvellesLignes.filter((_, i) => i !== index));
  } else {
    const artId = String(nouvellesLignes[index].id_article ?? nouvellesLignes[index].article_id ?? '').trim();
    const articleConcerne = articles.find(a => String(a.id_article ?? a.id) === artId);
    const estSuivi = articleConcerne ? (articleConcerne.suivi_stock ?? articleConcerne.Suivi_Stock ?? true) : true;

    if (estSuivi !== false && estSuivi !== 0) {
      const roleEffectif = String(
        permissions?.nom_role ||
        permissions?.role ||
        ''
      ).trim().toUpperCase();
      const estPartenaireConnecte = Boolean(
        permissions?.est_partenaire ||
        roleEffectif === 'PARTENAIRE'
      );
      const livreurPourStock = estPartenaireConnecte ? null : livreurAssigne;
      const stockDisp = await recupererStockReelRPC(artId, livreurPourStock, idPartenaire, depotId);
      if (nouvelleQte > stockDisp) {
        setModalDoublonMessage(`Quantité supérieure au stock disponible (${stockDisp}) !`);
        return;
      }
    }

      nouvellesLignes[index] = {
        ...nouvellesLignes[index],
        id_article: artId,
        quantite: nouvelleQte
      };
      setLignesSaisies(nouvellesLignes);
    }
  };

  const supprimerLignePanier = (index) => {
    if (estLectureSeuleGlobale) return;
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

    const lignesClonnees = clonerLignesNormalisees(lignesInit);
    setLignesSaisies(lignesClonnees);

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
      lignes: clonerLignesNormalisees(lignesClonnees)
    });

    setVueActive('CREATION');
  };

  const supprimerCommandeActuelle = async () => {
    if (!commandeEnEdition || sauvegardeEnCours || estLectureSeuleGlobale) return;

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
      commandesSupprimeesIdsRef.current.add(String(cmdId));

      const commandesMaj = commandes.filter(c => String(c.id) !== String(cmdId));
      setCommandes(commandesMaj);
      localSync.sauvegarderDonneesLocales(`commandes_livraison_${currentEntId}`, commandesMaj);

      const mapLignesMaj = { ...lignesCommandesMap };
      delete mapLignesMaj[cmdId];
      setLignesCommandesMap(mapLignesMaj);
      localSync.sauvegarderDonneesLocales(`lignes_commandes_${currentEntId}`, mapLignesMaj);

      const mouvementsMaj = mouvements.filter(m => {
        const matchIdCmd = m.id_commande && String(m.id_commande) === String(cmdId);
        const matchMotif = numeroComplet && m.motif_remarque && String(m.motif_remarque).includes(numeroComplet);
        return !(matchIdCmd || matchMotif);
      });
      setMouvements(mouvementsMaj);
      localSync.sauvegarderDonneesLocales(`mouvements_stock_${currentEntId}`, mouvementsMaj);
setStocksArticlesCache({});
      notifierStockArticles(currentEntId, mouvementsMaj, {
        source: 'suppression-commande',
        commandeId: cmdId,
      });
      const estIdLocal = String(cmdId).startsWith('local_') || String(cmdId).startsWith('temp_');
      let erreurServeur = null;

      if (!estIdLocal) {
        if (estEnLigne) {
          await localSync.avecTimeout(
            supabase.from('commandes_livraison_lignes').delete().eq('id_commande', cmdId),
            6000
          );
          await localSync.avecTimeout(
            supabase.from('mouvements_stock').delete().eq('id_commande', cmdId),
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

          const resEntete = await localSync.avecTimeout(
            supabase.from('commandes_livraison_en_tete').delete().eq('id', cmdId),
            6000
          );
          if (resEntete?.timeout || resEntete?.error) {
            erreurServeur = resEntete?.error?.message || 'Délai dépassé lors de la suppression';
            localSync.ajouterFileAttente('DELETE', 'commandes_livraison_en_tete', { id: cmdId }, { idEntreprise: currentEntId });
          }
        } else {
          localSync.ajouterFileAttente('DELETE', 'commandes_livraison_lignes', { id_commande: cmdId }, { idEntreprise: currentEntId });
          localSync.ajouterFileAttente('DELETE', 'mouvements_stock', { id_commande: cmdId }, { idEntreprise: currentEntId });
          localSync.ajouterFileAttente('DELETE', 'commandes_livraison_en_tete', { id: cmdId }, { idEntreprise: currentEntId });
        }
      }

      rafraichirCompteurNonSynchro(currentEntId);

      setModalDoublonMessage(
        erreurServeur
          ? `Commande retirée de l'affichage ; synchronisation en attente (${erreurServeur}).`
          : estEnLigne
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
      if (estEnLigne && !erreurServeur) {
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
    if (sauvegardeEnCours || estLectureSeuleGlobale) return;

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

  const roleEffectif = String(
    permissions?.nom_role ||
    permissions?.role ||
    ''
  ).trim().toUpperCase();
  const estPartenaireConnecte = Boolean(
    permissions?.est_partenaire ||
    roleEffectif === 'PARTENAIRE'
  );

  if (!estPartenaireConnecte && !livreurEstRenseigne) {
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

      const statutNormVerif = (statutCommandeSaisi || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const estLivreVerif = statutNormVerif === 'LIVRE' || statutNormVerif === 'LIVRÉ';
      const depotSourceMvt = depotSourceEffectif;

      if (!partenaireSansStockage && estLivreVerif) {
        for (const item of lignesSaisies) {
          const itemArtId = String(item.id_article ?? item.article_id ?? '').trim();
          const articleConcerne = articles.find(a => String(a.id_article ?? a.id) === itemArtId);
          const estSuiviArticle = articleConcerne ? (articleConcerne.suivi_stock ?? articleConcerne.Suivi_Stock ?? true) : true;

          if (estSuiviArticle !== false && estSuiviArticle !== 0) {
            const stockEmp = await recupererStockReelRPC(itemArtId, livreurAssigne, idPartenaire, depotSourceMvt);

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

      const utilisateurSaisieActif = commandeEnEdition?.utilisateur_saisie
        ? String(commandeEnEdition.utilisateur_saisie).trim().toUpperCase()
        : await resoudreUtilisateurSaisie();

      const idCommandeEffectif = commandeEnEdition ? commandeEnEdition.id : `local_cmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const idempotencyKey = commandeEnEdition?.idempotency_key || `${currentEntId}:${moduleActuel}:${numeroComplet}:${dateNormalisee}:${idPartenaire}`;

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
        email_utilisateur: commandeEnEdition?.email_utilisateur || emailActif,
        role_utilisateur: commandeEnEdition?.role_utilisateur || roleActif,
        idempotency_key: idempotencyKey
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

      let rpcReussie = false;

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

        const msgErr = resRpc?.error?.message || resRpc?.data?.error || '';
        const estErreurStock =
          resRpc?.error?.code === 'P0001' ||
          /stock insuffisant|rupture de stock/i.test(msgErr);

        if (estErreurStock) {
          setModalDoublonMessage(`ACTION BLOQUÉE (RUPTURE DE STOCK) :\n\n${msgErr}`);
          setSauvegardeEnCours(false);
          return;
        }

        const rpcErr = resRpc?.error || (resRpc?.data && resRpc.data.success === false ? new Error(msgErr || 'Erreur sauvegarde') : null);
        if (resRpc?.timeout || rpcErr) {
          localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_en_tete', commandeLocaleObj, { idEntreprise: currentEntId });
          if (payloadLignes.length > 0) {
            localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_lignes', lignesMapMaj[idCommandeEffectif], { idEntreprise: currentEntId });
          }
        } else {
          rpcReussie = true;
const idCommandePersiste =
  resRpc?.data?.id ||
  (commandeEnEdition &&
  !String(commandeEnEdition.id || '').startsWith('local_') &&
  !String(commandeEnEdition.id || '').startsWith('temp_')
    ? commandeEnEdition.id
    : null);

setStocksArticlesCache({});
await chargerDonnees(nombreMaxServeur);
notifierStockArticles(currentEntId, null, {
  source: 'sauvegarde-commande',
  commandeId: idCommandePersiste,
  numeroCommande: numeroComplet,
  statut: statutCommandeSaisi,
});
      }
    } else {
      localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_en_tete', commandeLocaleObj, { idEntreprise: currentEntId });
      if (payloadLignes.length > 0) {
        localSync.ajouterFileAttente('UPSERT', 'commandes_livraison_lignes', lignesMapMaj[idCommandeEffectif], { idEntreprise: currentEntId });
      }
    }

      if (dateNormalisee < filtreDateDebut) {
        setFiltreDateDebut(dateNormalisee);
      }
      if (dateNormalisee > filtreDateFin) {
        setFiltreDateFin(dateNormalisee);
      }
      if (filtreStatut) {
        const statutNormCmd = (statutCommandeSaisi || 'LIVRÉ').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const filtreNorm = filtreStatut.trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (statutNormCmd !== filtreNorm) {
          setFiltreStatut('');
        }
      }

      rafraichirCompteurNonSynchro(currentEntId);
      setModalConfirmationOuverte(false);
      setModalPostSuccesOuverte(true);

      if (rpcReussie && (typeof localSync.compterFileAttente === 'function' ? localSync.compterFileAttente(currentEntId) : 0) === 0) {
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
      const statutCMDReel = (cmd.statut || cmd.statut_commande || 'LIVRÉ').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const filtreStatutNorm = filtreStatut.trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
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
    const statutCmd = (statutBrut).trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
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
    const statutCmd = (statutBrut).trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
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
              body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 20px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              .container { max-width: 680px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 14px; padding: 20px; }
              .header { border-bottom: 2px solid #065f46; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-start; }
              .header-title { font-size: 16px; font-weight: 900; color: #064e3b; text-transform: uppercase; margin: 0 0 4px 0; }
              .header-sub { font-size: 12px; font-weight: 800; color: #334155; margin: 0; text-transform: uppercase; }
              .header-meta { text-align: right; font-size: 11px; font-weight: 800; color: #475569; }
              .driver-card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; margin-bottom: 10px; background: #ffffff; page-break-inside: avoid; }
              .driver-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px; margin-bottom: 8px; }
              .driver-name { font-size: 13px; font-weight: 900; color: #1d4ed8; text-transform: uppercase; }
              .driver-badges { display: flex; align-items: center; gap: 6px; }
              .status-badge { font-size: 9.5px; font-weight: 800; padding: 2px 7px; border-radius: 999px; text-transform: uppercase; }
              .status-done { background: #d1fae5; color: #065f46; }
              .status-pending { background: #fef3c7; color: #92400e; }
              .driver-badge { background: #ffedd5; color: #9a3412; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; }
              .driver-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; text-align: center; }
              .metric-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 6px; }
              .net-box { background: #ecfdf5; border-color: #a7f3d0; }
              .metric-label { display: block; font-size: 9px; font-weight: 800; color: #64748b; text-transform: uppercase; margin-bottom: 2px; }
              .metric-val { font-family: monospace; font-size: 13px; font-weight: 900; }
              .text-green { color: #047857; }
              .text-dark { color: #334155; }
              .text-emerald { color: #065f46; }
              .text-emerald-bold { color: #064e3b; }
              .global-band { margin-top: 14px; background: #e2e8f0; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px; padding: 14px; page-break-inside: avoid; }
              .global-title { font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.05em; color: #1e293b; margin-bottom: 10px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; display: flex; justify-content: space-between; }
              .global-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; text-align: center; }
              .global-item { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px; }
              .global-item-net { background: #ecfdf5; border: 1px solid #6ee7b7; }
              .global-label { display: block; font-size: 8.5px; font-weight: 800; color: #475569; text-transform: uppercase; margin-bottom: 3px; }
              .global-val { font-family: monospace; font-size: 13.5px; font-weight: 900; }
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
                setTimeout(() => { window.print(); window.close(); }, 350);
              };
            </script>
          </body>
        </html>
      `);
      fenetreImpression.document.close();
    }
  };

  const validerEtVerserCloture = async (caisseId) => {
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
    const estEnLigne = await verifierConnexionSupabase(currentEntId);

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
        await localSync.avecTimeout(supabase.from('clotures_caisses').delete().eq('id', clotureEnEdition.id), 6000);
        await localSync.avecTimeout(supabase.from('mouvements_caisse').delete().eq('id_entreprise', currentEntId).eq('piece_physique', codePiece), 6000);
        await localSync.avecTimeout(supabase.from('grand_livre').delete().eq('id_entreprise', currentEntId).eq('piece_physique', codePiece), 6000);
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
                .print-footer { background-color: #064e3b !important; color: white !important; padding: 15px !important; margin-top: 20px !important; border-radius: 8px !important; display: flex !important; justify-content: space-between !important; align-items: center !important; }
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
                <div><span class="label">Total Commandes</span><span class="valeur">${commandesRapport.length}</span></div>
                <div><span class="label">Montant Total</span><span class="valeur">${totalMontantRapport.toLocaleString('fr-FR')} CFA</span></div>
                <div><span class="label">Total Frais</span><span class="valeur">${totalFraisRapport.toLocaleString('fr-FR')} CFA</span></div>
                <div><span class="label">Reste à verser</span><span class="valeur-orange">${resteAVerserRapport.toLocaleString('fr-FR')} CFA</span></div>
              </div>
              <script>
                window.onload = function() { setTimeout(() => { window.print(); window.close(); }, 400); };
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
    const nettoye = String(telBrut).replace(/[^\d+]/g, '');
    return nettoye ? `tel:${nettoye}` : '';
  };

  const formaterLienWhatsApp = (telBrut) => {
    if (!telBrut) return '';
    let chiffres = String(telBrut).replace(/\D/g, '');
    if (!chiffres) return '';
    if (chiffres.length === 9) chiffres = `237${chiffres}`;
    return `https://wa.me/${chiffres}`;
  };

  const commandePourModaleStatut = commandeSelectionneeStatut
    ? commandes.find(c => c.id === commandeSelectionneeStatut)
    : null;

  const libelleCibleStockActif = (() => {
    const livreurActuel = (livreurAssigne || '').trim();
    const livreurRenseigne = Boolean(
      livreurActuel &&
      livreurActuel.toUpperCase() !== 'TOUS' &&
      livreurActuel.toUpperCase() !== 'NON ASSIGNÉ'
    );
    const estSuperviseurActuel = estUnSuperviseur(livreurActuel);
    const empIdCible = (livreurRenseigne && !estSuperviseurActuel)
      ? trouverIdEmplacementLivreur(livreurActuel)
      : null;

    if (empIdCible) {
      const empObj = emplacements.find(e => String(e.id) === String(empIdCible));
      return (empObj?.nom_emplacement || empObj?.libelle || empObj?.nom || livreurActuel).toUpperCase();
    }

    const partObj = partenaires.find(p => String(p.id) === String(idPartenaire));
    const depotEffectif = (depotId && depotId !== 'AUCUN_DEPOT') ? depotId : (partObj?.id_depot || '');
    if (depotEffectif) {
      const depObj = depots.find(d => String(d.id ?? d.ID) === String(depotEffectif));
      if (depObj) {
        return (depObj.nom_depot || depObj.Nom_Depot || depObj.nom || depObj.libelle || '').toUpperCase();
      }
    }

    return partenaireSansStockage ? 'SANS STOCKAGE' : 'TOUS DÉPÔTS';
  })();

  return (
    <div className="space-y-3 text-[11px] font-sans px-1 max-w-full overflow-x-hidden">
    {/* Barre de navigation supérieure */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden divide-y divide-slate-100">
        {/* Ligne 1 : Titre du module + Rôle connecté + statuts réseau/synchro */}
        <div className="px-3 py-2 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <h3 className="font-black text-slate-900 uppercase text-[11px] flex items-center gap-1 shrink-0 tracking-wide">
              <span>📦</span> LIVRAISON
            </h3>
            {(estSuperAdministrateurActif() || roleUtilisateur) && (
              <span className="text-[8.5px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-extrabold border border-slate-200 uppercase truncate max-w-[135px]">
                {estSuperAdministrateurActif()
                  ? 'ADMINISTRATEUR'
                  : (roleUtilisateur?.nom_role || roleUtilisateur?.nom || 'EMPLOYÉ')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!estConnecteReseau && (
              <span className="text-[8px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-md font-black border border-amber-300 whitespace-nowrap">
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
                className="text-[8px] bg-orange-100 hover:bg-orange-200 text-orange-800 px-1.5 py-0.5 rounded-md font-black border border-orange-300 whitespace-nowrap transition"
              >
                ⏳ {livraisonsNonSynchronisees}
              </button>
            )}
          </div>
        </div>

        {/* Ligne 2 : Tous les boutons alignés sur toute la largeur (aucun masquage mobile) */}
        <div
          className={`px-2 py-1.5 bg-slate-50/70 grid gap-1.5 ${
            permissions.peut_creer ? 'grid-cols-4' : 'grid-cols-3'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setVueActive('LISTE');
              setDocumentEnLectureSeule(false);
            }}
            className={`min-w-0 w-full font-extrabold px-1.5 py-1.5 rounded-lg transition text-[10px] border whitespace-nowrap truncate ${
              vueActive === 'LISTE'
                ? 'bg-slate-950 text-white border-slate-950 shadow-xs'
                : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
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
              className={`min-w-0 w-full font-extrabold px-1.5 py-1.5 rounded-lg transition text-[10px] border whitespace-nowrap truncate ${
                vueActive === 'CREATION'
                  ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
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
            className={`min-w-0 w-full font-extrabold px-1.5 py-1.5 rounded-lg transition text-[10px] border whitespace-nowrap truncate ${
              vueActive === 'RAPPORT'
                ? 'bg-blue-900 text-white border-blue-900 shadow-xs'
                : 'bg-blue-50/90 hover:bg-blue-100 text-blue-700 border-blue-200'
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
            className={`min-w-0 w-full font-extrabold px-1.5 py-1.5 rounded-lg transition text-[10px] border whitespace-nowrap truncate ${
              vueActive === 'CLOTURE'
                ? 'bg-emerald-900 text-white border-emerald-900 shadow-xs'
                : 'bg-emerald-50/90 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
            }`}
          >
            Clôture
          </button>
        </div>
      </div>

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
                <label className="block font-black mb-1 text-[8.5px] text-slate-700 uppercase">Adresse Email (Admin / Super Admin) *</label>
                <input
                  type="email"
                  autoFocus
                  required
                  value={identifiantSaisiValidation}
                  onChange={(e) => { setIdentifiantSaisiValidation(e.target.value); if (erreurValidationIdentifiant) setErreurValidationIdentifiant(''); }}
                  placeholder="stephs7352@gmail.com"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-mono font-bold text-slate-900 text-[10px]"
                />
              </div>
              <div>
                <label className="block font-black mb-1 text-[8.5px] text-slate-700 uppercase">Mot de passe *</label>
                <input
                  type="password"
                  required
                  value={motDePasseSaisiValidation}
                  onChange={(e) => { setMotDePasseSaisiValidation(e.target.value); if (erreurValidationIdentifiant) setErreurValidationIdentifiant(''); }}
                  placeholder="••••••••"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-mono font-bold text-slate-900 text-[10px]"
                />
                {erreurValidationIdentifiant && (
                  <p className="text-[8.5px] font-bold text-rose-600 mt-1">{erreurValidationIdentifiant}</p>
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
                  className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2 rounded-xl text-[9px] uppercase"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={verificationMotDePasseEnCours}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black py-2 rounded-xl text-[9px] uppercase shadow-md"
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
                        onClick={() => { setClotureDateDebut(dateDuJourStr); setClotureDateFin(dateDuJourStr); setClotureLivreur(''); }}
                        className="text-emerald-600 hover:text-emerald-700 font-bold text-[clamp(6.5px,2vw,8px)] underline whitespace-nowrap"
                      >
                        Réinit.
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setModalEtatClotureOuverte(true)}
                      className="bg-emerald-900 hover:bg-emerald-800 text-white font-black px-[clamp(5px,1.8vw,8px)] py-0.5 rounded text-[clamp(6.5px,2vw,8px)] uppercase shadow-2xs shrink-0 flex items-center gap-0.5 border border-emerald-950 transition whitespace-nowrap"
                    >
                      <span>📋</span>
                      <span>État</span>
                    </button>
                  </div>
                </div>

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
                  <h4 className="font-black text-[clamp(7.5px,2.3vw,9px)] uppercase tracking-wider text-slate-900 truncate">EN ATTENTE DE CLOTURE</h4>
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
                            className="w-full min-w-0 bg-slate-50 border border-slate-300 rounded px-1 py-1 text-center font-mono text-[clamp(8px,2.5vw,10px)] font-black text-slate-900"
                          />
                        </div>
                        <div className="text-right min-w-[clamp(44px,14vw,58px)] shrink-0">
                          <span className="block text-[clamp(6px,1.7vw,7px)] text-slate-500 uppercase font-bold">Écart</span>
                          <span className="block font-mono text-[clamp(7px,2.2vw,9px)] font-black text-slate-900 whitespace-nowrap">{ecartRecetteGlobale.toLocaleString('fr-FR')} F</span>
                        </div>
                      </div>
                    </div>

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
                            className="w-full min-w-0 bg-slate-50 border border-slate-300 rounded px-1 py-1 text-center font-mono text-[clamp(8px,2.5vw,10px)] font-black text-slate-900"
                          />
                        </div>
                        <div className="text-right min-w-[clamp(44px,14vw,58px)] shrink-0">
                          <span className="block text-[clamp(6px,1.7vw,7px)] text-slate-500 uppercase font-bold">Écart</span>
                          <span className="block font-mono text-[clamp(7px,2.2vw,9px)] font-black text-slate-900 whitespace-nowrap">{ecartFraisLivraison.toLocaleString('fr-FR')} F</span>
                        </div>
                      </div>
                    </div>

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
                          className="min-w-0 flex-1 max-w-full bg-slate-50 border border-slate-300 rounded px-[clamp(2px,0.8vw,4px)] py-0.5 font-mono font-black text-slate-900 text-[clamp(6.5px,2vw,8.5px)]"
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
                              onClick={() => { setClotureEnEdition(cl); setVerseModifieCloture(String(verse)); setModalModificationClotureOuverte(true); }}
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

      {modalEtatClotureOuverte && (
        <div className="fixed inset-0 bg-slate-200 z-50 overflow-y-auto p-2.5 sm:p-4">
          <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-300 shadow-xl overflow-hidden">
            <div className="bg-slate-900 text-white px-3.5 py-3 border-b border-slate-800 flex justify-between items-center gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider">CLÔTURE</span>
                  <span className="text-slate-300 text-[9px] font-bold truncate">
                    {clotureDateDebut === clotureDateFin ? formaterDateJJMMAAAA(clotureDateDebut) : `Du ${formaterDateJJMMAAAA(clotureDateDebut)} au ${formaterDateJJMMAAAA(clotureDateFin)}`}
                  </span>
                </div>
                <h2 className="font-black text-white text-[11px] sm:text-xs uppercase tracking-wide mt-0.5 truncate">
                  ÉTAT DES CLÔTURES DES LIVRAISONS —{' '}
                  <span className="text-amber-400">
                    {clotureDateDebut === clotureDateFin ? formaterDateJJMMAAAA(clotureDateDebut) : `Du ${formaterDateJJMMAAAA(clotureDateDebut)} au ${formaterDateJJMMAAAA(clotureDateFin)}`}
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
                  <span>🖨️</span><span>Imprimer</span>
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
                  <span className="text-[8.5px] font-bold text-slate-500 block truncate">Situation complète de tous les livreurs de la journée</span>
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
                          <span className="font-black text-[11px] uppercase text-blue-700 flex items-center gap-1.5 truncate">🛵 {item.nom}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.estCloture ? (
                              <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 font-extrabold px-1.5 py-0.5 rounded-full text-[8px] uppercase">✓ Clôturé</span>
                            ) : (
                              <span className="bg-amber-100 text-amber-800 border border-amber-200 font-extrabold px-1.5 py-0.5 rounded-full text-[8px] uppercase">En attente</span>
                            )}
                            <span className="bg-orange-100 text-orange-800 font-extrabold px-2 py-0.5 rounded-full text-[8.5px]">{item.nombreCommandes} cmd(s)</span>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80">
                            <span className="block text-[8px] text-slate-500 uppercase font-bold">Encaissé</span>
                            <span className="font-mono font-black text-emerald-700 text-[11px]">{item.montantTotalEncaisse.toLocaleString('fr-FR')} F</span>
                          </div>
                          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80">
                            <span className="block text-[8px] text-slate-500 uppercase font-bold">Frais</span>
                            <span className="font-mono font-bold text-slate-700 text-[11px]">{item.totalFraisLivraison.toLocaleString('fr-FR')} F</span>
                          </div>
                          <div className="bg-emerald-50 p-2 rounded-lg border border-emerald-200">
                            <span className="block text-[8px] text-emerald-800 uppercase font-bold">Total / Net</span>
                            <span className="font-mono font-black text-emerald-900 text-[11px]">{resteAVerser.toLocaleString('fr-FR')} F</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="bg-slate-200/90 text-slate-900 p-3 rounded-xl border border-slate-300 shadow-2xs space-y-2 mt-1">
                <div className="flex justify-between items-center text-[8.5px] font-black uppercase tracking-wider text-slate-800 border-b border-slate-300 pb-1.5">
                  <span className="flex items-center gap-1"><span>📊</span><span>SITUATION RÉCAPITULATIVE GLOBALE</span></span>
                  <span className="bg-white text-slate-800 border border-slate-300 px-2 py-0.5 rounded-full font-mono text-[8.5px]">{totalCommandesCompletCloture} CMD(S)</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-white border border-slate-300/90 rounded-lg p-2">
                    <span className="block text-[7.5px] text-slate-500 uppercase font-bold">Total Encaissé</span>
                    <span className="font-mono font-black text-sky-700 text-[11px] sm:text-xs">{totalEncaisseCompletCloture.toLocaleString('fr-FR')} F</span>
                  </div>
                  <div className="bg-white border border-slate-300/90 rounded-lg p-2">
                    <span className="block text-[7.5px] text-slate-500 uppercase font-bold">Total Frais</span>
                    <span className="font-mono font-black text-amber-700 text-[11px] sm:text-xs">{totalFraisCompletCloture.toLocaleString('fr-FR')} F</span>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-2">
                    <span className="block text-[7.5px] text-emerald-800 uppercase font-bold">Net à Reverser</span>
                    <span className="font-mono font-black text-emerald-900 text-[11px] sm:text-xs">{totalNetCompletCloture.toLocaleString('fr-FR')} F</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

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
              <button type="button" disabled={sauvegardeEnCours} onClick={supprimerClotureActuelle} className="bg-red-600 hover:bg-red-700 text-white font-black py-2 px-3 rounded-xl text-[9px] uppercase shadow-md">Supprimer 🗑️</button>
              <button type="button" onClick={() => setModalModificationClotureOuverte(false)} className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2 rounded-xl text-[9px] uppercase">Annuler</button>
              <button type="button" disabled={sauvegardeEnCours} onClick={sauvegarderModificationCloture} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black py-2 rounded-xl text-[9px] uppercase shadow-md">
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
              <span className="font-black text-blue-900 uppercase text-[9px] flex items-center gap-1">📊 RAPPORT DE LIVRAISON : COMMANDES LIVRÉES</span>
              {(rapportDateDebut !== premierJourMoisStr || rapportDateFin !== dernierJourMoisStr || rapportLivreur || rapportPartenaire) && (
                <button
                  type="button"
                  onClick={() => { setRapportDateDebut(premierJourMoisStr); setRapportDateFin(dernierJourMoisStr); setRapportLivreur(''); setRapportPartenaire(''); }}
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
                  <input type="date" value={rapportDateDebut} onChange={(e) => setRapportDateDebut(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px]" />
                </div>
                <div>
                  <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">Fin</label>
                  <input type="date" value={rapportDateFin} onChange={(e) => setRapportDateFin(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px]" />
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
                <h4 className="titre-rapport-principal font-black text-[9px] uppercase tracking-wider text-orange-400 truncate">RAPPORT DE LIVRAISON</h4>
                <div className="flex items-center gap-1 shrink-0">
                  <div className="bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700 text-[8px] font-bold whitespace-nowrap">
                    Total: <strong className="text-emerald-400">{commandesRapport.length}</strong>
                  </div>
                  <button type="button" onClick={imprimerRapport} className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-black px-1.5 py-0.5 rounded text-[8px] transition flex items-center gap-0.5 shadow-2xs print-hide whitespace-nowrap">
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
              <div className="p-6 text-center text-slate-400 font-bold italic bg-white rounded-xl border border-slate-200 text-[9px]">Aucune livraison validée ne correspond à vos critères.</div>
            ) : (
              <div className="bg-white rounded-xl overflow-hidden shadow-sm border border-slate-200">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 uppercase text-[8px] font-black border-b border-slate-200">
                        <th className="p-1.5 cursor-pointer hover:bg-slate-200" onClick={() => gererTri('date')}>Date {colonneTri === 'date' && (ordreTri === 'asc' ? '▲' : '▼')}</th>
                        <th className="p-1.5 cursor-pointer hover:bg-slate-200" onClick={() => gererTri('numero')}>N° Cmd {colonneTri === 'numero' && (ordreTri === 'asc' ? '▲' : '▼')}</th>
                        {!rapportPartenaire && <th className="p-1.5 cursor-pointer hover:bg-slate-200" onClick={() => gererTri('partenaire')}>Partenaire {colonneTri === 'partenaire' && (ordreTri === 'asc' ? '▲' : '▼')}</th>}
                        <th className="p-1.5 cursor-pointer hover:bg-slate-200" onClick={() => gererTri('article')}>Article {colonneTri === 'article' && (ordreTri === 'asc' ? '▲' : '▼')}</th>
                        {!rapportLivreur && <th className="p-1.5">Livreur</th>}
                        <th className="p-1.5 text-right cursor-pointer hover:bg-slate-200" onClick={() => gererTri('montant')}>Montant {colonneTri === 'montant' && (ordreTri === 'asc' ? '▲' : '▼')}</th>
                        <th className="p-1.5 text-right cursor-pointer hover:bg-slate-200" onClick={() => gererTri('frais')}>Frais {colonneTri === 'frais' && (ordreTri === 'asc' ? '▲' : '▼')}</th>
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
                                    <span key={l.id ?? idx} className="bg-slate-100 text-slate-800 font-bold px-1 py-0.2 rounded text-[8px]">
                                      {l.designation} <span className="text-orange-600 font-black">x{l.quantite}</span>
                                    </span>
                                  ))}
                                </div>
                              ) : cmd.point_a ? (
                                <span className="text-slate-800 font-bold text-[8px]">📍 <strong className="text-slate-900">{cmd.point_a}</strong> ➔ <strong className="text-orange-600">{cmd.adresse_livraison}</strong></span>
                              ) : cmd.nature_colis ? (
                                <span className="text-blue-700 font-bold text-[8px]">📦 {cmd.nature_colis}</span>
                              ) : (
                                <span className="text-slate-400 italic">Sans stockage</span>
                              )}
                            </td>
                            {!rapportLivreur && <td className="p-1.5 font-bold text-blue-700 uppercase whitespace-nowrap">{cmd.vendeur_livreur || '-'}</td>}
                            <td className="p-1.5 text-right font-mono font-black text-emerald-700 whitespace-nowrap">{Number(cmd.montant_commande || 0).toLocaleString('fr-FR')}</td>
                            <td className="p-1.5 text-right font-mono font-bold text-slate-600 whitespace-nowrap">{Number(cmd.frais_livraison || 0).toLocaleString('fr-FR')}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="bg-emerald-900 text-white p-2 border-t border-emerald-800 grid grid-cols-4 gap-1 text-[9px] font-black text-center">
                  <div><span className="block text-[7px] text-emerald-200 uppercase">Total Cmds</span><span className="text-emerald-300 font-mono">{commandesRapport.length}</span></div>
                  <div className="border-x border-emerald-700 px-0.5"><span className="block text-[7px] text-emerald-200 uppercase">Montant</span><span className="text-emerald-300 font-mono">{totalMontantRapport.toLocaleString('fr-FR')} F</span></div>
                  <div className="border-r border-emerald-700 pr-0.5"><span className="block text-[7px] text-emerald-200 uppercase">Frais</span><span className="text-emerald-300 font-mono">{totalFraisRapport.toLocaleString('fr-FR')} F</span></div>
                  <div><span className="block text-[7px] text-emerald-200 uppercase">À verser</span><span className="text-orange-300 font-mono">{resteAVerserRapport.toLocaleString('fr-FR')} F</span></div>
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
                <input type="date" required disabled={estLectureSeuleGlobale} value={dateCommande} onChange={(e) => handleChangementDate(e.target.value)} onFocus={(e) => e.target.select()} className="w-full bg-white border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs disabled:opacity-70 disabled:bg-slate-100" />
              </div>
              <div className="col-span-6">
                <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">Partenaire *</label>
                <button type="button" disabled={estLectureSeuleGlobale} onClick={() => { if (documentEnLectureSeule) return; setRecherchePartenaireInput(''); setModalPartenaireOuverte(true); }} className="w-full bg-white border border-slate-300 rounded p-1 font-extrabold text-slate-900 text-[10px] shadow-xs text-left flex justify-between items-center truncate disabled:opacity-70">
                  <span className="truncate">{idPartenaire ? (partenaires.find(p => String(p.id) === String(idPartenaire))?.nom_fournisseur || partenaires.find(p => String(p.id) === String(idPartenaire))?.nom || '') : ''}</span>
                  <span className="text-slate-400 shrink-0 text-[8px]">🔍</span>
                </button>
              </div>
              <div className="col-span-3">
                <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">N° CMD *</label>
                <div className="flex items-center bg-white border border-slate-300 rounded overflow-hidden shadow-xs">
                  <span className="bg-slate-100 px-1 py-1 text-[8px] font-black text-orange-600 border-r border-slate-300 shrink-0">CMD-</span>
                  <input ref={inputNumeroCmdRef} type="text" inputMode="numeric" pattern="[0-9]*" disabled={estLectureSeuleGlobale} value={numeroCommande} onChange={(e) => setNumeroCommande(e.target.value.replace(/[^0-9]/g, ''))} onFocus={(e) => e.target.select()} className="w-full p-1 font-mono text-[9px] font-black text-slate-900 bg-white focus:outline-none disabled:opacity-70 text-center" />
                </div>
              </div>
            </div>

            <div className="hidden">
              <select disabled value={depotId} className="w-full bg-slate-100 border border-slate-300 rounded p-1 font-extrabold text-orange-700 text-xs shadow-xs cursor-not-allowed">
                <option value="AUCUN_DEPOT"></option>
                {depots.map((d) => (<option key={d.id} value={d.id}>{d.nom_depot || d.nom || d.libelle}</option>))}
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
                  disabled={estLectureSeuleGlobale}
                  value={numeroClient}
                  onChange={(e) => setNumeroClient(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (numeroClient.trim().length !== 9) { setModalDoublonMessage('Le numéro du client doit comporter exactement 9 chiffres.'); return; }
                      if (inputAdresseRef.current) { inputAdresseRef.current.focus(); inputAdresseRef.current.select(); }
                    }
                  }}
                  onFocus={(e) => e.target.select()}
                  className={`w-full bg-white border rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs font-mono disabled:opacity-70 ${numeroClient.trim().length === 9 ? 'border-emerald-500' : 'border-rose-300 focus:border-rose-500'}`}
                />
              </div>
              <div>
                <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase truncate">Adresse *</label>
                <input ref={inputAdresseRef} type="text" required list="liste-zones-commandes" disabled={estLectureSeuleGlobale} value={adresseLivraison} onChange={(e) => handleChangementAdresse(e.target.value)} onFocus={(e) => e.target.select()} className="w-full bg-white border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs uppercase disabled:opacity-70" />
                <datalist id="liste-zones-commandes">
                  {grilleTarifaire.map((tarif) => (<option key={tarif.id} value={tarif.nom_zone}>{tarif.nom_zone} ({Number(tarif.frais).toLocaleString('fr-FR')} F)</option>))}
                </datalist>
              </div>
              <div>
                <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase truncate">Montant *</label>
                <input ref={inputMontantRef} type="number" inputMode="numeric" step="0.01" required disabled={estLectureSeuleGlobale} value={montantSaisi} onChange={(e) => setMontantSaisi(e.target.value)} onFocus={(e) => e.target.select()} className="w-full bg-white border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs disabled:opacity-70" />
              </div>
            </div>

            {partenaireSansStockage && (
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <div>
                  <label className="block font-black mb-0.5 text-[8px] text-orange-700 uppercase">Point A (Départ) *</label>
                  <input type="text" required disabled={estLectureSeuleGlobale} value={pointADepart} onChange={(e) => setPointADepart(e.target.value)} onFocus={(e) => e.target.select()} className="w-full bg-orange-50/50 border border-orange-300 rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs uppercase disabled:opacity-70" />
                </div>
                <div>
                  <label className="block font-black mb-0.5 text-[8px] text-slate-700 uppercase">Nature colis</label>
                  <input type="text" disabled={estLectureSeuleGlobale} value={natureColis} onChange={(e) => setNatureColis(e.target.value)} onFocus={(e) => e.target.select()} className="w-full bg-white border border-slate-300 rounded p-1 font-bold text-slate-900 text-[10px] shadow-xs uppercase disabled:opacity-70" />
                </div>
              </div>
            )}
          </div>

          <div className="bg-blue-50/70 border-2 border-blue-200 p-2.5 rounded-xl shadow-md space-y-1.5">
            <div className="flex items-center justify-between border-b border-blue-200 pb-1">
              <span className="font-black text-blue-900 text-[9px] uppercase flex items-center gap-1">🔒 ZONE RÉSERVÉE AU SUPERVISEUR</span>
              <span className="bg-blue-900 text-blue-100 px-2 py-0.5 rounded text-[8px] font-mono font-black tracking-wider uppercase">
                USER : {(commandeEnEdition?.utilisateur_saisie || nomUtilisateurConnecteReel || 'UTILISATEUR').toUpperCase()}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block font-black mb-0.5 text-[8px] text-blue-900 uppercase truncate">Frais</label>
                <input type="number" inputMode="numeric" step="0.01" disabled={estLectureSeuleGlobale} value={fraisLivraisonSaisi} onChange={(e) => setFraisLivraisonSaisi(e.target.value)} onFocus={(e) => e.target.select()} className="w-full bg-white border border-blue-300 rounded p-1 font-bold text-blue-900 text-[10px] shadow-xs disabled:opacity-70" />
              </div>
              <div>
                <label className="block font-black mb-0.5 text-[8px] text-blue-900 uppercase truncate">
                  Livreur * <span className={`text-[7px] font-bold ${livreurEstRenseigne ? 'text-emerald-600' : 'text-rose-600'}`}>({livreurEstRenseigne ? 'OK' : 'Obligatoire'})</span>
                </label>
                <button type="button" disabled={estLectureSeuleGlobale} onClick={() => { if (estLectureSeuleGlobale) return; setRechercheLivreurInput(''); setModalLivreurOuverte(true); }} className={`w-full bg-white border rounded p-1 font-extrabold text-[9px] shadow-xs uppercase text-left flex justify-between items-center truncate disabled:opacity-70 ${livreurEstRenseigne ? 'border-emerald-500 text-blue-900' : 'border-rose-400 text-rose-500'}`}>
                  <span className="truncate">{livreurEstRenseigne ? livreurAssigne : 'Choisir...'}</span>
                  <span className="text-slate-400 shrink-0 text-[7px]">🔍</span>
                </button>
              </div>
              <div>
                <label className="block font-black mb-0.5 text-[8px] text-blue-900 uppercase truncate">Statut *</label>
                <button type="button" disabled={estLectureSeuleGlobale} onClick={() => { if (estLectureSeuleGlobale) return; setModalStatutCreationOuverte(true); }} className="w-full bg-white border border-blue-300 rounded p-1 font-extrabold text-blue-900 text-[9px] shadow-xs uppercase text-left flex justify-between items-center truncate disabled:opacity-70">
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
                <button type="button" disabled={!enteteValide || estLectureSeuleGlobale || validationEnteteEnCours} onClick={validerEnteteEtOuvrirPanier} className="bg-orange-600 hover:bg-orange-700 text-white font-black px-3 py-1.5 rounded-lg text-[9px] shadow-xs transition disabled:opacity-50">
                  {validationEnteteEnCours ? 'Chargement...' : '➕ Ajouter les articles'}
                </button>
              </div>
              {lignesSaisies.length > 0 && (
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {lignesSaisies.map((l, index) => (
                    <div key={`${l.id_article}_${index}`} className="flex justify-between items-center bg-slate-50 border border-slate-200 p-1.5 rounded-md text-[9px]">
                      <span className="font-black text-slate-900 uppercase truncate max-w-[180px]">{l.designation}</span>
                      <span className="font-black text-orange-600">x{l.quantite}</span>
                      <span className="font-mono font-bold text-slate-700">{(Number(l.prix_unitaire || 0) * Number(l.quantite || 0)).toLocaleString('fr-FR')} F</span>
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
                <p className="font-bold text-slate-800 truncate">📍 Départ : <strong className="text-slate-900">{pointADepart || 'Non défini'}</strong></p>
                <p className="font-bold text-slate-800 truncate">🎯 Arrivée : <strong className="text-orange-600">{adresseLivraison || 'Non défini'}</strong></p>
                {numeroClient && <p className="font-bold text-slate-800 truncate">📞 Client : <strong className="text-blue-700 font-mono">{numeroClient}</strong></p>}
                {natureColis && <p className="font-bold text-slate-800 truncate">📦 Colis : <strong className="text-blue-700">{natureColis}</strong></p>}
                <p className="font-bold text-slate-800 break-words">🛵 Livreur : <strong className="text-blue-600 uppercase">{livreurAssigne || 'Non assigné'}</strong></p>
              </div>
            )}

            <div className="w-full bg-slate-100 px-2 py-1.5 rounded-lg border border-slate-200 flex items-center justify-between text-[10px]">
              <span className="font-black text-slate-900 uppercase">Net à payer :</span>
              <span className="font-black text-emerald-700 font-mono">{napGlobal.toLocaleString('fr-FR')} CFA</span>
            </div>

            <div className="flex gap-1.5 w-full pt-0.5 items-center">
              {commandeEnEdition && !estLectureSeuleGlobale && permissions.peut_supprimer ? (
                <button type="button" disabled={sauvegardeEnCours} onClick={supprimerCommandeActuelle} className="bg-red-600 hover:bg-red-700 text-white font-black px-3 py-1.5 rounded-lg text-[9px] transition shadow-xs disabled:opacity-50 flex items-center justify-center gap-1 shrink-0">
                  <span>🗑️</span><span>Supprimer</span>
                </button>
              ) : (<div />)}

              <button type="button" disabled={sauvegardeEnCours} onClick={() => { setLignesSaisies([]); setStocksArticlesCache({}); setVueActive('LISTE'); setCommandeEnEdition(null); setSnapshotCommandeInitiale(null); setDocumentEnLectureSeule(false); }} className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-1.5 px-2 rounded-lg text-[9px] transition text-center disabled:opacity-50">
                Fermer
              </button>

              {!estLectureSeuleGlobale && ((commandeEnEdition && permissions.peut_modifier) || (!commandeEnEdition && permissions.peut_creer)) && (
                <button type="button" disabled={sauvegardeEnCours || !enteteValide || !panierValidePourValidation || (commandeEnEdition && !aEteModifie)} onClick={() => setModalConfirmationOuverte(true)} className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black py-1.5 px-2 rounded-lg text-[9px] transition shadow-xs text-center truncate">
                  {commandeEnEdition ? 'Mettre à jour ➔' : 'Valider la commande ➔'}
                </button>
              )}
            </div>
          </div>

          {modalPanierOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-3">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
                <div className="flex justify-between items-center bg-slate-900 text-white p-3">
                  <h4 className="font-black uppercase text-xs flex items-center gap-1.5 truncate">
                    <span>🛒</span>
                    <span className="truncate">SÉLECTION DES ARTICLES & PANIER — {libelleCibleStockActif}</span>
                  </h4>
                  <button type="button" onClick={() => setModalPanierOuverte(false)} className="text-slate-300 hover:text-white font-black text-sm px-1.5 py-0.5 rounded-md">✕</button>
                </div>
                <div className="p-3 grid grid-cols-2 gap-3 flex-1 overflow-hidden">
                  <div className="flex flex-col space-y-2 overflow-hidden border-r border-slate-200 pr-2">
                    <div className="flex justify-between items-center">
                      <span className="font-black text-slate-800 text-[9px] uppercase">Articles disponibles</span>
                      <button type="button" onClick={() => setModalArticleOuverte(true)} className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-2 py-0.5 rounded text-[8px]">🔍 Rechercher</button>
                    </div>
                    <div className="overflow-y-auto flex-1 space-y-1">
                      {articlesFiltres.length === 0 ? (
                        <div className="p-4 text-center text-slate-400 font-bold italic text-[9px]">Aucun article disponible.</div>
                      ) : (
                        articlesFiltres.map((art) => {
                          const artId = String(art.id_article ?? art.id ?? '').trim();
                          return (
                            <ArticleItemStockCard
                              key={`${artId}_${livreurAssigne}_${idPartenaire}_${depotId}`}
                              art={art}
                              onSelect={() => ajouterArticleAuPanier(art)}
                              chargerStock={async () => await recupererStockReelRPC(artId, livreurAssigne, idPartenaire, depotId)}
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
                          <div key={`${l.id_article}_${index}`} className="flex justify-between items-center bg-slate-50 border border-slate-200 p-1.5 rounded-lg text-[9px]">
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
                  <span className="font-black text-slate-900 text-[9px]">Total articles : <strong className="text-orange-600">{lignesSaisies.reduce((acc, l) => acc + Number(l.quantite || 0), 0)}</strong></span>
                  <button type="button" disabled={lignesSaisies.length === 0} onClick={() => setModalPanierOuverte(false)} className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black px-4 py-2 rounded-xl text-[9.5px] uppercase shadow-md transition">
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
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>⚠️</span> CONFIRMATION DE VALIDATION</h4>
                  <button type="button" onClick={() => setModalConfirmationOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md">✕</button>
                </div>
                <div className="space-y-2 text-[9.5px] bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div className="flex justify-between border-b border-slate-200 pb-1"><span className="font-bold text-slate-500 uppercase">Date :</span><span className="font-black text-slate-900 font-mono">{formaterDateJJMMAAAA(dateCommande)}</span></div>
                  <div className="flex justify-between border-b border-slate-200 pb-1"><span className="font-bold text-slate-500 uppercase">N° Commande :</span><span className="font-black text-orange-600 font-mono">CMD-{numeroCommande}</span></div>
                  <div className="flex justify-between border-b border-slate-200 pb-1 gap-2"><span className="font-bold text-slate-500 uppercase shrink-0">Livreur :</span><span className="font-black text-blue-700 uppercase text-right break-words">{livreurAssigne || 'Non assigné'}</span></div>
                  <div className="flex justify-between border-b border-slate-200 pb-1"><span className="font-bold text-slate-500 uppercase">Client (Tel) :</span><span className="font-black text-slate-900 font-mono">{numeroClient}</span></div>
                  <div className="flex justify-between border-b border-slate-200 pb-1"><span className="font-bold text-slate-500 uppercase">Adresse / Zone :</span><span className="font-black text-slate-900 uppercase">{adresseLivraison}</span></div>
                  <div className="flex justify-between border-b border-slate-200 pb-1"><span className="font-bold text-slate-500 uppercase">Montant Total :</span><span className="font-black text-emerald-700 font-mono">{napGlobal.toLocaleString('fr-FR')} CFA</span></div>
                  <div>
                    <span className="block font-bold text-slate-500 uppercase mb-1">Articles commandés :</span>
                    {lignesSaisies.length === 0 ? (
                      <span className="italic text-slate-400">Aucun article (Sans stockage / Trajet direct)</span>
                    ) : (
                      <div className="space-y-0.5 max-h-28 overflow-y-auto">
                        {lignesSaisies.map((l, idx) => (
                          <div key={`${l.id_article}_${idx}`} className="flex justify-between text-[9px] bg-white p-1 rounded border border-slate-200">
                            <span className="font-black uppercase text-slate-800">{l.designation}</span>
                            <span className="font-black text-orange-600">x{l.quantite}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={() => setModalConfirmationOuverte(false)} className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2 rounded-xl text-[9px] uppercase transition">Annuler</button>
                  <button type="button" disabled={sauvegardeEnCours} onClick={sauvegarderCommande} className="flex-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black py-2 rounded-xl text-[9px] uppercase transition shadow-md">
                    {sauvegardeEnCours ? 'Enregistrement...' : 'Confirmer et Enregistrer ✓'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {modalConfirmationSuppressionOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden space-y-3 p-4 text-center">
                <div className="w-10 h-10 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto text-lg font-black">🗑️</div>
                <div>
                  <h4 className="font-black text-slate-900 uppercase text-xs">CONFIRMER LA SUPPRESSION</h4>
                  <p className="text-[10px] text-slate-700 font-bold mt-1.5">
                    Voulez-vous vraiment supprimer la commande <strong className="text-red-600">{commandeEnEdition?.numero_commande}</strong> ?
                  </p>
                </div>
                <div className="flex gap-2 pt-2">
                  <button type="button" onClick={() => setModalConfirmationSuppressionOuverte(false)} className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2 rounded-xl text-[9px] uppercase transition">Annuler</button>
                  <button type="button" disabled={sauvegardeEnCours} onClick={confirmerSuppressionCommande} className="flex-1 bg-red-600 hover:bg-red-700 text-white font-black py-2 rounded-xl text-[9px] uppercase transition shadow-md">
                    {sauvegardeEnCours ? 'Suppression...' : 'Supprimer ✓'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {modalPostSuccesOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden space-y-3 p-4 text-center">
                <div className="w-10 h-10 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto text-lg font-black">✓</div>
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
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>🔍</span> PARTENAIRE</h4>
                  <button type="button" onClick={() => setModalPartenaireOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
                </div>
                <input type="text" value={recherchePartenaireInput} onChange={(e) => setRecherchePartenaireInput(e.target.value)} autoFocus className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner" />
                <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
                  <div onClick={() => { handleChangementPartenaire(''); setModalPartenaireOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">-- Réinitialiser --</div>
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
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>🔍</span> LIVREUR (OBLIGATOIRE) *</h4>
                  <button type="button" onClick={() => setModalLivreurOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
                </div>
                <input type="text" value={rechercheLivreurInput} onChange={(e) => setRechercheLivreurInput(e.target.value)} autoFocus className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner" />
                <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
                  {livreursFiltres.map((nomEmp, idx) => (
                    <div key={idx} onClick={() => { setLivreurAssigne(nomEmp); setStocksArticlesCache({}); setModalLivreurOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                      <div className="w-7 h-7 bg-slate-200 rounded-full flex items-center justify-center shrink-0 text-slate-500 font-bold text-[10px]">{nomEmp.charAt(0)}</div>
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
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>🔍</span> ARTICLE</h4>
                  <button type="button" onClick={() => setModalArticleOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
                </div>
                <input type="text" value={rechercheArticleInput} onChange={(e) => setRechercheArticleInput(e.target.value)} autoFocus className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner" />
                <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
                  {articlesFiltres.length === 0 ? (
                    <div className="col-span-2 py-6 text-center text-slate-400 font-bold italic text-xs">Aucun article trouvé pour ce partenaire.</div>
                  ) : (
                    articlesFiltres.map((art) => {
                      const artId = String(art.id_article ?? art.id ?? '').trim();
                      return (
                        <ArticleModalItemCard
                          key={`${artId}_${livreurAssigne}_${idPartenaire}_${depotId}`}
                          art={art}
                          onSelect={() => { ajouterArticleAuPanier(art); setModalArticleOuverte(false); }}
                          chargerStock={async () => await recupererStockReelRPC(artId, livreurAssigne, idPartenaire, depotId)}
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
        <div className="space-y-3">
          {/* Carte Filtres */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex justify-between items-center">
              <span className="font-black text-slate-900 uppercase text-[10px] tracking-wide flex items-center gap-1.5">
                <span>🔍</span> FILTRER LES COMMANDES
              </span>
              {(filtrePartenaire || filtreLivreur || filtreZone || filtreDateDebut !== dateDuJourStr || filtreDateFin !== dateDuJourStr || filtreStatut) && (
                <button
                  type="button"
                  onClick={() => { setFiltrePartenaire(''); setFiltreLivreur(''); setFiltreZone(''); setFiltreDateDebut(dateDuJourStr); setFiltreDateFin(dateDuJourStr); setFiltreStatut(''); }}
                  className="text-orange-600 hover:text-orange-700 font-bold text-[9.5px] underline"
                >
                  Réinitialiser
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-black mb-1 text-[8.5px] text-slate-700 uppercase">DÉBUT</label>
                  <input
                    type="date"
                    value={filtreDateDebut}
                    onChange={(e) => setFiltreDateDebut(e.target.value)}
                    className="w-full bg-slate-50/70 border border-slate-300 rounded-lg px-2.5 py-1.5 font-bold text-slate-900 text-[11px] focus:outline-none focus:border-slate-500"
                  />
                </div>
                <div>
                  <label className="block font-black mb-1 text-[8.5px] text-slate-700 uppercase">FIN</label>
                  <input
                    type="date"
                    value={filtreDateFin}
                    onChange={(e) => setFiltreDateFin(e.target.value)}
                    className="w-full bg-slate-50/70 border border-slate-300 rounded-lg px-2.5 py-1.5 font-bold text-slate-900 text-[11px] focus:outline-none focus:border-slate-500"
                  />
                </div>
                <div>
                  <label className="block font-black mb-1 text-[8.5px] text-slate-700 uppercase">STATUT</label>
                  <select
                    value={filtreStatut}
                    onChange={(e) => setFiltreStatut(e.target.value)}
                    className="w-full bg-slate-50/70 border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-[10.5px] uppercase focus:outline-none focus:border-slate-500"
                  >
                    <option value="">TOUS</option>
                    <option value="LIVRÉ">LIVRÉ</option>
                    <option value="EN ATTENTE">EN ATTENTE</option>
                    <option value="ANNULÉ">ANNULÉ</option>
                    <option value="REPORTE">REPORTE</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-black mb-1 text-[8.5px] text-slate-700 uppercase">PARTENAIRE</label>
                  <button
                    type="button"
                    onClick={() => { setRechercheFiltrePartenaireInput(''); setModalFiltrePartenaireOuverte(true); }}
                    className="w-full bg-slate-50/70 border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-[10px] uppercase text-left flex justify-between items-center truncate hover:bg-slate-100/70 transition"
                  >
                    <span className="truncate">
                      {filtrePartenaire
                        ? (partenaires.find(p => String(p.id) === String(filtrePartenaire))?.nom_fournisseur || partenaires.find(p => String(p.id) === String(filtrePartenaire))?.nom || 'TOUS')
                        : 'TOUS'}
                    </span>
                    <span className="text-blue-500 shrink-0 text-[10px]">🔍</span>
                  </button>
                </div>
                <div>
                  <label className="block font-black mb-1 text-[8.5px] text-slate-700 uppercase">LIVREUR</label>
                  <button
                    type="button"
                    onClick={() => { setRechercheFiltreLivreurInput(''); setModalFiltreLivreurOuverte(true); }}
                    className="w-full bg-slate-50/70 border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-[10px] uppercase text-left flex justify-between items-center truncate hover:bg-slate-100/70 transition"
                  >
                    <span className="truncate">{filtreLivreur || 'TOUS'}</span>
                    <span className="text-blue-500 shrink-0 text-[10px]">🔍</span>
                  </button>
                </div>
                <div>
                  <label className="block font-black mb-1 text-[8.5px] text-slate-700 uppercase">ZONE</label>
                  <button
                    type="button"
                    onClick={() => { setRechercheFiltreZoneInput(''); setModalFiltreZoneOuverte(true); }}
                    className="w-full bg-slate-50/70 border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-[10px] uppercase text-left flex justify-between items-center truncate hover:bg-slate-100/70 transition"
                  >
                    <span className="truncate">{filtreZone || 'TOUS'}</span>
                    <span className="text-blue-500 shrink-0 text-[10px]">🔍</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-between items-center bg-slate-900 text-white px-4 py-2.5 rounded-xl border border-slate-800 shadow-xs gap-2">
            <h4 className="font-black text-[10px] uppercase tracking-wider text-orange-400 truncate">
              LISTE DES COMMANDES ({commandesFiltrees.length})
            </h4>
            <div className="flex items-center gap-2 shrink-0">
              <div className="bg-slate-800 px-2.5 py-0.5 rounded-md border border-slate-700 text-[9.5px] font-bold whitespace-nowrap">
                Affichées : <strong className="text-emerald-400 font-mono">{commandesAffichees.length}</strong> / <strong className="text-white font-mono">{commandesFiltrees.length}</strong>
              </div>
            </div>
          </div>

          {chargement && commandes.length === 0 ? (
            <div className="p-8 text-center text-slate-400 font-bold bg-white rounded-xl border border-slate-200">Chargement...</div>
          ) : commandesAffichees.length === 0 ? (
            <div className="p-8 text-center text-slate-400 font-bold italic bg-white rounded-xl border border-slate-200">Aucune commande trouvée.</div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5">
              {commandesAffichees.map((cmd) => {
                const lignesCmd = lignesCommandesMap[cmd.id] || [];
                const statutActuel = cmd.statut || cmd.statut_commande || 'LIVRÉ';
                const statutNorm = statutActuel.trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

                let couleurBadge = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                if (statutNorm === 'EN ATTENTE') couleurBadge = 'bg-amber-100 text-amber-800 border-amber-200';
                else if (statutNorm === 'ANNULE') couleurBadge = 'bg-red-100 text-red-800 border-red-200';
                else if (statutNorm === 'REPORTE') couleurBadge = 'bg-blue-100 text-blue-800 border-blue-200';

                const estAppelee = Boolean(commandesAppelees[cmd.id]);
                const lienAppel = formaterLienAppel(cmd.numero_client);
                const lienWhatsApp = formaterLienWhatsApp(cmd.numero_client);

                return (
                  <div
                    key={cmd.id}
                    onClick={() => {
                      const dateCmdNorm = normaliserDateISO(cmd.date_commande || dateDuJourStr);
                      const estDateAnterieure = dateCmdNorm < dateDuJourStr;
                      if (estDateAnterieure && !estAdministrateurActif()) {
                        setCommandeEnAttenteValidation(cmd);
                        setActionEnAttenteValidation(null);
                        setErreurValidationIdentifiant('');
                        setIdentifiantSaisiValidation('');
                        setMotDePasseSaisiValidation('');
                        setModalValidationIdentifiantOuverte(true);
                        return;
                      }
                      ouvrirCommandePourModification(cmd);
                    }}
                    className="bg-white rounded-2xl px-4 py-3.5 border border-slate-200 shadow-xs space-y-2.5 text-slate-900 hover:border-orange-400 cursor-pointer transition"
                  >
                    <div className="flex justify-between items-center border-b border-slate-100 pb-2 gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
                        <span className="font-mono font-black text-[12px] text-orange-600 shrink-0">{cmd.numero_commande}</span>
                        <span className="font-black text-[12px] text-slate-900 uppercase truncate">{cmd.nom_partenaire}</span>
<span className="text-[10px] font-bold text-slate-500 whitespace-nowrap shrink-0">
  📅 {formaterDateCourte(cmd.date_commande)}
</span>
                        {cmd._horsLigne && (
                          <span className="text-[8px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-black border border-amber-300 shrink-0">
                            LOCAL
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setCommandeSelectionneeStatut(cmd.id); }}
                          className={`text-[9.5px] font-black uppercase px-2.5 py-0.5 rounded-full border transition cursor-pointer ${couleurBadge}`}
                        >
                          {statutActuel} ▾
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px]">
                   {cmd.numero_client && (
                        <span className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md">
                          <span className="font-mono font-black text-blue-700">📞 {cmd.numero_client}</span>
                          {lienAppel && (
                            <a
                              href={lienAppel}
                              onClick={(e) => {
                                e.stopPropagation();
                                setCommandesAppelees(prev => ({ ...prev, [cmd.id]: true }));
                              }}
                              className={`text-[9px] font-black px-1.5 py-0.5 rounded border transition ${
                                estAppelee
                                  ? 'bg-emerald-600 text-white border-emerald-700'
                                  : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                              }`}
                            >
                              {estAppelee ? '✓ Appelé' : 'Appeler'}
                            </a>
                          )}
                          {lienWhatsApp && (
                            <a
                              href={lienWhatsApp}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCommandesAppelees(prev => ({ ...prev, [cmd.id]: true }));
                              }}
                              className="text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition"
                            >
                              WA
                            </a>
                          )}
                        </span>
                      )}
                      {cmd.adresse_livraison && (
                        <span className="font-bold text-slate-800 uppercase">📍 {cmd.adresse_livraison}</span>
                      )}
                      {cmd.vendeur_livreur && (
                        <span className="font-bold text-blue-700 uppercase">🛵 {cmd.vendeur_livreur}</span>
                      )}
                    </div>

                    <div className="bg-slate-50/80 px-3 py-2 rounded-xl border border-slate-100 text-[10px]">
                      {lignesCmd.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {lignesCmd.map((l, idx) => (
                            <span key={l.id ?? idx} className="bg-white border border-slate-200 text-slate-800 font-bold px-2 py-0.5 rounded-md">
                              {l.designation} <span className="text-orange-600 font-black">x{l.quantite}</span>
                            </span>
                          ))}
                        </div>
                      ) : cmd.point_a ? (
                        <span className="text-slate-800 font-bold">📍 <strong className="text-slate-900">{cmd.point_a}</strong> ➔ <strong className="text-orange-600">{cmd.adresse_livraison}</strong></span>
                      ) : cmd.nature_colis ? (
                        <span className="text-blue-700 font-bold">📦 {cmd.nature_colis}</span>
                      ) : (
                        <span className="text-slate-400 italic">Sans stockage</span>
                      )}
                    </div>

                    <div className="flex justify-between items-center pt-1 border-t border-slate-100 text-[11px]">
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-slate-500">
                          Montant : <strong className="font-mono font-black text-emerald-700 text-[12px]">{Number(cmd.montant_commande || 0).toLocaleString('fr-FR')} F</strong>
                        </span>
                        <span className="font-bold text-slate-500">
                          Frais : <strong className="font-mono font-bold text-slate-700">{Number(cmd.frais_livraison || 0).toLocaleString('fr-FR')} F</strong>
                        </span>
                      </div>
                      <span className="text-[9px] font-bold text-slate-400 uppercase">
                        {cmd.utilisateur_saisie ? `Par ${cmd.utilisateur_saisie}` : ''}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {commandesFiltrees.length > limiteCommandes && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setLimiteCommandes(prev => prev + 50)}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-2.5 rounded-xl text-[10px] uppercase tracking-wider shadow-xs transition"
              >
                Afficher plus de commandes ({commandesFiltrees.length - limiteCommandes} restantes)
              </button>
            </div>
          )}

          {modalFiltrePartenaireOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>🔍</span> FILTRER PAR PARTENAIRE</h4>
                  <button type="button" onClick={() => setModalFiltrePartenaireOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
                </div>
                <input type="text" value={rechercheFiltrePartenaireInput} onChange={(e) => setRechercheFiltrePartenaireInput(e.target.value)} autoFocus className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner" />
                <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
                  <div onClick={() => { setFiltrePartenaire(''); setModalFiltrePartenaireOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">-- TOUS --</div>
                  {filtrePartenairesFiltres.map((p) => (
                    <div key={p.id} onClick={() => { setFiltrePartenaire(p.id); setModalFiltrePartenaireOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                      <span className="font-black text-xs text-slate-900 uppercase truncate">{p.nom_fournisseur || p.nom}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {modalFiltreLivreurOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>🔍</span> FILTRER PAR LIVREUR</h4>
                  <button type="button" onClick={() => setModalFiltreLivreurOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
                </div>
                <input type="text" value={rechercheFiltreLivreurInput} onChange={(e) => setRechercheFiltreLivreurInput(e.target.value)} autoFocus className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner" />
                <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
                  <div onClick={() => { setFiltreLivreur(''); setModalFiltreLivreurOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">-- TOUS --</div>
                  {filtreLivreursFiltres.map((nomEmp, idx) => (
                    <div key={idx} onClick={() => { setFiltreLivreur(nomEmp); setModalFiltreLivreurOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                      <span className="font-black text-xs text-slate-900 uppercase truncate">{nomEmp}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {modalFiltreZoneOuverte && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                  <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>🔍</span> FILTRER PAR ZONE</h4>
                  <button type="button" onClick={() => setModalFiltreZoneOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
                </div>
                <input type="text" value={rechercheFiltreZoneInput} onChange={(e) => setRechercheFiltreZoneInput(e.target.value)} autoFocus className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner" />
                <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
                  <div onClick={() => { setFiltreZone(''); setModalFiltreZoneOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">-- TOUTES --</div>
                  {zonesFiltresFiltrees.map((nomZone, idx) => (
                    <div key={idx} onClick={() => { setFiltreZone(nomZone); setModalFiltreZoneOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                      <span className="font-black text-xs text-slate-900 uppercase truncate">{nomZone}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {modalRapportLivreurOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>🔍</span> LIVREUR (RAPPORT)</h4>
              <button type="button" onClick={() => setModalRapportLivreurOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
            </div>
            <input type="text" value={rechercheRapportLivreurInput} onChange={(e) => setRechercheRapportLivreurInput(e.target.value)} autoFocus className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner" />
            <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              <div onClick={() => { setRapportLivreur(''); setModalRapportLivreurOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">-- TOUS --</div>
              {rapportLivreursFiltres.map((nomEmp, idx) => (
                <div key={idx} onClick={() => { setRapportLivreur(nomEmp); setModalRapportLivreurOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                  <span className="font-black text-xs text-slate-900 uppercase truncate">{nomEmp}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {modalRapportPartenaireOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>🔍</span> PARTENAIRE (RAPPORT)</h4>
              <button type="button" onClick={() => setModalRapportPartenaireOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
            </div>
            <input type="text" value={rechercheRapportPartenaireInput} onChange={(e) => setRechercheRapportPartenaireInput(e.target.value)} autoFocus className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner" />
            <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              <div onClick={() => { setRapportPartenaire(''); setModalRapportPartenaireOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">-- TOUS --</div>
              {rapportPartenairesFiltres.map((p) => (
                <div key={p.id} onClick={() => { setRapportPartenaire(p.id); setModalRapportPartenaireOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                  <span className="font-black text-xs text-slate-900 uppercase truncate">{p.nom_fournisseur || p.nom}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {modalClotureLivreurOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-6 z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>🔍</span> LIVREUR (CLÔTURE)</h4>
              <button type="button" onClick={() => setModalClotureLivreurOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
            </div>
            <input type="text" value={rechercheClotureLivreurInput} onChange={(e) => setRechercheClotureLivreurInput(e.target.value)} autoFocus className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-xs shadow-inner" />
            <div className="max-h-[350px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              <div onClick={() => { setClotureLivreur(''); setModalClotureLivreurOuverte(false); }} className="col-span-2 p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer font-bold text-slate-500 text-xs text-center">-- TOUS --</div>
              {clotureLivreursFiltres.map((nomEmp, idx) => (
                <div key={idx} onClick={() => { setClotureLivreur(nomEmp); setModalClotureLivreurOuverte(false); }} className="p-3 rounded-xl border border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 cursor-pointer flex items-center gap-2 shadow-2xs">
                  <span className="font-black text-xs text-slate-900 uppercase truncate">{nomEmp}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {modalCaisseClotureOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden space-y-3 p-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5"><span>🏦</span> CAISSE DE DESTINATION</h4>
              <button type="button" onClick={() => { setCaisseEnAttenteConfirmation(null); setModalCaisseClotureOuverte(false); }} className="text-slate-400 hover:text-slate-700 font-black text-sm px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition">✕</button>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 flex justify-between items-center text-[9.5px]">
              <span className="font-black text-emerald-900 uppercase">📅 Date comptable :</span>
              <span className="font-mono font-black text-emerald-800">{formaterDateJJMMAAAA(dateDeversementCloture)}</span>
            </div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {caisses.map((c) => {
                const isSelected = caisseEnAttenteConfirmation && String(caisseEnAttenteConfirmation.id) === String(c.id);
                return (
                  <div
                    key={c.id}
                    onClick={() => setCaisseEnAttenteConfirmation(c)}
                    className={`p-3 rounded-xl border cursor-pointer flex justify-between items-center transition ${
                      isSelected ? 'border-emerald-600 bg-emerald-50/80 ring-2 ring-emerald-500/20' : 'border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/40'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`w-4 h-4 rounded-full border flex items-center justify-center text-[9px] font-black ${
                        isSelected ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 text-transparent'
                      }`}>✓</span>
                      <span className="font-black text-xs text-slate-900 uppercase">{c.nom_caisse}</span>
                    </div>
                    <span className="text-[8.5px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-bold">{c.type_caisse || 'CAISSE'}</span>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => { setCaisseEnAttenteConfirmation(null); setModalCaisseClotureOuverte(false); }}
                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black py-2 rounded-xl text-[9px] uppercase transition"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!caisseEnAttenteConfirmation || sauvegardeEnCours}
                onClick={() => { if (caisseEnAttenteConfirmation) validerEtVerserCloture(caisseEnAttenteConfirmation.id); }}
                className="flex-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-black py-2 rounded-xl text-[9px] uppercase transition shadow-md"
              >
                {sauvegardeEnCours ? 'Enregistrement...' : 'Confirmer le versement ✓'}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalStatutCreationOuverte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xs overflow-hidden p-4 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs">STATUT DE LA COMMANDE</h4>
              <button type="button" onClick={() => setModalStatutCreationOuverte(false)} className="text-slate-400 hover:text-slate-700 font-black text-sm">✕</button>
            </div>
            <div className="space-y-1.5">
              {['LIVRÉ', 'EN ATTENTE', 'ANNULÉ', 'REPORTE'].map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => { setStatutCommandeSaisi(st); setModalStatutCreationOuverte(false); }}
                  className={`w-full text-left p-2.5 rounded-xl font-black text-xs uppercase border transition ${
                    statutCommandeSaisi === st ? 'bg-blue-50 border-blue-500 text-blue-900' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {commandePourModaleStatut && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xs overflow-hidden p-4 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs truncate">STATUT : {commandePourModaleStatut.numero_commande}</h4>
              <button type="button" onClick={() => setCommandeSelectionneeStatut(null)} className="text-slate-400 hover:text-slate-700 font-black text-sm">✕</button>
            </div>
            <div className="space-y-1.5">
              {['LIVRÉ', 'EN ATTENTE', 'ANNULÉ', 'REPORTE'].map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => changerStatutRapide(commandePourModaleStatut, st)}
                  className="w-full text-left p-2.5 rounded-xl font-black text-xs uppercase border border-slate-200 text-slate-800 hover:bg-orange-50 hover:border-orange-400 transition"
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {modalDoublonMessage && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-4 space-y-3 text-center">
            <div className="w-10 h-10 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mx-auto text-lg font-black">ℹ️</div>
            <p className="text-[10.5px] font-bold text-slate-800 whitespace-pre-line leading-relaxed">{modalDoublonMessage}</p>
            <button
              type="button"
              onClick={() => setModalDoublonMessage(null)}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-2 rounded-xl text-[9.5px] uppercase transition"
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
  const [chargementStock, setChargementStock] = useState(true);

  const designation = (art.Designation || art.designation || art.nom || '').toUpperCase();
  const prixVente = Number(art.Prix_Vente || art.prix_vente || art.p_v || art.prix_unitaire || 0);
  const estSuivi = art.suivi_stock ?? art.Suivi_Stock ?? true;

  useEffect(() => {
    let actif = true;
    const exec = async () => {
      if (estSuivi === false || estSuivi === 0) {
        if (actif) {
          setStock(999999);
          setChargementStock(false);
        }
        return;
      }
      setChargementStock(true);
      try {
        const val = await chargerStock();
        if (actif) {
          setStock(Number(val ?? 0));
        }
      } catch (e) {
        if (actif) setStock(0);
      } finally {
        if (actif) setChargementStock(false);
      }
    };
    exec();
    return () => { actif = false; };
  }, [art, chargerStock, estSuivi]);

  const indisponible = (estSuivi !== false && estSuivi !== 0) && !chargementStock && (Number(stock || 0) <= 0);

  return (
    <div
      onClick={() => { if (!indisponible) onSelect(); }}
      className={`p-2 rounded-xl border transition flex justify-between items-center gap-2 ${
        indisponible
          ? 'bg-slate-100 border-slate-200 opacity-60 cursor-not-allowed'
          : 'bg-white border-slate-200 hover:border-orange-500 hover:bg-orange-50/40 cursor-pointer'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="font-black text-[9.5px] text-slate-900 uppercase truncate">{designation}</p>
        <span className="font-mono font-bold text-[8.5px] text-slate-500">{prixVente.toLocaleString('fr-FR')} F</span>
      </div>
      <div className="shrink-0 text-right">
        {estSuivi === false || estSuivi === 0 ? (
          <span className="bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded text-[8px] font-black">∞</span>
        ) : chargementStock ? (
          <span className="text-[8px] font-bold text-slate-400">...</span>
        ) : (
          <span className={`px-1.5 py-0.5 rounded text-[8px] font-black font-mono border ${
            Number(stock || 0) > 0
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}>
            Stock: {Number(stock || 0)}
          </span>
        )}
      </div>
    </div>
  );
}

function ArticleModalItemCard({ art, onSelect, chargerStock }) {
  const [stock, setStock] = useState(null);
  const [chargementStock, setChargementStock] = useState(true);

  const designation = (art.Designation || art.designation || art.nom || '').toUpperCase();
  const prixVente = Number(art.Prix_Vente || art.prix_vente || art.p_v || art.prix_unitaire || 0);
  const estSuivi = art.suivi_stock ?? art.Suivi_Stock ?? true;

  useEffect(() => {
    let actif = true;
    const exec = async () => {
      if (estSuivi === false || estSuivi === 0) {
        if (actif) {
          setStock(999999);
          setChargementStock(false);
        }
        return;
      }
      setChargementStock(true);
      try {
        const val = await chargerStock();
        if (actif) {
          setStock(Number(val ?? 0));
        }
      } catch (e) {
        if (actif) setStock(0);
      } finally {
        if (actif) setChargementStock(false);
      }
    };
    exec();
    return () => { actif = false; };
  }, [art, chargerStock, estSuivi]);

  const indisponible = (estSuivi !== false && estSuivi !== 0) && !chargementStock && (Number(stock || 0) <= 0);

  return (
    <div
      onClick={() => { if (!indisponible) onSelect(); }}
      className={`p-3 rounded-xl border transition flex flex-col justify-between gap-1.5 ${
        indisponible
          ? 'bg-slate-100 border-slate-200 opacity-60 cursor-not-allowed'
          : 'bg-white border-slate-200 hover:border-orange-500 hover:bg-orange-50/40 cursor-pointer'
      }`}
    >
      <p className="font-black text-xs text-slate-900 uppercase truncate">{designation}</p>
      <div className="flex justify-between items-center text-[9px]">
        <span className="font-mono font-bold text-slate-600">{prixVente.toLocaleString('fr-FR')} F</span>
        {estSuivi === false || estSuivi === 0 ? (
          <span className="bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded font-black">Illimité</span>
        ) : chargementStock ? (
          <span className="text-slate-400 font-bold">...</span>
        ) : (
          <span className={`px-1.5 py-0.5 rounded font-black font-mono border ${
            Number(stock || 0) > 0
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}>
            Stock: {Number(stock || 0)}
          </span>
        )}
      </div>
    </div>
  );
}