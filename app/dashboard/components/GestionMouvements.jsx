'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';
import { usePermissions } from '../../lib/usePermissions';

const TAILLE_PAGE_SUPABASE = 1000;
const MAX_PAGES_SECURITE = 2000;
const EMAIL_COMPTE_MAITRE = 'stephs7352@gmail.com';

const verifierLicenceExpireeLocale = () => {
  if (typeof window === 'undefined') return false;
  try {
    const etatDirect = (
      localStorage.getItem('etat_licence') ||
      localStorage.getItem('licence_statut') ||
      localStorage.getItem('statut_abonnement') ||
      ''
    )
      .trim()
      .toUpperCase();

    if (
      etatDirect === 'EXPIREE' ||
      etatDirect === 'EXPIRED' ||
      etatDirect === 'SUSPENDUE' ||
      etatDirect === 'LECTURE_SEULE'
    ) {
      return true;
    }

    const flagExpire = (localStorage.getItem('licence_expiree') || '').trim().toLowerCase();
    if (flagExpire === 'true' || flagExpire === '1') return true;

    const clesObjets = ['licence_entreprise', 'abonnement_actif', 'infos_entreprise', 'utilisateur_connecte'];
    for (const cle of clesObjets) {
      const raw = localStorage.getItem(cle);
      if (!raw) continue;
      try {
        const obj = JSON.parse(raw);
        if (!obj || typeof obj !== 'object') continue;
        const statut = String(
          obj.statut_licence || obj.etat_licence || obj.licence_statut || obj.statut || ''
        )
          .trim()
          .toUpperCase();
        if (
          obj.licence_expiree === true ||
          obj.est_expire === true ||
          obj.lecture_seule === true ||
          statut === 'EXPIREE' ||
          statut === 'EXPIRED' ||
          statut === 'SUSPENDUE'
        ) {
          return true;
        }
        const dateExp = obj.date_expiration || obj.expires_at || obj.date_fin_licence;
        if (dateExp) {
          const tsExp = new Date(dateExp).getTime();
          if (!Number.isNaN(tsExp) && tsExp < Date.now()) {
            return true;
          }
        }
      } catch (e) {}
    }
  } catch (e) {}
  return false;
};

export default function GestionMouvements({
  entrepriseId = '4TS-290136',
  isDarkMode = false,
  isOnline = true,
  sousVueInitiale = null,
  onChangerSousVue = null,
}) {  const obtenirModuleActuel = () => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('module_actif') || 'BOUTIQUE').toUpperCase();
    }
    return 'BOUTIQUE';
  };

  const moduleActuel = obtenirModuleActuel();
  const estModeBoutique = moduleActuel === 'BOUTIQUE';

  const libelleLivreur = estModeBoutique ? 'Emplacement' : 'Livreur';
  const libelleTiers = estModeBoutique ? 'Fournisseur' : 'Partenaire';

  const cleCacheMouvements = `mouvements_stock_${entrepriseId}_${moduleActuel}`;
  const cleCacheArticles = `articles_${entrepriseId}_${moduleActuel}`;
  const cleCacheArticlesStock = `articles_stock_${entrepriseId}_${moduleActuel}`;
  const cleCacheDepots = `depots_${entrepriseId}_${moduleActuel}`;
  const cleCacheEmplacements = `emplacements_${entrepriseId}_${moduleActuel}`;
  const cleCacheFournisseurs = `fournisseurs_${entrepriseId}_${moduleActuel}`;
  const cleCachePrixAchatsDoc = `prix_achats_doc_${entrepriseId}_${moduleActuel}`;
  const cleCacheMetaDocs = `meta_docs_stock_${entrepriseId}_${moduleActuel}`;
  const cleFileAttenteArticles = `file_attente_articles_stock_${entrepriseId}_${moduleActuel}`;

  const nomCanalSyncLocale = `sync-stock-articles-${entrepriseId}-${moduleActuel}`;
const cleEtatMouvements = `4ts_mouvements_etat_${entrepriseId}_${moduleActuel}`;

  const lireEtatMouvementsSauvegarde = useCallback(() => {
    if (typeof window === 'undefined') return null;
    try {
      const brut =
        sessionStorage.getItem(cleEtatMouvements) || localStorage.getItem(cleEtatMouvements);
      if (!brut) return null;
      const parsed = JSON.parse(brut);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }, [cleEtatMouvements]);

  const [licenceExpiree, setLicenceExpiree] = useState(() => verifierLicenceExpireeLocale());

  const [estEnLigne, setEstEnLigne] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [enSynchronisationLocale, setEnSynchronisationLocale] = useState(false);

  const lireFileAttenteArticlesLocale = useCallback(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(cleFileAttenteArticles);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }, [cleFileAttenteArticles]);

  const [operationsArticlesEnAttente, setOperationsArticlesEnAttente] = useState(() =>
    lireFileAttenteArticlesLocale()
  );

  const ecrireFileAttenteArticlesLocale = useCallback(
    (liste) => {
      const safeList = Array.isArray(liste) ? liste : [];
      setOperationsArticlesEnAttente(safeList);
      if (typeof window !== 'undefined') {
        try {
          if (safeList.length === 0) {
            localStorage.removeItem(cleFileAttenteArticles);
          } else {
            localStorage.setItem(cleFileAttenteArticles, JSON.stringify(safeList));
          }
        } catch (e) {}
      }
    },
    [cleFileAttenteArticles]
  );

  const diffuserMiseAJourStockLocale = useCallback(
    (articlesMisAJour, articlesModifiesIds = []) => {
      if (typeof window === 'undefined') return;
      const listeSafe = Array.isArray(articlesMisAJour) ? articlesMisAJour : [];
      const payloadEvent = {
        type: 'ARTICLES_STOCK_UPDATED',
        entrepriseId,
        module: moduleActuel,
        articles: listeSafe,
        articleIds: Array.isArray(articlesModifiesIds) ? articlesModifiesIds : [],
        ts: Date.now(),
      };

      try {
        localStorage.setItem(cleCacheArticles, JSON.stringify(listeSafe));
        localStorage.setItem(cleCacheArticlesStock, JSON.stringify(listeSafe));
        localStorage.setItem(
          `dernier_sync_stock_${entrepriseId}_${moduleActuel}`,
          JSON.stringify(payloadEvent)
        );
      } catch (e) {}

      try {
        window.dispatchEvent(new CustomEvent('articles-stock-updated', { detail: payloadEvent }));
        window.dispatchEvent(new CustomEvent('mouvement-stock-mis-a-jour', { detail: payloadEvent }));
      } catch (e) {}

      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel(nomCanalSyncLocale);
          bc.postMessage(payloadEvent);
          bc.close();
        }
      } catch (e) {}
    },
    [entrepriseId, moduleActuel, nomCanalSyncLocale, cleCacheArticles, cleCacheArticlesStock]
  );

  const enregistrerOperationArticleLocale = useCallback(
    (artId, champsMaj, operation = 'UPDATE') => {
      if (!artId || !champsMaj || typeof champsMaj !== 'object') return;

      const entreeOperation = {
        id_op: `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        operation,
        table: 'articles_stock',
        id_article: String(artId),
        id_entreprise: entrepriseId,
        module: moduleActuel,
        champs: { ...champsMaj },
        updated_at: new Date().toISOString(),
      };

      const existantes = lireFileAttenteArticlesLocale();
      const idxExistant = existantes.findIndex(
        (op) => String(op.id_article) === String(artId) && op.operation === operation
      );

      let nouvelleFile;
      if (idxExistant !== -1) {
        nouvelleFile = [...existantes];
        nouvelleFile[idxExistant] = {
          ...nouvelleFile[idxExistant],
          champs: {
            ...nouvelleFile[idxExistant].champs,
            ...champsMaj,
          },
          updated_at: entreeOperation.updated_at,
        };
      } else {
        nouvelleFile = [...existantes, entreeOperation];
      }

      ecrireFileAttenteArticlesLocale(nouvelleFile);

      if (localSync && typeof localSync.ajouterFileAttente === 'function') {
        try {
          localSync.ajouterFileAttente(operation, 'articles_stock', {
            id_article: artId,
            id_entreprise: entrepriseId,
            module: moduleActuel,
            ...champsMaj,
          });
        } catch (e) {}
      }
    },
    [entrepriseId, moduleActuel, lireFileAttenteArticlesLocale, ecrireFileAttenteArticlesLocale]
  );

  const chargerToutesLesPagesTable = async (construireRequetePage) => {
    const toutesLesLignes = [];
    let page = 0;
    let premiereErreur = null;

    while (page < MAX_PAGES_SECURITE) {
      const debut = page * TAILLE_PAGE_SUPABASE;
      const fin = debut + TAILLE_PAGE_SUPABASE - 1;

      const { data, error } = await construireRequetePage(debut, fin);

      if (error) {
        if (page === 0) {
          premiereErreur = error;
        } else {
          console.warn(`Arrêt pagination page ${page} :`, error.message);
        }
        break;
      }

      if (!Array.isArray(data) || data.length === 0) {
        break;
      }

      toutesLesLignes.push(...data);

      if (data.length < TAILLE_PAGE_SUPABASE) {
        break;
      }

      page += 1;
    }

    return { data: toutesLesLignes, error: premiereErreur };
  };

  const obtenirPrixAchatArticle = (art) => {
    if (!art) return 0;
    const val =
      art.Prix_Achat ??
      art.prix_achat ??
      art.prixAchat ??
      art.PA ??
      art.pa ??
      0;
    const num = Number(val);
    return isNaN(num) || num < 0 ? 0 : num;
  };

  const lireMapPrixAchatsDoc = () => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem(cleCachePrixAchatsDoc);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  };

  const sauvegarderPrixAchatsDoc = (numeroDocUnique, lignes) => {
    if (typeof window === 'undefined' || !numeroDocUnique) return;
    try {
      const mapActuelle = lireMapPrixAchatsDoc();
      const mapDoc = {};
      (lignes || []).forEach((l) => {
        if (l && l.id_article !== undefined && l.id_article !== null) {
          const pu = Number(l.prix_unitaire || 0);
          mapDoc[String(l.id_article)] = isNaN(pu) || pu < 0 ? 0 : pu;
        }
      });
      mapActuelle[String(numeroDocUnique)] = mapDoc;
      localStorage.setItem(cleCachePrixAchatsDoc, JSON.stringify(mapActuelle));
    } catch (e) {}
  };

  const supprimerPrixAchatsDoc = (numeroDocUnique) => {
    if (typeof window === 'undefined' || !numeroDocUnique) return;
    try {
      const mapActuelle = lireMapPrixAchatsDoc();
      if (String(numeroDocUnique) in mapActuelle) {
        delete mapActuelle[String(numeroDocUnique)];
        localStorage.setItem(cleCachePrixAchatsDoc, JSON.stringify(mapActuelle));
      }
    } catch (e) {}
  };

  const lireMapMetaDocs = () => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem(cleCacheMetaDocs);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  };

  const sauvegarderMetaDoc = (numeroDocUnique, meta) => {
    if (typeof window === 'undefined' || !numeroDocUnique) return;
    try {
      const mapActuelle = lireMapMetaDocs();
      mapActuelle[String(numeroDocUnique)] = {
        ...(mapActuelle[String(numeroDocUnique)] || {}),
        ...meta,
      };
      localStorage.setItem(cleCacheMetaDocs, JSON.stringify(mapActuelle));
    } catch (e) {}
  };

  const supprimerMetaDoc = (numeroDocUnique) => {
    if (typeof window === 'undefined' || !numeroDocUnique) return;
    try {
      const mapActuelle = lireMapMetaDocs();
      if (String(numeroDocUnique) in mapActuelle) {
        delete mapActuelle[String(numeroDocUnique)];
        localStorage.setItem(cleCacheMetaDocs, JSON.stringify(mapActuelle));
      }
    } catch (e) {}
  };

  const obtenirDateLocaleDuJour = () => {
    const maintenant = new Date();
    const annee = maintenant.getFullYear();
    const mois = String(maintenant.getMonth() + 1).padStart(2, '0');
    const jour = String(maintenant.getDate()).padStart(2, '0');
    return `${annee}-${mois}-${jour}`;
  };

  const obtenirNomOperateurConnecte = () => {
    if (typeof window === 'undefined') return 'DC KTS';

    try {
      const clesObjets = ['utilisateur_connecte', 'utilisateurConnecte'];
      for (const cleObj of clesObjets) {
        const strVal = localStorage.getItem(cleObj);
        if (strVal) {
          try {
            const userObj = JSON.parse(strVal);
            if (userObj) {
              const nomTrouve =
                userObj.nom_complet ||
                userObj.nom_utilisateur ||
                userObj.nom ||
                userObj.prenom ||
                userObj.name ||
                userObj.username;
              if (
                nomTrouve &&
                String(nomTrouve).trim() !== '' &&
                String(nomTrouve).trim().toLowerCase() !== 'utilisateur'
              ) {
                return String(nomTrouve).trim().toUpperCase();
              }
            }
          } catch (errJson) {
            if (strVal.trim() !== '' && strVal.trim().toLowerCase() !== 'utilisateur') {
              return strVal.trim().toUpperCase();
            }
          }
        }
      }

      const clesPossibles = [
        'nom_complet',
        'nom_utilisateur_connecte',
        'nom_utilisateur',
        'utilisateur_connecte_nom',
        'current_user_name',
        'user_name',
        'operateur',
      ];
      for (const cle of clesPossibles) {
        const val = localStorage.getItem(cle);
        if (
          val &&
          val.trim() !== '' &&
          val.trim().toLowerCase() !== 'utilisateur' &&
          val !== 'Utilisateur Inconnu'
        ) {
          return val.trim().toUpperCase();
        }
      }
    } catch (e) {
      console.error('Erreur lecture utilisateur connecté:', e);
    }

    return 'ZOA ABATE KATY';
  };

  const nettoyerFileAttenteSync = (motifASupprimer = null) => {
    if (typeof window === 'undefined') return;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const cle = localStorage.key(i);
        if (!cle) continue;
        const brut = localStorage.getItem(cle);
        if (!brut || !brut.includes('mouvements_stock')) continue;
        try {
          const parsed = JSON.parse(brut);
          if (Array.isArray(parsed)) {
            let modifie = false;
            const listeNettoyee = parsed
              .filter((item) => {
                if (!item || item.table !== 'mouvements_stock') return true;
                const cible = item.data || item.payload || item.donnees;
                if (
                  motifASupprimer &&
                  cible &&
                  String(cible.motif_remarque) === String(motifASupprimer)
                ) {
                  modifie = true;
                  return false;
                }
                return true;
              })
              .map((item) => {
                if (item && item.table === 'mouvements_stock') {
                  const cible = item.data || item.payload || item.donnees;
                  if (
                    cible &&
                    ('prix_unitaire' in cible ||
                      'montant_total' in cible ||
                      'id_fournisseur' in cible)
                  ) {
                    const {
                      prix_unitaire,
                      montant_total,
                      id_fournisseur,
                      ...resteCible
                    } = cible;
                    const donneesValides = {
                      ...resteCible,
                      ...(id_fournisseur !== undefined && !('id_partenaire' in resteCible)
                        ? {
                            id_partenaire:
                              id_fournisseur !== null && id_fournisseur !== ''
                                ? String(id_fournisseur)
                                : null,
                          }
                        : {}),
                    };
                    modifie = true;
                    if (item.data) return { ...item, data: donneesValides };
                    if (item.payload) return { ...item, payload: donneesValides };
                    if (item.donnees) return { ...item, donnees: donneesValides };
                  }
                }
                return item;
              });
            if (modifie) {
              localStorage.setItem(cle, JSON.stringify(listeNettoyee));
            }
          }
        } catch (errParse) {}
      }
    } catch (e) {}
  };

  const [mouvements, setMouvements] = useState(() => {
    if (
      typeof window !== 'undefined' &&
      localSync &&
      typeof localSync.recupererDonneesLocales === 'function'
    ) {
      const data = localSync.recupererDonneesLocales(cleCacheMouvements);
      return Array.isArray(data) ? data : [];
    }
    return [];
  });

  const [articles, setArticles] = useState(() => {
    if (
      typeof window !== 'undefined' &&
      localSync &&
      typeof localSync.recupererDonneesLocales === 'function'
    ) {
      const data =
        localSync.recupererDonneesLocales(cleCacheArticles) ||
        localSync.recupererDonneesLocales(cleCacheArticlesStock);
      return Array.isArray(data) ? data : [];
    }
    return [];
  });

  const articlesRef = useRef(articles);
const derniereSousVueNotifieeRef = useRef(undefined);
const retourAccueilManuelRef = useRef(false);
  const sousVuePrecedenteRef = useRef(sousVueInitiale);
  useEffect(() => {
    articlesRef.current = articles;
  }, [articles]);

  const appliquerChampsArticleLocalement = useCallback(
    (artId, champsMaj, mettreEnFile = true) => {
      if (!artId || !champsMaj || typeof champsMaj !== 'object') return;

      const listeCourante = Array.isArray(articlesRef.current) ? articlesRef.current : [];
      const listeMaj = listeCourante.map((a) => {
        if (String(a.id_article ?? a.id ?? '') === String(artId)) {
          return {
            ...a,
            ...champsMaj,
          };
        }
        return a;
      });

      articlesRef.current = listeMaj;
      setArticles(listeMaj);

      if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
        localSync.sauvegarderDonneesLocales(cleCacheArticles, listeMaj);
        localSync.sauvegarderDonneesLocales(cleCacheArticlesStock, listeMaj);
      }

      diffuserMiseAJourStockLocale(listeMaj, [String(artId)]);

      if (mettreEnFile) {
        enregistrerOperationArticleLocale(artId, champsMaj, 'UPDATE');
      }
    },
    [
      cleCacheArticles,
      cleCacheArticlesStock,
      diffuserMiseAJourStockLocale,
      enregistrerOperationArticleLocale,
    ]
  );

  const envoyerChampsArticleServeur = useCallback(
    async (artId, champsMaj) => {
      if (!artId || !champsMaj || typeof champsMaj !== 'object') return false;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enregistrerOperationArticleLocale(artId, champsMaj, 'UPDATE');
        return false;
      }

      const idStr = String(artId).trim();
      const estNumerique = /^\d+$/.test(idStr);

      try {
        let query = supabase
          .from('articles_stock')
          .update(champsMaj)
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel);

        query = estNumerique ? query.eq('id', Number(idStr)) : query.eq('id_article', idStr);

        let { data, error } = await query.select('id');

        if (!error && (!Array.isArray(data) || data.length === 0) && estNumerique) {
          const fallback = await supabase
            .from('articles_stock')
            .update(champsMaj)
            .eq('id_entreprise', entrepriseId)
            .eq('module', moduleActuel)
            .eq('id_article', idStr)
            .select('id');
          data = fallback.data;
          error = fallback.error;
        }

        if (error) {
          console.warn('PATCH articles_stock refusé:', idStr, error.message);
          enregistrerOperationArticleLocale(artId, champsMaj, 'UPDATE');
          return false;
        }

        const fileRestante = lireFileAttenteArticlesLocale().filter(
          (op) => String(op.id_article) !== idStr
        );
        ecrireFileAttenteArticlesLocale(fileRestante);
        return true;
      } catch (err) {
        enregistrerOperationArticleLocale(artId, champsMaj, 'UPDATE');
        return false;
      }
    },
    [
      entrepriseId,
      moduleActuel,
      enregistrerOperationArticleLocale,
      lireFileAttenteArticlesLocale,
      ecrireFileAttenteArticlesLocale,
    ]
  );

  const mettreAJourStockArticleLocalEtServeur = useCallback(
    async (artId, nouveauStock) => {
      const qteStock = Math.max(0, Number(nouveauStock || 0));
      if (!artId) return;

      const artExistant = (articlesRef.current || []).find(
        (a) => String(a.id_article ?? a.id ?? '') === String(artId)
      );
      const champsStock = {};

      if (artExistant && typeof artExistant === 'object') {
        if ('Quantite_Stock' in artExistant) champsStock.Quantite_Stock = qteStock;
        if ('quantite_stock' in artExistant) champsStock.quantite_stock = qteStock;
      }

      if (Object.keys(champsStock).length === 0) {
        champsStock.Quantite_Stock = qteStock;
        champsStock.quantite_stock = qteStock;
      }

      appliquerChampsArticleLocalement(artId, champsStock, true);
      await envoyerChampsArticleServeur(artId, champsStock);
    },
    [appliquerChampsArticleLocalement, envoyerChampsArticleServeur]
  );

  const mettreAJourPrixAchatArticleLocalEtServeur = useCallback(
    async (artId, nouveauPrixAchat) => {
      const pu = Number(nouveauPrixAchat);
      if (!artId || isNaN(pu) || pu <= 0) return;

      const artExistant = (articlesRef.current || []).find(
        (a) => String(a.id_article ?? a.id ?? '') === String(artId)
      );
      const champsPrix = {};

      if (artExistant && typeof artExistant === 'object') {
        if ('Prix_Achat' in artExistant) champsPrix.Prix_Achat = pu;
        if ('prix_achat' in artExistant) champsPrix.prix_achat = pu;
        if ('PA' in artExistant) champsPrix.PA = pu;
        if ('pa' in artExistant) champsPrix.pa = pu;
      }

      if (Object.keys(champsPrix).length === 0) {
        champsPrix.Prix_Achat = pu;
        champsPrix.prix_achat = pu;
      }

      appliquerChampsArticleLocalement(artId, champsPrix, true);
      await envoyerChampsArticleServeur(artId, champsPrix);
    },
    [appliquerChampsArticleLocalement, envoyerChampsArticleServeur]
  );

  const [depots, setDepots] = useState(() => {
    if (
      typeof window !== 'undefined' &&
      localSync &&
      typeof localSync.recupererDonneesLocales === 'function'
    ) {
      const data = localSync.recupererDonneesLocales(cleCacheDepots);
      return Array.isArray(data) ? data : [];
    }
    return [];
  });

  const [emplacements, setEmplacements] = useState(() => {
    if (
      typeof window !== 'undefined' &&
      localSync &&
      typeof localSync.recupererDonneesLocales === 'function'
    ) {
      const data = localSync.recupererDonneesLocales(cleCacheEmplacements);
      return Array.isArray(data) ? data : [];
    }
    return [];
  });

  const [fournisseurs, setFournisseurs] = useState(() => {
    if (
      typeof window !== 'undefined' &&
      localSync &&
      typeof localSync.recupererDonneesLocales === 'function'
    ) {
      const data = localSync.recupererDonneesLocales(cleCacheFournisseurs);
      return Array.isArray(data) ? data : [];
    }
    return [];
  });

  const [familles, setFamilles] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [enTrainDeSauvegarder, setEnTrainDeSauvegarder] = useState(false);
  const [enTrainDInsertion, setEnTrainDInsertion] = useState(false);

  const [modalMessage, setModalMessage] = useState(null);
  const [modalConfirmation, setModalConfirmation] = useState(null);

  const [modalAdminOverrideOuvert, setModalAdminOverrideOuvert] = useState(false);
  const [adminEmailSaisi, setAdminEmailSaisi] = useState(EMAIL_COMPTE_MAITRE);
  const [adminPasswordSaisi, setAdminPasswordSaisi] = useState('');
  const [adminOverrideCallback, setAdminOverrideCallback] = useState(null);
  const [autorisationMaitreAccordee, setAutorisationMaitreAccordee] = useState(false);

  const [roleNom, setRoleNom] = useState('');
  const [emailConnecteUser, setEmailConnecteUser] = useState('');
  const [nomUtilisateurConnecte, setNomUtilisateurConnecte] = useState(obtenirNomOperateurConnecte);

  const [limiteDocuments, setLimiteDocuments] = useState(20);

const etatSauvegardeInit = useMemo(
    () => lireEtatMouvementsSauvegarde(),
    [lireEtatMouvementsSauvegarde]
  );

  const [ongletPrincipal, setOngletPrincipal] = useState(() => {
    if (sousVueInitiale === 'ACHATS' || sousVueInitiale === 'MOUVEMENTS') return sousVueInitiale;
    if (
      etatSauvegardeInit?.ongletPrincipal === 'ACHATS' ||
      etatSauvegardeInit?.ongletPrincipal === 'MOUVEMENTS'
    ) {
      return etatSauvegardeInit.ongletPrincipal;
    }
    return null;
  });

  const [modeAffichage, setModeAffichage] = useState(() => {
    if (
      etatSauvegardeInit?.modeAffichage === 'SAISIE' ||
      etatSauvegardeInit?.modeAffichage === 'LISTE_DOCS'
    ) {
      return etatSauvegardeInit.modeAffichage;
    }
    return 'LISTE_DOCS';
  });

  const [typeOperation, setTypeOperation] = useState(() => {
    if (typeof etatSauvegardeInit?.typeOperation === 'string' && etatSauvegardeInit.typeOperation) {
      return etatSauvegardeInit.typeOperation;
    }
    return sousVueInitiale === 'ACHATS' ? 'ENTREE' : 'TRANSFERT';
  });

  const [statutReglement, setStatutReglement] = useState(
    () => etatSauvegardeInit?.statutReglement || 'SOLDE'
  );
  const [montantPayeAchat, setMontantPayeAchat] = useState(() =>
    Number(etatSauvegardeInit?.montantPayeAchat || 0)
  );
  const [modalReglementOuvert, setModalReglementOuvert] = useState(false);

  const [filtreDateDebut, setFiltreDateDebut] = useState(
    () => etatSauvegardeInit?.filtreDateDebut || ''
  );
  const [filtreDateFin, setFiltreDateFin] = useState(
    () => etatSauvegardeInit?.filtreDateFin || ''
  );
  const [filtrePartenaire, setFiltrePartenaire] = useState(
    () => etatSauvegardeInit?.filtrePartenaire || ''
  );
  const [filtreLivreur, setFiltreLivreur] = useState(
    () => etatSauvegardeInit?.filtreLivreur || ''
  );

  const [modalFiltrePartenaireOuvert, setModalFiltrePartenaireOuvert] = useState(false);
  const [rechercheFiltreModal, setRechercheFiltreModal] = useState('');

  const [enTeteDoc, setEnTeteDoc] = useState(() => ({
    numeroDoc: '',
    numeroAffichage: '',
    dateDoc: obtenirDateLocaleDuJour(),
    id_depot_source: '',
    id_emplacement_source: '',
    id_depot_destination: '',
    id_emplacement_destination: '',
    id_fournisseur: '',
    referenceDoc: '',
    motif: '',
    famille_filtre: 'TOUTES',
    operateur: obtenirNomOperateurConnecte(),
    ...(etatSauvegardeInit?.enTeteDoc && typeof etatSauvegardeInit.enTeteDoc === 'object'
      ? etatSauvegardeInit.enTeteDoc
      : {}),
  }));
  const [modalArticleOuvert, setModalArticleOuvert] = useState(false);
  const [recherchePopup, setRecherchePopup] = useState('');
  const [articleSelectionneTemp, setArticleSelectionneTemp] = useState(null);
  const [quantiteSaisie, setQuantiteSaisie] = useState(1);
  const [prixUnitaireSaisi, setPrixUnitaireSaisi] = useState(0);

  const [modalDepotSourceOuvert, setModalDepotSourceOuvert] = useState(false);
  const [modalDepotDestOuvert, setModalDepotDestOuvert] = useState(false);
  const [modalLivreurSourceOuvert, setModalLivreurSourceOuvert] = useState(false);
  const [modalLivreurDestOuvert, setModalLivreurDestOuvert] = useState(false);
  const [modalFournisseurOuvert, setModalFournisseurOuvert] = useState(false);
  const [modalTypeMouvementOuvert, setModalTypeMouvementOuvert] = useState(false);
  const [rechercheModalPopup, setRechercheModalPopup] = useState('');

const [lignesPanier, setLignesPanier] = useState(() =>
    Array.isArray(etatSauvegardeInit?.lignesPanier) ? etatSauvegardeInit.lignesPanier : []
  );
  const [mouvementEnEditionId, setMouvementEnEditionId] = useState(
    () => etatSauvegardeInit?.mouvementEnEditionId ?? null
  );
  const [numeroDocOriginal, setNumeroDocOriginal] = useState(
    () => etatSauvegardeInit?.numeroDocOriginal ?? null
  );

  const [etatInitialEdition, setEtatInitialEdition] = useState(
  () => etatSauvegardeInit?.etatInitialEdition ?? null
);

  const [colonneTri, setColonneTri] = useState('date');
  const [ordreTri, setOrdreTri] = useState('desc');

  const inputQuantiteRef = useRef(null);
  const inputPrixRef = useRef(null);
  const boutonSelectionArticleRef = useRef(null);

  const numeroDocOriginalRef = useRef(numeroDocOriginal);
  useEffect(() => {
    numeroDocOriginalRef.current = numeroDocOriginal;
  }, [numeroDocOriginal]);

  const afficherMessage = (texte, type = 'info', titre = 'Notification') => {
    setModalMessage({ texte, type, titre });
  };

  const estUtilisateurAdminActuel = useCallback(() => {
    if (autorisationMaitreAccordee) return true;

    const emailEtat = (emailConnecteUser || '').trim().toLowerCase();
    const roleEtat = (roleNom || '').trim().toUpperCase();

    let emailStorage = '';
    let roleStorage = '';

    if (typeof window !== 'undefined') {
      try {
        const utilisateurConnecteStr = localStorage.getItem('utilisateur_connecte');
        if (utilisateurConnecteStr) {
          const userObj = JSON.parse(utilisateurConnecteStr);
          emailStorage = (userObj.email || '').trim().toLowerCase();
          roleStorage = (userObj.nom_role || userObj.role || '').trim().toUpperCase();
        }
      } catch (e) {}
    }

    const emailEffectif = emailEtat || emailStorage;
    const roleEffectif = roleEtat || roleStorage;

    const estCompteMaitre = emailEffectif === EMAIL_COMPTE_MAITRE;
    const estRoleAdminOuSuperAdmin =
      roleEffectif === 'ADMINISTRATEUR' ||
      roleEffectif === 'SUPER ADMINISTRATEUR' ||
      roleEffectif.includes('SUPER ADMIN') ||
      roleEffectif.includes('ADMINISTRATEUR') ||
      roleEffectif.includes('ADMIN');

    return estCompteMaitre || estRoleAdminOuSuperAdmin;
  }, [autorisationMaitreAccordee, emailConnecteUser, roleNom]);

  const {
    verifierPermission,
    verifierCreation,
    verifierModification,
    verifierSuppression,
    verifierDepotAutorise,
  } = usePermissions(entrepriseId, nomUtilisateurConnecte, emailConnecteUser, moduleActuel);

  const lirePermissionsStockage = useCallback(
    (cleModule, action) => {
      if (typeof window === 'undefined') return null;
      try {
        const raw = localStorage.getItem('permissions_utilisateur');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        if (parsed._plein_acces === true) return true;

        const cibles =
          cleModule === 'approvisionnements'
            ? ['approvisionnements', 'mouvements_stock']
            : ['mouvements_stock', 'approvisionnements'];

        for (const cle of cibles) {
          const bloc = parsed[cle];
          if (bloc && typeof bloc === 'object' && action in bloc) {
            return Boolean(bloc[action]);
          }
        }
        return null;
      } catch (e) {
        return null;
      }
    },
    []
  );

  const cleTableCourante = ongletPrincipal === 'ACHATS' ? 'approvisionnements' : 'mouvements_stock';
  const estAdmin = estUtilisateurAdminActuel();

  const peutLireTable = useMemo(() => {
    if (estAdmin) return true;
    const fromHook =
      verifierPermission(cleTableCourante, false) ||
      verifierPermission('mouvements_stock', false);
    const fromStorage = lirePermissionsStockage(cleTableCourante, 'lecture');
    if (fromStorage !== null) return Boolean(fromHook || fromStorage);
    return Boolean(fromHook);
  }, [estAdmin, verifierPermission, cleTableCourante, lirePermissionsStockage]);

  const peutCreerTable = useMemo(() => {
    if (licenceExpiree) return false;
    if (estAdmin) return true;
    if (!peutLireTable) return false;
    const fromHook =
      verifierCreation(cleTableCourante, false) ||
      verifierCreation('mouvements_stock', false);
    const fromStorage = lirePermissionsStockage(cleTableCourante, 'creation');
    if (fromStorage === false) return false;
    if (fromStorage === true) return true;
    return Boolean(fromHook);
  }, [licenceExpiree, estAdmin, peutLireTable, verifierCreation, cleTableCourante, lirePermissionsStockage]);

  const peutModifierTable = useMemo(() => {
    if (licenceExpiree) return false;
    if (estAdmin) return true;
    if (!peutLireTable) return false;
    const fromHook =
      verifierModification(cleTableCourante, false) ||
      verifierModification('mouvements_stock', false);
    const fromStorage = lirePermissionsStockage(cleTableCourante, 'modification');
    if (fromStorage === false) return false;
    if (fromStorage === true) return true;
    return Boolean(fromHook);
  }, [licenceExpiree, estAdmin, peutLireTable, verifierModification, cleTableCourante, lirePermissionsStockage]);

  const peutSupprimerTable = useMemo(() => {
    if (licenceExpiree) return false;
    if (estAdmin) return true;
    if (!peutLireTable) return false;
    const fromHook =
      verifierSuppression(cleTableCourante, false) ||
      verifierSuppression('mouvements_stock', false);
    const fromStorage = lirePermissionsStockage(cleTableCourante, 'suppression');
    if (fromStorage === false) return false;
    if (fromStorage === true) return true;
    return Boolean(fromHook);
  }, [licenceExpiree, estAdmin, peutLireTable, verifierSuppression, cleTableCourante, lirePermissionsStockage]);

  const estDocumentVerrouilleLectureSeule = Boolean(
    licenceExpiree || (mouvementEnEditionId && !peutModifierTable)
  );

  const estLectureSeule =
    peutLireTable &&
    (licenceExpiree || (!peutCreerTable && !peutModifierTable && !peutSupprimerTable && !estAdmin));

  const depotsFiltresAutorises = useMemo(() => {
    if (!Array.isArray(depots)) return [];
    return depots.filter((d) => verifierDepotAutorise(d.id, estAdmin));
  }, [depots, verifierDepotAutorise, estAdmin]);

  const gererChangementDateDoc = (nouvelleDate) => {
    if (licenceExpiree) return;
    if (!peutModifierTable && mouvementEnEditionId) return;
    if (!peutCreerTable && !mouvementEnEditionId) return;
    const dateDuJour = obtenirDateLocaleDuJour();
    setEnTeteDoc((prev) => ({
      ...prev,
      dateDoc: nouvelleDate || dateDuJour,
    }));
  };

  const estDocumentExistantDateAnterieure = useMemo(() => {
    if (!mouvementEnEditionId || !etatInitialEdition?.enTete?.dateDoc) return false;
    const dateInitiale = String(etatInitialEdition.enTete.dateDoc).split('T')[0];
    return dateInitiale < obtenirDateLocaleDuJour();
  }, [mouvementEnEditionId, etatInitialEdition]);

  const demanderValidationAdmin = (callbackAction) => {
    if (licenceExpiree) {
      afficherMessage(
        'Licence expirée : modification, ajout et suppression sont désactivés en lecture seule.',
        'erreur',
        'Licence expirée'
      );
      return;
    }
    setAdminEmailSaisi(EMAIL_COMPTE_MAITRE);
    setAdminPasswordSaisi('');
    setAdminOverrideCallback(() => callbackAction);
    setModalAdminOverrideOuvert(true);
  };

  const verifierIdentifiantsAdmin = async () => {
    if (licenceExpiree) return;
    const emailTest = (adminEmailSaisi || EMAIL_COMPTE_MAITRE).trim().toLowerCase();
    if (!emailTest || !adminPasswordSaisi) {
      afficherMessage(
        'Veuillez saisir l’e-mail et le mot de passe du compte Super Administrateur.',
        'erreur',
        'Champs requis'
      );
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      let authentifie = false;
      let estPrivilegie = false;

      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: emailTest,
        password: adminPasswordSaisi,
      });

      if (!authError && authData?.user) {
        authentifie = true;
        const emailAuthed = (authData.user.email || '').trim().toLowerCase();
        estPrivilegie = emailAuthed === EMAIL_COMPTE_MAITRE;

        if (!estPrivilegie) {
          const { data: profilUser } = await supabase
            .from('utilisateurs')
            .select('nom_role, role')
            .ilike('email', emailAuthed)
            .limit(1)
            .maybeSingle();

          const roleU = (profilUser?.nom_role || profilUser?.role || '').trim().toUpperCase();
          if (roleU.includes('ADMIN') || roleU.includes('ADMINISTRATEUR')) {
            estPrivilegie = true;
          }
        }
      }

      if (!authentifie) {
        const { data: userTable } = await supabase
          .from('utilisateurs')
          .select('*')
          .ilike('email', emailTest)
          .limit(1)
          .maybeSingle();

        if (userTable) {
          const mdpStocke = String(
            userTable.mot_de_passe || userTable.password || userTable.pin || userTable.code_pin || ''
          ).trim();
          if (mdpStocke !== '' && mdpStocke === String(adminPasswordSaisi).trim()) {
            authentifie = true;
            const roleU = (userTable.nom_role || userTable.role || '').trim().toUpperCase();
            estPrivilegie =
              emailTest === EMAIL_COMPTE_MAITRE ||
              roleU.includes('ADMIN') ||
              roleU.includes('ADMINISTRATEUR');
          }
        }
      }

      if (!authentifie) {
        afficherMessage(
          'E-mail ou mot de passe incorrect pour le compte Super Administrateur.',
          'erreur',
          'Échec d’authentification'
        );
        setEnTrainDeSauvegarder(false);
        return;
      }

      if (!estPrivilegie) {
        afficherMessage(
          'Ce compte ne dispose pas des droits Super Administrateur / Administrateur.',
          'erreur',
          'Accès refusé'
        );
        setEnTrainDeSauvegarder(false);
        return;
      }

      setAutorisationMaitreAccordee(true);
      setModalAdminOverrideOuvert(false);
      setAdminPasswordSaisi('');
      setEnTrainDeSauvegarder(false);

      if (typeof adminOverrideCallback === 'function') {
        const cb = adminOverrideCallback;
        setAdminOverrideCallback(null);
        cb();
      }
    } catch (err) {
      afficherMessage('Erreur lors de la vérification : ' + err.message, 'erreur', 'Erreur');
      setEnTrainDeSauvegarder(false);
    }
  };

  const libererVerrouDoc = (numeroDocUnique) => {
    if (!numeroDocUnique) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const operateurActuel = obtenirNomOperateurConnecte();
    supabase
      .from('verrous_documents')
      .delete()
      .eq('id_entreprise', entrepriseId)
      .eq('module', moduleActuel)
      .eq('numero_doc', numeroDocUnique)
      .eq('utilisateur', operateurActuel)
      .then(() => {})
      .catch(() => {});
  };

  const acquerirVerrouDoc = async (numeroDocUnique) => {
    if (!numeroDocUnique || licenceExpiree) return true;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    try {
      const operateurActuel = obtenirNomOperateurConnecte();

      const { data } = await supabase
        .from('verrous_documents')
        .select('*')
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .eq('numero_doc', numeroDocUnique)
        .maybeSingle();

      if (data && data.utilisateur && data.utilisateur !== operateurActuel) {
        afficherMessage(
          `Ce document est actuellement ouvert et verrouillé par ${data.utilisateur}. Accès refusé.`,
          'erreur',
          'Document verrouillé'
        );
        return false;
      }

      await supabase.from('verrous_documents').upsert(
        {
          id_entreprise: entrepriseId,
          module: moduleActuel,
          numero_doc: numeroDocUnique,
          utilisateur: operateurActuel,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id_entreprise,module,numero_doc' }
      );

      return true;
    } catch (e) {
      return true;
    }
  };

  useEffect(() => {
    const gererFermetureFenetre = () => {
      const docActif = numeroDocOriginalRef.current;
      if (
        docActif &&
        !licenceExpiree &&
        peutModifierTable &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        const operateurActuel = obtenirNomOperateurConnecte();
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (supabaseUrl && supabaseKey) {
          const endpoint = `${supabaseUrl}/rest/v1/verrous_documents?id_entreprise=eq.${entrepriseId}&module=eq.${moduleActuel}&numero_doc=eq.${docActif}&utilisateur=eq.${encodeURIComponent(operateurActuel)}`;
          fetch(endpoint, {
            method: 'DELETE',
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal',
            },
            keepalive: true,
          }).catch(() => {});
        }
      }
    };

    window.addEventListener('beforeunload', gererFermetureFenetre);
    return () => {
      window.removeEventListener('beforeunload', gererFermetureFenetre);
      const docActif = numeroDocOriginalRef.current;
      if (docActif && !licenceExpiree && peutModifierTable) {
        libererVerrouDoc(docActif);
      }
    };
  }, [entrepriseId, moduleActuel, peutModifierTable, licenceExpiree]);

  const libellesTypesMouvement = {
    TRANSFERT: 'TRANSFERT',
    ENTREE: 'ACHAT',
    ENTREE_STOCK: 'ENTRÉE EN STOCK',
    SORTIE: 'SORTIE DE STOCK',
    AVARIES: 'AVARIES & PERTES',
    INVENTAIRE: 'INVENTAIRE',
  };

  const descriptionsTypesMouvement = {
    TRANSFERT: 'Transférer des articles d’un dépôt ou emplacement vers un autre.',
    ENTREE_STOCK: 'Ajouter directement du stock en interne.',
    SORTIE: 'Enregistrer une sortie de stock interne.',
    AVARIES: 'Déclarer des articles perdus ou endommagés.',
    INVENTAIRE: 'Réajuster l’inventaire physique réel d’un dépôt.',
  };

  const genererNumeroDocSecurise = (type) => {
    const prefixes = {
      ENTREE: 'APP',
      ENTREE_STOCK: 'ES',
      SORTIE: 'MS',
      AVARIES: 'AV',
      TRANSFERT: 'TR',
      INVENTAIRE: 'INV',
    };
    const prefix = prefixes[type] || 'TR';
    const timestampAleatoire = Date.now().toString().slice(-6);
    const suffixeAleatoire = Math.floor(Math.random() * 900 + 100);
    return `${prefix}-${timestampAleatoire}-${suffixeAleatoire}`;
  };

  const montantTotalFacture = useMemo(() => {
    if (!estModeBoutique && ongletPrincipal === 'ACHATS') return 0;
    return lignesPanier.reduce(
      (acc, ligne) => acc + Number(ligne.quantite || 0) * Number(ligne.prix_unitaire || 0),
      0
    );
  }, [lignesPanier, estModeBoutique, ongletPrincipal]);

  useEffect(() => {
    if (statutReglement === 'SOLDE') {
      setMontantPayeAchat(montantTotalFacture);
    } else if (statutReglement === 'NON_PAYE') {
      setMontantPayeAchat(0);
    }
  }, [statutReglement, montantTotalFacture]);

  const resteAVerserFacture = Math.max(0, montantTotalFacture - Number(montantPayeAchat || 0));

  const chargerDonnees = useCallback(
    async (silencieux = false) => {
      const mouvementsLocaux =
        localSync && typeof localSync.recupererDonneesLocales === 'function'
          ? localSync.recupererDonneesLocales(cleCacheMouvements)
          : [];

      const articlesLocaux =
        localSync && typeof localSync.recupererDonneesLocales === 'function'
          ? localSync.recupererDonneesLocales(cleCacheArticles) ||
            localSync.recupererDonneesLocales(cleCacheArticlesStock)
          : [];

      if (Array.isArray(articlesLocaux) && articlesLocaux.length > 0) {
        articlesRef.current = articlesLocaux;
        if (!silencieux) setArticles(articlesLocaux);
      }

      if (!silencieux && mouvementsLocaux && mouvementsLocaux.length > 0) {
        setMouvements(mouvementsLocaux);
        setChargement(false);
      } else if (!silencieux && typeof navigator !== 'undefined' && navigator.onLine !== false) {
        setChargement(true);
      }

      const nomConnecteEffectif = obtenirNomOperateurConnecte();
      setNomUtilisateurConnecte(nomConnecteEffectif);
      setEnTeteDoc((prev) => ({
        ...prev,
        numeroDoc: prev.numeroDoc || genererNumeroDocSecurise(typeOperation),
        operateur: nomConnecteEffectif,
      }));

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setChargement(false);
        return;
      }

      try {
        if (typeof window !== 'undefined') {
          const utilisateurConnecteStr = localStorage.getItem('utilisateur_connecte');
          if (utilisateurConnecteStr) {
            try {
              const userObj = JSON.parse(utilisateurConnecteStr);
              const emailConnecte = (userObj.email || '').trim().toLowerCase();
              setEmailConnecteUser(emailConnecte);

              const nomRoleUser = (userObj.nom_role || userObj.role || '').trim().toUpperCase();
              setRoleNom(nomRoleUser);
            } catch (e) {}
          }
        }

        const { data: dataDepots } = await supabase
          .from('depots_stock')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel);
        const depotsList = Array.isArray(dataDepots) ? dataDepots : [];
        setDepots(depotsList);
        if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
          localSync.sauvegarderDonneesLocales(cleCacheDepots, depotsList);
        }

        const { data: dataEmplacements } = await supabase
          .from('emplacements_stock')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel);
        const emplacementsList = Array.isArray(dataEmplacements) ? dataEmplacements : [];
        setEmplacements(emplacementsList);
        if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
          localSync.sauvegarderDonneesLocales(cleCacheEmplacements, emplacementsList);
        }

        const { data: dataFournisseurs } = await supabase
          .from('fournisseurs')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel);
        const fournisseursList = Array.isArray(dataFournisseurs) ? dataFournisseurs : [];
        setFournisseurs(fournisseursList);
        if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
          localSync.sauvegarderDonneesLocales(cleCacheFournisseurs, fournisseursList);
        }

        const { data: dataArticles } = await chargerToutesLesPagesTable((debut, fin) =>
          supabase
            .from('articles_stock')
            .select('*')
            .eq('id_entreprise', entrepriseId)
            .eq('module', moduleActuel)
            .range(debut, fin)
        );
        if (Array.isArray(dataArticles)) {
          const opsEnAttente = lireFileAttenteArticlesLocale();
          const articlesFusionnes = dataArticles.map((artDistant) => {
            const idArt = String(artDistant.id_article ?? artDistant.id ?? '');
            const opLocale = opsEnAttente.find((op) => String(op.id_article) === idArt);
            return opLocale ? { ...artDistant, ...opLocale.champs } : artDistant;
          });
          articlesRef.current = articlesFusionnes;
          setArticles(articlesFusionnes);
          if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
            localSync.sauvegarderDonneesLocales(cleCacheArticles, articlesFusionnes);
            localSync.sauvegarderDonneesLocales(cleCacheArticlesStock, articlesFusionnes);
          }
        }

        const { data: dataFamilles } = await supabase
          .from('familles_articles')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel);
        setFamilles(Array.isArray(dataFamilles) ? dataFamilles : []);

        let mouvementsList = [];
        const { data: dataMouvements, error: errMouv } = await chargerToutesLesPagesTable(
          (debut, fin) =>
            supabase
              .from('mouvements_stock')
              .select('*')
              .eq('id_entreprise', entrepriseId)
              .eq('module', moduleActuel)
              .order('created_at', { ascending: false })
              .order('id', { ascending: false })
              .range(debut, fin)
        );

        if (!errMouv && Array.isArray(dataMouvements)) {
          mouvementsList = dataMouvements;
        } else {
          const { data: mouvementsRpc, error: rpcError } = await supabase.rpc(
            'recuperer_mouvements_stock',
            {
              p_entreprise_id: entrepriseId,
              p_module: moduleActuel,
            }
          );
          if (!rpcError && Array.isArray(mouvementsRpc)) {
            mouvementsList = mouvementsRpc;
          } else if (errMouv) {
            throw errMouv;
          }
        }

        const mapPrixLocal = lireMapPrixAchatsDoc();
        const mouvementsEnrichis = mouvementsList.map((m) => {
          const numDoc = m.motif_remarque;
          const artId = String(m.id_article);
          const prixDocLocal =
            numDoc && mapPrixLocal[String(numDoc)] && artId in mapPrixLocal[String(numDoc)]
              ? Number(mapPrixLocal[String(numDoc)][artId])
              : undefined;

          if (prixDocLocal !== undefined && !isNaN(prixDocLocal)) {
            return {
              ...m,
              prix_unitaire: prixDocLocal,
              montant_total: Number(m.quantite || 0) * prixDocLocal,
            };
          }
          return m;
        });

        setMouvements(mouvementsEnrichis);
        if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
          localSync.sauvegarderDonneesLocales(cleCacheMouvements, mouvementsEnrichis);
        }

        if (!mouvementEnEditionId) {
          setEnTeteDoc((prev) => ({
            ...prev,
            numeroDoc: prev.numeroDoc || genererNumeroDocSecurise(typeOperation),
            operateur: nomConnecteEffectif,
          }));
        }
      } catch (err) {
        console.warn('Synchronisation distante reportée (mode local actif) :', err.message);
      } finally {
        setChargement(false);
      }
    },
    [
      entrepriseId,
      moduleActuel,
      cleCacheMouvements,
      cleCacheArticles,
      cleCacheArticlesStock,
      cleCacheDepots,
      cleCacheEmplacements,
      cleCacheFournisseurs,
      mouvementEnEditionId,
      typeOperation,
      lireFileAttenteArticlesLocale,
    ]
  );

  const synchroniserFileLocaleVersServeur = useCallback(async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }

    setEnSynchronisationLocale(true);
    try {
      if (localSync && typeof localSync.synchroniserVersCloud === 'function') {
        await localSync.synchroniserVersCloud(supabase);
      }

      const fileArticles = lireFileAttenteArticlesLocale();
     if (fileArticles.length > 0) {
        const restantes = [];
        for (const op of fileArticles) {
          try {
            const idOp = String(op.id_article ?? '').trim();
            const estNumOp = /^\d+$/.test(idOp);
            const entOp = op.id_entreprise || entrepriseId;
            const modOp = op.module || moduleActuel;

            let req = supabase
              .from('articles_stock')
              .update(op.champs)
              .eq('id_entreprise', entOp)
              .eq('module', modOp);

            req = estNumOp ? req.eq('id', Number(idOp)) : req.eq('id_article', idOp);

            let { data: majRows, error } = await req.select('id');

            if (!error && (!Array.isArray(majRows) || majRows.length === 0) && estNumOp) {
              const fb = await supabase
                .from('articles_stock')
                .update(op.champs)
                .eq('id_entreprise', entOp)
                .eq('module', modOp)
                .eq('id_article', idOp)
                .select('id');
              majRows = fb.data;
              error = fb.error;
            }

            if (error) {
              console.warn('Sync article en attente échouée:', idOp, error.message);
              restantes.push(op);
            }
          } catch (e) {
            restantes.push(op);
          }
        }
        ecrireFileAttenteArticlesLocale(restantes);
      } else {
        ecrireFileAttenteArticlesLocale([]);
      }

      await chargerDonnees(true);
    } finally {
      setEnSynchronisationLocale(false);
    }
  }, [
    entrepriseId,
    moduleActuel,
    lireFileAttenteArticlesLocale,
    ecrireFileAttenteArticlesLocale,
    chargerDonnees,
  ]);

  useEffect(() => {
    nettoyerFileAttenteSync();
    setLicenceExpiree(verifierLicenceExpireeLocale());
    chargerDonnees();
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      synchroniserFileLocaleVersServeur();
    }
  }, [entrepriseId, moduleActuel]);

  useEffect(() => {
    const mettreAJourEtatReseau = () => {
      const enLigne = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
      setEstEnLigne(enLigne);
      if (enLigne) {
        synchroniserFileLocaleVersServeur();
      }
    };

    const gererVisibiliteOnglet = () => {
      setLicenceExpiree(verifierLicenceExpireeLocale());
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        setEstEnLigne(true);
        synchroniserFileLocaleVersServeur();
      }
    };

    const gererLicenceStatutEvent = (e) => {
      if (e?.detail && typeof e.detail.expiree === 'boolean') {
        setLicenceExpiree(e.detail.expiree);
      } else {
        setLicenceExpiree(verifierLicenceExpireeLocale());
      }
    };
const gererSyncDoneGlobal = () => {
      setLicenceExpiree(verifierLicenceExpireeLocale());
      setEstEnLigne(typeof navigator !== 'undefined' ? navigator.onLine !== false : true);
      setOperationsArticlesEnAttente(lireFileAttenteArticlesLocale());
      chargerDonnees(true);
    };
    const gererStorageExterne = (e) => {
      if (!e || !e.key) return;
      if (
        e.key === 'etat_licence' ||
        e.key === 'licence_statut' ||
        e.key === 'licence_expiree' ||
        e.key === 'licence_entreprise' ||
        e.key === 'abonnement_actif'
      ) {
        setLicenceExpiree(verifierLicenceExpireeLocale());
      }
      if (e.key === cleCacheArticles || e.key === cleCacheArticlesStock) {
        const data =
          localSync && typeof localSync.recupererDonneesLocales === 'function'
            ? localSync.recupererDonneesLocales(e.key)
            : null;
        if (Array.isArray(data)) {
          articlesRef.current = data;
          setArticles(data);
        }
      } else if (e.key === cleFileAttenteArticles) {
        setOperationsArticlesEnAttente(lireFileAttenteArticlesLocale());
      } else if (e.key === cleCacheMouvements) {
        const dataM =
          localSync && typeof localSync.recupererDonneesLocales === 'function'
            ? localSync.recupererDonneesLocales(cleCacheMouvements)
            : null;
        if (Array.isArray(dataM)) {
          setMouvements(dataM);
        }
      }
    };

    let canalBroadcast = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        canalBroadcast = new BroadcastChannel(nomCanalSyncLocale);
        canalBroadcast.onmessage = (event) => {
          const msg = event?.data;
          if (!msg || msg.type !== 'ARTICLES_STOCK_UPDATED') return;
          if (Array.isArray(msg.articles) && msg.articles.length > 0) {
            articlesRef.current = msg.articles;
            setArticles(msg.articles);
            if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
              localSync.sauvegarderDonneesLocales(cleCacheArticles, msg.articles);
              localSync.sauvegarderDonneesLocales(cleCacheArticlesStock, msg.articles);
            }
          }
        };
      } catch (e) {}
    }

    const nomCanalArticles = `articles-stock-realtime-${entrepriseId}-${moduleActuel}`;
    const canauxExistants =
      typeof supabase.getChannels === 'function' ? supabase.getChannels() : [];
    canauxExistants.forEach((ch) => {
      if (ch && ch.topic === `realtime:${nomCanalArticles}`) {
        supabase.removeChannel(ch).catch(() => {});
      }
    });

    const canalArticles = supabase
      .channel(nomCanalArticles)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'articles_stock',
          filter: `id_entreprise=eq.${entrepriseId}`,
        },
        (payload) => {
          const eventType = String(payload?.eventType || '').toUpperCase();
          const ligneNouvelle = payload?.new || null;
          const ligneAncienne = payload?.old || null;

          const moduleLigne = String(
            ligneNouvelle?.module || ligneAncienne?.module || moduleActuel
          ).toUpperCase();
          if (moduleLigne !== String(moduleActuel).toUpperCase()) return;

          setArticles((prevArticles) => {
            const listeActuelle = Array.isArray(prevArticles) ? [...prevArticles] : [];
            let listeMiseAJour = listeActuelle;

            if (eventType === 'INSERT' && ligneNouvelle) {
              const idNouveau = String(ligneNouvelle.id_article ?? ligneNouvelle.id ?? '');
              const idxExistant = listeActuelle.findIndex(
                (a) => String(a.id_article ?? a.id ?? '') === idNouveau
              );
              if (idxExistant !== -1) {
                listeMiseAJour[idxExistant] = {
                  ...listeActuelle[idxExistant],
                  ...ligneNouvelle,
                };
              } else {
                listeMiseAJour = [ligneNouvelle, ...listeActuelle];
              }
            } else if (eventType === 'UPDATE' && ligneNouvelle) {
              const idModifie = String(ligneNouvelle.id_article ?? ligneNouvelle.id ?? '');
              const opEnAttente = lireFileAttenteArticlesLocale().find(
                (op) => String(op.id_article) === idModifie
              );
              listeMiseAJour = listeActuelle.map((a) => {
                const idCourant = String(a.id_article ?? a.id ?? '');
                if (idCourant === idModifie) {
                  return {
                    ...a,
                    ...ligneNouvelle,
                    ...(opEnAttente ? opEnAttente.champs : {}),
                  };
                }
                return a;
              });
            } else if (eventType === 'DELETE' && ligneAncienne) {
              const idSupprime = String(ligneAncienne.id_article ?? ligneAncienne.id ?? '');
              listeMiseAJour = listeActuelle.filter(
                (a) => String(a.id_article ?? a.id ?? '') !== idSupprime
              );
            }

            articlesRef.current = listeMiseAJour;
            if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
              localSync.sauvegarderDonneesLocales(cleCacheArticles, listeMiseAJour);
              localSync.sauvegarderDonneesLocales(cleCacheArticlesStock, listeMiseAJour);
            }

            return listeMiseAJour;
          });
        }
      )
      .subscribe();

    const intervalleSync = setInterval(() => {
      const enLigne = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
      setEstEnLigne(enLigne);
      if (enLigne && lireFileAttenteArticlesLocale().length > 0) {
        synchroniserFileLocaleVersServeur();
      }
    }, 15000);

    window.addEventListener('online', mettreAJourEtatReseau);
    window.addEventListener('offline', mettreAJourEtatReseau);
    window.addEventListener('storage', gererStorageExterne);
    window.addEventListener('licence-statut-updated', gererLicenceStatutEvent);
    window.addEventListener('4ts:sync-done', gererSyncDoneGlobal);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', gererVisibiliteOnglet);
    }

    return () => {
      clearInterval(intervalleSync);
      window.removeEventListener('online', mettreAJourEtatReseau);
      window.removeEventListener('offline', mettreAJourEtatReseau);
      window.removeEventListener('storage', gererStorageExterne);
      window.removeEventListener('licence-statut-updated', gererLicenceStatutEvent);
      window.removeEventListener('4ts:sync-done', gererSyncDoneGlobal);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', gererVisibiliteOnglet);
      }
      if (canalBroadcast) {
        canalBroadcast.close();
      }
      if (canalArticles) {
        supabase.removeChannel(canalArticles).catch(() => {});
      }
    };
  }, [
    entrepriseId,
    moduleActuel,
    cleCacheArticles,
    cleCacheArticlesStock,
    cleCacheMouvements,
    cleFileAttenteArticles,
    nomCanalSyncLocale,
    lireFileAttenteArticlesLocale,
    synchroniserFileLocaleVersServeur,
  ]);

  const basculerVersAchats = () => {
    if (enTrainDeSauvegarder) return;
retourAccueilManuelRef.current = false;
    const autoriseAchats =
      estAdmin ||
      verifierPermission('approvisionnements', false) ||
      verifierPermission('mouvements_stock', false) ||
      lirePermissionsStockage('approvisionnements', 'lecture') === true ||
      lirePermissionsStockage('mouvements_stock', 'lecture') === true;

    if (!autoriseAchats) {
      afficherMessage(
        'Vous n’avez pas la permission d’accéder aux achats / approvisionnements.',
        'erreur',
        'Permission refusée'
      );
      return;
    }
    if (numeroDocOriginal && peutModifierTable && !licenceExpiree) {
      libererVerrouDoc(numeroDocOriginal);
    }

    const peutCreerAchats =
      !licenceExpiree &&
      (estAdmin ||
        verifierCreation('approvisionnements', false) ||
        verifierCreation('mouvements_stock', false) ||
        lirePermissionsStockage('approvisionnements', 'creation') === true);

    setOngletPrincipal('ACHATS');
    setTypeOperation('ENTREE');
    setModeAffichage(peutCreerAchats ? 'SAISIE' : 'LISTE_DOCS');
    setMouvementEnEditionId(null);
    setNumeroDocOriginal(null);
    setEtatInitialEdition(null);
    setLignesPanier([]);
    setArticleSelectionneTemp(null);
    setStatutReglement('SOLDE');
    setMontantPayeAchat(0);
    setEnTeteDoc((prev) => ({
      ...prev,
      dateDoc: obtenirDateLocaleDuJour(),
      id_depot_source: '',
      id_emplacement_source: '',
      id_depot_destination: '',
      id_emplacement_destination: '',
      id_fournisseur: '',
      referenceDoc: '',
      numeroDoc: genererNumeroDocSecurise('ENTREE'),
      numeroAffichage: '',
      operateur: obtenirNomOperateurConnecte(),
    }));
  };

  const basculerVersMouvements = () => {
    if (enTrainDeSauvegarder) return;
    const autoriseMouv =
      estAdmin ||
      verifierPermission('mouvements_stock', false) ||
      lirePermissionsStockage('mouvements_stock', 'lecture') === true;

    if (!autoriseMouv) {
      afficherMessage(
        'Vous n’avez pas la permission d’accéder aux mouvements de stock.',
        'erreur',
        'Permission refusée'
      );
      return;
    }
    if (numeroDocOriginal && peutModifierTable && !licenceExpiree) {
      libererVerrouDoc(numeroDocOriginal);
    }

    const peutCreerMouv =
      !licenceExpiree &&
      (estAdmin ||
        verifierCreation('mouvements_stock', false) ||
        lirePermissionsStockage('mouvements_stock', 'creation') === true);

    setOngletPrincipal('MOUVEMENTS');
    const typeParDefaut = typeOperation === 'ENTREE' ? 'TRANSFERT' : typeOperation;
    setTypeOperation(typeParDefaut);
    setModeAffichage(peutCreerMouv ? 'SAISIE' : 'LISTE_DOCS');
    setMouvementEnEditionId(null);
    setNumeroDocOriginal(null);
    setEtatInitialEdition(null);
    setLignesPanier([]);
    setArticleSelectionneTemp(null);
    setEnTeteDoc((prev) => ({
      ...prev,
      dateDoc: obtenirDateLocaleDuJour(),
      id_depot_source: '',
      id_emplacement_source: '',
      id_depot_destination: '',
      id_emplacement_destination: '',
      id_fournisseur: '',
      referenceDoc: '',
      numeroDoc: genererNumeroDocSecurise(typeParDefaut),
      numeroAffichage: '',
      operateur: obtenirNomOperateurConnecte(),
    }));
  };
useEffect(() => {
    if (sousVuePrecedenteRef.current !== sousVueInitiale) {
      sousVuePrecedenteRef.current = sousVueInitiale;
      retourAccueilManuelRef.current = false;
    }
    if (
      !retourAccueilManuelRef.current &&
      (sousVueInitiale === 'ACHATS' || sousVueInitiale === 'MOUVEMENTS') &&
      ongletPrincipal === null
    ) {
      setOngletPrincipal(sousVueInitiale);
      setTypeOperation(sousVueInitiale === 'ACHATS' ? 'ENTREE' : 'TRANSFERT');
    }
  }, [sousVueInitiale, ongletPrincipal]);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const payload = JSON.stringify({
        ongletPrincipal,
        modeAffichage,
        typeOperation,
        statutReglement,
        montantPayeAchat,
        filtreDateDebut,
        filtreDateFin,
        filtrePartenaire,
        filtreLivreur,
        enTeteDoc,
        lignesPanier,
        mouvementEnEditionId,
        numeroDocOriginal,
        etatInitialEdition,
      });
      sessionStorage.setItem(cleEtatMouvements, payload);
      localStorage.setItem(cleEtatMouvements, payload);
    } catch (e) {}

    if (
      typeof onChangerSousVue === 'function' &&
      derniereSousVueNotifieeRef.current !== ongletPrincipal
    ) {
      derniereSousVueNotifieeRef.current = ongletPrincipal;
      onChangerSousVue(ongletPrincipal);
    }
  }, [
    cleEtatMouvements,
    onChangerSousVue,
    ongletPrincipal,
    modeAffichage,
    typeOperation,
    statutReglement,
    montantPayeAchat,
    filtreDateDebut,
    filtreDateFin,
    filtrePartenaire,
    filtreLivreur,
    enTeteDoc,
    lignesPanier,
    mouvementEnEditionId,
    numeroDocOriginal,
    etatInitialEdition,
  ]);

  useEffect(() => {
    if (mouvementEnEditionId && !etatInitialEdition) {
      setEtatInitialEdition({
        enTete: JSON.parse(JSON.stringify(enTeteDoc)),
        lignes: JSON.parse(JSON.stringify(lignesPanier)),
        typeOp: typeOperation,
      });
    }
  }, [mouvementEnEditionId, etatInitialEdition, enTeteDoc, lignesPanier, typeOperation]);

  useEffect(() => {
    if (estLectureSeule && !mouvementEnEditionId && modeAffichage === 'SAISIE') {
      setModeAffichage('LISTE_DOCS');
    }
  }, [estLectureSeule, mouvementEnEditionId, modeAffichage]);

  const correspondAuDepot = (valeurDepotFlux, depotCibleId) => {
    if (!valeurDepotFlux || !depotCibleId) return false;
    const fluxNorm = String(valeurDepotFlux).trim().toLowerCase();
    const cibleNorm = String(depotCibleId).trim().toLowerCase();
    if (fluxNorm === cibleNorm) return true;
    const depotObj = depots.find((d) => String(d.id).trim().toLowerCase() === cibleNorm);
    if (
      depotObj &&
      depotObj.nom_depot &&
      fluxNorm === String(depotObj.nom_depot).trim().toLowerCase()
    )
      return true;
    return false;
  };

  const resoudreDepotId = (valeurDepot) => {
    if (valeurDepot === null || valeurDepot === undefined || valeurDepot === '') return '';
    const strVal = String(valeurDepot).trim();
    const matchById = depots.find((d) => String(d.id) === strVal);
    if (matchById) return matchById.id;
    const matchByNom = depots.find(
      (d) => (d.nom_depot || d.nom || '').trim().toUpperCase() === strVal.toUpperCase()
    );
    if (matchByNom) return matchByNom.id;
    return valeurDepot;
  };

  const resoudreFournisseurId = (valeurFournisseur) => {
    if (
      valeurFournisseur === null ||
      valeurFournisseur === undefined ||
      valeurFournisseur === ''
    )
      return '';
    const strVal = String(valeurFournisseur).trim();
    const matchById = fournisseurs.find((f) => String(f.id) === strVal);
    if (matchById) return matchById.id;
    const matchByNom = fournisseurs.find(
      (f) => (f.nom_fournisseur || f.nom || '').trim().toUpperCase() === strVal.toUpperCase()
    );
    if (matchByNom) return matchByNom.id;
    return valeurFournisseur;
  };

  const obtenirNomDepotParId = (depotId) => {
    if (!depotId) return '-';
    const depotTrouve = depots.find(
      (d) =>
        String(d.id) === String(depotId) ||
        (d.nom_depot || d.nom || '').trim().toUpperCase() === String(depotId).trim().toUpperCase()
    );
    if (depotTrouve) return depotTrouve.nom_depot || depotTrouve.nom || depotId;
    return depotId;
  };

  const obtenirNomFournisseurParId = (fournId) => {
    if (!fournId) return '';
    const fObj = fournisseurs.find(
      (f) =>
        String(f.id) === String(fournId) ||
        (f.nom_fournisseur || f.nom || '').trim().toUpperCase() === String(fournId).trim().toUpperCase()
    );
    return fObj ? fObj.nom_fournisseur || fObj.nom || '' : '';
  };

  const obtenirNomEmplacementParId = (empId) => {
    if (!empId) return '-';
    const emp = emplacements.find((e) => String(e.id) === String(empId));
    if (emp) {
      return emp.nom_emplacement || emp.code_emplacement || emp.responsable_emplacement || '-';
    }
    return '-';
  };

  const obtenirNomPartenairePourDoc = (mvt) => {
    if (!mvt) return '-';
    const refPartenaire = mvt.id_partenaire || mvt.id_fournisseur;
    if (refPartenaire) {
      const nomFourn = obtenirNomFournisseurParId(refPartenaire);
      if (nomFourn) return nomFourn;
    }
    if (mvt.id_depot_source) {
      const nomDep = obtenirNomDepotParId(mvt.id_depot_source);
      if (nomDep && nomDep !== '-') return nomDep;
    }
    return '-';
  };

  const obtenirNomLivreurPourDoc = (mvt) => {
    if (!mvt) return '-';
    if (mvt.id_emplacement_destination) {
      return obtenirNomEmplacementParId(mvt.id_emplacement_destination);
    }
    if (mvt.id_emplacement_source) {
      return obtenirNomEmplacementParId(mvt.id_emplacement_source);
    }
    return '-';
  };

  const obtenirTousLesFluxArticle = (articleId, numeroDocExclu = null, sourceMouvements = mouvements) => {
    const flux = [];
    for (let i = 0; i < sourceMouvements.length; i++) {
      const m = sourceMouvements[i];
      if (numeroDocExclu && String(m.motif_remarque) === String(numeroDocExclu)) continue;
      if (String(m.id_article) !== String(articleId)) continue;
      flux.push({
        date: m.created_at || '',
        depot_source: m.id_depot_source || m.id_depot,
        depot_destination: m.id_depot_destination,
        emplacement_source: m.id_emplacement_source,
        emplacement_destination: m.id_emplacement_destination,
        quantite: parseInt(m.quantite || 0, 10),
        type: (m.type_mouvement || '').toUpperCase(),
      });
    }

    flux.sort((a, b) => new Date(a.date) - new Date(b.date));
    return flux;
  };

  const calculerStockPourEmplacement = (articleId, emplacementId) => {
    let stockEmp = 0;
    const fluxArticle = obtenirTousLesFluxArticle(
      articleId,
      numeroDocOriginal || (mouvementEnEditionId ? enTeteDoc.numeroDoc : null)
    );

    fluxArticle.forEach((m) => {
      const qte = m.quantite;
      const typeMvt = m.type;
      const matchSource = String(m.emplacement_source) === String(emplacementId);
      const matchDest = String(m.emplacement_destination) === String(emplacementId);

      if (typeMvt === 'INVENTAIRE' && matchSource) {
        stockEmp = qte;
        return;
      }
      if (typeMvt === 'TRANSFERT') {
        if (matchDest) stockEmp += qte;
        if (matchSource) stockEmp = Math.max(0, stockEmp - qte);
        return;
      }
      if (typeMvt === 'ENTREE_STOCK' && matchSource) {
        stockEmp += qte;
        return;
      }
      if (matchDest) stockEmp += qte;
      if (matchSource) stockEmp = Math.max(0, stockEmp - qte);
    });

    return Math.max(0, stockEmp);
  };

  const calculerStockGlobalArticle = (
    articleId,
    numeroDocExclu = null,
    sourceMouvements = mouvements
  ) => {
    let stockGlobal = 0;
    const fluxArticle = obtenirTousLesFluxArticle(articleId, numeroDocExclu, sourceMouvements);

    fluxArticle.forEach((m) => {
      const qte = m.quantite;
      const typeMvt = m.type;

      if (typeMvt === 'INVENTAIRE') {
        stockGlobal = qte;
        return;
      }
      if (typeMvt === 'TRANSFERT') {
        return;
      }
      if (
        typeMvt === 'ENTREE_STOCK' ||
        typeMvt === 'ENTREE' ||
        typeMvt === 'APPROVISIONNEMENT' ||
        typeMvt.includes('ACHAT')
      ) {
        stockGlobal += qte;
      } else if (typeMvt === 'SORTIE' || typeMvt === 'AVARIES' || typeMvt === 'VENTE') {
        stockGlobal = Math.max(0, stockGlobal - qte);
      } else {
        stockGlobal += qte;
      }
    });

    return Math.max(0, stockGlobal);
  };

  const calculerStockPourDepotActuel = (articleId) => {
    const emplacementSourceId = enTeteDoc.id_emplacement_source;
    if (emplacementSourceId) {
      return calculerStockPourEmplacement(articleId, emplacementSourceId);
    }

    const depotCibleId = enTeteDoc.id_depot_source;
    if (!depotCibleId) {
      const artObj = (articlesRef.current || []).find(
        (a) => String(a.id_article ?? a.id ?? '') === String(articleId)
      );
      return parseInt(artObj?.Quantite_Stock ?? artObj?.quantite_stock ?? 0, 10) || 0;
    }

    let stockDepot = 0;
    const fluxArticle = obtenirTousLesFluxArticle(
      articleId,
      numeroDocOriginal || (mouvementEnEditionId ? enTeteDoc.numeroDoc : null)
    );

    fluxArticle.forEach((m) => {
      const matchDepotSource = correspondAuDepot(m.depot_source, depotCibleId);
      const matchDepotDest = correspondAuDepot(m.depot_destination, depotCibleId);
      const qte = m.quantite;
      const typeMvt = m.type;

      if (typeMvt === 'INVENTAIRE' && matchDepotSource && !m.emplacement_source) {
        stockDepot = qte;
        return;
      }

      if (typeMvt === 'TRANSFERT') {
        if (matchDepotSource && !m.emplacement_source) {
          stockDepot = Math.max(0, stockDepot - qte);
        }
        if (matchDepotDest && !m.emplacement_destination) {
          stockDepot += qte;
        }
        return;
      }

      if (typeMvt === 'ENTREE_STOCK' && matchDepotSource && !m.emplacement_source) {
        stockDepot += qte;
        return;
      }

      if (
        typeMvt === 'ENTREE' ||
        typeMvt === 'APPROVISIONNEMENT' ||
        typeMvt.includes('ACHAT') ||
        typeMvt.includes('APPRO') ||
        typeMvt.includes('FACTURE')
      ) {
        if (matchDepotSource || matchDepotDest) stockDepot += qte;
      } else if (typeMvt === 'SORTIE' || typeMvt === 'AVARIES' || typeMvt === 'VENTE') {
        if (matchDepotSource && !m.emplacement_source) {
          stockDepot = Math.max(0, stockDepot - qte);
        }
      } else {
        if (matchDepotSource || matchDepotDest) stockDepot += qte;
      }
    });

    return Math.max(0, stockDepot);
  };

  const documentsGroupes = useMemo(() => {
    const mapMeta = lireMapMetaDocs();
    const documentsBruts = Object.values(
      mouvements
        .filter((mvt) => {
          const motif = (mvt.motif_remarque || '').trim().toUpperCase();
          const typeMvt = (mvt.type_mouvement || 'TRANSFERT').toUpperCase();

          const estSystemeAuto =
            motif.includes('CMD-') ||
            motif.includes('LIVRAISON') ||
            motif.includes('RESTITUTION') ||
            motif.includes('VENTE') ||
            motif.includes('VENTE TICKET');
          if (estSystemeAuto) return false;

          const estAchatOuAppro = typeMvt === 'ENTREE' || typeMvt === 'APPROVISIONNEMENT';
          if (ongletPrincipal === 'ACHATS') return estAchatOuAppro;
          return !estAchatOuAppro;
        })
        .reduce((acc, mvt) => {
          const numDocBrut = mvt.motif_remarque || 'SANS-REF';
          const metaDoc = mapMeta[String(numDocBrut)] || {};

          if (!acc[numDocBrut]) {
            const operateurEnBase = mvt.operateur;
            const operateurAffiche =
              operateurEnBase &&
              String(operateurEnBase).trim() !== '' &&
              String(operateurEnBase).trim().toLowerCase() !== 'utilisateur' &&
              String(operateurEnBase).trim() !== 'Utilisateur Inconnu'
                ? String(operateurEnBase).trim().toUpperCase()
                : obtenirNomOperateurConnecte();

            const motifSaisiManuel =
              mvt.reference || metaDoc.referenceDoc || mvt.motif_remarque || '';
            const fournId =
              mvt.id_partenaire ||
              mvt.id_fournisseur ||
              metaDoc.id_partenaire ||
              metaDoc.id_fournisseur ||
              '';
            const depotSrcId = mvt.id_depot_source || metaDoc.id_depot_source || '';

            const mvtEnrichiPourAffichage = {
              ...mvt,
              id_partenaire: fournId,
              id_fournisseur: fournId,
              id_depot_source: depotSrcId,
            };

            acc[numDocBrut] = {
              numeroDocBrut: numDocBrut,
              motifSaisi: motifSaisiManuel,
              date: mvt.created_at || '',
              type: (mvt.type_mouvement || 'TRANSFERT').toUpperCase(),
              partenaireNom: obtenirNomPartenairePourDoc(mvtEnrichiPourAffichage),
              livreurNom: obtenirNomLivreurPourDoc(mvt),
              id_depot_source: depotSrcId,
              id_fournisseur: fournId,
              id_emplacement_source: mvt.id_emplacement_source,
              id_emplacement_destination: mvt.id_emplacement_destination,
              operateur: operateurAffiche,
              lignesCount: 0,
            };
          }
          if (!acc[numDocBrut].motifSaisi && (mvt.reference || metaDoc.referenceDoc)) {
            acc[numDocBrut].motifSaisi = mvt.reference || metaDoc.referenceDoc;
          }
          const fIdCourant =
            mvt.id_partenaire ||
            mvt.id_fournisseur ||
            metaDoc.id_partenaire ||
            metaDoc.id_fournisseur;
          if (!acc[numDocBrut].id_fournisseur && fIdCourant) {
            acc[numDocBrut].id_fournisseur = fIdCourant;
            acc[numDocBrut].partenaireNom = obtenirNomPartenairePourDoc({
              ...mvt,
              id_partenaire: fIdCourant,
              id_fournisseur: fIdCourant,
              id_depot_source: acc[numDocBrut].id_depot_source,
            });
          }
          if (!acc[numDocBrut].id_depot_source && (mvt.id_depot_source || metaDoc.id_depot_source)) {
            const dId = mvt.id_depot_source || metaDoc.id_depot_source;
            acc[numDocBrut].id_depot_source = dId;
          }
          acc[numDocBrut].lignesCount += 1;
          return acc;
        }, {})
    );

    documentsBruts.sort((a, b) => new Date(a.date) - new Date(b.date));

    const compteursParType = {};
    return documentsBruts.map((doc) => {
      const typeMvt = doc.type;
      const prefixes = {
        ENTREE: 'APP',
        ENTREE_STOCK: 'ES',
        SORTIE: 'MS',
        AVARIES: 'AV',
        TRANSFERT: 'TR',
        INVENTAIRE: 'INV',
      };
      const prefix = prefixes[typeMvt] || 'TR';

      if (!compteursParType[prefix]) compteursParType[prefix] = 0;
      compteursParType[prefix] += 1;
      const numeroSequentiel = `${prefix}-${String(compteursParType[prefix]).padStart(2, '0')}`;

      return {
        ...doc,
        numeroDoc: numeroSequentiel,
      };
    });
  }, [mouvements, depots, emplacements, fournisseurs, ongletPrincipal]);

  const articlesPopupFiltres = articles.filter((art) => {
    const designation = (art.Designation || art.designation || '').toLowerCase();
    const matchRecherche = designation.includes((recherchePopup || '').toLowerCase());
    if (!matchRecherche) return false;

    const artEntreprise = String(art.id_entreprise || art.entreprise_id || entrepriseId);
    const artModule = String(art.module || moduleActuel).toUpperCase();
    if (artEntreprise !== String(entrepriseId)) return false;
    if (artModule !== String(moduleActuel)) return false;

    const artPartenaire = String(
      art.partenaire || art.id_partenaire || art.fournisseur || ''
    )
      .trim()
      .toUpperCase();
    const emplacementSourceId =
      ongletPrincipal === 'MOUVEMENTS' && typeOperation === 'TRANSFERT'
        ? enTeteDoc.id_emplacement_source
        : '';

    if (emplacementSourceId) {
      const empObj = emplacements.find((e) => String(e.id) === String(emplacementSourceId));
      if (empObj) {
        const empPartenaire = String(empObj.partenaire || empObj.id_partenaire || '')
          .trim()
          .toUpperCase();
        if (empPartenaire && artPartenaire && empPartenaire !== artPartenaire) return false;
      }
    }

    if (ongletPrincipal === 'ACHATS' && enTeteDoc.id_fournisseur) {
      const fournNom = obtenirNomFournisseurParId(enTeteDoc.id_fournisseur).toUpperCase();
      if (
        artPartenaire &&
        artPartenaire !== String(enTeteDoc.id_fournisseur).toUpperCase() &&
        artPartenaire !== fournNom
      )
        return false;
    }

    return true;
  });

  const verifierEnTeteRempli = () => {
    if (!enTeteDoc.referenceDoc || String(enTeteDoc.referenceDoc).trim() === '') {
      afficherMessage(
        ongletPrincipal === 'ACHATS'
          ? 'La référence / N° Facture ou Motif est obligatoire.'
          : 'La zone Motif est obligatoire.',
        'erreur',
        'Champ manquant'
      );
      return false;
    }

    if (ongletPrincipal === 'ACHATS') {
      if (estModeBoutique) {
        if (!enTeteDoc.id_fournisseur) {
          afficherMessage(
            'La sélection du fournisseur est obligatoire.',
            'erreur',
            'Fournisseur manquant'
          );
          return false;
        }
        if (!enTeteDoc.id_depot_source) {
          afficherMessage(
            'La sélection du dépôt de réception est obligatoire.',
            'erreur',
            'Dépôt manquant'
          );
          return false;
        }
      } else {
        if (!enTeteDoc.id_fournisseur && !enTeteDoc.id_depot_source) {
          afficherMessage(
            'La sélection du partenaire est obligatoire.',
            'erreur',
            'Partenaire manquant'
          );
          return false;
        }
        if (!enTeteDoc.id_depot_source) {
          afficherMessage(
            'Aucun dépôt n’est rattaché à ce partenaire. Veuillez créer ou associer un dépôt à ce partenaire.',
            'erreur',
            'Dépôt partenaire introuvable'
          );
          return false;
        }
      }
    } else if (typeOperation === 'TRANSFERT' && ongletPrincipal === 'MOUVEMENTS') {
      if (!enTeteDoc.id_depot_source) {
        afficherMessage('Sélectionnez le dépôt départ.', 'erreur', 'Source manquante');
        return false;
      }
      if (!enTeteDoc.id_depot_destination) {
        afficherMessage(
          'Sélectionnez le dépôt destination (arrivée).',
          'erreur',
          'Destination manquante'
        );
        return false;
      }
    } else {
      if (!enTeteDoc.id_depot_source) {
        afficherMessage(
          `Sélectionnez le ${estModeBoutique ? 'dépôt' : 'partenaire'}.`,
          'erreur',
          `${estModeBoutique ? 'Dépôt' : 'Partenaire'} manquant`
        );
        return false;
      }
    }
    return true;
  };

  const selectionnerArticleEtFocusQte = (art) => {
    if (enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule) return;
    if (mouvementEnEditionId && !peutModifierTable) return;
    if (!mouvementEnEditionId && !peutCreerTable) return;
    if (!verifierEnTeteRempli()) return;

    const artId = String(art.id_article ?? art.id ?? '');
    const ligneExistante = lignesPanier.find((l) => String(l.id_article) === artId);

    setArticleSelectionneTemp(art);
    if (ongletPrincipal === 'MOUVEMENTS' && typeOperation === 'INVENTAIRE' && ligneExistante) {
      setQuantiteSaisie(Number(ligneExistante.quantite ?? 0));
    } else {
      setQuantiteSaisie(1);
    }

    const puAchat =
      estModeBoutique && ongletPrincipal === 'ACHATS' ? obtenirPrixAchatArticle(art) : 0;
    setPrixUnitaireSaisi(puAchat > 0 ? puAchat : 0);
    setModalArticleOuvert(false);
    setRecherchePopup('');
    setTimeout(() => {
      if (inputQuantiteRef.current) {
        inputQuantiteRef.current.focus();
        inputQuantiteRef.current.select();
      }
    }, 50);
  };

  const modifierLignePanier = (ligne) => {
    if (enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule) return;
    if (mouvementEnEditionId && !peutModifierTable) {
      afficherMessage(
        'Vous n’avez pas la permission de modifier ce document.',
        'erreur',
        'Permission refusée'
      );
      return;
    }
    if (!mouvementEnEditionId && !peutCreerTable) {
      afficherMessage(
        'Vous n’avez pas la permission de modifier ces lignes.',
        'erreur',
        'Permission refusée'
      );
      return;
    }
    const artObj =
      articles.find((a) => String(a.id_article || a.id) === String(ligne.id_article)) || {
        id_article: ligne.id_article,
        Designation: ligne.designation,
      };
    setArticleSelectionneTemp(artObj);
    setQuantiteSaisie(ligne.quantite);
    setPrixUnitaireSaisi(Number(ligne.prix_unitaire || 0));
    setLignesPanier(lignesPanier.filter((l) => String(l.id_article) !== String(ligne.id_article)));
    setTimeout(() => {
      if (inputQuantiteRef.current) {
        inputQuantiteRef.current.focus();
        inputQuantiteRef.current.select();
      }
    }, 50);
  };

  const ajouterArticleAuPanier = () => {
    if (enTrainDeSauvegarder || enTrainDInsertion || estDocumentVerrouilleLectureSeule) return;
    if (mouvementEnEditionId && !peutModifierTable) {
      afficherMessage(
        'Vous n’avez pas la permission de modifier un document existant.',
        'erreur',
        'Permission refusée'
      );
      return;
    }
    if (!mouvementEnEditionId && !peutCreerTable) {
      afficherMessage(
        'Vous n’avez pas la permission de créer un nouveau document.',
        'erreur',
        'Permission refusée'
      );
      return;
    }
    if (!verifierEnTeteRempli()) return;
    if (!articleSelectionneTemp) {
      afficherMessage('Sélectionnez un article.', 'erreur', 'Article manquant');
      return;
    }

    const qte = parseInt(quantiteSaisie, 10);
    const pu = estModeBoutique && ongletPrincipal === 'ACHATS' ? parseFloat(prixUnitaireSaisi) : 0;

    if (isNaN(qte) || (typeOperation === 'INVENTAIRE' ? qte < 0 : qte <= 0)) {
      afficherMessage('Quantité invalide.', 'erreur', 'Erreur de saisie');
      return;
    }
    if (ongletPrincipal === 'ACHATS' && estModeBoutique && (isNaN(pu) || pu < 0)) {
      afficherMessage("Prix unitaire d'achat invalide.", 'erreur', 'Erreur de saisie');
      return;
    }

    setEnTrainDInsertion(true);

    const artId = String(articleSelectionneTemp.id_article || articleSelectionneTemp.id);
    const stockActuelDepot = calculerStockPourDepotActuel(artId);

    const ligneExistante = lignesPanier.find((l) => String(l.id_article) === artId);
    const qteDejaDansPanier = ligneExistante ? Number(ligneExistante.quantite) : 0;
    const quantiteTotaleDemandee = qte + qteDejaDansPanier;

    if (
      ongletPrincipal === 'MOUVEMENTS' &&
      (typeOperation === 'SORTIE' || typeOperation === 'TRANSFERT' || typeOperation === 'AVARIES')
    ) {
      if (quantiteTotaleDemandee > stockActuelDepot) {
        const sourceLibelle = enTeteDoc.id_emplacement_source
          ? `du livreur ${obtenirNomEmplacementParId(enTeteDoc.id_emplacement_source)}`
          : `du dépôt source ${obtenirNomDepotParId(enTeteDoc.id_depot_source)}`;
        afficherMessage(
          `Stock insuffisant ${sourceLibelle} ! Stock réel disponible : ${stockActuelDepot}, quantité cumulée demandée : ${quantiteTotaleDemandee}.`,
          'erreur',
          'Stock insuffisant'
        );
        setEnTrainDInsertion(false);
        return;
      }
    }

    let stockReelPrevisionnel = stockActuelDepot;
    if (
      ongletPrincipal === 'ACHATS' ||
      typeOperation === 'ENTREE' ||
      typeOperation === 'ENTREE_STOCK'
    )
      stockReelPrevisionnel = stockActuelDepot + qte;
    else if (
      typeOperation === 'SORTIE' ||
      typeOperation === 'AVARIES' ||
      typeOperation === 'TRANSFERT'
    )
      stockReelPrevisionnel = Math.max(0, stockActuelDepot - qte);
    else if (typeOperation === 'INVENTAIRE') stockReelPrevisionnel = qte;

    setLignesPanier((prevPanier) => {
      const dejaPresentIndex = prevPanier.findIndex((l) => String(l.id_article) === artId);

      if (dejaPresentIndex !== -1) {
        const nouveauPanier = [...prevPanier];
        const nouvelleQte =
          typeOperation === 'INVENTAIRE'
            ? qte
            : Number(nouveauPanier[dejaPresentIndex].quantite) + qte;
        nouveauPanier[dejaPresentIndex] = {
          ...nouveauPanier[dejaPresentIndex],
          quantite: nouvelleQte,
          prix_unitaire: pu,
          montant_total: nouvelleQte * pu,
          stockReel: stockReelPrevisionnel,
        };
        return nouveauPanier;
      } else {
        return [
          ...prevPanier,
          {
            id_article: artId,
            designation:
              articleSelectionneTemp.Designation || articleSelectionneTemp.designation,
            quantite: qte,
            prix_unitaire: pu,
            montant_total: qte * pu,
            stockActuel: stockActuelDepot,
            stockReel: stockReelPrevisionnel,
          },
        ];
      }
    });

    setArticleSelectionneTemp(null);
    setQuantiteSaisie(1);
    setPrixUnitaireSaisi(0);

    setTimeout(() => {
      if (boutonSelectionArticleRef.current) boutonSelectionArticleRef.current.focus();
      setEnTrainDInsertion(false);
    }, 50);
  };

  const gererKeyDownQuantite = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (ongletPrincipal === 'ACHATS' && estModeBoutique && inputPrixRef.current) {
        inputPrixRef.current.focus();
        inputPrixRef.current.select();
      } else {
        ajouterArticleAuPanier();
      }
    }
  };

  const gererKeyDownPrix = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      ajouterArticleAuPanier();
    }
  };

  const verifierDroitSuppressionEffectif = () => {
    return !licenceExpiree && (estAdmin || peutSupprimerTable);
  };

  const supprimerDocumentActuel = async () => {
    if (enTrainDeSauvegarder) return;

    if (!verifierDroitSuppressionEffectif()) {
      afficherMessage(
        licenceExpiree
          ? 'Licence expirée : la suppression est désactivée en mode lecture seule.'
          : 'Action non autorisée : vous n’avez pas la permission de supprimer cette opération.',
        'erreur',
        licenceExpiree ? 'Licence expirée' : 'Permission refusée'
      );
      return;
    }

    if (lignesPanier.length === 0 && !mouvementEnEditionId) {
      afficherMessage(
        'Aucune opération active ou document en cours à supprimer.',
        'info',
        'Information'
      );
      return;
    }

    const motifSuppr =
      mouvementEnEditionId && numeroDocOriginal ? numeroDocOriginal : enTeteDoc.numeroDoc;

    const actionSuppression = () => {
      setModalConfirmation({
        titre: 'Confirmation de suppression',
        texte: `Voulez-vous vraiment supprimer définitivement ce document (${enTeteDoc.numeroAffichage || enTeteDoc.numeroDoc}) ?`,
        onConfirm: async () => {
          setModalConfirmation(null);
          setEnTrainDeSauvegarder(true);
          try {
            const articlesConcernes = lignesPanier.map((l) => String(l.id_article));
            if (mouvementEnEditionId && numeroDocOriginal) {
              mouvements
                .filter((m) => m.motif_remarque === numeroDocOriginal)
                .forEach((m) => {
                  if (m.id_article && !articlesConcernes.includes(String(m.id_article))) {
                    articlesConcernes.push(String(m.id_article));
                  }
                });
            }

            const listeMaj = mouvements.filter((m) => m.motif_remarque !== motifSuppr);
            setMouvements(listeMaj);
            if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
              localSync.sauvegarderDonneesLocales(cleCacheMouvements, listeMaj);
            }

            articlesConcernes.forEach((artId) => {
              const nouveauStock = calculerStockGlobalArticle(artId, motifSuppr, listeMaj);
              const artExistant = (articlesRef.current || []).find(
                (a) => String(a.id_article ?? a.id ?? '') === String(artId)
              );
              const champsStock = {};
              if (artExistant && typeof artExistant === 'object') {
                if ('Quantite_Stock' in artExistant) champsStock.Quantite_Stock = nouveauStock;
                if ('quantite_stock' in artExistant) champsStock.quantite_stock = nouveauStock;
              }
              if (Object.keys(champsStock).length === 0) {
                champsStock.Quantite_Stock = nouveauStock;
                champsStock.quantite_stock = nouveauStock;
              }
              appliquerChampsArticleLocalement(artId, champsStock, true);
            });

            if (motifSuppr) {
              libererVerrouDoc(motifSuppr);
              nettoyerFileAttenteSync(motifSuppr);
              supprimerPrixAchatsDoc(motifSuppr);
              supprimerMetaDoc(motifSuppr);

              if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                if (localSync && typeof localSync.ajouterFileAttente === 'function') {
                  localSync.ajouterFileAttente('DELETE', 'mouvements_stock', {
                    motif_remarque: motifSuppr,
                  });
                }
              } else {
                const { error } = await supabase
                  .from('mouvements_stock')
                  .delete()
                  .eq('id_entreprise', entrepriseId)
                  .eq('module', moduleActuel)
                  .eq('motif_remarque', motifSuppr);

                if (error) {
                  if (localSync && typeof localSync.ajouterFileAttente === 'function') {
                    localSync.ajouterFileAttente('DELETE', 'mouvements_stock', {
                      motif_remarque: motifSuppr,
                    });
                  } else {
                    throw error;
                  }
                }
              }
            }

            if (typeof navigator === 'undefined' || navigator.onLine !== false) {
              await Promise.allSettled(
                articlesConcernes.map((artId) => {
                  const nouveauStock = calculerStockGlobalArticle(artId, motifSuppr, listeMaj);
                  return mettreAJourStockArticleLocalEtServeur(artId, nouveauStock);
                })
              );
            }

            afficherMessage(
              estEnLigne
                ? 'Document supprimé et stocks synchronisés.'
                : 'Document supprimé localement et stocks mis à jour hors ligne (envoi au serveur dès le retour internet).',
              'succès',
              'Suppression réussie'
            );
            setLignesPanier([]);
            setMouvementEnEditionId(null);
            setNumeroDocOriginal(null);
            setEtatInitialEdition(null);
            setArticleSelectionneTemp(null);
            setQuantiteSaisie(1);
            setPrixUnitaireSaisi(0);
            setStatutReglement('SOLDE');
            setMontantPayeAchat(0);
            setEnTeteDoc((prev) => ({
              ...prev,
              dateDoc: obtenirDateLocaleDuJour(),
              id_depot_source: '',
              id_emplacement_source: '',
              id_depot_destination: '',
              id_emplacement_destination: '',
              id_fournisseur: '',
              referenceDoc: '',
              numeroDoc: genererNumeroDocSecurise(typeOperation),
              numeroAffichage: '',
              operateur: obtenirNomOperateurConnecte(),
            }));
if (typeof window !== 'undefined') {
              try {
                sessionStorage.removeItem(cleEtatMouvements);
                localStorage.removeItem(cleEtatMouvements);
              } catch (e) {}
            }

            setModeAffichage('LISTE_DOCS');
            if (typeof navigator === 'undefined' || navigator.onLine !== false) {
              chargerDonnees(true);
            }
          } catch (err) {
            afficherMessage('Erreur : ' + err.message, 'erreur', 'Erreur système');
          } finally {
            setEnTrainDeSauvegarder(false);
          }
        },
        onCancel: () => {
          setModalConfirmation(null);
          setEnTrainDeSauvegarder(false);
        },
      });
    };

    if (!estAdmin) {
      demanderValidationAdmin(actionSuppression);
      return;
    }

    actionSuppression();
  };

  const synchroniserValidationEnArrierePlan = async ({
    motifDocumentFinal,
    numeroDocCourant,
    payloads,
    lignesUniquesMap,
    listeMajOptimiste,
    valeurPartenaire,
    referenceSaisie,
    dateMvtIso,
    operateurActuel,
    creditRestant,
    montantTotalFactureSnapshot,
    montantPayeSnapshot,
    statutReglementSnapshot,
    fournisseurIdSnapshot,
    depotSourceIdSnapshot,
  }) => {
    const estHorsLigne = typeof navigator !== 'undefined' && navigator.onLine === false;

    if (estHorsLigne) {
      if (localSync && typeof localSync.ajouterFileAttente === 'function') {
        if (motifDocumentFinal) {
          localSync.ajouterFileAttente('DELETE', 'mouvements_stock', {
            motif_remarque: motifDocumentFinal,
          });
        }
        payloads.forEach((p) => localSync.ajouterFileAttente('INSERT', 'mouvements_stock', p));
      }

      Object.keys(lignesUniquesMap).forEach((artId) => {
        const nouveauStockGlobal = calculerStockGlobalArticle(
          artId,
          null,
          listeMajOptimiste
        );
        const champsStock = {
          Quantite_Stock: nouveauStockGlobal,
          quantite_stock: nouveauStockGlobal,
        };
        if (ongletPrincipal === 'ACHATS' && estModeBoutique) {
          const puSaisi = Number(lignesUniquesMap[artId]?.prix_unitaire || 0);
          if (puSaisi > 0) {
            champsStock.Prix_Achat = puSaisi;
            champsStock.prix_achat = puSaisi;
          }
        }
        enregistrerOperationArticleLocale(artId, champsStock, 'UPDATE');
      });
      return;
    }

    try {
      if (motifDocumentFinal) {
        nettoyerFileAttenteSync(motifDocumentFinal);
        const { error: errDel1 } = await supabase
          .from('mouvements_stock')
          .delete()
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel)
          .eq('motif_remarque', motifDocumentFinal);
        if (errDel1) {
          throw new Error(`Suppression ancien doc : ${errDel1.message}`);
        }
      }

      if (numeroDocCourant && numeroDocCourant !== motifDocumentFinal) {
        nettoyerFileAttenteSync(numeroDocCourant);
        await supabase
          .from('mouvements_stock')
          .delete()
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel)
          .eq('motif_remarque', numeroDocCourant);
      }

      const { data: insData, error } = await supabase
        .from('mouvements_stock')
        .insert(payloads)
        .select();

      if (error) {
        console.error('Erreur insertion lot Supabase mouvements_stock:', error);
        if (localSync && typeof localSync.ajouterFileAttente === 'function') {
          payloads.forEach((p) =>
            localSync.ajouterFileAttente('INSERT', 'mouvements_stock', p)
          );
        }
      } else if (Array.isArray(insData) && insData.length > 0) {
        setMouvements((prev) => {
          const sansTemp = prev.filter(
            (m) =>
              m.motif_remarque !== motifDocumentFinal && m.motif_remarque !== numeroDocCourant
          );
          const enrichis = insData.map((ligneInseree) => {
            const artIdStr = String(ligneInseree.id_article);
            const infoLigne = lignesUniquesMap[artIdStr] || { prix_unitaire: 0, quantite: 0 };
            return {
              ...ligneInseree,
              id_partenaire: ligneInseree.id_partenaire ?? valeurPartenaire,
              id_fournisseur:
                ligneInseree.id_partenaire ?? valeurPartenaire ?? fournisseurIdSnapshot,
              id_depot_source: ligneInseree.id_depot_source ?? depotSourceIdSnapshot,
              reference: ligneInseree.reference ?? referenceSaisie,
              prix_unitaire: infoLigne.prix_unitaire,
              montant_total: Number(ligneInseree.quantite || 0) * Number(infoLigne.prix_unitaire || 0),
            };
          });
          const maj = [...enrichis, ...sansTemp];
          if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
            localSync.sauvegarderDonneesLocales(cleCacheMouvements, maj);
          }
          return maj;
        });
      }

      const tachesSecondaires = [];

      if (ongletPrincipal === 'ACHATS' && estModeBoutique) {
        for (const [artId, dataLigne] of Object.entries(lignesUniquesMap)) {
          const puSaisi = Number(dataLigne.prix_unitaire || 0);
          if (puSaisi > 0) {
            tachesSecondaires.push(mettreAJourPrixAchatArticleLocalEtServeur(artId, puSaisi));
          }
        }
      }

      for (const artId of Object.keys(lignesUniquesMap)) {
        const nouveauStockGlobal = calculerStockGlobalArticle(
          artId,
          null,
          listeMajOptimiste
        );
        tachesSecondaires.push(mettreAJourStockArticleLocalEtServeur(artId, nouveauStockGlobal));
      }

      if (ongletPrincipal === 'ACHATS' && estModeBoutique) {
        const fournisseurCibleId = fournisseurIdSnapshot || depotSourceIdSnapshot;
        const nomFournisseurCible =
          obtenirNomFournisseurParId(fournisseurIdSnapshot) ||
          obtenirNomDepotParId(depotSourceIdSnapshot);

        if (creditRestant > 0 && statutReglementSnapshot !== 'SOLDE' && fournisseurCibleId) {
          const payloadFinancier = {
            id_entreprise: entrepriseId,
            module: moduleActuel,
            id_partenaire: String(fournisseurCibleId),
            nom_partenaire: nomFournisseurCible !== '-' ? nomFournisseurCible : '',
            type_operation: 'ACHAT_CREDIT',
            montant: creditRestant,
            montant_total: montantTotalFactureSnapshot,
            montant_paye: Number(montantPayeSnapshot || 0),
            reste_a_payer: creditRestant,
            reference_doc: motifDocumentFinal,
            reference_facture: referenceSaisie,
            date_operation: dateMvtIso,
            operateur: operateurActuel,
          };

          tachesSecondaires.push(supabase.from('compte_partenaires').insert([payloadFinancier]));

          if (fournisseurIdSnapshot) {
            const fournObj = fournisseurs.find(
              (f) => String(f.id) === String(fournisseurIdSnapshot)
            );
            if (fournObj) {
              const ancienSolde = Number(
                fournObj.solde || fournObj.dette || fournObj.reste_a_payer || 0
              );
              const nouveauSolde = ancienSolde + creditRestant;
              const updateFields = {};
              if ('solde' in fournObj) updateFields.solde = nouveauSolde;
              if ('dette' in fournObj) updateFields.dette = nouveauSolde;
              if ('reste_a_payer' in fournObj) updateFields.reste_a_payer = nouveauSolde;

              if (Object.keys(updateFields).length > 0) {
                tachesSecondaires.push(
                  supabase
                    .from('fournisseurs')
                    .update(updateFields)
                    .eq('id', fournisseurIdSnapshot)
                );
              }
            }
          }
        }
      }

      await Promise.allSettled(tachesSecondaires);

      const idsTraites = Object.keys(lignesUniquesMap).map((id) => String(id));
      const fileRestante = lireFileAttenteArticlesLocale().filter(
        (op) => !idsTraites.includes(String(op.id_article))
      );
      ecrireFileAttenteArticlesLocale(fileRestante);
    } catch (errBg) {
      console.warn('Synchronisation arrière-plan reportée en file locale :', errBg);
      if (localSync && typeof localSync.ajouterFileAttente === 'function') {
        payloads.forEach((p) => localSync.ajouterFileAttente('INSERT', 'mouvements_stock', p));
      }
      Object.keys(lignesUniquesMap).forEach((artId) => {
        const nouveauStockGlobal = calculerStockGlobalArticle(
          artId,
          null,
          listeMajOptimiste
        );
        enregistrerOperationArticleLocale(
          artId,
          {
            Quantite_Stock: nouveauStockGlobal,
            quantite_stock: nouveauStockGlobal,
          },
          'UPDATE'
        );
      });
    }
  };

  const executerValidationDocument = async () => {
    if (licenceExpiree) {
      afficherMessage(
        'Licence expirée : validation et enregistrement désactivés en mode lecture seule.',
        'erreur',
        'Licence expirée'
      );
      setEnTrainDeSauvegarder(false);
      return;
    }
    if (mouvementEnEditionId && !peutModifierTable) {
      afficherMessage(
        'Vous n’avez pas la permission de modifier ce document.',
        'erreur',
        'Permission refusée'
      );
      setEnTrainDeSauvegarder(false);
      return;
    }
    if (!mouvementEnEditionId && !peutCreerTable) {
      afficherMessage(
        'Vous n’avez pas la permission de créer un document.',
        'erreur',
        'Permission refusée'
      );
      setEnTrainDeSauvegarder(false);
      return;
    }

    if (!verifierEnTeteRempli() || lignesPanier.length === 0) {
      if (lignesPanier.length === 0)
        afficherMessage('Ajoutez des articles.', 'erreur', 'Panier vide');
      setEnTrainDeSauvegarder(false);
      return;
    }

    const lignesUniquesMap = {};
    for (const ligne of lignesPanier) {
      const artId = String(ligne.id_article);
      const qte = Number(ligne.quantite || 0);
      const pu =
        estModeBoutique && ongletPrincipal === 'ACHATS' ? Number(ligne.prix_unitaire || 0) : 0;
      if (qte <= 0) continue;
      if (!lignesUniquesMap[artId]) {
        lignesUniquesMap[artId] = {
          designation: ligne.designation,
          quantite: 0,
          prix_unitaire: pu,
        };
      }
      lignesUniquesMap[artId].quantite += qte;
      lignesUniquesMap[artId].prix_unitaire = pu;
    }

    if (
      ongletPrincipal === 'MOUVEMENTS' &&
      (typeOperation === 'SORTIE' || typeOperation === 'TRANSFERT' || typeOperation === 'AVARIES')
    ) {
      for (const [artId, dataLigne] of Object.entries(lignesUniquesMap)) {
        const stockDispo = calculerStockPourDepotActuel(artId);
        const qteDemandee = Number(dataLigne.quantite || 0);
        if (qteDemandee > stockDispo) {
          afficherMessage(
            `Validation bloquée : stock insuffisant pour "${dataLigne.designation}" (Disponible : ${stockDispo}, Demandé : ${qteDemandee}).`,
            'erreur',
            'Stock insuffisant'
          );
          setEnTrainDeSauvegarder(false);
          return;
        }
      }
    }

    const motifDocumentFinal =
      mouvementEnEditionId && numeroDocOriginal ? numeroDocOriginal : enTeteDoc.numeroDoc;
    const numeroDocCourant = enTeteDoc.numeroDoc;
    const operateurActuel = obtenirNomOperateurConnecte();
    const referenceSaisie = (enTeteDoc.referenceDoc || '').trim().toUpperCase();

    let dateMvtIso = new Date().toISOString();
    if (enTeteDoc.dateDoc) {
      const partiesDate = String(enTeteDoc.dateDoc).split('-').map(Number);
      if (partiesDate.length === 3 && !partiesDate.some(isNaN)) {
        const heureActuelle = new Date();
        const dateSaisieObj = new Date(
          partiesDate[0],
          partiesDate[1] - 1,
          partiesDate[2],
          heureActuelle.getHours(),
          heureActuelle.getMinutes(),
          heureActuelle.getSeconds(),
          heureActuelle.getMilliseconds()
        );
        dateMvtIso = dateSaisieObj.toISOString();
      }
    }

    const estTransfertMouvement =
      ongletPrincipal === 'MOUVEMENTS' && typeOperation === 'TRANSFERT';

    const nettoyerId = (val) => {
      if (!val || val === '' || val === '-' || val === 'null' || val === 'undefined') return null;
      return isNaN(val) ? val : parseInt(val, 10);
    };

    const nettoyerTexteId = (val) => {
      if (
        val === null ||
        val === undefined ||
        val === '' ||
        val === '-' ||
        val === 'null' ||
        val === 'undefined'
      ) {
        return null;
      }
      return String(val).trim();
    };

    const valeurPartenaire =
      enTeteDoc.id_fournisseur || (!estModeBoutique ? enTeteDoc.id_depot_source : null);

    sauvegarderMetaDoc(motifDocumentFinal, {
      id_partenaire: valeurPartenaire ? String(valeurPartenaire).trim() : '',
      id_fournisseur: enTeteDoc.id_fournisseur || '',
      id_depot_source: enTeteDoc.id_depot_source || '',
      id_depot_destination: estTransfertMouvement ? enTeteDoc.id_depot_destination || '' : '',
      id_emplacement_source:
        estTransfertMouvement && !estModeBoutique ? enTeteDoc.id_emplacement_source || '' : '',
      id_emplacement_destination:
        estTransfertMouvement && !estModeBoutique
          ? enTeteDoc.id_emplacement_destination || ''
          : '',
      referenceDoc: referenceSaisie,
      dateDoc: enTeteDoc.dateDoc,
      operateur: operateurActuel,
    });

    const payloads = [];
    const nouveauxMouvementsAjoutes = [];

    Object.entries(lignesUniquesMap).forEach(([artId, dataLigne], idx) => {
      const typeMvEff = ongletPrincipal === 'ACHATS' ? 'ENTREE' : typeOperation;

      const payload = {
        id_entreprise: entrepriseId,
        module: moduleActuel,
        type_mouvement: typeMvEff,
        id_partenaire: nettoyerTexteId(valeurPartenaire),
        id_depot_source: nettoyerId(enTeteDoc.id_depot_source),
        id_emplacement_source:
          estTransfertMouvement && !estModeBoutique
            ? nettoyerId(enTeteDoc.id_emplacement_source)
            : null,
        id_depot_destination: estTransfertMouvement
          ? nettoyerId(enTeteDoc.id_depot_destination)
          : null,
        id_emplacement_destination:
          estTransfertMouvement && !estModeBoutique
            ? nettoyerId(enTeteDoc.id_emplacement_destination)
            : null,
        id_article: nettoyerId(artId),
        quantite: Number(dataLigne.quantite || 0),
        motif_remarque: motifDocumentFinal,
        reference: referenceSaisie,
        operateur: operateurActuel,
        created_at: dateMvtIso,
      };

      payloads.push(payload);

      nouveauxMouvementsAjoutes.push({
        ...payload,
        id: `temp_${Date.now()}_${idx}_${Math.random().toString(36).substring(7)}`,
        id_partenaire: payload.id_partenaire,
        id_fournisseur: payload.id_partenaire ?? enTeteDoc.id_fournisseur,
        id_depot_source: payload.id_depot_source,
        reference: payload.reference,
        prix_unitaire: dataLigne.prix_unitaire,
        montant_total: Number(dataLigne.quantite || 0) * Number(dataLigne.prix_unitaire || 0),
      });
    });

    if (ongletPrincipal === 'ACHATS' && estModeBoutique) {
      const lignesSauvegardePrix = Object.entries(lignesUniquesMap).map(
        ([artId, dataLigne]) => ({
          id_article: artId,
          prix_unitaire: dataLigne.prix_unitaire,
        })
      );
      sauvegarderPrixAchatsDoc(motifDocumentFinal, lignesSauvegardePrix);
    }

    const mouvementsFiltres = mouvements.filter(
      (m) =>
        m.motif_remarque !== motifDocumentFinal && m.motif_remarque !== numeroDocCourant
    );
    const listeMajOptimiste = [...nouveauxMouvementsAjoutes, ...mouvementsFiltres];
    setMouvements(listeMajOptimiste);
    if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
      localSync.sauvegarderDonneesLocales(cleCacheMouvements, listeMajOptimiste);
    }

    const idsArticlesModifies = [];
    let articlesCourantsMaj = Array.isArray(articlesRef.current) ? [...articlesRef.current] : [];

    Object.entries(lignesUniquesMap).forEach(([artId, dataLigne]) => {
      idsArticlesModifies.push(String(artId));
      const nouveauStockGlobal = calculerStockGlobalArticle(
        artId,
        null,
        listeMajOptimiste
      );
      const artExistant = articlesCourantsMaj.find(
        (a) => String(a.id_article ?? a.id ?? '') === String(artId)
      );
      const champsMaj = {};
      if (artExistant && typeof artExistant === 'object') {
        if ('Quantite_Stock' in artExistant) champsMaj.Quantite_Stock = nouveauStockGlobal;
        if ('quantite_stock' in artExistant) champsMaj.quantite_stock = nouveauStockGlobal;
      }
      if (!('Quantite_Stock' in champsMaj) && !('quantite_stock' in champsMaj)) {
        champsMaj.Quantite_Stock = nouveauStockGlobal;
        champsMaj.quantite_stock = nouveauStockGlobal;
      }

      const puSaisi = Number(dataLigne.prix_unitaire || 0);
      if (ongletPrincipal === 'ACHATS' && estModeBoutique && puSaisi > 0) {
        if (artExistant && typeof artExistant === 'object') {
          if ('Prix_Achat' in artExistant) champsMaj.Prix_Achat = puSaisi;
          if ('prix_achat' in artExistant) champsMaj.prix_achat = puSaisi;
          if ('PA' in artExistant) champsMaj.PA = puSaisi;
          if ('pa' in artExistant) champsMaj.pa = puSaisi;
        }
        if (!('Prix_Achat' in champsMaj) && !('prix_achat' in champsMaj)) {
          champsMaj.Prix_Achat = puSaisi;
          champsMaj.prix_achat = puSaisi;
        }
      }

      articlesCourantsMaj = articlesCourantsMaj.map((a) =>
        String(a.id_article ?? a.id ?? '') === String(artId) ? { ...a, ...champsMaj } : a
      );

      enregistrerOperationArticleLocale(artId, champsMaj, 'UPDATE');
    });

    articlesRef.current = articlesCourantsMaj;
    setArticles(articlesCourantsMaj);
    if (localSync && typeof localSync.sauvegarderDonneesLocales === 'function') {
      localSync.sauvegarderDonneesLocales(cleCacheArticles, articlesCourantsMaj);
      localSync.sauvegarderDonneesLocales(cleCacheArticlesStock, articlesCourantsMaj);
    }
    diffuserMiseAJourStockLocale(articlesCourantsMaj, idsArticlesModifies);

    libererVerrouDoc(motifDocumentFinal);

    const libelleDocValide =
      enTeteDoc.numeroAffichage ||
      documentsGroupes.find((d) => String(d.numeroDocBrut) === String(motifDocumentFinal))
        ?.numeroDoc ||
      motifDocumentFinal;

    setLignesPanier([]);
    setMouvementEnEditionId(null);
    setNumeroDocOriginal(null);
    setEtatInitialEdition(null);
    setStatutReglement('SOLDE');
    setMontantPayeAchat(0);

    const typeReset = ongletPrincipal === 'ACHATS' ? 'ENTREE' : typeOperation;
    setEnTeteDoc((prev) => ({
      ...prev,
      dateDoc: obtenirDateLocaleDuJour(),
      id_depot_source: '',
      id_emplacement_source: '',
      id_depot_destination: '',
      id_emplacement_destination: '',
      id_fournisseur: '',
      referenceDoc: '',
      numeroDoc: genererNumeroDocSecurise(typeReset),
      numeroAffichage: '',
      operateur: obtenirNomOperateurConnecte(),
    }));
if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(cleEtatMouvements);
        localStorage.removeItem(cleEtatMouvements);
      } catch (e) {}
    }
    setModeAffichage('LISTE_DOCS');
    setEnTrainDeSauvegarder(false);

    const estHorsLigneActuel = typeof navigator !== 'undefined' && navigator.onLine === false;

    afficherMessage(
      estHorsLigneActuel
        ? `Document (${libelleDocValide}) enregistré en mode hors ligne et gestion article mise à jour instantanément. Synchronisation au retour de la connexion.`
        : `Document (${libelleDocValide}) validé et gestion article mise à jour instantanément par ${operateurActuel} !`,
      'succès',
      estHorsLigneActuel ? 'Enregistré hors ligne' : 'Validation confirmée'
    );

    synchroniserValidationEnArrierePlan({
      motifDocumentFinal,
      numeroDocCourant,
      payloads,
      lignesUniquesMap,
      listeMajOptimiste,
      valeurPartenaire,
      referenceSaisie,
      dateMvtIso,
      operateurActuel,
      creditRestant: resteAVerserFacture,
      montantTotalFactureSnapshot: montantTotalFacture,
      montantPayeSnapshot: montantPayeAchat,
      statutReglementSnapshot: statutReglement,
      fournisseurIdSnapshot: enTeteDoc.id_fournisseur,
      depotSourceIdSnapshot: enTeteDoc.id_depot_source,
    });
  };

  const validerDocumentMouvement = () => {
    if (enTrainDeSauvegarder || licenceExpiree) {
      if (licenceExpiree) {
        afficherMessage(
          'Licence expirée : la validation est désactivée en mode lecture seule.',
          'erreur',
          'Licence expirée'
        );
      }
      return;
    }
    if (mouvementEnEditionId && !peutModifierTable) {
      afficherMessage(
        'Vous n’avez pas la permission de modifier ce document.',
        'erreur',
        'Permission refusée'
      );
      return;
    }
    if (!mouvementEnEditionId && !peutCreerTable) {
      afficherMessage(
        'Vous n’avez pas la permission de valider un nouveau document.',
        'erreur',
        'Permission refusée'
      );
      return;
    }
    if (!verifierEnTeteRempli()) return;
    if (lignesPanier.length === 0) {
      afficherMessage('Ajoutez des articles.', 'erreur', 'Panier vide');
      return;
    }

    const lancerConfirmationEnregistrement = () => {
      setModalConfirmation({
        titre: 'Confirmation de validation',
        texte: `Voulez-vous valider et enregistrer ce document (${enTeteDoc.numeroAffichage || enTeteDoc.numeroDoc}) ?`,
        onConfirm: () => {
          setModalConfirmation(null);
          executerValidationDocument();
        },
        onCancel: () => {
          setModalConfirmation(null);
          setEnTrainDeSauvegarder(false);
        },
      });
    };

    if (
      mouvementEnEditionId &&
      estDocumentExistantDateAnterieure &&
      !estAdmin
    ) {
      demanderValidationAdmin(lancerConfirmationEnregistrement);
      return;
    }

    lancerConfirmationEnregistrement();
  };

  const ouvrirDocumentDepuisListe = (numeroDocUnique) => {
    if (enTrainDeSauvegarder) return;

    const lignesAssociees = mouvements.filter((m) => m.motif_remarque === numeroDocUnique);
    if (lignesAssociees.length === 0) {
      afficherMessage('Document introuvable dans le cache local.', 'erreur', 'Erreur');
      return;
    }

    const mapMeta = lireMapMetaDocs();
    const metaDoc = mapMeta[String(numeroDocUnique)] || {};

    const premier = lignesAssociees[0];
    const valeurDateBrute =
      lignesAssociees.find((m) => m.created_at)?.created_at || premier.created_at || '';
    const dateDocStr = valeurDateBrute
      ? String(valeurDateBrute).split('T')[0]
      : metaDoc.dateDoc || obtenirDateLocaleDuJour();

    const typeDoc = (
      lignesAssociees.find((m) => m.type_mouvement)?.type_mouvement ||
      premier.type_mouvement ||
      'TRANSFERT'
    ).toUpperCase();
    const estAchat = typeDoc === 'ENTREE' || typeDoc === 'APPROVISIONNEMENT';

    const operateurTrouve =
      lignesAssociees.find(
        (m) =>
          m.operateur &&
          String(m.operateur).trim() !== '' &&
          String(m.operateur).trim().toLowerCase() !== 'utilisateur' &&
          String(m.operateur).trim() !== 'Utilisateur Inconnu'
      )?.operateur || metaDoc.operateur;

    const operateurDoc = operateurTrouve
      ? String(operateurTrouve).trim().toUpperCase()
      : obtenirNomOperateurConnecte();

    const refTrouvee =
      lignesAssociees.find((m) => m.reference && String(m.reference).trim() !== '')?.reference ||
      lignesAssociees.find((m) => m.motif && String(m.motif).trim() !== '')?.motif ||
      metaDoc.referenceDoc ||
      '';

    const depotSourceBrut =
      lignesAssociees.find(
        (m) =>
          m.id_depot_source !== null &&
          m.id_depot_source !== undefined &&
          m.id_depot_source !== ''
      )?.id_depot_source ??
      metaDoc.id_depot_source ??
      '';

    const ligneAvecPartenaire = lignesAssociees.find(
      (m) =>
        (m.id_partenaire !== null &&
          m.id_partenaire !== undefined &&
          m.id_partenaire !== '') ||
        (m.id_fournisseur !== null &&
          m.id_fournisseur !== undefined &&
          m.id_fournisseur !== '')
    );

    const fournisseurBrut =
      ligneAvecPartenaire?.id_partenaire ??
      ligneAvecPartenaire?.id_fournisseur ??
      metaDoc.id_partenaire ??
      metaDoc.id_fournisseur ??
      '';

    const depotDestBrut =
      lignesAssociees.find(
        (m) =>
          m.id_depot_destination !== null &&
          m.id_depot_destination !== undefined &&
          m.id_depot_destination !== ''
      )?.id_depot_destination ??
      metaDoc.id_depot_destination ??
      '';

    const empSourceBrut =
      lignesAssociees.find(
        (m) =>
          m.id_emplacement_source !== null &&
          m.id_emplacement_source !== undefined &&
          m.id_emplacement_source !== ''
      )?.id_emplacement_source ??
      metaDoc.id_emplacement_source ??
      '';

    const empDestBrut =
      lignesAssociees.find(
        (m) =>
          m.id_emplacement_destination !== null &&
          m.id_emplacement_destination !== undefined &&
          m.id_emplacement_destination !== ''
      )?.id_emplacement_destination ??
      metaDoc.id_emplacement_destination ??
      '';

    const depotSourceResolu = resoudreDepotId(depotSourceBrut);
    let fournisseurResolu = resoudreFournisseurId(fournisseurBrut);

    if (!fournisseurResolu && depotSourceResolu) {
      const nomDepotDoc = obtenirNomDepotParId(depotSourceResolu).trim().toUpperCase();
      const tiersAssocie = fournisseurs.find(
        (f) =>
          String(f.id) === String(fournisseurBrut) ||
          String(f.id_depot) === String(depotSourceResolu) ||
          (f.nom_fournisseur || f.nom || '').trim().toUpperCase() === nomDepotDoc
      );
      if (tiersAssocie) {
        fournisseurResolu = tiersAssocie.id;
      }
    }

    const docGroupeTrouve = documentsGroupes.find(
      (d) => String(d.numeroDocBrut) === String(numeroDocUnique)
    );
    const numeroAffichageEffectif = docGroupeTrouve ? docGroupeTrouve.numeroDoc : '';

    const nouvelEnTete = {
      ...enTeteDoc,
      numeroDoc: numeroDocUnique,
      numeroAffichage: numeroAffichageEffectif,
      dateDoc: dateDocStr,
      id_depot_source: depotSourceResolu,
      id_emplacement_source: empSourceBrut,
      id_depot_destination: resoudreDepotId(depotDestBrut),
      id_emplacement_destination: empDestBrut,
      id_fournisseur: fournisseurResolu,
      referenceDoc: refTrouvee,
      operateur: operateurDoc,
    };

    const mapPrixLocal = lireMapPrixAchatsDoc();
    const prixDocLocal = mapPrixLocal[String(numeroDocUnique)] || {};

    const mapArticlesAgreges = {};
    lignesAssociees.forEach((mvt) => {
      const artId = String(mvt.id_article);
      const art = articles.find((a) => String(a.id_article || a.id) === artId);
      const qte = Number(mvt.quantite || 0);

      let pu = 0;
      if (estAchat && estModeBoutique) {
        if (artId in prixDocLocal && !isNaN(Number(prixDocLocal[artId]))) {
          pu = Number(prixDocLocal[artId]);
        } else if (
          mvt.prix_unitaire !== undefined &&
          mvt.prix_unitaire !== null &&
          !isNaN(Number(mvt.prix_unitaire)) &&
          Number(mvt.prix_unitaire) > 0
        ) {
          pu = Number(mvt.prix_unitaire);
        } else {
          pu = obtenirPrixAchatArticle(art);
        }
      }

      if (!mapArticlesAgreges[artId]) {
        mapArticlesAgreges[artId] = {
          id_article: artId,
          designation: art
            ? art.Designation || art.designation
            : `Article #${mvt.id_article}`,
          quantite: 0,
          prix_unitaire: pu,
          montant_total: 0,
          stockActuel: 0,
          stockReel: 0,
        };
      }
      mapArticlesAgreges[artId].quantite += qte;
      mapArticlesAgreges[artId].prix_unitaire = pu;
      mapArticlesAgreges[artId].montant_total =
        mapArticlesAgreges[artId].quantite * mapArticlesAgreges[artId].prix_unitaire;
      mapArticlesAgreges[artId].stockReel = mapArticlesAgreges[artId].quantite;
    });

    const nouvellesLignes = Object.values(mapArticlesAgreges);

    setOngletPrincipal(estAchat ? 'ACHATS' : 'MOUVEMENTS');
    setTypeOperation(typeDoc);
    setNumeroDocOriginal(numeroDocUnique);
    setEnTeteDoc(nouvelEnTete);
    setLignesPanier(nouvellesLignes);
    setMouvementEnEditionId(premier.id);
    setArticleSelectionneTemp(null);
    setStatutReglement('SOLDE');
    setMontantPayeAchat(nouvellesLignes.reduce((acc, l) => acc + l.montant_total, 0));

    setEtatInitialEdition({
      enTete: JSON.parse(JSON.stringify(nouvelEnTete)),
      lignes: JSON.parse(JSON.stringify(nouvellesLignes)),
      typeOp: typeDoc,
    });

    setModeAffichage('SAISIE');
    if (peutModifierTable && !licenceExpiree) {
      acquerirVerrouDoc(numeroDocUnique).catch(() => {});
    }
  };

  const documentModifie = useMemo(() => {
    if (licenceExpiree || !mouvementEnEditionId || !etatInitialEdition || !peutModifierTable) {
      return false;
    }

    const norm = (val) => (val === null || val === undefined ? '' : String(val).trim());

    const initEnTete = etatInitialEdition.enTete || {};
    const enTeteModifie =
      norm(enTeteDoc.dateDoc) !== norm(initEnTete.dateDoc) ||
      norm(enTeteDoc.referenceDoc) !== norm(initEnTete.referenceDoc) ||
      norm(enTeteDoc.id_fournisseur) !== norm(initEnTete.id_fournisseur) ||
      norm(enTeteDoc.id_depot_source) !== norm(initEnTete.id_depot_source) ||
      norm(enTeteDoc.id_emplacement_source) !== norm(initEnTete.id_emplacement_source) ||
      norm(enTeteDoc.id_depot_destination) !== norm(initEnTete.id_depot_destination) ||
      norm(enTeteDoc.id_emplacement_destination) !== norm(initEnTete.id_emplacement_destination);

    const typeModifie = typeOperation !== etatInitialEdition.typeOp;

    const initLignes = etatInitialEdition.lignes || [];
    let lignesModifiees = lignesPanier.length !== initLignes.length;
    if (!lignesModifiees) {
      for (let i = 0; i < lignesPanier.length; i++) {
        const cur = lignesPanier[i];
        const init = initLignes[i];
        if (
          norm(cur.id_article) !== norm(init.id_article) ||
          Number(cur.quantite) !== Number(init.quantite) ||
          Number(cur.prix_unitaire) !== Number(init.prix_unitaire)
        ) {
          lignesModifiees = true;
          break;
        }
      }
    }

    return enTeteModifie || typeModifie || lignesModifiees;
  }, [
    licenceExpiree,
    mouvementEnEditionId,
    etatInitialEdition,
    peutModifierTable,
    enTeteDoc,
    typeOperation,
    lignesPanier,
  ]);

  const documentsFiltresParCriteres = documentsGroupes.filter((doc) => {
    if (doc.date) {
      const dateDocStr = doc.date.split('T')[0];
      if (filtreDateDebut && dateDocStr < filtreDateDebut) return false;
      if (filtreDateFin && dateDocStr > filtreDateFin) return false;
    }
    if (filtrePartenaire) {
      const partenaireNomDoc = (doc.partenaireNom || '').toUpperCase();
      const depotCibleObj = depots.find((d) => String(d.id) === String(filtrePartenaire));
      const depotCibleNom = depotCibleObj
        ? (depotCibleObj.nom_depot || depotCibleObj.nom || '').toUpperCase()
        : filtrePartenaire.toUpperCase();
      if (!partenaireNomDoc.includes(depotCibleNom)) return false;
    }
    return true;
  });

  const gererTri = (colonne) => {
    if (enTrainDeSauvegarder) return;
    if (colonneTri === colonne) setOrdreTri(ordreTri === 'asc' ? 'desc' : 'asc');
    else {
      setColonneTri(colonne);
      setOrdreTri('asc');
    }
  };

  const documentsTries = [...documentsFiltresParCriteres].sort((a, b) => {
    let valA = a[colonneTri];
    let valB = b[colonneTri];
    if (colonneTri === 'date') {
      valA = new Date(valA);
      valB = new Date(valB);
    } else {
      valA = String(valA).toLowerCase();
      valB = String(valB).toLowerCase();
    }
    if (valA < valB) return ordreTri === 'asc' ? -1 : 1;
    if (valA > valB) return ordreTri === 'asc' ? 1 : -1;
    return 0;
  });

  const documentsAffiches = documentsTries.slice(0, limiteDocuments);
  const enTeteVerrouille =
    lignesPanier.length > 0 || enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule;

  const nomPartenaireSelectionne =
    obtenirNomFournisseurParId(enTeteDoc.id_fournisseur) ||
    (obtenirNomDepotParId(enTeteDoc.id_depot_source) !== '-'
      ? obtenirNomDepotParId(enTeteDoc.id_depot_source)
      : '');

  const nombreSyncRestantes = enSynchronisationLocale ? 0 : operationsArticlesEnAttente.length;

  const badgeSyncLocale =
    nombreSyncRestantes > 0 ? (
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => synchroniserFileLocaleVersServeur()}
          disabled={!estEnLigne || enSynchronisationLocale}
          title="Synchroniser la file locale avec le serveur"
          className="px-2 py-1 rounded-lg font-black text-[10px] uppercase flex items-center gap-1 transition border bg-sky-900/80 hover:bg-sky-800 text-sky-200 border-sky-500/60 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span>⏳</span>
          <span className="hidden sm:inline">{nombreSyncRestantes} en attente</span>
        </button>
      </div>
    ) : null;

  if (!peutLireTable) {
    return (
      <div className="w-full max-w-2xl mx-auto p-6 bg-white border border-rose-200 rounded-2xl shadow-sm text-center space-y-2 text-xs">
        <div className="text-2xl">🔒</div>
        <h3 className="font-black uppercase text-rose-700 text-sm">Accès refusé</h3>
        <p className="text-slate-600 font-medium">
          Votre profil ne dispose pas du droit de lecture sur la table{' '}
          <strong className="uppercase">{cleTableCourante}</strong>.
        </p>
      </div>
    );
  }

  if (ongletPrincipal === null) {
    return (
      <div className="w-full max-w-4xl mx-auto flex flex-col justify-start space-y-4 font-sans text-xs p-3 sm:p-6 my-auto">
        {licenceExpiree && (
          <div className="bg-amber-50 border-2 border-amber-400 text-amber-950 px-4 py-2.5 rounded-2xl text-xs font-black uppercase flex items-center justify-between gap-2">
            <span>🔒 LICENCE EXPIRÉE — MODE LECTURE SEULE (AJOUT / MODIFICATION / SUPPRESSION DÉSACTIVÉS)</span>
          </div>
        )}

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm text-center space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase text-slate-400">
              {moduleActuel}
            </span>
            {nombreSyncRestantes > 0 && (
              <span className="px-2.5 py-1 rounded-full font-black text-[10px] uppercase border bg-sky-50 text-sky-700 border-sky-300">
                ⏳ {nombreSyncRestantes} MAJ stock en attente
              </span>
            )}
          </div>
          <h2 className="text-sm font-black uppercase text-slate-900 tracking-wider flex items-center justify-center gap-2">
            <span>📦</span> GESTION DU STOCK
          </h2>
          <p className="text-xs text-slate-500 font-bold">
            Sélectionnez l&apos;opération que vous souhaitez effectuer :
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div
            onClick={basculerVersAchats}
            className="bg-white p-6 rounded-2xl border-2 border-emerald-500/40 hover:border-emerald-500 hover:bg-emerald-50/20 transition cursor-pointer shadow-sm flex flex-col justify-between space-y-4 group"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-xl font-black group-hover:scale-105 transition shrink-0">
                  🛒
                </div>
                <h3 className="font-black text-base uppercase text-emerald-900">ACHAT</h3>
              </div>
              <p className="text-xs font-medium text-slate-600 leading-relaxed">
                {estModeBoutique
                  ? "Permet d'enregistrer les entrées de stock issues des fournisseurs vers un dépôt."
                  : "Permet d'enregistrer les entrées de stock directement dans le dépôt du partenaire."}
              </p>
            </div>
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-emerald-700 font-black text-xs">
              <span>{licenceExpiree ? 'Consulter (Lecture seule)' : 'Ouvrir'}</span>
              <span>→</span>
            </div>
          </div>

          <div
            onClick={basculerVersMouvements}
            className="bg-white p-6 rounded-2xl border-2 border-orange-500/40 hover:border-orange-500 hover:bg-orange-50/20 transition cursor-pointer shadow-sm flex flex-col justify-between space-y-4 group"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center text-xl font-black group-hover:scale-105 transition shrink-0">
                  🔀
                </div>
                <h3 className="font-black text-base uppercase text-orange-900">
                  GESTION DES MOUVEMENTS
                </h3>
              </div>
              <p className="text-xs font-medium text-slate-600 leading-relaxed">
                Permet d&apos;effectuer des transferts, des sorties, des avaries ou des inventaires.
              </p>
            </div>
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-orange-700 font-black text-xs">
              <span>{licenceExpiree ? 'Consulter (Lecture seule)' : 'Ouvrir'}</span>
              <span>→</span>
            </div>
          </div>
        </div>

        {modalMessage && (
          <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-6 space-y-4 text-center">
              <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-orange-100 text-orange-600 text-xl font-black">
                {modalMessage.type === 'erreur' ? '⚠️' : 'ℹ️'}
              </div>
              <div className="space-y-1">
                <h3 className="font-black text-slate-900 text-sm uppercase">{modalMessage.titre}</h3>
                <p className="text-slate-600 font-medium text-xs leading-relaxed">
                  {modalMessage.texte}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMessage(null)}
                className="w-full py-3 px-4 bg-orange-600 hover:bg-orange-700 text-white font-black text-xs uppercase rounded-xl transition shadow-md cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full h-full min-h-[calc(80vh-140px)] flex flex-col space-y-2.5 font-sans text-xs p-2 sm:p-3 overflow-x-hidden">
      <div className="bg-slate-900 text-white px-3 py-2 rounded-xl shadow-md flex flex-nowrap justify-between items-center gap-1 text-xs overflow-hidden shrink-0">
        <div className="flex items-center gap-1.5 shrink-0">
<button
            type="button"
            onClick={() => {
              if (enTrainDeSauvegarder) return;
              if (numeroDocOriginal && peutModifierTable && !licenceExpiree) {
                libererVerrouDoc(numeroDocOriginal);
              }
              retourAccueilManuelRef.current = true;
              derniereSousVueNotifieeRef.current = null;
              setMouvementEnEditionId(null);
              setNumeroDocOriginal(null);
              setEtatInitialEdition(null);
              if (typeof window !== 'undefined') {
                try {
                  sessionStorage.removeItem(cleEtatMouvements);
                  localStorage.removeItem(cleEtatMouvements);
                } catch (e) {}
              }
              setOngletPrincipal(null);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-black text-[11px] transition cursor-pointer flex items-center gap-1 border border-slate-700 shrink-0"
          >
            <span>←</span> Accueil
          </button>
          <span
            className={`px-2.5 py-1.5 rounded-lg font-black text-[11px] uppercase shrink-0 ${ongletPrincipal === 'ACHATS' ? 'bg-emerald-600 text-white' : 'bg-orange-600 text-white'}`}
          >
            {ongletPrincipal === 'ACHATS' ? 'ACHAT' : 'MOUV.'}
          </span>

          {licenceExpiree && (
            <span className="px-2 py-1 rounded-lg font-black text-[10px] uppercase bg-amber-500 text-slate-950 shrink-0">
              🔒 Lecture seule
            </span>
          )}

          {badgeSyncLocale}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {peutCreerTable && !licenceExpiree && (
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => {
                if (enTrainDeSauvegarder) return;
                if (numeroDocOriginal && peutModifierTable) {
                  libererVerrouDoc(numeroDocOriginal);
                }
                const typeCible =
                  ongletPrincipal === 'ACHATS'
                    ? 'ENTREE'
                    : typeOperation === 'ENTREE'
                      ? 'TRANSFERT'
                      : typeOperation;
                setTypeOperation(typeCible);
                setModeAffichage('SAISIE');
                setMouvementEnEditionId(null);
                setNumeroDocOriginal(null);
                setEtatInitialEdition(null);
                setLignesPanier([]);
                setStatutReglement('SOLDE');
                setMontantPayeAchat(0);
                setEnTeteDoc((prev) => ({
                  ...prev,
                  dateDoc: obtenirDateLocaleDuJour(),
                  id_depot_source: '',
                  id_emplacement_source: '',
                  id_depot_destination: '',
                  id_emplacement_destination: '',
                  id_fournisseur: '',
                  referenceDoc: '',
                  numeroDoc: genererNumeroDocSecurise(typeCible),
                  numeroAffichage: '',
                  operateur: obtenirNomOperateurConnecte(),
                }));
              }}
              className={`py-1.5 px-3 rounded-lg font-black transition text-[11px] uppercase flex items-center gap-1 shrink-0 ${
                modeAffichage === 'SAISIE' && !mouvementEnEditionId
                  ? 'bg-orange-600 hover:bg-orange-500 text-white shadow-md cursor-pointer'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer'
              }`}
            >
              <span>✏️</span> Saisie
            </button>
          )}

          <button
            type="button"
            disabled={enTrainDeSauvegarder}
            onClick={() => {
              if (!enTrainDeSauvegarder) {
                if (numeroDocOriginal && peutModifierTable && !licenceExpiree) {
                  libererVerrouDoc(numeroDocOriginal);
                }
                setNumeroDocOriginal(null);
                setMouvementEnEditionId(null);
                setEtatInitialEdition(null);
                setModeAffichage('LISTE_DOCS');
              }
            }}
            className={`py-1.5 px-3 rounded-lg font-black transition text-[11px] uppercase cursor-pointer flex items-center gap-1 shrink-0 ${
              modeAffichage === 'LISTE_DOCS'
                ? 'bg-orange-600 hover:bg-orange-500 text-white shadow-md'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
            }`}
          >
            <span>📜</span> Liste ({documentsFiltresParCriteres.length})
          </button>
        </div>
      </div>

      {modeAffichage === 'SAISIE' &&
        (peutCreerTable || (mouvementEnEditionId && (peutModifierTable || peutLireTable))) && (
          <div className="flex-1 flex flex-col space-y-2.5">
            {estDocumentVerrouilleLectureSeule && (
              <div className="bg-slate-100 border-2 border-slate-300 text-slate-800 p-2 rounded-xl text-center font-black text-[11px] uppercase shadow-xs flex justify-between items-center px-3 shrink-0">
                <span>
                  {licenceExpiree
                    ? '🔒 LICENCE EXPIRÉE — LECTURE SEULE (AJOUT, MODIFICATION ET SUPPRESSION DÉSACTIVÉS)'
                    : '🔒 DOCUMENT VERROUILLÉ — LECTURE SEULE (MODIFICATION NON AUTORISÉE)'}
                </span>
              </div>
            )}

            {mouvementEnEditionId &&
              !licenceExpiree &&
              peutModifierTable &&
              estDocumentExistantDateAnterieure && (
                <div className="bg-amber-50 border-2 border-amber-300 text-amber-900 p-2 rounded-xl text-center font-black text-xs uppercase shadow-xs flex justify-between items-center px-4 shrink-0">
                  <span>
                    {!estAdmin
                      ? '🔒 DOCUMENT À DATE ANTÉRIEURE — MOT DE PASSE SUPER ADMIN REQUIS POUR MODIFIER'
                      : '🔓 MODIFICATION DOCUMENT À DATE ANTÉRIEURE AUTORISÉE'}
                  </span>
                  {!estAdmin && (
                    <button
                      type="button"
                      onClick={() => demanderValidationAdmin(() => {})}
                      className="bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 rounded-lg text-[10px] uppercase cursor-pointer"
                    >
                      Saisir identifiants Admin
                    </button>
                  )}
                </div>
              )}

            {modalTypeMouvementOuvert && (
              <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
                <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-5">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                    <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-2">
                      <span>🔀</span> SÉLECTIONNER LE TYPE DE MOUVEMENT
                    </h4>
                    <button
                      type="button"
                      onClick={() => setModalTypeMouvementOuvert(false)}
                      className="text-slate-400 hover:text-slate-700 font-black text-sm p-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1">
                    {[
                      { id: 'TRANSFERT', libelle: 'TRANSFERT', icone: '🔀' },
                      { id: 'ENTREE_STOCK', libelle: 'ENTRÉE EN STOCK', icone: '📥' },
                      { id: 'SORTIE', libelle: 'SORTIE DE STOCK', icone: '📤' },
                      { id: 'AVARIES', libelle: 'AVARIES & PERTES', icone: '⚠️' },
                      { id: 'INVENTAIRE', libelle: 'INVENTAIRE', icone: '📊' },
                    ].map((item) => (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (mouvementEnEditionId || licenceExpiree) return;
                          setTypeOperation(item.id);
                          setEnTeteDoc((prev) => ({
                            ...prev,
                            id_depot_source: '',
                            id_emplacement_source: '',
                            id_depot_destination: '',
                            id_emplacement_destination: '',
                            id_fournisseur: '',
                            numeroDoc: genererNumeroDocSecurise(item.id),
                            numeroAffichage: '',
                            operateur: obtenirNomOperateurConnecte(),
                          }));
                          setModalTypeMouvementOuvert(false);
                        }}
                        className={`p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between shadow-2xs ${
                          typeOperation === item.id
                            ? 'bg-orange-50 border-orange-500 text-orange-900'
                            : 'bg-white border-slate-200 hover:border-orange-500 hover:bg-orange-50/50 text-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="text-base">{item.icone}</span>
                          <div>
                            <span className="font-black text-xs uppercase block">{item.libelle}</span>
                            <span className="text-[10px] text-slate-500 font-medium">
                              {descriptionsTypesMouvement[item.id]}
                            </span>
                          </div>
                        </div>
                        {typeOperation === item.id && (
                          <span className="text-orange-600 font-black text-sm">✓</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-sm space-y-2 shrink-0">
              <div className="flex justify-between items-center pb-1.5 border-b border-slate-100 gap-2">
                <div className="flex items-center gap-2 truncate">
                  {ongletPrincipal === 'MOUVEMENTS' ? (
                    <button
                      type="button"
                      disabled={enTeteVerrouille || !!mouvementEnEditionId}
                      onClick={() => setModalTypeMouvementOuvert(true)}
                      className="bg-orange-50 hover:bg-orange-100 border border-orange-300 text-orange-800 px-2.5 py-1 rounded-lg font-black text-xs uppercase flex items-center gap-1.5 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed transition shadow-2xs shrink-0"
                    >
                      <span>🔀 {libellesTypesMouvement[typeOperation]}</span>
                      <span>▼</span>
                    </button>
                  ) : (
                    <h4 className="font-black text-xs uppercase text-slate-900 flex items-center gap-1.5 shrink-0">
                      <span>ACHAT</span>
                    </h4>
                  )}

                  <span
                    className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-lg font-black text-[10px] uppercase shadow-2xs truncate"
                    title="Opérateur connecté"
                  >
                    <span>👤</span> {enTeteDoc.operateur || obtenirNomOperateurConnecte()}
                  </span>
                </div>

                <span
                  className="bg-orange-50 text-orange-600 border border-orange-200 px-2 py-0.5 rounded-lg font-mono font-black text-xs shadow-2xs whitespace-nowrap shrink-0"
                  title={enTeteDoc.numeroDoc}
                >
                  {enTeteDoc.numeroAffichage ||
                    documentsGroupes.find(
                      (d) => String(d.numeroDocBrut) === String(enTeteDoc.numeroDoc)
                    )?.numeroDoc ||
                    `${ongletPrincipal === 'ACHATS' ? 'APP' : typeOperation === 'ENTREE_STOCK' ? 'ES' : typeOperation === 'SORTIE' ? 'MS' : typeOperation === 'AVARIES' ? 'AV' : typeOperation === 'INVENTAIRE' ? 'INV' : 'TR'}-01`}
                </span>
              </div>

              {ongletPrincipal === 'MOUVEMENTS' && typeOperation === 'TRANSFERT' ? (
                <div className="space-y-2">
                  {estModeBoutique ? (
                    <>
                      <div className="flex flex-row items-center gap-1.5">
                        <div className="w-[32%] shrink-0">
                          <input
                            type="date"
                            disabled={enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule}
                            value={enTeteDoc.dateDoc}
                            onChange={(e) => gererChangementDateDoc(e.target.value)}
                            className="w-full bg-white border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-xs shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none cursor-pointer disabled:bg-slate-100 disabled:cursor-not-allowed"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <input
                            type="text"
                            disabled={enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule}
                            value={enTeteDoc.referenceDoc}
                            placeholder="Motif / Référence..."
                            onChange={(e) =>
                              setEnTeteDoc({ ...enTeteDoc, referenceDoc: e.target.value })
                            }
                            className="w-full bg-white border border-slate-300 rounded-xl p-2 font-extrabold uppercase text-slate-900 text-xs shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none truncate disabled:bg-slate-100 disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>
                      <div className="flex flex-row items-center gap-1.5">
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            disabled={enTeteVerrouille}
                            onClick={() => {
                              setRechercheModalPopup('');
                              setModalDepotSourceOuvert(true);
                            }}
                            className="w-full bg-white border border-orange-400 rounded-xl p-2 text-left font-extrabold text-orange-700 text-xs flex justify-between items-center shadow-2xs hover:bg-orange-50/50 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed truncate"
                          >
                            <span className="truncate">
                              🏢 Départ :{' '}
                              {enTeteDoc.id_depot_source
                                ? obtenirNomDepotParId(enTeteDoc.id_depot_source)
                                : 'Sélectionner *'}
                            </span>
                            <span className="shrink-0 ml-1 text-orange-600">🔍</span>
                          </button>
                        </div>
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            disabled={enTeteVerrouille}
                            onClick={() => {
                              setRechercheModalPopup('');
                              setModalDepotDestOuvert(true);
                            }}
                            className="w-full bg-white border border-blue-400 rounded-xl p-2 text-left font-extrabold text-blue-700 text-xs flex justify-between items-center shadow-2xs hover:bg-blue-50/50 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed truncate"
                          >
                            <span className="truncate">
                              🎯 Arrivée :{' '}
                              {enTeteDoc.id_depot_destination
                                ? obtenirNomDepotParId(enTeteDoc.id_depot_destination)
                                : 'Sélectionner *'}
                            </span>
                            <span className="shrink-0 ml-1 text-blue-600">🔍</span>
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-row items-center gap-1.5">
                        <div className="w-[32%] shrink-0">
                          <input
                            type="date"
                            disabled={enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule}
                            value={enTeteDoc.dateDoc}
                            onChange={(e) => gererChangementDateDoc(e.target.value)}
                            className="w-full bg-white border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-xs shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none cursor-pointer disabled:bg-slate-100 disabled:cursor-not-allowed"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <input
                            type="text"
                            disabled={enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule}
                            value={enTeteDoc.referenceDoc}
                            placeholder="Motif / Référence..."
                            onChange={(e) =>
                              setEnTeteDoc({ ...enTeteDoc, referenceDoc: e.target.value })
                            }
                            className="w-full bg-white border border-slate-300 rounded-xl p-2 font-extrabold uppercase text-slate-900 text-xs shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none truncate disabled:bg-slate-100 disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>
                      <div className="flex flex-row items-center gap-1.5">
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            disabled={enTeteVerrouille}
                            onClick={() => {
                              setRechercheModalPopup('');
                              setModalDepotSourceOuvert(true);
                            }}
                            className="w-full bg-white border border-orange-400 rounded-xl p-2 text-left font-extrabold text-orange-700 text-xs flex justify-between items-center shadow-2xs hover:bg-orange-50/50 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed truncate"
                          >
                            <span className="truncate">
                              🏢 Dépôt D. :{' '}
                              {enTeteDoc.id_depot_source
                                ? obtenirNomDepotParId(enTeteDoc.id_depot_source)
                                : 'Partenaire *'}
                            </span>
                            <span className="shrink-0 ml-1 text-orange-600">🔍</span>
                          </button>
                        </div>
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            disabled={enTeteVerrouille}
                            onClick={() => {
                              setRechercheModalPopup('');
                              setModalDepotDestOuvert(true);
                            }}
                            className="w-full bg-white border border-blue-400 rounded-xl p-2 text-left font-extrabold text-blue-700 text-xs flex justify-between items-center shadow-2xs hover:bg-blue-50/50 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed truncate"
                          >
                            <span className="truncate">
                              🎯 Dépôt A. :{' '}
                              {enTeteDoc.id_depot_destination
                                ? obtenirNomDepotParId(enTeteDoc.id_depot_destination)
                                : 'Partenaire *'}
                            </span>
                            <span className="shrink-0 ml-1 text-blue-600">🔍</span>
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-row items-center gap-1.5">
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            disabled={enTeteVerrouille}
                            onClick={() => {
                              setRechercheModalPopup('');
                              setModalLivreurSourceOuvert(true);
                            }}
                            className="w-full bg-white border border-slate-300 rounded-xl p-2 text-left font-extrabold text-slate-800 text-xs flex justify-between items-center shadow-2xs hover:bg-slate-50 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed truncate"
                          >
                            <span className="truncate">
                              🛵 Livreur D. :{' '}
                              {enTeteDoc.id_emplacement_source
                                ? obtenirNomEmplacementParId(enTeteDoc.id_emplacement_source)
                                : 'Aucun'}
                            </span>
                            <span className="shrink-0 ml-1 text-slate-600">🔍</span>
                          </button>
                        </div>
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            disabled={enTeteVerrouille}
                            onClick={() => {
                              setRechercheModalPopup('');
                              setModalLivreurDestOuvert(true);
                            }}
                            className="w-full bg-white border border-slate-300 rounded-xl p-2 text-left font-extrabold text-slate-800 text-xs flex justify-between items-center shadow-2xs hover:bg-slate-50 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed truncate"
                          >
                            <span className="truncate">
                              🛵 Livreur A. :{' '}
                              {enTeteDoc.id_emplacement_destination
                                ? obtenirNomEmplacementParId(enTeteDoc.id_emplacement_destination)
                                : 'Aucun'}
                            </span>
                            <span className="shrink-0 ml-1 text-slate-600">🔍</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : ongletPrincipal === 'ACHATS' ? (
                <div className="space-y-2">
                  {estModeBoutique ? (
                    <div className="flex flex-row items-center gap-1">
                      <div className="w-[24%] shrink-0">
                        <input
                          type="date"
                          disabled={enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule}
                          value={enTeteDoc.dateDoc}
                          onChange={(e) => gererChangementDateDoc(e.target.value)}
                          className="w-full bg-white border border-slate-300 rounded-xl p-1.5 font-bold text-slate-900 text-[11px] shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none cursor-pointer disabled:bg-slate-100 disabled:cursor-not-allowed"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          disabled={enTeteVerrouille}
                          onClick={() => {
                            setRechercheModalPopup('');
                            setModalFournisseurOuvert(true);
                          }}
                          className="w-full bg-white border border-emerald-400 rounded-xl p-1.5 text-left font-extrabold text-emerald-800 text-[11px] flex justify-between items-center shadow-2xs hover:bg-emerald-50/50 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed truncate"
                        >
                          <span className="truncate">
                            🤝 {obtenirNomFournisseurParId(enTeteDoc.id_fournisseur) || 'FOURN.'}
                          </span>
                          <span className="shrink-0 ml-0.5 text-emerald-600 text-[10px]">▼</span>
                        </button>
                      </div>
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          disabled={enTeteVerrouille}
                          onClick={() => {
                            setRechercheModalPopup('');
                            setModalDepotSourceOuvert(true);
                          }}
                          className="w-full bg-white border border-orange-400 rounded-xl p-1.5 text-left font-extrabold text-orange-600 text-[11px] flex justify-between items-center shadow-2xs hover:bg-orange-50/50 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed truncate"
                        >
                          <span className="truncate">
                            🏢{' '}
                            {obtenirNomDepotParId(enTeteDoc.id_depot_source) !== '-'
                              ? obtenirNomDepotParId(enTeteDoc.id_depot_source)
                              : 'DÉPÔT'}
                          </span>
                          <span className="shrink-0 ml-0.5 text-orange-600 text-[10px]">▼</span>
                        </button>
                      </div>
                      <div className="flex-1 min-w-0">
                        <input
                          type="text"
                          disabled={enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule}
                          value={enTeteDoc.referenceDoc}
                          placeholder="MOTIF..."
                          onChange={(e) =>
                            setEnTeteDoc({ ...enTeteDoc, referenceDoc: e.target.value })
                          }
                          className="w-full bg-white border border-slate-300 rounded-xl p-1.5 font-extrabold uppercase text-slate-900 text-[11px] shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none truncate disabled:bg-slate-100 disabled:cursor-not-allowed"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-row items-center gap-1.5">
                      <div className="w-[28%] shrink-0">
                        <input
                          type="date"
                          disabled={enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule}
                          value={enTeteDoc.dateDoc}
                          onChange={(e) => gererChangementDateDoc(e.target.value)}
                          className="w-full bg-white border border-slate-300 rounded-xl p-1.5 font-bold text-slate-900 text-[11px] shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none cursor-pointer disabled:bg-slate-100 disabled:cursor-not-allowed"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          disabled={enTeteVerrouille}
                          onClick={() => {
                            setRechercheModalPopup('');
                            setModalFournisseurOuvert(true);
                          }}
                          className="w-full bg-white border border-emerald-400 rounded-xl p-1.5 text-left font-extrabold text-emerald-800 text-[11px] flex justify-between items-center shadow-2xs hover:bg-emerald-50/50 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed truncate"
                        >
                          <span className="truncate">
                            🤝 {nomPartenaireSelectionne || 'PARTENAIRE'}
                          </span>
                          <span className="shrink-0 ml-0.5 text-emerald-600 text-[10px]">▼</span>
                        </button>
                      </div>
                      <div className="flex-1 min-w-0">
                        <input
                          type="text"
                          disabled={enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule}
                          value={enTeteDoc.referenceDoc}
                          placeholder="MOTIF..."
                          onChange={(e) =>
                            setEnTeteDoc({ ...enTeteDoc, referenceDoc: e.target.value })
                          }
                          className="w-full bg-white border border-slate-300 rounded-xl p-1.5 font-extrabold uppercase text-slate-900 text-[11px] shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none truncate disabled:bg-slate-100 disabled:cursor-not-allowed"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-row items-center gap-1.5">
                  <div className="w-[30%] shrink-0">
                    <input
                      type="date"
                      disabled={enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule}
                      value={enTeteDoc.dateDoc}
                      onChange={(e) => gererChangementDateDoc(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-xs shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none cursor-pointer disabled:bg-slate-100 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      disabled={enTeteVerrouille}
                      onClick={() => {
                        setRechercheModalPopup('');
                        setModalDepotSourceOuvert(true);
                      }}
                      className="w-full bg-white border border-orange-400 rounded-xl p-2 text-left font-extrabold text-orange-700 text-xs flex justify-between items-center shadow-2xs hover:bg-orange-50/50 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed truncate"
                    >
                      <span className="truncate">
                        🏢{' '}
                        {enTeteDoc.id_depot_source
                          ? obtenirNomDepotParId(enTeteDoc.id_depot_source)
                          : estModeBoutique
                            ? 'DÉPÔT *'
                            : 'PARTENAIRE *'}
                      </span>
                      <span className="shrink-0 ml-1 text-orange-600">🔍</span>
                    </button>
                  </div>
                  <div className="flex-1 min-w-0">
                    <input
                      type="text"
                      disabled={enTrainDeSauvegarder || estDocumentVerrouilleLectureSeule}
                      value={enTeteDoc.referenceDoc}
                      placeholder="Motif / Référence..."
                      onChange={(e) =>
                        setEnTeteDoc({ ...enTeteDoc, referenceDoc: e.target.value })
                      }
                      className="w-full bg-white border border-slate-300 rounded-xl p-2 font-extrabold uppercase text-slate-900 text-xs shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none truncate disabled:bg-slate-100 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              )}
            </div>

            {modalFournisseurOuvert && (
              <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
                <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-5">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                    <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-2">
                      <span>🤝</span> SÉLECTIONNER LE {libelleTiers.toUpperCase()}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setModalFournisseurOuvert(false)}
                      className="text-slate-400 font-black text-sm p-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={rechercheModalPopup}
                      onChange={(e) => setRechercheModalPopup(e.target.value.toUpperCase())}
                      placeholder="RECHERCHER..."
                      autoFocus
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black text-slate-900 uppercase text-xs"
                    />
                  </div>
                  <div className="max-h-[350px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                    {fournisseurs.filter((f) =>
                      (f.nom_fournisseur || f.nom || '').toUpperCase().includes(rechercheModalPopup)
                    ).length === 0 ? (
                      <div className="col-span-2 py-4 text-center text-slate-400 font-bold text-xs">
                        Aucun {libelleTiers.toLowerCase()} trouvé.
                      </div>
                    ) : (
                      fournisseurs
                        .filter((f) =>
                          (f.nom_fournisseur || f.nom || '')
                            .toUpperCase()
                            .includes(rechercheModalPopup)
                        )
                        .map((f) => {
                          const nomF = (f.nom_fournisseur || f.nom || '').trim().toUpperCase();
                          const depotAssocie = depotsFiltresAutorises.find(
                            (d) =>
                              (d.nom_depot || '').trim().toUpperCase() === nomF ||
                              String(d.id) === String(f.id_depot)
                          );
                          return (
                            <div
                              key={f.id}
                              onClick={() => {
                                setEnTeteDoc((prev) => ({
                                  ...prev,
                                  id_fournisseur: f.id,
                                  id_depot_source: depotAssocie
                                    ? depotAssocie.id
                                    : !estModeBoutique
                                      ? depotAssocie?.id || prev.id_depot_source
                                      : prev.id_depot_source,
                                }));
                                setModalFournisseurOuvert(false);
                              }}
                              className="p-3.5 rounded-xl border border-slate-200 hover:bg-emerald-50 cursor-pointer flex flex-col justify-between shadow-2xs"
                            >
                              <span className="font-black text-xs text-slate-900 uppercase truncate">
                                {f.nom_fournisseur || f.nom}
                              </span>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              </div>
            )}

            {modalDepotSourceOuvert && (
              <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
                <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-5">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                    <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-2">
                      <span>🏢</span> SÉLECTIONNER LE DÉPÔT / PARTENAIRE
                    </h4>
                    <button
                      type="button"
                      onClick={() => setModalDepotSourceOuvert(false)}
                      className="text-slate-400 font-black text-sm p-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={rechercheModalPopup}
                      onChange={(e) => setRechercheModalPopup(e.target.value.toUpperCase())}
                      placeholder="RECHERCHER..."
                      autoFocus
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black text-slate-900 uppercase text-xs"
                    />
                  </div>
                  <div className="max-h-[350px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                    {depotsFiltresAutorises
                      .filter((d) => (d.nom_depot || '').toUpperCase().includes(rechercheModalPopup))
                      .map((dep) => (
                        <div
                          key={dep.id}
                          onClick={() => {
                            setEnTeteDoc((prev) => ({
                              ...prev,
                              id_depot_source: dep.id,
                              id_depot_destination:
                                typeOperation === 'TRANSFERT' &&
                                (!prev.id_depot_destination ||
                                  prev.id_depot_destination === prev.id_depot_source)
                                  ? dep.id
                                  : prev.id_depot_destination,
                            }));
                            setModalDepotSourceOuvert(false);
                          }}
                          className="p-3.5 rounded-xl border border-slate-200 hover:bg-orange-50 cursor-pointer flex flex-col justify-between shadow-2xs"
                        >
                          <span className="font-black text-xs text-slate-900 uppercase truncate">
                            {dep.nom_depot}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {modalDepotDestOuvert && (
              <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
                <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-5">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                    <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-2">
                      <span>🎯</span> SÉLECTIONNER LA DESTINATION
                    </h4>
                    <button
                      type="button"
                      onClick={() => setModalDepotDestOuvert(false)}
                      className="text-slate-400 font-black text-sm p-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={rechercheModalPopup}
                      onChange={(e) => setRechercheModalPopup(e.target.value.toUpperCase())}
                      placeholder="RECHERCHER..."
                      autoFocus
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black text-slate-900 uppercase text-xs"
                    />
                  </div>
                  <div className="max-h-[350px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                    {depotsFiltresAutorises
                      .filter((d) => (d.nom_depot || '').toUpperCase().includes(rechercheModalPopup))
                      .map((dep) => (
                        <div
                          key={dep.id}
                          onClick={() => {
                            setEnTeteDoc((prev) => ({ ...prev, id_depot_destination: dep.id }));
                            setModalDepotDestOuvert(false);
                          }}
                          className="p-3.5 rounded-xl border border-slate-200 hover:bg-orange-50 cursor-pointer flex flex-col justify-between shadow-2xs"
                        >
                          <span className="font-black text-xs text-slate-900 uppercase truncate">
                            {dep.nom_depot}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {modalLivreurSourceOuvert && (
              <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
                <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-5">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                    <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-2">
                      <span>🛵</span> SÉLECTIONNER LE {libelleLivreur.toUpperCase()} DÉPART
                    </h4>
                    <button
                      type="button"
                      onClick={() => setModalLivreurSourceOuvert(false)}
                      className="text-slate-400 font-black text-sm p-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={rechercheModalPopup}
                      onChange={(e) => setRechercheModalPopup(e.target.value.toUpperCase())}
                      placeholder="RECHERCHER..."
                      autoFocus
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black text-slate-900 uppercase text-xs"
                    />
                  </div>
                  <div className="max-h-[350px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                    <div
                      onClick={() => {
                        setEnTeteDoc((prev) => ({ ...prev, id_emplacement_source: '' }));
                        setModalLivreurSourceOuvert(false);
                      }}
                      className="col-span-2 p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer font-bold text-slate-500 text-xs text-center"
                    >
                      Aucun (Optionnel)
                    </div>
                    {emplacements
                      .filter((e) =>
                        (e.nom_emplacement || e.code_emplacement || '')
                          .toUpperCase()
                          .includes(rechercheModalPopup)
                      )
                      .map((emp) => (
                        <div
                          key={emp.id}
                          onClick={() => {
                            setEnTeteDoc((prev) => ({ ...prev, id_emplacement_source: emp.id }));
                            setModalLivreurSourceOuvert(false);
                          }}
                          className="p-3.5 rounded-xl border border-slate-200 hover:bg-orange-50 cursor-pointer flex flex-col justify-between shadow-2xs"
                        >
                          <span className="font-black text-xs text-slate-900 uppercase truncate">
                            {emp.nom_emplacement || emp.code_emplacement}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {modalLivreurDestOuvert && (
              <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
                <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-5">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                    <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-2">
                      <span>🛵</span> SÉLECTIONNER LE {libelleLivreur.toUpperCase()} ARRIVÉE
                    </h4>
                    <button
                      type="button"
                      onClick={() => setModalLivreurDestOuvert(false)}
                      className="text-slate-400 font-black text-sm p-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={rechercheModalPopup}
                      onChange={(e) => setRechercheModalPopup(e.target.value.toUpperCase())}
                      placeholder="RECHERCHER..."
                      autoFocus
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black text-slate-900 uppercase text-xs"
                    />
                  </div>
                  <div className="max-h-[350px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                    <div
                      onClick={() => {
                        setEnTeteDoc((prev) => ({ ...prev, id_emplacement_destination: '' }));
                        setModalLivreurDestOuvert(false);
                      }}
                      className="col-span-2 p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer font-bold text-slate-500 text-xs text-center"
                    >
                      Aucun (Optionnel)
                    </div>
                    {emplacements
                      .filter((e) =>
                        (e.nom_emplacement || e.code_emplacement || '')
                          .toUpperCase()
                          .includes(rechercheModalPopup)
                      )
                      .map((emp) => (
                        <div
                          key={emp.id}
                          onClick={() => {
                            setEnTeteDoc((prev) => ({
                              ...prev,
                              id_emplacement_destination: emp.id,
                            }));
                            setModalLivreurDestOuvert(false);
                          }}
                          className="p-3.5 rounded-xl border border-slate-200 hover:bg-orange-50 cursor-pointer flex flex-col justify-between shadow-2xs"
                        >
                          <span className="font-black text-xs text-slate-900 uppercase truncate">
                            {emp.nom_emplacement || emp.code_emplacement}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {!estDocumentVerrouilleLectureSeule && (
              <div className="bg-white border border-slate-200 p-2.5 rounded-xl shadow-sm shrink-0">
                {ongletPrincipal === 'ACHATS' && estModeBoutique ? (
                  <div className="flex flex-row items-end gap-1.5 w-full">
                    <div className="flex-1 min-w-0">
                      <label className="block font-black text-[9px] text-slate-700 uppercase mb-0.5 truncate">
                        ARTICLE*
                      </label>
                      <button
                        ref={boutonSelectionArticleRef}
                        type="button"
                        disabled={enTrainDeSauvegarder}
                        onClick={() => {
                          if (enTrainDeSauvegarder) return;
                          if (!verifierEnTeteRempli()) return;
                          setModalArticleOuvert(true);
                        }}
                        className="w-full bg-white border border-orange-400 rounded-xl p-2 text-left font-extrabold text-orange-600 text-xs flex justify-between items-center shadow-2xs hover:bg-orange-50/35 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed truncate"
                      >
                        <span className="truncate">
                          {articleSelectionneTemp
                            ? `${articleSelectionneTemp.Designation || articleSelectionneTemp.designation}`
                            : 'CHOISIR...'}
                        </span>
                        <span className="shrink-0 ml-0.5">▼</span>
                      </button>
                    </div>

                    <div className="w-16 shrink-0">
                      <label className="block font-black text-[9px] text-slate-700 uppercase mb-0.5 truncate">
                        QTÉ*
                      </label>
                      <input
                        ref={inputQuantiteRef}
                        type="number"
                        min="1"
                        value={quantiteSaisie}
                        disabled={enTrainDeSauvegarder}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setQuantiteSaisie(e.target.value)}
                        onKeyDown={gererKeyDownQuantite}
                        className="w-full bg-white border border-slate-300 rounded-xl p-2 font-black text-slate-900 text-center text-xs shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>

                    <div className="w-20 shrink-0">
                      <label className="block font-black text-[9px] text-slate-700 uppercase mb-0.5 truncate">
                        P.U.*
                      </label>
                      <input
                        ref={inputPrixRef}
                        type="number"
                        min="0"
                        value={prixUnitaireSaisi}
                        disabled={enTrainDeSauvegarder}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setPrixUnitaireSaisi(e.target.value)}
                        onKeyDown={gererKeyDownPrix}
                        className="w-full bg-white border border-slate-300 rounded-xl p-2 font-black text-slate-900 text-center text-xs shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>

                    <div className="w-24 shrink-0">
                      <label className="block font-black text-[9px] text-transparent uppercase mb-0.5">
                        &nbsp;
                      </label>
                      <button
                        type="button"
                        disabled={enTrainDeSauvegarder || enTrainDInsertion}
                        onClick={ajouterArticleAuPanier}
                        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-2 px-2 rounded-xl text-center text-[11px] uppercase shadow-md transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed truncate"
                      >
                        {enTrainDInsertion ? '...' : '+ AJOUTER'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-row items-end gap-1.5 w-full">
                    <div className="flex-1 min-w-0">
                      <label className="block font-black text-[9px] text-slate-700 uppercase mb-0.5 truncate">
                        ARTICLE*
                      </label>
                      <button
                        ref={boutonSelectionArticleRef}
                        type="button"
                        disabled={enTrainDeSauvegarder}
                        onClick={() => {
                          if (enTrainDeSauvegarder) return;
                          if (!verifierEnTeteRempli()) return;
                          setModalArticleOuvert(true);
                        }}
                        className="w-full bg-white border border-orange-400 rounded-xl p-2 text-left font-extrabold text-orange-600 text-xs flex justify-between items-center shadow-2xs hover:bg-orange-50/35 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed truncate"
                      >
                        <span className="truncate">
                          {articleSelectionneTemp
                            ? `${articleSelectionneTemp.Designation || articleSelectionneTemp.designation}`
                            : 'CHOISIR UN ARTICLE...'}
                        </span>
                        <span className="shrink-0 ml-0.5">▼</span>
                      </button>
                    </div>

                    <div className="w-16 shrink-0">
                      <label className="block font-black text-[9px] text-slate-700 uppercase mb-0.5 truncate">
                        QTÉ*
                      </label>
                      <input
                        ref={inputQuantiteRef}
                        type="number"
                        min="1"
                        value={quantiteSaisie}
                        disabled={enTrainDeSauvegarder}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setQuantiteSaisie(e.target.value)}
                        onKeyDown={gererKeyDownQuantite}
                        className="w-full bg-white border border-slate-300 rounded-xl p-2 font-black text-slate-900 text-center text-xs shadow-2xs focus:ring-2 focus:ring-orange-500 focus:outline-none disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>

                    <div className="w-24 shrink-0">
                      <label className="block font-black text-[9px] text-transparent uppercase mb-0.5">
                        &nbsp;
                      </label>
                      <button
                        type="button"
                        disabled={enTrainDeSauvegarder || enTrainDInsertion}
                        onClick={ajouterArticleAuPanier}
                        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-2 px-2 rounded-xl text-center text-[11px] uppercase shadow-md transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed truncate"
                      >
                        {enTrainDInsertion ? '...' : '+ AJOUTER'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {modalArticleOuvert && !estDocumentVerrouilleLectureSeule && (
              <div className="fixed inset-0 z-50 w-screen h-dvh bg-white flex flex-col overflow-hidden">
                <div className="flex justify-between items-center border-b border-slate-200 px-4 py-3 shrink-0 bg-slate-900 text-white">
                  <h4 className="font-black uppercase text-xs sm:text-sm flex items-center gap-2">
                    <span>🔍</span> SÉLECTIONNER UN ARTICLE ({articlesPopupFiltres.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setModalArticleOuvert(false);
                      setRecherchePopup('');
                    }}
                    className="text-slate-300 hover:text-white font-black text-base px-2.5 py-1 rounded-lg bg-slate-800 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="px-4 py-3 border-b border-slate-100 shrink-0 bg-slate-50">
                  <input
                    type="text"
                    value={recherchePopup}
                    onChange={(e) => setRecherchePopup(e.target.value.toUpperCase())}
                    placeholder="RECHERCHER UN ARTICLE..."
                    autoFocus
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 font-black text-slate-900 uppercase text-xs sm:text-sm focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 content-start">
                  {articlesPopupFiltres.length === 0 ? (
                    <div className="col-span-full py-12 text-center text-slate-400 font-bold italic text-xs sm:text-sm">
                      Aucun article trouvé.
                    </div>
                  ) : (
                    articlesPopupFiltres.map((art) => {
                        const artId = art.id_article || art.id;
                        const stockActuel = calculerStockPourDepotActuel(artId);
                        const ligneDoc = lignesPanier.find(
                          (l) => String(l.id_article) === String(artId)
                        );
                        const qteDansDoc = ligneDoc ? Number(ligneDoc.quantite || 0) : null;
                        const estEpuise = stockActuel <= 0 && ongletPrincipal !== 'ACHATS';
                        const designationComplete = art.Designation || art.designation || '';
                        return (
                          <button
                            key={artId}
                            type="button"
                            onClick={() =>
                              !enTrainDeSauvegarder && selectionnerArticleEtFocusQte(art)
                            }
                            className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer flex flex-col justify-between gap-2 shadow-2xs ${
                              estEpuise
                                ? 'bg-slate-100 border-slate-200 opacity-65'
                                : 'bg-white border-slate-200 hover:border-orange-500 hover:bg-orange-50/40'
                            }`}
                          >
                            <span className="font-black text-xs sm:text-sm text-slate-900 uppercase break-words whitespace-normal leading-snug">
                              {designationComplete}
                            </span>
                            <span className="font-black text-xs text-slate-700 shrink-0">
                              Stock :{' '}
                              <strong
                                className={stockActuel <= 0 ? 'text-rose-600' : 'text-emerald-700'}
                              >
                                {stockActuel}
                              </strong>
                              {qteDansDoc !== null && (
                                <span className="ml-2 text-orange-700">
                                  (Dans doc : <strong>{qteDansDoc}</strong>)
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

            <div className="flex-1 flex flex-col justify-between bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm space-y-2.5 p-3">
              <div className="flex-1 overflow-auto border border-slate-800 rounded-xl flex flex-col">
                {ongletPrincipal === 'ACHATS' && estModeBoutique ? (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900 text-white uppercase text-[10px] font-black tracking-wider sticky top-0">
                      <tr>
                        <th className="p-2.5 w-[8%] text-center">#</th>
                        <th className="p-2.5 w-[42%]">DÉSIGNATION</th>
                        <th className="p-2.5 w-[15%] text-center">QTÉ</th>
                        <th className="p-2.5 w-[15%] text-right">P.U.</th>
                        <th className="p-2.5 w-[20%] text-right">TOTAL</th>
                        {!estDocumentVerrouilleLectureSeule && (
                          <th className="p-2.5 w-[10%] text-center">ACT</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs font-bold text-slate-900">
                      {lignesPanier.length === 0 ? (
                        <tr>
                          <td
                            colSpan={!estDocumentVerrouilleLectureSeule ? 6 : 5}
                            className="p-10 text-center text-slate-400 font-medium italic"
                          >
                            Aucun article ajouté.
                          </td>
                        </tr>
                      ) : (
                        lignesPanier.map((ligne, index) => (
                          <tr
                            key={index}
                            onClick={() => {
                              if (!enTrainDeSauvegarder && !estDocumentVerrouilleLectureSeule) {
                                modifierLignePanier(ligne);
                              }
                            }}
                            className={`transition ${
                              !estDocumentVerrouilleLectureSeule
                                ? 'hover:bg-orange-50/70 cursor-pointer'
                                : ''
                            }`}
                          >
                            <td className="p-2.5 text-center text-slate-500">{index + 1}</td>
                            <td className="p-2.5 font-black uppercase text-slate-900 truncate">
                              {ligne.designation}
                            </td>
                            <td className="p-2.5 text-center font-black text-emerald-600">
                              {ligne.quantite}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-slate-700">
                              {Number(ligne.prix_unitaire || 0).toLocaleString()}
                            </td>
                            <td className="p-2.5 text-right font-mono font-black text-slate-900">
                              {Number(ligne.montant_total || 0).toLocaleString()}
                            </td>
                            {!estDocumentVerrouilleLectureSeule && (
                              <td className="p-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  disabled={enTrainDeSauvegarder}
                                  onClick={() =>
                                    setLignesPanier(lignesPanier.filter((_, i) => i !== index))
                                  }
                                  className="p-1 bg-slate-100 hover:bg-rose-100 rounded-lg text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  🗑️
                                </button>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900 text-white uppercase text-[10px] font-black tracking-wider sticky top-0">
                      <tr>
                        <th className="p-2.5 w-[10%] text-center">#</th>
                        <th className="p-2.5 w-[60%]">DÉSIGNATION</th>
                        <th className="p-2.5 w-[20%] text-center">QTÉ</th>
                        {!estDocumentVerrouilleLectureSeule && (
                          <th className="p-2.5 w-[10%] text-center">ACT</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs font-bold text-slate-900">
                      {lignesPanier.length === 0 ? (
                        <tr>
                          <td
                            colSpan={!estDocumentVerrouilleLectureSeule ? 4 : 3}
                            className="p-10 text-center text-slate-400 font-medium italic"
                          >
                            Aucun article ajouté.
                          </td>
                        </tr>
                      ) : (
                        lignesPanier.map((ligne, index) => (
                          <tr
                            key={index}
                            onClick={() => {
                              if (!enTrainDeSauvegarder && !estDocumentVerrouilleLectureSeule) {
                                modifierLignePanier(ligne);
                              }
                            }}
                            className={`transition ${
                              !estDocumentVerrouilleLectureSeule
                                ? 'hover:bg-orange-50/70 cursor-pointer'
                                : ''
                            }`}
                          >
                            <td className="p-2.5 text-center text-slate-500">{index + 1}</td>
                            <td className="p-2.5 font-black uppercase text-slate-900 truncate">
                              {ligne.designation}
                            </td>
                            <td className="p-2.5 text-center font-black text-emerald-600">
                              {ligne.quantite}
                            </td>
                            {!estDocumentVerrouilleLectureSeule && (
                              <td className="p-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  disabled={enTrainDeSauvegarder}
                                  onClick={() =>
                                    setLignesPanier(lignesPanier.filter((_, i) => i !== index))
                                  }
                                  className="p-1 bg-slate-100 hover:bg-rose-100 rounded-lg text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  🗑️
                                </button>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}
              </div>

              {ongletPrincipal === 'ACHATS' && estModeBoutique && lignesPanier.length > 0 && (
                <div className="bg-emerald-50/60 border border-emerald-200 p-2.5 rounded-xl flex flex-wrap justify-between items-center gap-2 text-xs shrink-0">
                  <div className="font-black text-emerald-900 flex items-center gap-1.5">
                    <span>NET :</span>
                    <span className="font-mono text-emerald-700 text-xs">
                      {montantTotalFacture.toLocaleString()} FCFA
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                      <span className="font-extrabold text-slate-700">Règlement :</span>
                      <button
                        type="button"
                        disabled={estDocumentVerrouilleLectureSeule}
                        onClick={() => setModalReglementOuvert(true)}
                        className="bg-white border border-emerald-400 px-2.5 py-1 rounded-lg font-black text-emerald-800 text-xs uppercase shadow-2xs flex items-center gap-1 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
                      >
                        <span>
                          💳{' '}
                          {statutReglement === 'SOLDE'
                            ? 'Soldé'
                            : statutReglement === 'AVANCE'
                              ? 'Avancé'
                              : 'Non payé'}
                        </span>
                        <span>▼</span>
                      </button>
                    </div>

                    <div className="text-right font-bold text-slate-700 text-[11px]">
                      Payé :{' '}
                      <strong className="text-emerald-700">
                        {Number(montantPayeAchat).toLocaleString()}
                      </strong>{' '}
                      | Reste :{' '}
                      <strong className="text-rose-600">
                        {resteAVerserFacture.toLocaleString()}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {modalReglementOuvert && !estDocumentVerrouilleLectureSeule && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
                  <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-5 space-y-4">
                    <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                      <h4 className="font-black text-slate-900 uppercase text-xs">
                        STATUT DU RÈGLEMENT
                      </h4>
                      <button
                        type="button"
                        onClick={() => setModalReglementOuvert(false)}
                        className="text-slate-400 font-bold text-sm cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="space-y-2">
                      {[
                        { id: 'SOLDE', libelle: 'Soldé' },
                        { id: 'AVANCE', libelle: 'Avancé' },
                        { id: 'NON_PAYE', libelle: 'Non payé' },
                      ].map((opt) => (
                        <div
                          key={opt.id}
                          onClick={() => {
                            setStatutReglement(opt.id);
                            if (opt.id === 'SOLDE') setMontantPayeAchat(montantTotalFacture);
                            if (opt.id === 'NON_PAYE') setMontantPayeAchat(0);
                            if (opt.id !== 'AVANCE') {
                              setModalReglementOuvert(false);
                            }
                          }}
                          className={`p-3 rounded-xl border cursor-pointer font-black text-xs uppercase flex justify-between items-center shadow-2xs ${
                            statutReglement === opt.id
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
                              : 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          <span>{opt.libelle}</span>
                          {statutReglement === opt.id && (
                            <span className="text-emerald-600">✓</span>
                          )}
                        </div>
                      ))}

                      {statutReglement === 'AVANCE' && (
                        <div className="pt-2 space-y-1">
                          <label className="block font-extrabold text-[10px] text-slate-700 uppercase">
                            Montant payé *
                          </label>
                          <input
                            type="number"
                            min="0"
                            max={montantTotalFacture}
                            value={montantPayeAchat}
                            onChange={(e) =>
                              setMontantPayeAchat(Math.min(montantTotalFacture, Number(e.target.value)))
                            }
                            className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black text-emerald-700 text-center text-sm"
                            autoFocus
                          />
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setModalReglementOuvert(false)}
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase rounded-xl cursor-pointer"
                    >
                      OK
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-nowrap justify-between items-center pt-1.5 gap-1.5 overflow-x-auto whitespace-nowrap text-[11px] shrink-0">
                <div className="shrink-0">
                  {verifierDroitSuppressionEffectif() && (
                    <button
                      type="button"
                      disabled={enTrainDeSauvegarder || licenceExpiree}
                      onClick={supprimerDocumentActuel}
                      className="bg-white hover:bg-rose-50 text-rose-600 border border-rose-300 font-black px-2.5 py-1.5 rounded-lg text-[11px] uppercase transition shadow-2xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Supprimer
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 font-extrabold text-slate-700 shrink-0 text-center">
                  <span>
                    Lignes: <strong className="text-slate-900">{lignesPanier.length}</strong>
                  </span>
                  <span>
                    Pièces:{' '}
                    <strong className="text-slate-900">
                      {lignesPanier.reduce((acc, l) => acc + Number(l.quantite || 0), 0)}
                    </strong>
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={enTrainDeSauvegarder}
                    onClick={() => window.print()}
                    className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-black px-2 py-1.5 rounded-lg text-[11px] uppercase transition shadow-2xs cursor-pointer"
                  >
                    🖨️
                  </button>

                  {!licenceExpiree &&
                    ((mouvementEnEditionId && peutModifierTable) ||
                      (!mouvementEnEditionId && peutCreerTable)) && (
                      <button
                        type="button"
                        onClick={validerDocumentMouvement}
                        disabled={
                          lignesPanier.length === 0 ||
                          enTrainDeSauvegarder ||
                          licenceExpiree ||
                          (mouvementEnEditionId ? !documentModifie : false)
                        }
                        className={`font-black px-3 py-1.5 rounded-lg text-[11px] uppercase transition shadow-md cursor-pointer ${
                          lignesPanier.length > 0 &&
                          !enTrainDeSauvegarder &&
                          !licenceExpiree &&
                          (mouvementEnEditionId ? documentModifie : true)
                            ? 'bg-slate-200 hover:bg-slate-300 text-slate-900 border border-slate-300'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
                        }`}
                      >
                        {enTrainDeSauvegarder
                          ? 'Enreg...'
                          : mouvementEnEditionId
                            ? '✅ Mettre à jour'
                            : '✅ Valider'}
                      </button>
                    )}
                </div>
              </div>
            </div>
          </div>
        )}

      {modeAffichage === 'LISTE_DOCS' && (
        <div className="flex-1 flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm space-y-2.5 p-3">
          {licenceExpiree && (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase shrink-0">
              🔒 Licence expirée : consultation active, création / modification / suppression désactivées.
            </div>
          )}

          <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center text-xs shrink-0">
            <span className="font-extrabold uppercase text-slate-800">
              {ongletPrincipal === 'ACHATS'
                ? 'Achats Enregistrés'
                : 'Mouvements Enregistrés'}{' '}
              ({documentsAffiches.length} / {documentsTries.length})
            </span>
            <span
              className={`${ongletPrincipal === 'ACHATS' ? 'bg-emerald-100 text-emerald-800' : 'bg-orange-100 text-orange-800'} px-2 py-0.5 rounded-lg font-black`}
            >
              {documentsTries.length}
            </span>
          </div>

          <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200 space-y-2 shrink-0">
            <div className="flex justify-between items-center">
              <span className="font-black text-xs text-slate-700 uppercase">
                🔍 FILTRER LES DOCUMENTS
              </span>
              {(filtreDateDebut || filtreDateFin || filtrePartenaire) && (
                <button
                  type="button"
                  onClick={() => {
                    setFiltreDateDebut('');
                    setFiltreDateFin('');
                    setFiltrePartenaire('');
                  }}
                  className="text-xs text-orange-600 font-bold underline cursor-pointer"
                >
                  Réinitialiser les filtres
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5 items-end">
              <div className="min-w-0">
                <label className="block text-[9px] font-bold text-slate-600 mb-0.5 truncate">
                  Début
                </label>
                <input
                  type="date"
                  value={filtreDateDebut}
                  onChange={(e) => setFiltreDateDebut(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl p-1.5 font-bold text-slate-800 text-[11px] shadow-2xs truncate"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[9px] font-bold text-slate-600 mb-0.5 truncate">
                  Fin
                </label>
                <input
                  type="date"
                  value={filtreDateFin}
                  onChange={(e) => setFiltreDateFin(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl p-1.5 font-bold text-slate-800 text-[11px] shadow-2xs truncate"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[9px] font-bold text-slate-600 mb-0.5 truncate">
                  {libelleTiers}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setRechercheFiltreModal('');
                    setModalFiltrePartenaireOuvert(true);
                  }}
                  className="w-full bg-white border border-slate-300 rounded-xl p-1.5 font-bold text-slate-800 text-[11px] text-left truncate flex justify-between items-center shadow-2xs cursor-pointer"
                >
                  <span className="truncate">
                    {filtrePartenaire
                      ? depots.find((d) => String(d.id) === String(filtrePartenaire))
                          ?.nom_depot || filtrePartenaire
                      : 'Tous'}
                  </span>
                  <span className="text-slate-400 shrink-0 ml-0.5">🔍</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-white uppercase text-[10px] font-black tracking-wider sticky top-0">
                <tr>
                  <th
                    onClick={() => gererTri('date')}
                    className="p-2.5 cursor-pointer hover:bg-slate-800 transition"
                  >
                    Date
                  </th>
                  <th
                    onClick={() => gererTri('numeroDoc')}
                    className="p-2.5 cursor-pointer hover:bg-slate-800 transition"
                  >
                    N° DOC
                  </th>
                  <th
                    onClick={() => gererTri('motifSaisi')}
                    className="p-2.5 cursor-pointer hover:bg-slate-800 transition"
                  >
                    MOTIF
                  </th>
                  <th
                    onClick={() => gererTri('partenaireNom')}
                    className="p-2.5 cursor-pointer hover:bg-slate-800 transition"
                  >
                    {libelleTiers.toUpperCase()}
                  </th>
                  {!estModeBoutique && <th className="p-2.5">LIVREUR</th>}
                  <th
                    onClick={() => gererTri('operateur')}
                    className="p-2.5 cursor-pointer hover:bg-slate-800 transition"
                  >
                    USER
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-bold text-slate-900">
                {documentsAffiches.length === 0 ? (
                  <tr>
                    <td
                      colSpan={!estModeBoutique ? '6' : '5'}
                      className="p-10 text-center text-slate-400 font-medium"
                    >
                      Aucun document trouvé.
                    </td>
                  </tr>
                ) : (
                  documentsAffiches.map((doc, idx) => (
                    <tr
                      key={idx}
                      onClick={() => ouvrirDocumentDepuisListe(doc.numeroDocBrut)}
                      className="transition hover:bg-orange-50/70 cursor-pointer"
                    >
                      <td className="p-2.5 font-mono font-bold text-slate-800 whitespace-nowrap">
                        {new Date(doc.date).toLocaleDateString('fr-FR')}
                      </td>
                      <td
                        className={`p-2.5 font-mono font-black whitespace-nowrap ${ongletPrincipal === 'ACHATS' ? 'text-emerald-700' : 'text-orange-600'}`}
                      >
                        {doc.numeroDoc}
                      </td>
                      <td
                        className="p-2.5 font-bold text-slate-700 uppercase truncate max-w-[200px]"
                        title={doc.motifSaisi}
                      >
                        {doc.motifSaisi || '-'}
                      </td>
                      <td
                        className="p-2.5 font-bold text-slate-700 truncate max-w-[150px]"
                        title={doc.partenaireNom}
                      >
                        {doc.partenaireNom}
                      </td>
                      {!estModeBoutique && (
                        <td
                          className="p-2.5 font-extrabold text-blue-800 truncate max-w-[130px]"
                          title={doc.livreurNom}
                        >
                          {doc.livreurNom || '-'}
                        </td>
                      )}
                      <td
                        className="p-2.5 font-extrabold uppercase text-slate-900 truncate max-w-[120px]"
                        title={doc.operateur}
                      >
                        {doc.operateur}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {limiteDocuments < documentsTries.length && (
            <div className="text-center pt-1.5 shrink-0">
              <button
                type="button"
                disabled={enTrainDeSauvegarder}
                onClick={() => setLimiteDocuments((prev) => prev + 20)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold px-3 py-2 rounded-xl text-xs w-full transition cursor-pointer"
              >
                📥 Charger plus de documents ({documentsTries.length - limiteDocuments} restants)
              </button>
            </div>
          )}
        </div>
      )}

      {modalFiltrePartenaireOuvert && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-3 p-5">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h4 className="font-black text-slate-900 uppercase text-xs">
                FILTRER PAR {libelleTiers.toUpperCase()}
              </h4>
              <button
                type="button"
                onClick={() => setModalFiltrePartenaireOuvert(false)}
                className="text-slate-400 font-black text-sm p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <input
              type="text"
              value={rechercheFiltreModal}
              onChange={(e) => setRechercheFiltreModal(e.target.value.toUpperCase())}
              placeholder="RECHERCHER..."
              autoFocus
              className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-black text-xs"
            />
            <div className="max-h-[350px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div
                onClick={() => {
                  setFiltrePartenaire('');
                  setModalFiltrePartenaireOuvert(false);
                }}
                className="col-span-2 p-3.5 rounded-xl border border-slate-200 hover:bg-orange-50 cursor-pointer font-bold text-slate-500 text-xs text-center"
              >
                Tous les {libelleTiers.toLowerCase()}s
              </div>
              {depotsFiltresAutorises
                .filter((d) => (d.nom_depot || '').toUpperCase().includes(rechercheFiltreModal))
                .map((d) => (
                  <div
                    key={d.id}
                    onClick={() => {
                      setFiltrePartenaire(d.id);
                      setModalFiltrePartenaireOuvert(false);
                    }}
                    className="p-3.5 rounded-xl border border-slate-200 hover:bg-orange-50 cursor-pointer font-black text-xs text-slate-900 uppercase truncate"
                  >
                    {d.nom_depot || d.nom}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {modalAdminOverrideOuvert && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-6 space-y-4">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-orange-100 text-orange-600 text-xl font-black">
              🔒
            </div>
            <div className="space-y-1 text-center">
              <h3 className="font-black text-slate-900 text-sm uppercase">
                Autorisation Administrateur
              </h3>
              <p className="text-slate-600 font-medium text-xs leading-relaxed">
                Veuillez saisir les identifiants d&apos;un compte Administrateur ou Super Admin
                ({EMAIL_COMPTE_MAITRE}) pour modifier un document à date antérieure.
              </p>
            </div>
            <div className="space-y-3 pt-2">
              <div>
                <label className="block font-extrabold text-[10px] text-slate-700 uppercase mb-1">
                  E-mail Admin *
                </label>
                <input
                  type="email"
                  value={adminEmailSaisi}
                  onChange={(e) => setAdminEmailSaisi(e.target.value)}
                  placeholder="stephs7352@gmail.com"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-bold text-slate-900 text-xs"
                  autoFocus
                />
              </div>
              <div>
                <label className="block font-extrabold text-[10px] text-slate-700 uppercase mb-1">
                  Mot de passe *
                </label>
                <input
                  type="password"
                  value={adminPasswordSaisi}
                  onChange={(e) => setAdminPasswordSaisi(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-bold text-slate-900 text-xs"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') verifierIdentifiantsAdmin();
                  }}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModalAdminOverrideOuvert(false);
                  setAdminOverrideCallback(null);
                }}
                className="py-3 px-4 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black text-xs uppercase rounded-xl transition cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={enTrainDeSauvegarder}
                onClick={verifierIdentifiantsAdmin}
                className="py-3 px-4 bg-orange-600 hover:bg-orange-700 text-white font-black text-xs uppercase rounded-xl transition shadow-md cursor-pointer disabled:opacity-70"
              >
                {enTrainDeSauvegarder ? 'Vérification...' : 'Valider'}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalMessage && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-6 space-y-4 text-center">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-orange-100 text-orange-600 text-xl font-black">
              {modalMessage.type === 'succès' ? '✅' : modalMessage.type === 'erreur' ? '⚠️' : 'ℹ️'}
            </div>
            <div className="space-y-1">
              <h3 className="font-black text-slate-900 text-sm uppercase">{modalMessage.titre}</h3>
              <p className="text-slate-600 font-medium text-xs leading-relaxed">
                {modalMessage.texte}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalMessage(null)}
              className="w-full py-3 px-4 bg-orange-600 hover:bg-orange-700 text-white font-black text-xs uppercase rounded-xl transition shadow-md cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {modalConfirmation && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-6 space-y-4 text-center">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-orange-100 text-orange-600 text-xl font-black">
              ❓
            </div>
            <div className="space-y-1">
              <h3 className="font-black text-slate-900 text-sm uppercase">
                {modalConfirmation.titre}
              </h3>
              <p className="text-slate-600 font-medium text-xs leading-relaxed">
                {modalConfirmation.texte}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (modalConfirmation.onCancel) modalConfirmation.onCancel();
                  else setModalConfirmation(null);
                }}
                className="py-3 px-4 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black text-xs uppercase rounded-xl transition cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={modalConfirmation.onConfirm}
                className="py-3 px-4 bg-orange-600 hover:bg-orange-700 text-white font-black text-xs uppercase rounded-xl transition shadow-md cursor-pointer"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}