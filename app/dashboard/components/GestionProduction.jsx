'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const UNITES_DISPONIBLES = ['UNITE', 'KG', 'G', 'L', 'ML', 'BOUTEILLE', 'SACHET', 'PIECE'];

const estErreurTableManquante = (err) => {
  const msg = String(err?.message || err || '').toLowerCase();
  const code = String(err?.code || '').toUpperCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('schema cache') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
};

const formaterQuantiteMouvement = (val) => {
  const n = Number(val || 0);
  if (n <= 0) return 0;
  return Math.max(1, Math.round(n));
};

const lireStorageSecurise = (cle, fallback) => {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(cle);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const ecrireStorageSecurise = (cle, valeur) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(cle, JSON.stringify(valeur));
  } catch {}
};

export default function GestionProduction({ entrepriseId = '4TS-290136' }) {
  const obtenirModuleActuel = () => {
    if (typeof window !== 'undefined') {
      return (
        localStorage.getItem('module_actif') ||
        localStorage.getItem('moduleActif') ||
        'BOUTIQUE'
      ).toUpperCase();
    }
    return 'BOUTIQUE';
  };

  const moduleActuel = obtenirModuleActuel();
  const estBoutique = moduleActuel === 'BOUTIQUE';

  const cleCacheArticles = `articles_${entrepriseId}_${moduleActuel}`;
  const cleCacheDepots = `depots_${entrepriseId}_${moduleActuel}`;
  const cleCacheFamilles = `cache_familles_${entrepriseId}_${moduleActuel}`;
  const cleCacheMouvements = `mouvements_stock_${entrepriseId}_${moduleActuel}`;
  const cleCacheFiches = `fiches_production_${entrepriseId}_${moduleActuel}`;
  const cleCacheLignesFiches = `lignes_fiches_production_${entrepriseId}_${moduleActuel}`;
  const cleCacheLignesParProduit = `lignes_nomenclatures_par_produit_${entrepriseId}_${moduleActuel}`;
  const cleCacheHistoriqueProd = `productions_${entrepriseId}_${moduleActuel}`;
  const cleCacheRolesArticles = `roles_articles_prod_${entrepriseId}_${moduleActuel}`;

  const obtenirOperateur = () => {
    if (typeof window === 'undefined') return 'DC KTS';
    try {
      const raw =
        localStorage.getItem('utilisateur_connecte') ||
        localStorage.getItem('utilisateurConnecte');
      if (raw) {
        const parsed = JSON.parse(raw);
        const nom = parsed?.nom_complet || parsed?.nom || parsed?.name;
        if (nom && String(nom).trim()) return String(nom).trim().toUpperCase();
      }
    } catch {}
    return (localStorage.getItem('operateur') || 'ZOA ABATE KATY').toUpperCase();
  };

  // 'LANCER' | 'FICHES' | 'ROLES_ARTICLES' | 'HISTORIQUE'
  const [onglet, setOnglet] = useState('LANCER');
  const [articles, setArticles] = useState([]);
  const [depots, setDepots] = useState([]);
  const [familles, setFamilles] = useState([]);
  const [mouvements, setMouvements] = useState([]);
  const [fiches, setFiches] = useState([]);
  const [lignesFichesMap, setLignesFichesMap] = useState({});
  const [lignesParProduitMap, setLignesParProduitMap] = useState({});
  const [productionsHist, setProductionsHist] = useState([]);

  // Qualification explicite : { [id_article]: 'PRODUCTION' | 'INGREDIENT' | 'MIXTE' | 'NEGOCE' }
  const [rolesArticlesMap, setRolesArticlesMap] = useState({});
  const [filtreRoleVue, setFiltreRoleVue] = useState('TOUS');
  const [rechercheArticleRole, setRechercheArticleRole] = useState('');
  const [articleOuvertId, setArticleOuvertId] = useState(null);

  // Modale d'actions sur une nomenclature cliquée
  const [ficheActionModaleId, setFicheActionModaleId] = useState(null);
  const [afficherDetailsDansModale, setAfficherDetailsDansModale] = useState(false);

  const [chargement, setChargement] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Modales de sélection
  const [modaleSelection, setModaleSelection] = useState(null);
  const [rechercheModale, setRechercheModale] = useState('');

  // --- État onglet FICHES ---
  const [ficheEnEditionId, setFicheEnEditionId] = useState(null);
  const [produitFicheId, setProduitFicheId] = useState('');
  const [quantiteBaseFiche, setQuantiteBaseFiche] = useState(1);
  const [chargesAdditionnellesFiche, setChargesAdditionnellesFiche] = useState(0);
  const [ingredientSelectionneId, setIngredientSelectionneId] = useState('');
  const [quantiteIngredientSaisie, setQuantiteIngredientSaisie] = useState(1);
  const [uniteIngredientSaisie, setUniteIngredientSaisie] = useState('UNITE');
  const [ingredientsFiche, setIngredientsFiche] = useState([]);

  // --- État onglet LANCER ---
  const [ficheChoisieId, setFicheChoisieId] = useState('');
  const [depotMatieresPremieresId, setDepotMatieresPremieresId] = useState('');
  const [depotDestinationId, setDepotDestinationId] = useState('');
  const [quantiteAProduire, setQuantiteAProduire] = useState(1);
  const [dateProduction, setDateProduction] = useState(new Date().toISOString().split('T')[0]);
  const [motifProduction, setMotifProduction] = useState('');

  const ouvrirModale = (typeModale) => {
    setRechercheModale('');
    setModaleSelection(typeModale);
  };

  const fermerModale = () => {
    setModaleSelection(null);
    setRechercheModale('');
  };

  const getIdArticle = (a) => String(a?.id_article ?? a?.id ?? '');
  const getDesignation = (a) => a?.Designation || a?.designation || `Article #${getIdArticle(a)}`;
  const getPrixAchat = (a) => Number(a?.Prix_Achat ?? a?.prix_achat ?? 0);
  const getNomDepot = (d) => d?.nom_depot || d?.Nom_Depot || d?.nom || `Dépôt #${d?.id}`;

  const sauvegarderNomenclaturesFiges = useCallback(
    (fichesList, lignesByFiche, lignesByProd) => {
      setFiches(fichesList);
      setLignesFichesMap(lignesByFiche);
      setLignesParProduitMap(lignesByProd);

      localSync?.sauvegarderDonneesLocales?.(cleCacheFiches, fichesList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheLignesFiches, lignesByFiche);
      localSync?.sauvegarderDonneesLocales?.(cleCacheLignesParProduit, lignesByProd);

      ecrireStorageSecurise(cleCacheFiches, fichesList);
      ecrireStorageSecurise(cleCacheLignesFiches, lignesByFiche);
      ecrireStorageSecurise(cleCacheLignesParProduit, lignesByProd);
    },
    [cleCacheFiches, cleCacheLignesFiches, cleCacheLignesParProduit]
  );

  // Récupère les lignes d'une fiche de manière fiable (par id_fiche puis par id_article_produit)
  const getLignesPourFiche = useCallback(
    (fiche) => {
      if (!fiche) return [];
      const fid = String(fiche.id);
      const prodKey = String(fiche.id_article_produit ?? '');

      if (Array.isArray(lignesFichesMap[fid]) && lignesFichesMap[fid].length > 0) {
        return lignesFichesMap[fid];
      }
      if (
        prodKey &&
        Array.isArray(lignesParProduitMap[prodKey]) &&
        lignesParProduitMap[prodKey].length > 0
      ) {
        return lignesParProduitMap[prodKey];
      }
      return [];
    },
    [lignesFichesMap, lignesParProduitMap]
  );

  const getRoleArticle = useCallback(
    (article) => {
      const id = getIdArticle(article);
      if (rolesArticlesMap[id]) return rolesArticlesMap[id];

      const famId = String(article?.Famille ?? article?.famille ?? '');
      const famObj = familles.find((f) => String(f.id) === famId);
      const nomFam = String(famObj?.nom_famille || famObj?.Nom_Famille || '').toUpperCase();

      if (
        nomFam.includes('MATIERE') ||
        nomFam.includes('MATIÈRE') ||
        nomFam.includes('INGREDIENT') ||
        nomFam.includes('INGRÉDIENT')
      ) {
        return 'INGREDIENT';
      }

      if (
        nomFam.includes('BOISSON') ||
        nomFam.includes('BIERE') ||
        nomFam.includes('BIÈRE') ||
        nomFam.includes('POISSON') ||
        nomFam.includes('NEGOCE') ||
        nomFam.includes('NÉGOCE') ||
        nomFam.includes('REVENTE')
      ) {
        return 'NEGOCE';
      }

      return 'PRODUCTION';
    },
    [rolesArticlesMap, familles]
  );

  const estArticleProductible = (role) => role === 'PRODUCTION' || role === 'MIXTE';

  const deduplicaterFichesParProduit = useCallback(
    (listeFiches, lignesActuelles = {}, lignesProduitActuelles = {}) => {
      const tries = [...(listeFiches || [])].sort(
        (a, b) =>
          new Date(b.updated_at || b.created_at || 0) -
          new Date(a.updated_at || a.created_at || 0)
      );
      const parProduit = new Map();

      for (const f of tries) {
        const prodKey = String(f.id_article_produit ?? '');
        if (!prodKey) continue;
        if (!parProduit.has(prodKey)) {
          parProduit.set(prodKey, f);
        }
      }

      const fichesUniques = Array.from(parProduit.values());
      const lignesNettoyees = {};
      const lignesParProduitNettoyees = { ...lignesProduitActuelles };

      // Conserve les lignes existantes par id_article_produit
      for (const f of tries) {
        const fid = String(f.id);
        const prodKey = String(f.id_article_produit ?? '');
        const lignesDisponibles =
          Array.isArray(lignesActuelles[fid]) && lignesActuelles[fid].length > 0
            ? lignesActuelles[fid]
            : prodKey &&
                Array.isArray(lignesParProduitNettoyees[prodKey]) &&
                lignesParProduitNettoyees[prodKey].length > 0
              ? lignesParProduitNettoyees[prodKey]
              : [];

        if (prodKey && lignesDisponibles.length > 0) {
          if (
            !Array.isArray(lignesParProduitNettoyees[prodKey]) ||
            lignesParProduitNettoyees[prodKey].length === 0
          ) {
            lignesParProduitNettoyees[prodKey] = lignesDisponibles;
          }
        }
      }

      for (const f of fichesUniques) {
        const fid = String(f.id);
        const prodKey = String(f.id_article_produit ?? '');
        const lignesFinales =
          Array.isArray(lignesActuelles[fid]) && lignesActuelles[fid].length > 0
            ? lignesActuelles[fid]
            : prodKey && Array.isArray(lignesParProduitNettoyees[prodKey])
              ? lignesParProduitNettoyees[prodKey]
              : [];

        if (lignesFinales.length > 0) {
          lignesNettoyees[fid] = lignesFinales.map((l) => ({
            ...l,
            id_fiche: f.id,
          }));
          if (prodKey) {
            lignesParProduitNettoyees[prodKey] = lignesNettoyees[fid];
          }
        }
      }

      return {
        fichesUniques,
        lignesNettoyees,
        lignesParProduitNettoyees,
      };
    },
    []
  );

  const articlesProduitsFinis = useMemo(() => {
    return articles.filter((a) => estArticleProductible(getRoleArticle(a)));
  }, [articles, getRoleArticle]);

  const articlesIngredients = useMemo(() => {
    return articles.filter((a) => {
      const id = getIdArticle(a);
      if (produitFicheId && id === String(produitFicheId)) return false;
      const role = getRoleArticle(a);
      return role === 'INGREDIENT' || role === 'MIXTE';
    });
  }, [articles, getRoleArticle, produitFicheId]);

  const calculerStockDansDepot = useCallback(
    (articleId, depotId) => {
      if (!articleId || !depotId) return 0;
      const depotObj = depots.find((d) => String(d.id) === String(depotId));
      const nomDepotCible = depotObj ? getNomDepot(depotObj).trim().toUpperCase() : '';

      const matchDepot = (val) => {
        if (!val) return false;
        if (String(val) === String(depotId)) return true;
        if (nomDepotCible && String(val).trim().toUpperCase() === nomDepotCible) return true;
        return false;
      };

      let stock = 0;
      const flux = [...mouvements]
        .filter((m) => String(m.id_article) === String(articleId))
        .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));

      for (const m of flux) {
        const qte = Number(m.quantite || 0);
        const type = String(m.type_mouvement || '').toUpperCase();
        const estSource = matchDepot(m.id_depot_source);
        const estDest = matchDepot(m.id_depot_destination);

        if (type === 'INVENTAIRE' && (estSource || estDest)) {
          stock = qte;
        } else if (type === 'TRANSFERT') {
          if (estSource) stock -= qte;
          if (estDest) stock += qte;
        } else if (type === 'ENTREE_STOCK' || type === 'ENTREE' || type === 'APPROVISIONNEMENT') {
          if (estSource || estDest) stock += qte;
        } else if (type === 'SORTIE' || type === 'AVARIES') {
          if (estSource || estDest) stock -= qte;
        }
      }
      return Math.max(0, Number(stock.toFixed(4)));
    },
    [depots, mouvements]
  );

  const calculerStockGlobal = useCallback(
    (articleId, listeMouvements = mouvements) => {
      let stock = 0;
      const flux = [...listeMouvements]
        .filter((m) => String(m.id_article) === String(articleId))
        .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));

      for (const m of flux) {
        const q = Number(m.quantite || 0);
        const t = String(m.type_mouvement || '').toUpperCase();
        if (t === 'INVENTAIRE') {
          stock = q;
        } else if (t === 'TRANSFERT') {
          continue;
        } else if (t === 'SORTIE' || t === 'AVARIES') {
          stock -= q;
        } else {
          stock += q;
        }
      }
      return Math.max(0, Number(stock.toFixed(4)));
    },
    [mouvements]
  );

  const chargerTout = useCallback(async () => {
    if (!estBoutique) return;
    setChargement(true);
    try {
      const artLoc =
        localSync?.recupererDonneesLocales?.(cleCacheArticles) ??
        lireStorageSecurise(cleCacheArticles, []);
      const depLoc =
        localSync?.recupererDonneesLocales?.(cleCacheDepots) ??
        lireStorageSecurise(cleCacheDepots, []);
      const famLoc =
        localSync?.recupererDonneesLocales?.(cleCacheFamilles) ??
        lireStorageSecurise(cleCacheFamilles, []);
      const mouvLoc =
        localSync?.recupererDonneesLocales?.(cleCacheMouvements) ??
        lireStorageSecurise(cleCacheMouvements, []);
      const fichesLoc =
        localSync?.recupererDonneesLocales?.(cleCacheFiches) ??
        lireStorageSecurise(cleCacheFiches, []);
      const lignesLoc =
        localSync?.recupererDonneesLocales?.(cleCacheLignesFiches) ??
        lireStorageSecurise(cleCacheLignesFiches, {});
      const lignesProdLoc =
        localSync?.recupererDonneesLocales?.(cleCacheLignesParProduit) ??
        lireStorageSecurise(cleCacheLignesParProduit, {});
      const histLoc =
        localSync?.recupererDonneesLocales?.(cleCacheHistoriqueProd) ??
        lireStorageSecurise(cleCacheHistoriqueProd, []);
      const rolesLoc =
        localSync?.recupererDonneesLocales?.(cleCacheRolesArticles) ??
        lireStorageSecurise(cleCacheRolesArticles, {});

      const lignesLocalesObj = lignesLoc && typeof lignesLoc === 'object' ? lignesLoc : {};
      const lignesProdLocalesObj =
        lignesProdLoc && typeof lignesProdLoc === 'object' ? lignesProdLoc : {};

      if (Array.isArray(artLoc)) setArticles(artLoc);
      if (Array.isArray(depLoc)) setDepots(depLoc);
      if (Array.isArray(famLoc)) setFamilles(famLoc);
      if (Array.isArray(mouvLoc)) setMouvements(mouvLoc);

      const fichesInitiales = Array.isArray(fichesLoc) ? fichesLoc : [];
      if (fichesInitiales.length > 0 || Object.keys(lignesProdLocalesObj).length > 0) {
        const initRes = deduplicaterFichesParProduit(
          fichesInitiales,
          lignesLocalesObj,
          lignesProdLocalesObj
        );
        setFiches(initRes.fichesUniques);
        setLignesFichesMap(initRes.lignesNettoyees);
        setLignesParProduitMap(initRes.lignesParProduitNettoyees);
      }

      if (Array.isArray(histLoc)) setProductionsHist(histLoc);
      if (rolesLoc && typeof rolesLoc === 'object') setRolesArticlesMap(rolesLoc);

      const [resArt, resDep, resFam, resMouv, resFiches, resProd] = await Promise.all([
        supabase
          .from('articles_stock')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel),
        supabase
          .from('depots_stock')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel),
        supabase
          .from('familles_articles')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel),
        supabase
          .from('mouvements_stock')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel)
          .order('created_at', { ascending: false }),
        supabase
          .from('fiches_production')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel)
          .order('created_at', { ascending: false }),
        supabase
          .from('productions')
          .select('*')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel)
          .order('created_at', { ascending: false }),
      ]);

      const artList = Array.isArray(resArt.data) ? resArt.data : Array.isArray(artLoc) ? artLoc : [];
      const depList = Array.isArray(resDep.data) ? resDep.data : Array.isArray(depLoc) ? depLoc : [];
      const famList = Array.isArray(resFam.data) ? resFam.data : Array.isArray(famLoc) ? famLoc : [];
      const mouvList = Array.isArray(resMouv.data)
        ? resMouv.data
        : Array.isArray(mouvLoc)
          ? mouvLoc
          : [];

      const fichesDistanteDispo = !resFiches.error && Array.isArray(resFiches.data);
      const prodDistanteDispo = !resProd.error && Array.isArray(resProd.data);

      // Fusionne fiches distantes et locales sans écraser les fiches locales si le distant est vide
      let fichesBrutes = [];
      if (fichesDistanteDispo && resFiches.data.length > 0) {
        const mapParProd = new Map();
        for (const f of fichesInitiales) {
          if (f?.id_article_produit) mapParProd.set(String(f.id_article_produit), f);
        }
        for (const f of resFiches.data) {
          if (f?.id_article_produit) mapParProd.set(String(f.id_article_produit), f);
        }
        fichesBrutes = Array.from(mapParProd.values());
      } else {
        fichesBrutes = fichesInitiales;
      }

      const prodList =
        prodDistanteDispo && resProd.data.length > 0
          ? resProd.data
          : Array.isArray(histLoc) && histLoc.length > 0
            ? histLoc
            : prodDistanteDispo
              ? resProd.data
              : [];

      setArticles(artList);
      setDepots(depList);
      setFamilles(famList);
      setMouvements(mouvList);
      setProductionsHist(prodList);

      const rolesHydrates = {
        ...(rolesLoc && typeof rolesLoc === 'object' ? rolesLoc : {}),
      };
      for (const a of artList) {
        const id = getIdArticle(a);
        const roleDb = a?.role_production || a?.type_article_production || a?.categorie_production;
        if (roleDb) {
          rolesHydrates[id] = String(roleDb).toUpperCase();
        }
      }
      setRolesArticlesMap(rolesHydrates);
      localSync?.sauvegarderDonneesLocales?.(cleCacheRolesArticles, rolesHydrates);
      ecrireStorageSecurise(cleCacheRolesArticles, rolesHydrates);

      localSync?.sauvegarderDonneesLocales?.(cleCacheArticles, artList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheDepots, depList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheFamilles, famList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheMouvements, mouvList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheHistoriqueProd, prodList);

      ecrireStorageSecurise(cleCacheArticles, artList);
      ecrireStorageSecurise(cleCacheDepots, depList);
      ecrireStorageSecurise(cleCacheFamilles, famList);
      ecrireStorageSecurise(cleCacheMouvements, mouvList);
      ecrireStorageSecurise(cleCacheHistoriqueProd, prodList);

      const depotMP = depList.find(
        (d) =>
          getNomDepot(d).toUpperCase().includes('MATIERE') ||
          getNomDepot(d).toUpperCase().includes('MATIÈRE')
      );
      const depotPrincipal =
        depList.find((d) => String(d.id) !== String(depotMP?.id)) || depList[0];

      if (depotMP) {
        setDepotMatieresPremieresId((prev) => prev || String(depotMP.id));
      }
      if (depotPrincipal) {
        setDepotDestinationId((prev) => prev || String(depotPrincipal.id));
      }

      const lignesFusionnees = { ...lignesLocalesObj };
      const lignesProdFusionnees = { ...lignesProdLocalesObj };

      if (fichesDistanteDispo && fichesBrutes.length > 0) {
        const ficheIdsDistants = Array.from(
          new Set(
            [
              ...(resFiches.data || []).map((f) => f.id),
              ...fichesBrutes.map((f) => f.id),
            ].filter(Boolean)
          )
        );

        if (ficheIdsDistants.length > 0) {
          const { data: lignesData, error: errLignes } = await supabase
            .from('lignes_fiche_production')
            .select('*')
            .in('id_fiche', ficheIdsDistants);

          if (!errLignes && Array.isArray(lignesData) && lignesData.length > 0) {
            const remoteByFiche = {};
            for (const l of lignesData) {
              const key = String(l.id_fiche);
              if (!remoteByFiche[key]) remoteByFiche[key] = [];
              remoteByFiche[key].push(l);
            }

            for (const key of Object.keys(remoteByFiche)) {
              if (remoteByFiche[key].length > 0) {
                lignesFusionnees[key] = remoteByFiche[key];
                const ficheCorrespondante = fichesBrutes.find(
                  (f) => String(f.id) === String(key)
                );
                if (ficheCorrespondante?.id_article_produit) {
                  lignesProdFusionnees[String(ficheCorrespondante.id_article_produit)] =
                    remoteByFiche[key];
                }
              }
            }
          }
        }
      }

      const { fichesUniques, lignesNettoyees, lignesParProduitNettoyees } =
        deduplicaterFichesParProduit(fichesBrutes, lignesFusionnees, lignesProdFusionnees);

      sauvegarderNomenclaturesFiges(
        fichesUniques,
        lignesNettoyees,
        lignesParProduitNettoyees
      );

      if (
        (resFiches.error && !estErreurTableManquante(resFiches.error)) ||
        (resProd.error && !estErreurTableManquante(resProd.error))
      ) {
        const errMsg = resFiches.error?.message || resProd.error?.message;
        setFeedback({ type: 'erreur', texte: 'Erreur chargement : ' + errMsg });
      }
    } catch (err) {
      setFeedback({ type: 'erreur', texte: 'Erreur chargement : ' + err.message });
    } finally {
      setChargement(false);
    }
  }, [
    estBoutique,
    entrepriseId,
    moduleActuel,
    cleCacheArticles,
    cleCacheDepots,
    cleCacheFamilles,
    cleCacheMouvements,
    cleCacheFiches,
    cleCacheLignesFiches,
    cleCacheLignesParProduit,
    cleCacheHistoriqueProd,
    cleCacheRolesArticles,
    deduplicaterFichesParProduit,
    sauvegarderNomenclaturesFiges,
  ]);

  useEffect(() => {
    chargerTout();
  }, [chargerTout]);

  // Suivi en temps réel des mouvements de stock : .on(...) AVANT .subscribe()
  useEffect(() => {
    if (!estBoutique || !entrepriseId) return;

    const nomCanal = `prod-realtime-stock-${entrepriseId}-${moduleActuel}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    const canalMouv = supabase
      .channel(nomCanal)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'mouvements_stock',
          filter: `id_entreprise=eq.${entrepriseId}`,
        },
        async () => {
          try {
            const { data } = await supabase
              .from('mouvements_stock')
              .select('*')
              .eq('id_entreprise', entrepriseId)
              .eq('module', moduleActuel)
              .order('created_at', { ascending: false });
            if (Array.isArray(data)) {
              setMouvements(data);
              localSync?.sauvegarderDonneesLocales?.(cleCacheMouvements, data);
              ecrireStorageSecurise(cleCacheMouvements, data);
            }
          } catch {}
        }
      )
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(canalMouv);
      } catch {}
    };
  }, [estBoutique, entrepriseId, moduleActuel, cleCacheMouvements]);

  const libelleRole = (role) => {
    if (role === 'PRODUCTION') return 'À produire';
    if (role === 'INGREDIENT') return 'Ingrédient';
    if (role === 'MIXTE') return 'Mixte';
    return 'Achat / Revente';
  };

  const definirRoleArticle = async (article, nouveauRole) => {
    const id = getIdArticle(article);
    const maj = { ...rolesArticlesMap, [id]: nouveauRole };
    setRolesArticlesMap(maj);
    localSync?.sauvegarderDonneesLocales?.(cleCacheRolesArticles, maj);
    ecrireStorageSecurise(cleCacheRolesArticles, maj);

    if (!estArticleProductible(nouveauRole) && String(articleOuvertId) === id) {
      setArticleOuvertId(null);
    }

    try {
      await supabase
        .from('articles_stock')
        .update({ role_production: nouveauRole })
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .or(`id.eq.${id},id_article.eq.${id}`);
    } catch {}

    setFeedback({
      type: 'succes',
      texte: `"${getDesignation(article)}" défini comme : ${libelleRole(nouveauRole)}.`,
    });
  };

  const chargerFicheDansFormulaire = (fiche, lignesFicheCourante) => {
    const lignesSource =
      Array.isArray(lignesFicheCourante) && lignesFicheCourante.length > 0
        ? lignesFicheCourante
        : getLignesPourFiche(fiche);

    setFicheEnEditionId(fiche.id);
    setProduitFicheId(String(fiche.id_article_produit));
    setQuantiteBaseFiche(fiche.quantite_base || 1);
    setChargesAdditionnellesFiche(fiche.charges_additionnelles || 0);
    const lignes = lignesSource.map((l) => {
      const aIng = articles.find((x) => getIdArticle(x) === String(l.id_article_ingredient));
      return {
        id_article_ingredient: String(l.id_article_ingredient),
        designation: aIng
          ? getDesignation(aIng)
          : l.designation || `Ingrédient #${l.id_article_ingredient}`,
        quantite_ingredient: Number(l.quantite_ingredient || 0),
        unite: l.unite || 'UNITE',
        prix_achat: aIng ? getPrixAchat(aIng) : Number(l.prix_achat || 0),
      };
    });
    setIngredientsFiche(lignes);
    setFicheActionModaleId(null);
    setAfficherDetailsDansModale(false);
    setOnglet('FICHES');
  };

  const supprimerNomenclature = async (fiche) => {
    if (!fiche) return;
    setEnCours(true);
    setFeedback(null);
    try {
      const fid = fiche.id;
      const prodKey = String(fiche.id_article_produit ?? '');

      const { error: errDelLignes } = await supabase
        .from('lignes_fiche_production')
        .delete()
        .eq('id_fiche', fid);
      if (errDelLignes && !estErreurTableManquante(errDelLignes)) {
        throw errDelLignes;
      }

      const { error: errDelFiche } = await supabase
        .from('fiches_production')
        .delete()
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .eq('id_article_produit', prodKey);
      if (errDelFiche && !estErreurTableManquante(errDelFiche)) {
        throw errDelFiche;
      }

      const fichesMaj = fiches.filter((f) => String(f.id_article_produit) !== prodKey);
      const lignesMaj = { ...lignesFichesMap };
      for (const f of fiches) {
        if (String(f.id_article_produit) === prodKey) {
          delete lignesMaj[String(f.id)];
        }
      }
      const lignesProdMaj = { ...lignesParProduitMap };
      delete lignesProdMaj[prodKey];

      sauvegarderNomenclaturesFiges(fichesMaj, lignesMaj, lignesProdMaj);

      if (String(ficheChoisieId) === String(fid)) {
        setFicheChoisieId('');
      }
      if (String(ficheEnEditionId) === String(fid)) {
        setFicheEnEditionId(null);
        setProduitFicheId('');
        setIngredientsFiche([]);
      }

      setFicheActionModaleId(null);
      setAfficherDetailsDansModale(false);

      const artNom = getDesignation(
        articles.find((a) => getIdArticle(a) === prodKey) || { id: prodKey }
      );
      setFeedback({
        type: 'succes',
        texte: `Nomenclature de « ${artNom} » supprimée.`,
      });
    } catch (err) {
      setFeedback({ type: 'erreur', texte: 'Erreur suppression : ' + err.message });
    } finally {
      setEnCours(false);
    }
  };

  const resumeFicheSaisie = useMemo(() => {
    const totalIngredients = ingredientsFiche.reduce((acc, ing) => {
      const art = articles.find((a) => getIdArticle(a) === String(ing.id_article_ingredient));
      const pu = art ? getPrixAchat(art) : Number(ing.prix_achat || 0);
      return acc + Number(ing.quantite_ingredient || 0) * pu;
    }, 0);
    const frais = Number(chargesAdditionnellesFiche || 0);
    const coutTotal = totalIngredients + frais;
    const base = Math.max(1, Number(quantiteBaseFiche || 1));
    const coutUnitaire = coutTotal / base;
    return { coutTotal, coutUnitaire };
  }, [ingredientsFiche, chargesAdditionnellesFiche, quantiteBaseFiche, articles]);

  const ajouterIngredientALaFiche = () => {
    if (!ingredientSelectionneId) {
      setFeedback({ type: 'erreur', texte: 'Sélectionnez une matière première / ingrédient.' });
      return;
    }
    if (produitFicheId && String(ingredientSelectionneId) === String(produitFicheId)) {
      setFeedback({ type: 'erreur', texte: 'Un produit ne peut pas être son propre ingrédient.' });
      return;
    }
    const qte = Number(quantiteIngredientSaisie);
    if (isNaN(qte) || qte <= 0) {
      setFeedback({ type: 'erreur', texte: 'La quantité d’ingrédient doit être supérieure à 0.' });
      return;
    }

    const art = articles.find((a) => getIdArticle(a) === String(ingredientSelectionneId));
    if (!art) return;

    setFeedback(null);
    setIngredientsFiche((prev) => {
      const idx = prev.findIndex(
        (x) => String(x.id_article_ingredient) === String(ingredientSelectionneId)
      );
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = {
          ...copy[idx],
          quantite_ingredient: Number(copy[idx].quantite_ingredient) + qte,
          unite: uniteIngredientSaisie,
          prix_achat: getPrixAchat(art),
          designation: getDesignation(art),
        };
        return copy;
      }
      return [
        ...prev,
        {
          id_article_ingredient: getIdArticle(art),
          designation: getDesignation(art),
          quantite_ingredient: qte,
          unite: uniteIngredientSaisie,
          prix_achat: getPrixAchat(art),
        },
      ];
    });
    setQuantiteIngredientSaisie(1);
  };

  const enregistrerFicheProduction = async (e) => {
    e.preventDefault();
    if (!produitFicheId) {
      setFeedback({
        type: 'erreur',
        texte: 'Sélectionnez l’article à produire (plat, gâteau, produit fini).',
      });
      return;
    }
    if (ingredientsFiche.length === 0) {
      setFeedback({
        type: 'erreur',
        texte: 'Ajoutez au moins un ingrédient / matière première dans la nomenclature.',
      });
      return;
    }

    setEnCours(true);
    setFeedback(null);
    try {
      const maintenantIso = new Date().toISOString();
      const prodKey = String(produitFicheId);

      const fichesExistantesMemeProduit = fiches.filter(
        (f) => String(f.id_article_produit) === prodKey
      );
      const ficheCible =
        fiches.find((f) => String(f.id) === String(ficheEnEditionId)) ||
        fichesExistantesMemeProduit[0] ||
        null;

      const payloadFiche = {
        id_entreprise: entrepriseId,
        module: moduleActuel,
        id_article_produit: prodKey,
        quantite_base: Number(quantiteBaseFiche || 1),
        charges_additionnelles: Number(chargesAdditionnellesFiche || 0),
        cout_total_estime: resumeFicheSaisie.coutTotal,
        cout_unitaire_estime: resumeFicheSaisie.coutUnitaire,
        updated_at: maintenantIso,
      };

      let ficheId =
        ficheCible?.id || `FICHE-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
      let sauvegardeDistanteOk = false;

      if (ficheCible?.id) {
        const doublonsIds = fichesExistantesMemeProduit
          .map((f) => f.id)
          .filter((id) => String(id) !== String(ficheCible.id));

        if (doublonsIds.length > 0) {
          await supabase.from('lignes_fiche_production').delete().in('id_fiche', doublonsIds);
          await supabase.from('fiches_production').delete().in('id', doublonsIds);
        }

        const { error } = await supabase
          .from('fiches_production')
          .update(payloadFiche)
          .eq('id', ficheCible.id);

        if (!error) {
          await supabase
            .from('lignes_fiche_production')
            .delete()
            .eq('id_fiche', ficheCible.id);
          sauvegardeDistanteOk = true;
        } else if (!estErreurTableManquante(error)) {
          throw error;
        }
      } else {
        const { data: existDb } = await supabase
          .from('fiches_production')
          .select('id')
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel)
          .eq('id_article_produit', prodKey);

        if (Array.isArray(existDb) && existDb.length > 0) {
          ficheId = existDb[0].id;
          const extraIds = existDb.slice(1).map((r) => r.id);
          if (extraIds.length > 0) {
            await supabase.from('lignes_fiche_production').delete().in('id_fiche', extraIds);
            await supabase.from('fiches_production').delete().in('id', extraIds);
          }
          const { error: errUpd } = await supabase
            .from('fiches_production')
            .update(payloadFiche)
            .eq('id', ficheId);
          if (!errUpd) {
            await supabase.from('lignes_fiche_production').delete().eq('id_fiche', ficheId);
            sauvegardeDistanteOk = true;
          } else if (!estErreurTableManquante(errUpd)) {
            throw errUpd;
          }
        } else {
          const { data: inserted, error } = await supabase
            .from('fiches_production')
            .insert([{ ...payloadFiche, created_at: maintenantIso }])
            .select()
            .single();
          if (!error && inserted?.id) {
            ficheId = inserted.id;
            sauvegardeDistanteOk = true;
          } else if (error && !estErreurTableManquante(error)) {
            throw error;
          }
        }
      }

      const lignesPayload = ingredientsFiche.map((l, idx) => ({
        id: `${ficheId}-L${idx + 1}`,
        id_fiche: ficheId,
        id_article_ingredient: String(l.id_article_ingredient),
        designation: l.designation,
        quantite_ingredient: Number(l.quantite_ingredient),
        unite: l.unite || 'UNITE',
        prix_achat: Number(l.prix_achat || 0),
      }));

      if (sauvegardeDistanteOk) {
        const lignesInsertDb = lignesPayload.map(({ id, designation, prix_achat, ...rest }) => rest);
        const { error: errLignes } = await supabase
          .from('lignes_fiche_production')
          .insert(lignesInsertDb);
        if (errLignes && !estErreurTableManquante(errLignes)) {
          throw errLignes;
        }
      }

      const ficheEnregistree = {
        ...payloadFiche,
        id: ficheId,
        created_at: ficheCible?.created_at || maintenantIso,
      };

      const fichesSansDoublons = [
        ficheEnregistree,
        ...fiches.filter((f) => String(f.id_article_produit) !== prodKey),
      ];

      const lignesMaj = { ...lignesFichesMap };
      for (const f of fichesExistantesMemeProduit) {
        delete lignesMaj[String(f.id)];
      }
      lignesMaj[String(ficheId)] = lignesPayload;

      const lignesProdMaj = {
        ...lignesParProduitMap,
        [prodKey]: lignesPayload,
      };

      sauvegarderNomenclaturesFiges(fichesSansDoublons, lignesMaj, lignesProdMaj);

      const rolesMaj = {
        ...rolesArticlesMap,
        [prodKey]:
          rolesArticlesMap[prodKey] === 'INGREDIENT'
            ? 'MIXTE'
            : rolesArticlesMap[prodKey] || 'PRODUCTION',
      };
      setRolesArticlesMap(rolesMaj);
      localSync?.sauvegarderDonneesLocales?.(cleCacheRolesArticles, rolesMaj);
      ecrireStorageSecurise(cleCacheRolesArticles, rolesMaj);

      setFicheChoisieId(String(ficheId));

      setFicheEnEditionId(null);
      setProduitFicheId('');
      setQuantiteBaseFiche(1);
      setChargesAdditionnellesFiche(0);
      setIngredientsFiche([]);

      setFeedback({
        type: sauvegardeDistanteOk ? 'succes' : 'info',
        texte: ficheCible
          ? 'Nomenclature mise à jour et figée : les ingrédients sont conservés et protégés.'
          : 'Nomenclature figée et enregistrée. Les ingrédients restent rattachés et seront appliqués au lancement de la production.',
      });
    } catch (err) {
      setFeedback({ type: 'erreur', texte: 'Erreur nomenclature : ' + err.message });
    } finally {
      setEnCours(false);
    }
  };

  const simulationProduction = useMemo(() => {
    const fiche = fiches.find((f) => String(f.id) === String(ficheChoisieId));
    if (!fiche) {
      return {
        fiche: null,
        ratio: 0,
        lignes: [],
        coutTotal: 0,
        coutUnitaire: 0,
        manqueStock: false,
      };
    }

    const qteProd = Math.max(0, Number(quantiteAProduire || 0));
    const base = Math.max(1, Number(fiche.quantite_base || 1));
    const ratio = qteProd / base;
    const rawLignes = getLignesPourFiche(fiche);

    let manqueStock = false;
    let totalIngredients = 0;

    const lignesSimulees = rawLignes.map((l) => {
      const artIng = articles.find((a) => getIdArticle(a) === String(l.id_article_ingredient));
      const pu = artIng ? getPrixAchat(artIng) : Number(l.prix_achat || 0);
      const qteNecessaire = Number((Number(l.quantite_ingredient || 0) * ratio).toFixed(4));
      const stockDispoMP = calculerStockDansDepot(l.id_article_ingredient, depotMatieresPremieresId);
      const stockApresDestockage = Number((stockDispoMP - qteNecessaire).toFixed(4));
      const suffisant = stockDispoMP >= qteNecessaire;
      if (!suffisant) manqueStock = true;
      const coutLigne = qteNecessaire * pu;
      totalIngredients += coutLigne;

      return {
        id_article_ingredient: String(l.id_article_ingredient),
        designation: artIng
          ? getDesignation(artIng)
          : l.designation || `Ingrédient #${l.id_article_ingredient}`,
        unite: l.unite || 'UNITE',
        qteFiche: Number(l.quantite_ingredient || 0),
        qteNecessaire,
        stockDispoMP,
        stockApresDestockage,
        suffisant,
        pu,
        coutLigne,
      };
    });

    const fraisRatio = Number(fiche.charges_additionnelles || 0) * ratio;
    const coutTotal = totalIngredients + fraisRatio;
    const coutUnitaire = qteProd > 0 ? coutTotal / qteProd : 0;

    return { fiche, ratio, lignes: lignesSimulees, coutTotal, coutUnitaire, manqueStock };
  }, [
    ficheChoisieId,
    quantiteAProduire,
    fiches,
    getLignesPourFiche,
    articles,
    depotMatieresPremieresId,
    calculerStockDansDepot,
  ]);

  const executerProduction = async (e) => {
    e.preventDefault();
    if (enCours) return;

    if (!simulationProduction.fiche) {
      setFeedback({
        type: 'erreur',
        texte: 'Sélectionnez l’article à produire (sa nomenclature figée).',
      });
      return;
    }
    if (!depotMatieresPremieresId) {
      setFeedback({
        type: 'erreur',
        texte: 'Sélectionnez le dépôt des matières premières pour le déstockage.',
      });
      return;
    }
    if (!depotDestinationId) {
      setFeedback({
        type: 'erreur',
        texte: 'Sélectionnez le dépôt destination pour l’entrée du produit fini.',
      });
      return;
    }
    const qteProd = Number(quantiteAProduire);
    if (isNaN(qteProd) || qteProd <= 0) {
      setFeedback({ type: 'erreur', texte: 'Saisissez une quantité à produire valide (> 0).' });
      return;
    }
    if (simulationProduction.manqueStock) {
      setFeedback({
        type: 'erreur',
        texte:
          'Stock insuffisant dans le dépôt matières premières pour un ou plusieurs ingrédients de la nomenclature.',
      });
      return;
    }

    setEnCours(true);
    setFeedback(null);
    try {
      const operateur = obtenirOperateur();
      const numeroProd = `PRD-${Date.now().toString().slice(-6)}-${Math.floor(
        Math.random() * 900 + 100
      )}`;
      const idProduit = String(simulationProduction.fiche.id_article_produit);
      const artProduit = articles.find((a) => getIdArticle(a) === idProduit);
      const refDoc = (
        motifProduction || `PROD - ${artProduit ? getDesignation(artProduit) : idProduit}`
      )
        .trim()
        .toUpperCase();
      const dateIso = dateProduction
        ? `${dateProduction}T${new Date().toTimeString().slice(0, 8)}.000Z`
        : new Date().toISOString();

      const mouvementsADeposer = [];
      for (const ing of simulationProduction.lignes) {
        if (ing.qteNecessaire > 0) {
          mouvementsADeposer.push({
            id_entreprise: entrepriseId,
            module: moduleActuel,
            type_mouvement: 'SORTIE',
            id_depot_source: isNaN(depotMatieresPremieresId)
              ? depotMatieresPremieresId
              : parseInt(depotMatieresPremieresId, 10),
            id_depot_destination: null,
            id_article: isNaN(ing.id_article_ingredient)
              ? ing.id_article_ingredient
              : parseInt(ing.id_article_ingredient, 10),
            quantite: formaterQuantiteMouvement(ing.qteNecessaire),
            motif_remarque: numeroProd,
            reference: refDoc,
            operateur,
            created_at: dateIso,
          });
        }
      }

      mouvementsADeposer.push({
        id_entreprise: entrepriseId,
        module: moduleActuel,
        type_mouvement: 'ENTREE_STOCK',
        id_depot_source: null,
        id_depot_destination: isNaN(depotDestinationId)
          ? depotDestinationId
          : parseInt(depotDestinationId, 10),
        id_article: isNaN(idProduit) ? idProduit : parseInt(idProduit, 10),
        quantite: formaterQuantiteMouvement(qteProd),
        motif_remarque: numeroProd,
        reference: refDoc,
        operateur,
        created_at: dateIso,
      });

      const { error: errMouv } = await supabase.from('mouvements_stock').insert(mouvementsADeposer);
      if (errMouv) throw errMouv;

      const mouvementsMisAJour = [...mouvementsADeposer, ...mouvements];
      setMouvements(mouvementsMisAJour);
      localSync?.sauvegarderDonneesLocales?.(cleCacheMouvements, mouvementsMisAJour);
      ecrireStorageSecurise(cleCacheMouvements, mouvementsMisAJour);

      const articlesMisAJour = articles.map((a) => {
        const aid = getIdArticle(a);
        const ingMatch = simulationProduction.lignes.find(
          (l) => String(l.id_article_ingredient) === aid
        );
        if (ingMatch) {
          const nouveauStockIng = calculerStockGlobal(aid, mouvementsMisAJour);
          return { ...a, Quantite_Stock: nouveauStockIng, quantite_stock: nouveauStockIng };
        }
        if (aid === idProduit) {
          const nouveauStockProduit = calculerStockGlobal(idProduit, mouvementsMisAJour);
          const coutUnitaireArrondi = Math.round(simulationProduction.coutUnitaire);
          return {
            ...a,
            Quantite_Stock: nouveauStockProduit,
            quantite_stock: nouveauStockProduit,
            Prix_Achat: coutUnitaireArrondi,
            prix_achat: coutUnitaireArrondi,
          };
        }
        return a;
      });
      setArticles(articlesMisAJour);
      localSync?.sauvegarderDonneesLocales?.(cleCacheArticles, articlesMisAJour);
      ecrireStorageSecurise(cleCacheArticles, articlesMisAJour);

      for (const ing of simulationProduction.lignes) {
        const nouveauStockIng = calculerStockGlobal(ing.id_article_ingredient, mouvementsMisAJour);
        await supabase
          .from('articles_stock')
          .update({ Quantite_Stock: nouveauStockIng, quantite_stock: nouveauStockIng })
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel)
          .or(`id.eq.${ing.id_article_ingredient},id_article.eq.${ing.id_article_ingredient}`);
      }

      const nouveauStockProduit = calculerStockGlobal(idProduit, mouvementsMisAJour);
      const coutUnitaireArrondi = Math.round(simulationProduction.coutUnitaire);
      await supabase
        .from('articles_stock')
        .update({
          Quantite_Stock: nouveauStockProduit,
          quantite_stock: nouveauStockProduit,
          Prix_Achat: coutUnitaireArrondi,
          prix_achat: coutUnitaireArrondi,
        })
        .eq('id_entreprise', entrepriseId)
        .eq('module', moduleActuel)
        .or(`id.eq.${idProduit},id_article.eq.${idProduit}`);

      const nouvelleProd = {
        id: `PRD-LOCAL-${Date.now()}`,
        id_entreprise: entrepriseId,
        module: moduleActuel,
        numero_prod: numeroProd,
        date_production: dateIso,
        reference_motif: refDoc,
        id_depot_matieres_premieres: String(depotMatieresPremieresId),
        id_depot_destination: String(depotDestinationId),
        id_article_produit: idProduit,
        quantite_produite: qteProd,
        cout_total_production: simulationProduction.coutTotal,
        cout_unitaire_reel: simulationProduction.coutUnitaire,
        operateur,
      };

      const { data: prodIns, error: errProd } = await supabase
        .from('productions')
        .insert([nouvelleProd])
        .select()
        .single();

      if (errProd && !estErreurTableManquante(errProd)) {
        throw errProd;
      }

      const histMaj = [prodIns || nouvelleProd, ...productionsHist];
      setProductionsHist(histMaj);
      localSync?.sauvegarderDonneesLocales?.(cleCacheHistoriqueProd, histMaj);
      ecrireStorageSecurise(cleCacheHistoriqueProd, histMaj);

      setFicheChoisieId('');
      setQuantiteAProduire(1);
      setDateProduction(new Date().toISOString().split('T')[0]);
      setMotifProduction('');

      setFeedback({
        type: 'succes',
        texte: `Production ${numeroProd} validée : matières premières déstockées de "${getNomDepot(
          depots.find((d) => String(d.id) === String(depotMatieresPremieresId))
        )}", +${qteProd} ajouté au dépôt "${getNomDepot(
          depots.find((d) => String(d.id) === String(depotDestinationId))
        )}" (PU : ${coutUnitaireArrondi.toLocaleString()} FCFA). Formulaire réinitialisé pour un nouvel article.`,
      });
    } catch (err) {
      setFeedback({ type: 'erreur', texte: 'Erreur validation production : ' + err.message });
    } finally {
      setEnCours(false);
    }
  };

  if (!estBoutique) {
    return (
      <div className="bg-amber-50 border border-amber-300 text-amber-950 p-4 rounded-xl text-xs font-bold">
        La gestion de production est réservée au module BOUTIQUE.
      </div>
    );
  }

  const articlesFiltresRoles = articles.filter((a) => {
    const role = getRoleArticle(a);
    if (filtreRoleVue !== 'TOUS' && role !== filtreRoleVue) return false;
    if (!rechercheArticleRole.trim()) return true;
    return getDesignation(a).toLowerCase().includes(rechercheArticleRole.trim().toLowerCase());
  });

  const ficheChoisieObj = fiches.find((f) => String(f.id) === String(ficheChoisieId));
  const produitFicheChoisieObj = ficheChoisieObj
    ? articles.find((a) => getIdArticle(a) === String(ficheChoisieObj.id_article_produit))
    : null;
  const depotMPObj = depots.find((d) => String(d.id) === String(depotMatieresPremieresId));
  const depotDestObj = depots.find((d) => String(d.id) === String(depotDestinationId));
  const produitFicheSaisieObj = articles.find(
    (a) => getIdArticle(a) === String(produitFicheId)
  );
  const ingredientSaisieObj = articles.find(
    (a) => getIdArticle(a) === String(ingredientSelectionneId)
  );

  const ficheActionObj = ficheActionModaleId
    ? fiches.find((f) => String(f.id) === String(ficheActionModaleId))
    : null;
  const ficheActionArt = ficheActionObj
    ? articles.find((a) => getIdArticle(a) === String(ficheActionObj.id_article_produit))
    : null;
  const ficheActionLignes = ficheActionObj ? getLignesPourFiche(ficheActionObj) : [];

  const rechercheNorm = rechercheModale.trim().toLowerCase();

  return (
    <div className="space-y-2.5 font-sans text-xs p-2 sm:p-3 text-slate-900 max-w-full">
      {/* Barre supérieure responsive */}
      <div className="bg-slate-900 text-white p-3 rounded-xl flex flex-col lg:flex-row lg:justify-between lg:items-center gap-2.5 border border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <span className="font-black uppercase text-white tracking-tight text-xs sm:text-sm">
            🏭 GESTION DE LA PRODUCTION [{moduleActuel}]
          </span>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => setOnglet('LANCER')}
            className={`flex-1 sm:flex-initial px-3 py-2 rounded-lg font-black text-[11px] uppercase cursor-pointer whitespace-nowrap text-center transition ${
              onglet === 'LANCER'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            🚀 Lancer Production
          </button>
          <button
            type="button"
            onClick={() => setOnglet('FICHES')}
            className={`flex-1 sm:flex-initial px-3 py-2 rounded-lg font-black text-[11px] uppercase cursor-pointer whitespace-nowrap text-center transition ${
              onglet === 'FICHES'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            📋 Nomenclatures ({fiches.length})
          </button>
          <button
            type="button"
            onClick={() => setOnglet('ROLES_ARTICLES')}
            className={`flex-1 sm:flex-initial px-3 py-2 rounded-lg font-black text-[11px] uppercase cursor-pointer whitespace-nowrap text-center transition ${
              onglet === 'ROLES_ARTICLES'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            🏷️ Articles & Ingrédients
          </button>
          <button
            type="button"
            onClick={() => setOnglet('HISTORIQUE')}
            className={`flex-1 sm:flex-initial px-3 py-2 rounded-lg font-black text-[11px] uppercase cursor-pointer whitespace-nowrap text-center transition ${
              onglet === 'HISTORIQUE'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            📜 Historique ({productionsHist.length})
          </button>
        </div>
      </div>

      {/* Message de feedback */}
      {feedback && (
        <div
          className={`p-2.5 rounded-xl font-bold border flex justify-between items-center gap-2 ${
            feedback.type === 'succes'
              ? 'bg-emerald-50 text-emerald-950 border-emerald-300'
              : feedback.type === 'info'
                ? 'bg-sky-50 text-sky-950 border-sky-300'
                : 'bg-rose-50 text-rose-950 border-rose-300'
          }`}
        >
          <span>{feedback.texte}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-black px-2 py-1 rounded-lg hover:bg-black/10 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {chargement && articles.length === 0 && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 text-slate-800 font-bold">
          Chargement des données de production...
        </div>
      )}

      {/* ONGLET 1 : LANCER UNE PRODUCTION */}
      {onglet === 'LANCER' && (
        <form
          onSubmit={executerProduction}
          className="bg-white text-slate-900 p-3.5 sm:p-4 rounded-xl border border-slate-200 space-y-3 shadow-xs"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                Article à produire (Nomenclature figée) *
              </label>
              <button
                type="button"
                onClick={() => ouvrirModale('FICHE_PROD')}
                className="w-full bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-xl p-2.5 font-bold text-slate-900 text-left flex justify-between items-center cursor-pointer"
              >
                <span className="truncate">
                  {ficheChoisieObj
                    ? `${
                        produitFicheChoisieObj
                          ? getDesignation(produitFicheChoisieObj)
                          : `Produit #${ficheChoisieObj.id_article_produit}`
                      } (Base: ${ficheChoisieObj.quantite_base})`
                    : 'Choisir un article à produire'}
                </span>
                <span className="text-slate-700 font-black ml-2 shrink-0">🔍</span>
              </button>
            </div>

            <div>
              <label className="block font-black text-[10px] uppercase text-orange-900 mb-1">
                Dépôt Matières Premières (Déstockage) *
              </label>
              <button
                type="button"
                onClick={() => ouvrirModale('DEPOT_MP')}
                className="w-full bg-orange-50 hover:bg-orange-100/70 border border-orange-300 rounded-xl p-2.5 font-bold text-slate-900 text-left flex justify-between items-center cursor-pointer"
              >
                <span className="truncate">
                  {depotMPObj ? getNomDepot(depotMPObj) : 'Choisir dépôt MP'}
                </span>
                <span className="text-orange-800 font-black ml-2 shrink-0">🔍</span>
              </button>
            </div>

            <div>
              <label className="block font-black text-[10px] uppercase text-emerald-900 mb-1">
                Dépôt Destination (Entrée produit fini) *
              </label>
              <button
                type="button"
                onClick={() => ouvrirModale('DEPOT_DEST')}
                className="w-full bg-emerald-50 hover:bg-emerald-100/70 border border-emerald-300 rounded-xl p-2.5 font-bold text-slate-900 text-left flex justify-between items-center cursor-pointer"
              >
                <span className="truncate">
                  {depotDestObj ? getNomDepot(depotDestObj) : 'Choisir dépôt arrivée'}
                </span>
                <span className="text-emerald-800 font-black ml-2 shrink-0">🔍</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                Quantité à produire *
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={quantiteAProduire}
                onChange={(e) => setQuantiteAProduire(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900"
              />
            </div>
            <div>
              <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                Date de production
              </label>
              <input
                type="date"
                value={dateProduction}
                onChange={(e) => setDateProduction(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                Motif / Référence
              </label>
              <input
                type="text"
                value={motifProduction}
                onChange={(e) => setMotifProduction(e.target.value)}
                placeholder="Ex: FOURNÉE MATIN / COMMANDE"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold uppercase text-slate-900 placeholder:text-slate-500"
              />
            </div>
          </div>

          {simulationProduction.fiche ? (
            <>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs bg-white text-slate-900">
                  <thead className="bg-slate-900 text-white uppercase text-[10px]">
                    <tr>
                      <th className="p-2 text-white whitespace-nowrap">
                        Ingrédient / Matière première
                      </th>
                      <th className="p-2 text-center text-white whitespace-nowrap">
                        Nomenclature (Base)
                      </th>
                      <th className="p-2 text-center text-white whitespace-nowrap">À Déstocker</th>
                      <th className="p-2 text-center text-white whitespace-nowrap">
                        Stock Actuel MP
                      </th>
                      <th className="p-2 text-center text-white whitespace-nowrap">Reste Après</th>
                      <th className="p-2 text-right text-white whitespace-nowrap">Coût U.</th>
                      <th className="p-2 text-right text-white whitespace-nowrap">Coût Ligne</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-bold bg-white text-slate-900">
                    {simulationProduction.lignes.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-5 text-center text-slate-600 italic">
                          Aucun ingrédient rattaché à cette nomenclature. Ajoutez des ingrédients dans
                          l&apos;onglet Nomenclatures.
                        </td>
                      </tr>
                    ) : (
                      simulationProduction.lignes.map((l) => (
                        <tr key={l.id_article_ingredient} className="hover:bg-slate-50">
                          <td className="p-2 uppercase text-slate-900 whitespace-nowrap">
                            {l.designation}
                          </td>
                          <td className="p-2 text-center text-slate-800 whitespace-nowrap">
                            {l.qteFiche} {l.unite}
                          </td>
                          <td className="p-2 text-center text-orange-800 font-black whitespace-nowrap">
                            -{l.qteNecessaire}
                          </td>
                          <td
                            className={`p-2 text-center font-black whitespace-nowrap ${
                              l.suffisant ? 'text-emerald-800' : 'text-rose-700'
                            }`}
                          >
                            {l.stockDispoMP} {l.suffisant ? '✓' : '⚠️'}
                          </td>
                          <td
                            className={`p-2 text-center font-mono whitespace-nowrap ${
                              l.stockApresDestockage >= 0 ? 'text-slate-900' : 'text-rose-700'
                            }`}
                          >
                            {l.stockApresDestockage}
                          </td>
                          <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">
                            {l.pu.toLocaleString()}
                          </td>
                          <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">
                            {Math.round(l.coutLigne).toLocaleString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 text-slate-900">
                <div className="space-y-0.5">
                  <div>
                    Coût total de production :{' '}
                    <strong className="font-mono text-slate-900">
                      {Math.round(simulationProduction.coutTotal).toLocaleString()} FCFA
                    </strong>
                  </div>
                  <div>
                    Coût unitaire de revient :{' '}
                    <strong className="font-mono text-emerald-800">
                      {Math.round(simulationProduction.coutUnitaire).toLocaleString()} FCFA
                    </strong>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={
                    enCours ||
                    simulationProduction.manqueStock ||
                    simulationProduction.lignes.length === 0
                  }
                  className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-600 text-white font-black px-4 py-2.5 rounded-xl uppercase cursor-pointer whitespace-nowrap transition"
                >
                  {enCours ? 'Déstockage & Validation...' : '✅ Lancer & Déstocker'}
                </button>
              </div>
            </>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-center text-slate-700 font-bold">
              {fiches.length === 0
                ? 'Aucune nomenclature disponible. Commencez par créer une nomenclature dans l’onglet « Nomenclatures ».'
                : 'Sélectionnez un article à produire pour prévisualiser le déstockage des matières premières et l’entrée en stock.'}
            </div>
          )}
        </form>
      )}

      {/* ONGLET 2 : NOMENCLATURES FIGÉES DES ARTICLES À PRODUIRE */}
      {onglet === 'FICHES' && (
        <div className="space-y-3">
          <form
            onSubmit={enregistrerFicheProduction}
            className="bg-white text-slate-900 p-3.5 sm:p-4 rounded-xl border border-slate-200 space-y-3 shadow-xs"
          >
            <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-200 pb-2">
              <h3 className="font-black uppercase text-slate-900">
                {ficheEnEditionId
                  ? '✏️ Modifier la nomenclature figée'
                  : '➕ Configurer une nomenclature (Article à produire)'}
              </h3>
              {(ficheEnEditionId || produitFicheId || ingredientsFiche.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setFicheEnEditionId(null);
                    setProduitFicheId('');
                    setQuantiteBaseFiche(1);
                    setChargesAdditionnellesFiche(0);
                    setIngredientsFiche([]);
                  }}
                  className="text-xs font-bold text-slate-700 hover:text-slate-950 underline cursor-pointer whitespace-nowrap"
                >
                  Réinitialiser le formulaire
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                  Article à produire (Plat / Gâteau / Produit fini) *
                </label>
                <button
                  type="button"
                  onClick={() => ouvrirModale('PRODUIT_FICHE')}
                  className="w-full bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-left flex justify-between items-center cursor-pointer"
                >
                  <span className="truncate">
                    {produitFicheSaisieObj
                      ? getDesignation(produitFicheSaisieObj)
                      : 'Choisir un article à produire'}
                  </span>
                  <span className="text-slate-700 font-black ml-2 shrink-0">🔍</span>
                </button>
              </div>

              <div>
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                  Quantité de base *
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={quantiteBaseFiche}
                  onChange={(e) => setQuantiteBaseFiche(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900"
                />
              </div>

              <div>
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                  Charges additionnelles (FCFA)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={chargesAdditionnellesFiche}
                  onChange={(e) => setChargesAdditionnellesFiche(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <div className="sm:col-span-5">
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                  Ingrédient / Matière première rattaché(e)
                </label>
                <button
                  type="button"
                  onClick={() => ouvrirModale('INGREDIENT_FICHE')}
                  className="w-full bg-white hover:bg-slate-100 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-left flex justify-between items-center cursor-pointer"
                >
                  <span className="truncate">
                    {ingredientSaisieObj
                      ? `${getDesignation(ingredientSaisieObj)} (PA: ${getPrixAchat(
                          ingredientSaisieObj
                        ).toLocaleString()})`
                      : 'Choisir ingrédient / matière première'}
                  </span>
                  <span className="text-slate-700 font-black ml-2 shrink-0">🔍</span>
                </button>
              </div>

              <div className="sm:col-span-3">
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                  Quantité nécessaire
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={quantiteIngredientSaisie}
                  onChange={(e) => setQuantiteIngredientSaisie(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl p-2 font-black text-slate-900 text-center"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                  Unité
                </label>
                <button
                  type="button"
                  onClick={() => ouvrirModale('UNITE_FICHE')}
                  className="w-full bg-white hover:bg-slate-100 border border-slate-300 rounded-xl p-2 font-black text-slate-900 flex justify-between items-center cursor-pointer"
                >
                  <span className="truncate">{uniteIngredientSaisie}</span>
                  <span className="text-slate-600 text-[10px] ml-1 shrink-0">▼</span>
                </button>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={ajouterIngredientALaFiche}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-2 px-3 rounded-xl uppercase cursor-pointer whitespace-nowrap"
                >
                  + Ajouter
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs bg-white text-slate-900">
                <thead className="bg-slate-900 text-white uppercase text-[10px]">
                  <tr>
                    <th className="p-2 w-10 text-center text-white whitespace-nowrap">#</th>
                    <th className="p-2 text-white whitespace-nowrap">Ingrédient</th>
                    <th className="p-2 text-center text-white whitespace-nowrap">Quantité</th>
                    <th className="p-2 text-center text-white whitespace-nowrap">Unité</th>
                    <th className="p-2 text-right text-white whitespace-nowrap">PA Unitaire</th>
                    <th className="p-2 text-right text-white whitespace-nowrap">Coût Ligne</th>
                    <th className="p-2 w-14 text-center text-white whitespace-nowrap">Act</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-bold bg-white text-slate-900">
                  {ingredientsFiche.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-600 italic">
                        Aucun ingrédient rattaché à cette nomenclature.
                      </td>
                    </tr>
                  ) : (
                    ingredientsFiche.map((ing, idx) => {
                      const art = articles.find(
                        (a) => getIdArticle(a) === String(ing.id_article_ingredient)
                      );
                      const pu = art ? getPrixAchat(art) : Number(ing.prix_achat || 0);
                      const coutLigne = Number(ing.quantite_ingredient || 0) * pu;
                      return (
                        <tr key={ing.id_article_ingredient} className="hover:bg-slate-50">
                          <td className="p-2 text-center text-slate-700 whitespace-nowrap">
                            {idx + 1}
                          </td>
                          <td className="p-2 uppercase text-slate-900 whitespace-nowrap">
                            {ing.designation}
                          </td>
                          <td className="p-2 text-center text-slate-900 whitespace-nowrap">
                            {ing.quantite_ingredient}
                          </td>
                          <td className="p-2 text-center text-slate-800 whitespace-nowrap">
                            {ing.unite}
                          </td>
                          <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">
                            {pu.toLocaleString()}
                          </td>
                          <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">
                            {Math.round(coutLigne).toLocaleString()}
                          </td>
                          <td className="p-2 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                setIngredientsFiche((prev) =>
                                  prev.filter(
                                    (x) =>
                                      String(x.id_article_ingredient) !==
                                      String(ing.id_article_ingredient)
                                  )
                                )
                              }
                              className="text-rose-700 font-black cursor-pointer"
                            >
                              🗑️
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 pt-1">
              <div className="font-black text-slate-900">
                Coût estimé / unité ({quantiteBaseFiche || 1}) :{' '}
                <span className="text-emerald-800 font-mono">
                  {Math.round(resumeFicheSaisie.coutUnitaire).toLocaleString()} FCFA
                </span>
              </div>
              <button
                type="submit"
                disabled={enCours}
                className="w-full sm:w-auto bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-2.5 rounded-xl uppercase cursor-pointer whitespace-nowrap transition"
              >
                {enCours ? 'Enregistrement...' : '🔒 Figer et enregistrer la nomenclature'}
              </button>
            </div>
          </form>

          {/* Liste des nomenclatures enregistrées : clic sur ligne ouvre la modale d'actions */}
          <div className="bg-white text-slate-900 p-3.5 sm:p-4 rounded-xl border border-slate-200 space-y-2.5 shadow-xs">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h4 className="font-black uppercase text-slate-900">Nomenclatures enregistrées</h4>
              <span className="text-[11px] font-semibold text-slate-600">
                Cliquez sur une ligne pour ouvrir les actions (Produit, Modifier, Supprimer, Voir)
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs bg-white text-slate-900">
                <thead className="bg-slate-900 text-white uppercase text-[10px]">
                  <tr>
                    <th className="p-2.5 text-white whitespace-nowrap">Article à produire</th>
                    <th className="p-2.5 text-center text-white whitespace-nowrap">Base</th>
                    <th className="p-2.5 text-center text-white whitespace-nowrap">
                      Nb Ingrédients
                    </th>
                    <th className="p-2.5 text-right text-white whitespace-nowrap">
                      Coût U. Estimé
                    </th>
                    <th className="p-2.5 text-center text-white whitespace-nowrap">
                      Nomenclature
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-bold bg-white text-slate-900">
                  {fiches.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-600 italic">
                        Aucune nomenclature enregistrée pour le moment.
                      </td>
                    </tr>
                  ) : (
                    fiches.map((f) => {
                      const art = articles.find(
                        (a) => getIdArticle(a) === String(f.id_article_produit)
                      );
                      const lignesFicheCourante = getLignesPourFiche(f);
                      return (
                        <tr
                          key={f.id}
                          onClick={() => {
                            setFicheActionModaleId(f.id);
                            setAfficherDetailsDansModale(false);
                          }}
                          title="Cliquer pour ouvrir les actions de cette nomenclature"
                          className="hover:bg-orange-50/60 cursor-pointer transition"
                        >
                          <td className="p-2.5 uppercase text-slate-900 whitespace-nowrap">
                            {art ? getDesignation(art) : `Produit #${f.id_article_produit}`}
                          </td>
                          <td className="p-2.5 text-center text-slate-900 whitespace-nowrap">
                            {f.quantite_base}
                          </td>
                          <td className="p-2.5 text-center text-slate-900 whitespace-nowrap">
                            {lignesFicheCourante.length}
                          </td>
                          <td className="p-2.5 text-right font-mono text-emerald-800 whitespace-nowrap">
                            {Math.round(Number(f.cout_unitaire_estime || 0)).toLocaleString()} FCFA
                          </td>
                          <td className="p-2.5 text-center whitespace-nowrap">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 text-slate-900 text-[10px] font-black uppercase">
                              Ouvrir options ▸
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 3 : DÉFINIR LES ARTICLES DE PRODUCTION, INGRÉDIENTS ET ACHAT / REVENTE */}
      {onglet === 'ROLES_ARTICLES' && (
        <div className="bg-white text-slate-900 p-3.5 sm:p-4 rounded-xl border border-slate-200 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
            <div>
              <h3 className="font-black uppercase text-slate-900">
                Qualification des articles : Production, Ingrédients ou Achat / Revente
              </h3>
              <p className="text-[11px] text-slate-700 font-semibold">
                Cliquez sur un article « À produire » ou « Mixte » pour voir et rattacher ses
                ingrédients.
              </p>
            </div>
            <input
              type="text"
              value={rechercheArticleRole}
              onChange={(e) => setRechercheArticleRole(e.target.value)}
              placeholder="Rechercher un article..."
              className="w-full sm:w-64 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 font-bold text-slate-900 placeholder:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5">
            {[
              { key: 'TOUS', label: 'Tous' },
              { key: 'PRODUCTION', label: 'À produire' },
              { key: 'INGREDIENT', label: 'Ingrédients' },
              { key: 'MIXTE', label: 'Mixtes' },
              { key: 'NEGOCE', label: 'Achat / Revente' },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFiltreRoleVue(f.key)}
                className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-[10px] font-black uppercase cursor-pointer whitespace-nowrap text-center border ${
                  filtreRoleVue === f.key
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs bg-white text-slate-900">
              <thead className="bg-slate-900 text-white uppercase text-[10px]">
                <tr>
                  <th className="p-2 text-white whitespace-nowrap">Article</th>
                  <th className="p-2 text-center text-white whitespace-nowrap">Stock Temps Réel</th>
                  <th className="p-2 text-center text-white whitespace-nowrap">Rôle Actuel</th>
                  <th className="p-2 text-center text-white whitespace-nowrap">Définir le rôle</th>
                  <th className="p-2 text-center text-white whitespace-nowrap">Ingrédients</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-bold bg-white text-slate-900">
                {articlesFiltresRoles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-600 italic">
                      Aucun article trouvé.
                    </td>
                  </tr>
                ) : (
                  articlesFiltresRoles.map((art) => {
                    const id = getIdArticle(art);
                    const role = getRoleArticle(art);
                    const peutAfficherIngredients = estArticleProductible(role);
                    const stockReel = calculerStockGlobal(id);
                    const ficheLiee = peutAfficherIngredients
                      ? fiches.find((f) => String(f.id_article_produit) === id)
                      : null;
                    const lignesLiees = ficheLiee
                      ? getLignesPourFiche(ficheLiee)
                      : Array.isArray(lignesParProduitMap[id])
                        ? lignesParProduitMap[id]
                        : [];
                    const estOuvert = peutAfficherIngredients && String(articleOuvertId) === id;

                    return (
                      <ArticleRoleRow
                        key={id}
                        art={art}
                        role={role}
                        peutAfficherIngredients={peutAfficherIngredients}
                        stockReel={stockReel}
                        ficheLiee={ficheLiee}
                        lignesLiees={lignesLiees}
                        articles={articles}
                        getIdArticle={getIdArticle}
                        getDesignation={getDesignation}
                        libelleRole={libelleRole}
                        estOuvert={estOuvert}
                        onToggleOuvert={() => {
                          if (!peutAfficherIngredients) return;
                          setArticleOuvertId(estOuvert ? null : id);
                        }}
                        onDefinirRole={(nouveauRole) => definirRoleArticle(art, nouveauRole)}
                        onOuvrirFiche={() => {
                          if (ficheLiee) {
                            chargerFicheDansFormulaire(ficheLiee, lignesLiees);
                          } else {
                            setFicheEnEditionId(null);
                            setProduitFicheId(id);
                            setQuantiteBaseFiche(1);
                            setChargesAdditionnellesFiche(0);
                            setIngredientsFiche([]);
                            setOnglet('FICHES');
                          }
                        }}
                      />
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET 4 : HISTORIQUE DES PRODUCTIONS */}
      {onglet === 'HISTORIQUE' && (
        <div className="bg-white text-slate-900 p-3.5 sm:p-4 rounded-xl border border-slate-200 overflow-x-auto shadow-xs">
          <table className="w-full text-left text-xs bg-white text-slate-900">
            <thead className="bg-slate-900 text-white uppercase text-[10px]">
              <tr>
                <th className="p-2 text-white whitespace-nowrap">N° Prod</th>
                <th className="p-2 text-white whitespace-nowrap">Date</th>
                <th className="p-2 text-white whitespace-nowrap">Article Produit</th>
                <th className="p-2 text-center text-white whitespace-nowrap">Qté Produite</th>
                <th className="p-2 text-right text-white whitespace-nowrap">Coût Total</th>
                <th className="p-2 text-right text-white whitespace-nowrap">Coût U.</th>
                <th className="p-2 text-white whitespace-nowrap">Opérateur</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-bold bg-white text-slate-900">
              {productionsHist.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-600 italic">
                    Aucune production enregistrée.
                  </td>
                </tr>
              ) : (
                productionsHist.map((p) => {
                  const art = articles.find(
                    (a) => getIdArticle(a) === String(p.id_article_produit)
                  );
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="p-2 font-mono font-black text-orange-800 whitespace-nowrap">
                        {p.numero_prod}
                      </td>
                      <td className="p-2 font-mono text-slate-900 whitespace-nowrap">
                        {p.date_production
                          ? new Date(p.date_production).toLocaleDateString('fr-FR')
                          : '-'}
                      </td>
                      <td className="p-2 uppercase text-slate-900 whitespace-nowrap">
                        {art ? getDesignation(art) : `Produit #${p.id_article_produit}`}
                      </td>
                      <td className="p-2 text-center text-emerald-800 font-black whitespace-nowrap">
                        +{p.quantite_produite}
                      </td>
                      <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">
                        {Math.round(Number(p.cout_total_production || 0)).toLocaleString()}
                      </td>
                      <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">
                        {Math.round(Number(p.cout_unitaire_reel || 0)).toLocaleString()}
                      </td>
                      <td className="p-2 uppercase text-slate-900 whitespace-nowrap">
                        {p.operateur || '-'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODALE D'ACTIONS SUR UNE NOMENCLATURE */}
      {ficheActionObj && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden p-4 sm:p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start gap-2 border-b border-slate-200 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase text-orange-700 block">
                  Options de nomenclature
                </span>
                <h4 className="font-black text-slate-900 uppercase text-sm sm:text-base">
                  {ficheActionArt
                    ? getDesignation(ficheActionArt)
                    : `Produit #${ficheActionObj.id_article_produit}`}
                </h4>
                <p className="text-[11px] text-slate-700 font-semibold mt-0.5">
                  Base : <strong>{ficheActionObj.quantite_base}</strong> • Ingrédients :{' '}
                  <strong>{ficheActionLignes.length}</strong> • Coût U. :{' '}
                  <strong className="text-emerald-800 font-mono">
                    {Math.round(Number(ficheActionObj.cout_unitaire_estime || 0)).toLocaleString()}{' '}
                    FCFA
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFicheActionModaleId(null);
                  setAfficherDetailsDansModale(false);
                }}
                className="text-slate-600 hover:text-slate-900 font-black text-sm px-2.5 py-1 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setFicheChoisieId(String(ficheActionObj.id));
                  setFicheActionModaleId(null);
                  setAfficherDetailsDansModale(false);
                  setOnglet('LANCER');
                }}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black py-2.5 px-3.5 rounded-xl text-xs uppercase cursor-pointer text-center whitespace-nowrap transition"
              >
                🚀 Produit
              </button>

              <button
                type="button"
                onClick={() => chargerFicheDansFormulaire(ficheActionObj, ficheActionLignes)}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-2.5 px-3.5 rounded-xl text-xs uppercase cursor-pointer text-center whitespace-nowrap transition"
              >
                ✏️ Modifier
              </button>

              <button
                type="button"
                onClick={() => setAfficherDetailsDansModale((prev) => !prev)}
                className={`w-full font-black py-2.5 px-3.5 rounded-xl text-xs uppercase cursor-pointer text-center whitespace-nowrap border transition ${
                  afficherDetailsDansModale
                    ? 'bg-orange-50 text-orange-950 border-orange-400'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300'
                }`}
              >
                👁️ Voir cette nomenclature
              </button>

              <button
                type="button"
                disabled={enCours}
                onClick={() => supprimerNomenclature(ficheActionObj)}
                className="w-full bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white font-black py-2.5 px-3.5 rounded-xl text-xs uppercase cursor-pointer text-center whitespace-nowrap transition"
              >
                🗑️ Supprimer
              </button>
            </div>

            {afficherDetailsDansModale && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex justify-between items-center text-[11px] font-black uppercase text-slate-900">
                  <span>Composition détaillée de la nomenclature</span>
                  <span className="font-mono text-slate-700">
                    Charges : {Number(ficheActionObj.charges_additionnelles || 0).toLocaleString()}{' '}
                    FCFA
                  </span>
                </div>

                {ficheActionLignes.length === 0 ? (
                  <p className="text-slate-600 italic text-xs py-2">
                    Aucun ingrédient rattaché à cette nomenclature.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                    <table className="w-full text-left text-xs text-slate-900">
                      <thead className="bg-slate-200 text-slate-900 uppercase text-[10px]">
                        <tr>
                          <th className="p-2 whitespace-nowrap">Ingrédient</th>
                          <th className="p-2 text-center whitespace-nowrap">Quantité</th>
                          <th className="p-2 text-center whitespace-nowrap">Unité</th>
                          <th className="p-2 text-right whitespace-nowrap">Coût Ligne</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 font-bold">
                        {ficheActionLignes.map((l, idx) => {
                          const ing = articles.find(
                            (a) => getIdArticle(a) === String(l.id_article_ingredient)
                          );
                          const pu = ing ? getPrixAchat(ing) : Number(l.prix_achat || 0);
                          const coutLigne = Number(l.quantite_ingredient || 0) * pu;
                          return (
                            <tr key={l.id || `${l.id_fiche}-${l.id_article_ingredient}-${idx}`}>
                              <td className="p-2 uppercase whitespace-nowrap">
                                {ing
                                  ? getDesignation(ing)
                                  : l.designation || `Ingrédient #${l.id_article_ingredient}`}
                              </td>
                              <td className="p-2 text-center whitespace-nowrap">
                                {l.quantite_ingredient}
                              </td>
                              <td className="p-2 text-center whitespace-nowrap">
                                {l.unite || 'UNITE'}
                              </td>
                              <td className="p-2 text-right font-mono whitespace-nowrap">
                                {Math.round(coutLigne).toLocaleString()} FCFA
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE UNIVERSELLE DE SÉLECTION */}
      {modaleSelection && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-start justify-center z-50 p-4 pt-10">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden p-5 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <h4 className="font-black text-slate-900 uppercase text-xs">
                {modaleSelection === 'FICHE_PROD' && 'Choisir un article à produire'}
                {modaleSelection === 'DEPOT_MP' && 'Choisir le dépôt matières premières'}
                {modaleSelection === 'DEPOT_DEST' && 'Choisir le dépôt destination'}
                {modaleSelection === 'PRODUIT_FICHE' && 'Choisir un article à produire'}
                {modaleSelection === 'INGREDIENT_FICHE' &&
                  'Choisir un ingrédient / matière première'}
                {modaleSelection === 'UNITE_FICHE' && 'Choisir une unité'}
              </h4>
              <button
                type="button"
                onClick={fermerModale}
                className="text-slate-600 hover:text-slate-900 font-black text-sm px-2 py-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {modaleSelection !== 'UNITE_FICHE' && (
              <input
                type="text"
                value={rechercheModale}
                onChange={(e) => setRechercheModale(e.target.value)}
                placeholder="Rechercher..."
                autoFocus
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 font-bold text-slate-900 placeholder:text-slate-500 text-xs"
              />
            )}

            <div className="max-h-[340px] overflow-y-auto space-y-1.5 pr-1">
              {modaleSelection === 'FICHE_PROD' &&
                (() => {
                  const liste = fiches.filter((f) => {
                    const art = articles.find(
                      (a) => getIdArticle(a) === String(f.id_article_produit)
                    );
                    const nom = art
                      ? getDesignation(art)
                      : `Produit #${f.id_article_produit}`;
                    return nom.toLowerCase().includes(rechercheNorm);
                  });
                  if (liste.length === 0) {
                    return (
                      <div className="py-6 text-center text-slate-600 font-bold">
                        Aucune nomenclature trouvée.
                      </div>
                    );
                  }
                  return liste.map((f) => {
                    const art = articles.find(
                      (a) => getIdArticle(a) === String(f.id_article_produit)
                    );
                    const estSel = String(ficheChoisieId) === String(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setFicheChoisieId(String(f.id));
                          fermerModale();
                        }}
                        className={`w-full p-3 rounded-xl border text-left flex justify-between items-center cursor-pointer transition ${
                          estSel
                            ? 'bg-orange-50 border-orange-500 text-slate-950 font-black'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-900 font-bold'
                        }`}
                      >
                        <span className="uppercase truncate">
                          {art ? getDesignation(art) : `Produit #${f.id_article_produit}`}
                        </span>
                        <span className="text-[11px] font-mono text-slate-700 ml-2 shrink-0">
                          Base: {f.quantite_base}
                        </span>
                      </button>
                    );
                  });
                })()}

              {(modaleSelection === 'DEPOT_MP' || modaleSelection === 'DEPOT_DEST') &&
                (() => {
                  const liste = depots.filter((d) =>
                    getNomDepot(d).toLowerCase().includes(rechercheNorm)
                  );
                  if (liste.length === 0) {
                    return (
                      <div className="py-6 text-center text-slate-600 font-bold">
                        Aucun dépôt trouvé.
                      </div>
                    );
                  }
                  return liste.map((d) => {
                    const courant =
                      modaleSelection === 'DEPOT_MP'
                        ? depotMatieresPremieresId
                        : depotDestinationId;
                    const estSel = String(courant) === String(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          if (modaleSelection === 'DEPOT_MP') {
                            setDepotMatieresPremieresId(String(d.id));
                          } else {
                            setDepotDestinationId(String(d.id));
                          }
                          fermerModale();
                        }}
                        className={`w-full p-3 rounded-xl border text-left flex justify-between items-center cursor-pointer transition ${
                          estSel
                            ? 'bg-emerald-50 border-emerald-500 text-slate-950 font-black'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-900 font-bold'
                        }`}
                      >
                        <span className="uppercase truncate">{getNomDepot(d)}</span>
                        {estSel && <span className="text-emerald-700 font-black">✓</span>}
                      </button>
                    );
                  });
                })()}

              {modaleSelection === 'PRODUIT_FICHE' &&
                (() => {
                  const liste = articlesProduitsFinis.filter((a) =>
                    getDesignation(a).toLowerCase().includes(rechercheNorm)
                  );
                  if (liste.length === 0) {
                    return (
                      <div className="py-6 text-center text-slate-600 font-bold">
                        Aucun article à produire trouvé.
                      </div>
                    );
                  }
                  return liste.map((art) => {
                    const aid = getIdArticle(art);
                    const estSel = String(produitFicheId) === aid;
                    return (
                      <button
                        key={aid}
                        type="button"
                        onClick={() => {
                          setProduitFicheId(aid);
                          fermerModale();
                        }}
                        className={`w-full p-3 rounded-xl border text-left flex justify-between items-center cursor-pointer transition ${
                          estSel
                            ? 'bg-orange-50 border-orange-500 text-slate-950 font-black'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-900 font-bold'
                        }`}
                      >
                        <span className="uppercase truncate">{getDesignation(art)}</span>
                        <span className="text-[11px] font-mono text-slate-700 ml-2 shrink-0">
                          Stock: {calculerStockGlobal(aid)}
                        </span>
                      </button>
                    );
                  });
                })()}

              {modaleSelection === 'INGREDIENT_FICHE' &&
                (() => {
                  const liste = articlesIngredients.filter((a) =>
                    getDesignation(a).toLowerCase().includes(rechercheNorm)
                  );
                  if (liste.length === 0) {
                    return (
                      <div className="py-6 text-center text-slate-600 font-bold">
                        Aucun ingrédient / matière première trouvé.
                      </div>
                    );
                  }
                  return liste.map((ing) => {
                    const iid = getIdArticle(ing);
                    const estSel = String(ingredientSelectionneId) === iid;
                    const stockMP = depotMatieresPremieresId
                      ? calculerStockDansDepot(iid, depotMatieresPremieresId)
                      : calculerStockGlobal(iid);
                    return (
                      <button
                        key={iid}
                        type="button"
                        onClick={() => {
                          setIngredientSelectionneId(iid);
                          fermerModale();
                        }}
                        className={`w-full p-3 rounded-xl border text-left flex justify-between items-center cursor-pointer transition ${
                          estSel
                            ? 'bg-sky-50 border-sky-500 text-slate-950 font-black'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-900 font-bold'
                        }`}
                      >
                        <span className="uppercase truncate">{getDesignation(ing)}</span>
                        <span className="text-[11px] font-mono text-slate-700 ml-2 shrink-0">
                          PA: {getPrixAchat(ing).toLocaleString()} | Stock: {stockMP}
                        </span>
                      </button>
                    );
                  });
                })()}

              {modaleSelection === 'UNITE_FICHE' &&
                UNITES_DISPONIBLES.map((u) => {
                  const estSel = uniteIngredientSaisie === u;
                  return (
                    <button
                      key={u}
                      type="button"
                      onClick={() => {
                        setUniteIngredientSaisie(u);
                        fermerModale();
                      }}
                      className={`w-full p-3 rounded-xl border text-left flex justify-between items-center cursor-pointer transition ${
                        estSel
                          ? 'bg-slate-900 border-slate-900 text-white font-black'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-900 font-bold'
                      }`}
                    >
                      <span>{u}</span>
                      {estSel && <span>✓</span>}
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ArticleRoleRow({
  art,
  role,
  peutAfficherIngredients,
  stockReel,
  ficheLiee,
  lignesLiees,
  articles,
  getIdArticle,
  getDesignation,
  libelleRole,
  estOuvert,
  onToggleOuvert,
  onDefinirRole,
  onOuvrirFiche,
}) {
  return (
    <>
      <tr className={`hover:bg-slate-50 ${estOuvert ? 'bg-slate-50' : ''}`}>
        <td
          onClick={onToggleOuvert}
          title={
            peutAfficherIngredients
              ? 'Cliquer pour voir et rattacher les ingrédients'
              : undefined
          }
          className={`p-2 uppercase text-slate-900 whitespace-nowrap select-none ${
            peutAfficherIngredients ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {peutAfficherIngredients && (
              <span className="text-[10px] text-slate-600">{estOuvert ? '▼' : '▶'}</span>
            )}
            <span
              className={
                peutAfficherIngredients ? 'underline decoration-slate-300 underline-offset-2' : ''
              }
            >
              {getDesignation(art)}
            </span>
          </span>
        </td>
        <td
          onClick={onToggleOuvert}
          className={`p-2 text-center font-mono text-emerald-800 whitespace-nowrap ${
            peutAfficherIngredients ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          {stockReel}
        </td>
        <td
          onClick={onToggleOuvert}
          className={`p-2 text-center whitespace-nowrap ${
            peutAfficherIngredients ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          <span
            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase border whitespace-nowrap ${
              role === 'PRODUCTION'
                ? 'bg-orange-100 text-orange-950 border-orange-300'
                : role === 'INGREDIENT'
                  ? 'bg-sky-100 text-sky-950 border-sky-300'
                  : role === 'MIXTE'
                    ? 'bg-purple-100 text-purple-950 border-purple-300'
                    : 'bg-amber-100 text-amber-950 border-amber-300'
            }`}
          >
            {libelleRole(role)}
          </span>
        </td>
        <td className="p-2 text-center whitespace-nowrap">
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <button
              type="button"
              onClick={() => onDefinirRole('PRODUCTION')}
              className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer whitespace-nowrap border ${
                role === 'PRODUCTION'
                  ? 'bg-orange-600 text-white border-orange-700'
                  : 'bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200'
              }`}
            >
              À produire
            </button>
            <button
              type="button"
              onClick={() => onDefinirRole('INGREDIENT')}
              className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer whitespace-nowrap border ${
                role === 'INGREDIENT'
                  ? 'bg-sky-700 text-white border-sky-800'
                  : 'bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200'
              }`}
            >
              Ingrédient
            </button>
            <button
              type="button"
              onClick={() => onDefinirRole('MIXTE')}
              className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer whitespace-nowrap border ${
                role === 'MIXTE'
                  ? 'bg-purple-700 text-white border-purple-800'
                  : 'bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200'
              }`}
            >
              Mixte
            </button>
            <button
              type="button"
              onClick={() => onDefinirRole('NEGOCE')}
              className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer whitespace-nowrap border ${
                role === 'NEGOCE'
                  ? 'bg-amber-600 text-white border-amber-700'
                  : 'bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200'
              }`}
            >
              Achat / Revente
            </button>
          </div>
        </td>
        <td className="p-2 text-center whitespace-nowrap">
          {peutAfficherIngredients ? (
            <button
              type="button"
              onClick={onToggleOuvert}
              className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer whitespace-nowrap bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300"
            >
              {estOuvert ? 'Fermer' : `Voir (${lignesLiees.length})`}
            </button>
          ) : (
            <span className="text-slate-500 font-bold">—</span>
          )}
        </td>
      </tr>

      {estOuvert && (
        <tr className="bg-slate-50 text-slate-900">
          <td colSpan={5} className="p-3 text-xs">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
              <div className="font-black uppercase text-slate-900">
                Ingrédients rattachés à « {getDesignation(art)} »{' '}
                {ficheLiee ? `(Base: ${ficheLiee.quantite_base})` : ''}
              </div>
              <button
                type="button"
                onClick={onOuvrirFiche}
                className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer whitespace-nowrap bg-orange-600 hover:bg-orange-700 text-white"
              >
                {ficheLiee ? '✏️ Modifier / Rattacher ingrédients' : '➕ Rattacher des ingrédients'}
              </button>
            </div>

            {lignesLiees.length === 0 ? (
              <p className="text-slate-600 italic text-[11px]">
                Aucun ingrédient rattaché à cet article pour le moment. Cliquez sur « Rattacher des
                ingrédients » pour composer sa nomenclature.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {lignesLiees.map((l) => {
                  const ingObj = articles.find(
                    (x) => getIdArticle(x) === String(l.id_article_ingredient)
                  );
                  return (
                    <span
                      key={l.id || `${l.id_fiche}-${l.id_article_ingredient}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-900 font-bold text-[11px] whitespace-nowrap"
                    >
                      <span className="uppercase">
                        {ingObj
                          ? getDesignation(ingObj)
                          : l.designation || `Ingrédient #${l.id_article_ingredient}`}
                      </span>
                      <span className="font-mono text-orange-800">
                        : {l.quantite_ingredient} {l.unite || 'UNITE'}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}