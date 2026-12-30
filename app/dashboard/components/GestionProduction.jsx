'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

const UNITES_DISPONIBLES = ['UNITE', 'KG', 'G', 'L', 'ML', 'BOUTEILLE', 'SACHET', 'PIECE'];
const TAILLE_PAGE_SUPABASE = 1000;
const TAILLE_LOT_IN = 200;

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

const fetchAllSupabaseRows = async (buildQuery, pageSize = TAILLE_PAGE_SUPABASE) => {
  const allRows = [];
  let from = 0;

  while (true) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    if (error) {
      return { data: allRows, error };
    }
    const batch = Array.isArray(data) ? data : [];
    allRows.push(...batch);
    if (batch.length < pageSize) {
      break;
    }
    from += pageSize;
  }

  return { data: allRows, error: null };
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
    return raw ? JSON.parse(raw) : fallback;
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

const lireModuleStocke = () => {
  if (typeof window !== 'undefined') {
    return (
      localStorage.getItem('module_actif') ||
      localStorage.getItem('moduleActif') ||
      'BOUTIQUE'
    )
      .trim()
      .toUpperCase();
  }
  return 'BOUTIQUE';
};

const lireLicenceExpireeLocale = () => {
  if (typeof window === 'undefined') return false;
  try {
    const flag =
      localStorage.getItem('licence_expiree') || localStorage.getItem('4ts_licence_expiree');
    return flag === 'true' || flag === '1';
  } catch {
    return false;
  }
};

const normaliserCleArticle = (val) => String(val ?? '').trim();

const selectionnerToutAuClic = (e) => {
  const el = e?.currentTarget;
  if (!el || typeof el.select !== 'function') return;
  requestAnimationFrame(() => {
    try {
      el.select();
    } catch {}
  });
};

const serialiserIngredientsSnapshot = (liste = []) =>
  JSON.stringify(
    (liste || []).map((l) => ({
      id: normaliserCleArticle(l.id_article_ingredient),
      qte: Number(l.quantite_ingredient || 0),
      unite: String(l.unite || 'UNITE'),
    }))
  );

export default function GestionProduction({
  entrepriseId = '4TS-290136',
  autoriserLecture = true,
  autoriserCreation = false,
  autoriserModification = false,
  autoriserSuppression = false,
}) {
  const conteneurRef = useRef(null);
  const [moduleActuel, setModuleActuel] = useState(() => lireModuleStocke());
  const [estLicenceExpiree, setEstLicenceExpiree] = useState(() => lireLicenceExpireeLocale());
  const syncEnCoursRef = useRef(false);

  const estLectureSeule = estLicenceExpiree;
  const peutCreer = !estLectureSeule && Boolean(autoriserCreation);
  const peutModifier = !estLectureSeule && Boolean(autoriserModification);
  const peutSupprimer = !estLectureSeule && Boolean(autoriserSuppression);

  const entrepriseNorm = useMemo(
    () => String(entrepriseId || '4TS-290136').trim().toUpperCase(),
    [entrepriseId]
  );

  useEffect(() => {
    const synchroniserEtat = () => {
      const courant = lireModuleStocke();
      setModuleActuel((prev) => (prev === courant ? prev : courant));
      const expiree = lireLicenceExpireeLocale();
      setEstLicenceExpiree((prev) => (prev === expiree ? prev : expiree));
    };
    synchroniserEtat();
    if (typeof window === 'undefined') return;
    window.addEventListener('storage', synchroniserEtat);
    return () => window.removeEventListener('storage', synchroniserEtat);
  }, []);

  useEffect(() => {
    const root = conteneurRef.current;
    if (!root) return;

    const handleFocusIn = (e) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement &&
        !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden'].includes(target.type)
      ) {
        requestAnimationFrame(() => {
          try {
            target.select();
          } catch {}
        });
      }
    };

    const handleMouseUp = (e) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement &&
        !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden'].includes(target.type) &&
        target.selectionStart === target.selectionEnd
      ) {
        try {
          target.select();
        } catch {}
      }
    };

    root.addEventListener('focusin', handleFocusIn);
    root.addEventListener('mouseup', handleMouseUp);
    return () => {
      root.removeEventListener('focusin', handleFocusIn);
      root.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const estBoutique = moduleActuel === 'BOUTIQUE';

  const cleCacheArticles = `articles_${entrepriseNorm}_${moduleActuel}`;
  const cleCacheDepots = `depots_${entrepriseNorm}_${moduleActuel}`;
  const cleCacheFamilles = `cache_familles_${entrepriseNorm}_${moduleActuel}`;
  const cleCacheMouvements = `mouvements_stock_${entrepriseNorm}_${moduleActuel}`;
  const cleCacheFiches = `fiches_production_${entrepriseNorm}_${moduleActuel}`;
  const cleCacheLignesFiches = `lignes_fiches_production_${entrepriseNorm}_${moduleActuel}`;
  const cleCacheLignesParProduit = `lignes_nomenclatures_par_produit_${entrepriseNorm}_${moduleActuel}`;
  const cleCachePendingFiches = `pending_nomenclatures_${entrepriseNorm}_${moduleActuel}`;
  const cleCacheHistoriqueProd = `productions_${entrepriseNorm}_${moduleActuel}`;
  const cleCacheRolesArticles = `roles_articles_prod_${entrepriseNorm}_${moduleActuel}`;

  const cleSecoursFichesEnt = `4ts_secours_fiches_${entrepriseNorm}`;
  const cleSecoursLignesProdEnt = `4ts_secours_lignes_prod_${entrepriseNorm}`;
  const cleSecoursPendingEnt = `4ts_secours_pending_${entrepriseNorm}`;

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

  const [onglet, setOnglet] = useState('FICHES');
  const [vueNomenclature, setVueNomenclature] = useState('LISTE');
  const [modaleNomenclatureOuverte, setModaleNomenclatureOuverte] = useState(false);

  const [articles, setArticles] = useState([]);
  const [depots, setDepots] = useState([]);
  const [familles, setFamilles] = useState([]);
  const [mouvements, setMouvements] = useState([]);
  const [fiches, setFiches] = useState([]);
  const [lignesFichesMap, setLignesFichesMap] = useState({});
  const [lignesParProduitMap, setLignesParProduitMap] = useState({});
  const [productionsHist, setProductionsHist] = useState([]);

  const [rolesArticlesMap, setRolesArticlesMap] = useState({});
  const [filtreRoleVue, setFiltreRoleVue] = useState('TOUS');
  const [rechercheArticleRole, setRechercheArticleRole] = useState('');
  const [articleOuvertId, setArticleOuvertId] = useState(null);

  const [ficheActionModaleId, setFicheActionModaleId] = useState(null);
  const [afficherDetailsDansModale, setAfficherDetailsDansModale] = useState(false);

  const [chargement, setChargement] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [modaleSelection, setModaleSelection] = useState(null);
  const [rechercheModale, setRechercheModale] = useState('');

  // Formulaire nomenclature
  const [ficheEnEditionId, setFicheEnEditionId] = useState(null);
  const [produitFicheId, setProduitFicheId] = useState('');
  const [quantiteBaseFiche, setQuantiteBaseFiche] = useState(1);
  const [chargesAdditionnellesFiche, setChargesAdditionnellesFiche] = useState(0);
  const [ingredientSelectionneId, setIngredientSelectionneId] = useState('');
  const [quantiteIngredientSaisie, setQuantiteIngredientSaisie] = useState(1);
  const [uniteIngredientSaisie, setUniteIngredientSaisie] = useState('UNITE');
  const [ingredientEnEditionCle, setIngredientEnEditionCle] = useState(null);
  const [ingredientsFiche, setIngredientsFiche] = useState([]);
  const [snapshotNomenclatureInitial, setSnapshotNomenclatureInitial] = useState(null);

  // Lancement production
  const [ficheChoisieId, setFicheChoisieId] = useState('');
  const [depotMatieresPremieresId, setDepotMatieresPremieresId] = useState('');
  const [depotDestinationId, setDepotDestinationId] = useState('');
  const [quantiteAProduire, setQuantiteAProduire] = useState(1);
  const [dateProduction, setDateProduction] = useState(new Date().toISOString().split('T')[0]);
  const [motifProduction, setMotifProduction] = useState('');
  const [snapshotProductionInitial, setSnapshotProductionInitial] = useState(() =>
    JSON.stringify({
      ficheId: '',
      depotMP: '',
      depotDest: '',
      qte: 1,
      date: new Date().toISOString().split('T')[0],
      motif: '',
    })
  );

  const ouvrirModaleNouvelleNomenclature = () => {
    if (!peutCreer) return;
    setFicheEnEditionId(null);
    setProduitFicheId('');
    setQuantiteBaseFiche(1);
    setChargesAdditionnellesFiche(0);
    setIngredientSelectionneId('');
    setQuantiteIngredientSaisie(1);
    setUniteIngredientSaisie('UNITE');
    setIngredientEnEditionCle(null);
    setIngredientsFiche([]);
    setSnapshotNomenclatureInitial(
      JSON.stringify({
        ficheEnEditionId: null,
        produitFicheId: '',
        quantiteBaseFiche: 1,
        chargesAdditionnellesFiche: 0,
        ingredientsSnapshot: '[]',
      })
    );
    setFeedback(null);
    setOnglet('FICHES');
    setVueNomenclature('NOUVEAU');
    setModaleNomenclatureOuverte(true);
  };

  const ouvrirListeNomenclatures = () => {
    setOnglet('FICHES');
    setVueNomenclature('LISTE');
    setModaleNomenclatureOuverte(false);
    setIngredientEnEditionCle(null);
  };

  const ouvrirModale = (typeModale) => {
    setRechercheModale('');
    setModaleSelection(typeModale);
  };

  const fermerModale = () => {
    setModaleSelection(null);
    setRechercheModale('');
  };

  const getIdArticle = (a) => normaliserCleArticle(a?.id_article ?? a?.id ?? '');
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

      ecrireStorageSecurise(cleSecoursFichesEnt, fichesList);
      ecrireStorageSecurise(cleSecoursLignesProdEnt, lignesByProd);
    },
    [
      cleCacheFiches,
      cleCacheLignesFiches,
      cleCacheLignesParProduit,
      cleSecoursFichesEnt,
      cleSecoursLignesProdEnt,
    ]
  );

  const lirePendingNomenclatures = useCallback(() => {
    const raw = lireStorageSecurise(cleCachePendingFiches, null);
    if (raw && typeof raw === 'object' && Object.keys(raw).length > 0) return raw;
    const secours = lireStorageSecurise(cleSecoursPendingEnt, {});
    return secours && typeof secours === 'object' ? secours : {};
  }, [cleCachePendingFiches, cleSecoursPendingEnt]);

  const ecrirePendingNomenclatures = useCallback(
    (mapPending) => {
      ecrireStorageSecurise(cleCachePendingFiches, mapPending);
      ecrireStorageSecurise(cleSecoursPendingEnt, mapPending);
    },
    [cleCachePendingFiches, cleSecoursPendingEnt]
  );

  const getLignesPourFiche = useCallback(
    (fiche) => {
      if (!fiche) return [];
      const fid = String(fiche.id);
      const prodKey = normaliserCleArticle(fiche.id_article_produit);
      if (Array.isArray(lignesFichesMap[fid]) && lignesFichesMap[fid].length > 0) {
        return lignesFichesMap[fid];
      }
      if (prodKey && Array.isArray(lignesParProduitMap[prodKey]) && lignesParProduitMap[prodKey].length > 0) {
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
      if (nomFam.includes('MATIERE') || nomFam.includes('INGREDIENT')) return 'INGREDIENT';
      if (nomFam.includes('BOISSON') || nomFam.includes('NEGOCE') || nomFam.includes('REVENTE')) {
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
        const prodKey = normaliserCleArticle(f.id_article_produit);
        if (prodKey && !parProduit.has(prodKey)) {
          parProduit.set(prodKey, { ...f, id_article_produit: prodKey });
        }
      }
      const fichesUniques = Array.from(parProduit.values());
      const lignesNettoyees = {};
      const lignesParProduitNettoyees = { ...lignesProduitActuelles };

      for (const f of tries) {
        const fid = String(f.id);
        const prodKey = normaliserCleArticle(f.id_article_produit);
        const dispo =
          Array.isArray(lignesActuelles[fid]) && lignesActuelles[fid].length > 0
            ? lignesActuelles[fid]
            : prodKey && lignesParProduitNettoyees[prodKey]?.length
              ? lignesParProduitNettoyees[prodKey]
              : [];
        if (prodKey && dispo.length > 0 && !lignesParProduitNettoyees[prodKey]?.length) {
          lignesParProduitNettoyees[prodKey] = dispo;
        }
      }

      for (const f of fichesUniques) {
        const fid = String(f.id);
        const prodKey = normaliserCleArticle(f.id_article_produit);
        const finales =
          Array.isArray(lignesActuelles[fid]) && lignesActuelles[fid].length > 0
            ? lignesActuelles[fid]
            : prodKey && lignesParProduitNettoyees[prodKey]?.length
              ? lignesParProduitNettoyees[prodKey]
              : [];
        if (finales.length > 0) {
          lignesNettoyees[fid] = finales.map((l) => ({
            ...l,
            id_fiche: f.id,
            id_article_ingredient: normaliserCleArticle(l.id_article_ingredient),
          }));
          if (prodKey) lignesParProduitNettoyees[prodKey] = lignesNettoyees[fid];
        }
      }

      return { fichesUniques, lignesNettoyees, lignesParProduitNettoyees };
    },
    []
  );

  const persisterFicheEtLignesSupabase = useCallback(
    async ({ fiche, lignes }) => {
      const prodKey = normaliserCleArticle(fiche.id_article_produit);
      const maintenantIso = new Date().toISOString();
      const payloadFiche = {
        id_entreprise: entrepriseNorm,
        module: moduleActuel,
        id_article_produit: prodKey,
        quantite_base: Number(fiche.quantite_base || 1),
        charges_additionnelles: Number(fiche.charges_additionnelles || 0),
        cout_total_estime: Number(fiche.cout_total_estime || 0),
        cout_unitaire_estime: Number(fiche.cout_unitaire_estime || 0),
        updated_at: maintenantIso,
      };

      const { data: existDb, error: errExist } = await supabase
        .from('fiches_production')
        .select('id')
        .ilike('id_entreprise', entrepriseNorm)
        .eq('id_article_produit', prodKey);

      if (errExist) {
        if (estErreurTableManquante(errExist)) {
          return { tableAbsente: true, ficheId: fiche.id, lignesPersistees: lignes };
        }
        throw errExist;
      }

      let ficheId = fiche.id;
      if (existDb?.length) {
        ficheId = existDb[0].id;
        const extraIds = existDb.slice(1).map((r) => r.id);
        if (extraIds.length) {
          await supabase.from('lignes_fiche_production').delete().in('id_fiche', extraIds);
          await supabase.from('fiches_production').delete().in('id', extraIds);
        }
        const { error: errUpd } = await supabase
          .from('fiches_production')
          .update(payloadFiche)
          .eq('id', ficheId);
        if (errUpd) throw errUpd;
      } else {
        const { data: inserted, error: errIns } = await supabase
          .from('fiches_production')
          .insert([{ ...payloadFiche, created_at: fiche.created_at || maintenantIso }])
          .select()
          .single();
        if (errIns) throw errIns;
        ficheId = inserted?.id || ficheId;
      }

      const { error: errDelLignes } = await supabase
        .from('lignes_fiche_production')
        .delete()
        .eq('id_fiche', ficheId);
      if (errDelLignes && !estErreurTableManquante(errDelLignes)) throw errDelLignes;

      const lignesInsertDb = lignes.map((l) => ({
        id_fiche: ficheId,
        id_article_ingredient: normaliserCleArticle(l.id_article_ingredient),
        quantite_ingredient: Number(l.quantite_ingredient),
        unite: l.unite || 'UNITE',
      }));

      const { data: lignesInserees, error: errLignes } = await supabase
        .from('lignes_fiche_production')
        .insert(lignesInsertDb)
        .select('*');

      if (errLignes) {
        if (estErreurTableManquante(errLignes)) {
          return { tableAbsente: true, ficheId, lignesPersistees: lignes };
        }
        throw errLignes;
      }

      if (!Array.isArray(lignesInserees) || lignesInserees.length !== lignesInsertDb.length) {
        throw new Error('Confirmation incomplète des lignes.');
      }

      return {
        tableAbsente: false,
        ficheId,
        lignesPersistees: lignesInserees.map((l, idx) => ({
          ...l,
          id: l.id || `${ficheId}-L${idx + 1}`,
          id_article_ingredient: normaliserCleArticle(l.id_article_ingredient),
          designation: lignes[idx]?.designation || l.designation,
          prix_achat: lignes[idx]?.prix_achat ?? 0,
        })),
      };
    },
    [entrepriseNorm, moduleActuel]
  );

  const rejouerFileAttente = useCallback(async () => {
    if (syncEnCoursRef.current) return;
    const pending = lirePendingNomenclatures();
    const cles = Object.keys(pending);
    if (!cles.length) return;
    syncEnCoursRef.current = true;
    const restant = { ...pending };
    let derniereErreur = null;
    let synchroniseCount = 0;

    try {
      for (const prodKey of cles) {
        const item = pending[prodKey];
        if (!item?.fiche || !item?.lignes?.length) {
          delete restant[prodKey];
          continue;
        }
        try {
          await persisterFicheEtLignesSupabase({ fiche: item.fiche, lignes: item.lignes });
          delete restant[prodKey];
          synchroniseCount += 1;
        } catch (err) {
          derniereErreur = err;
        }
      }
      ecrirePendingNomenclatures(restant);

      if (synchroniseCount > 0) {
        setFeedback({
          type: 'succes',
          texte: `${synchroniseCount} nomenclature(s) synchronisée(s) vers Supabase.`,
        });
      } else if (derniereErreur) {
        setFeedback({
          type: 'erreur',
          texte: `Sync nomenclatures bloquée : ${derniereErreur?.message || 'erreur Supabase'}`,
        });
      }
    } finally {
      syncEnCoursRef.current = false;
    }
  }, [lirePendingNomenclatures, ecrirePendingNomenclatures, persisterFicheEtLignesSupabase]);

  const articlesProduitsFinis = useMemo(
    () => articles.filter((a) => estArticleProductible(getRoleArticle(a))),
    [articles, getRoleArticle]
  );

  const articlesIngredients = useMemo(
    () =>
      articles.filter((a) => {
        const id = getIdArticle(a);
        if (produitFicheId && id === normaliserCleArticle(produitFicheId)) return false;
        const role = getRoleArticle(a);
        return role === 'INGREDIENT' || role === 'MIXTE';
      }),
    [articles, getRoleArticle, produitFicheId]
  );

  const calculerStockDansDepot = useCallback(
    (articleId, depotId) => {
      if (!articleId || !depotId) return 0;
      const depotObj = depots.find((d) => String(d.id) === String(depotId));
      const nomDepotCible = depotObj ? getNomDepot(depotObj).trim().toUpperCase() : '';
      const matchDepot = (val) =>
        val &&
        (String(val) === String(depotId) ||
          (nomDepotCible && String(val).trim().toUpperCase() === nomDepotCible));

      let stock = 0;
      const flux = [...mouvements]
        .filter((m) => normaliserCleArticle(m.id_article) === normaliserCleArticle(articleId))
        .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));

      for (const m of flux) {
        const qte = Number(m.quantite || 0);
        const type = String(m.type_mouvement || '').toUpperCase();
        const estSource = matchDepot(m.id_depot_source);
        const estDest = matchDepot(m.id_depot_destination);
        if (type === 'INVENTAIRE' && (estSource || estDest)) stock = qte;
        else if (type === 'TRANSFERT') {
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
        .filter((m) => normaliserCleArticle(m.id_article) === normaliserCleArticle(articleId))
        .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
      for (const m of flux) {
        const q = Number(m.quantite || 0);
        const t = String(m.type_mouvement || '').toUpperCase();
        if (t === 'INVENTAIRE') stock = q;
        else if (t === 'TRANSFERT') continue;
        else if (t === 'SORTIE' || t === 'AVARIES') stock -= q;
        else stock += q;
      }
      return Math.max(0, Number(stock.toFixed(4)));
    },
    [mouvements]
  );

  const chargerTout = useCallback(async () => {
    if (!estBoutique) return;
    setChargement(true);
    try {
      await rejouerFileAttente();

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

      const fichesLocRaw =
        localSync?.recupererDonneesLocales?.(cleCacheFiches) ??
        lireStorageSecurise(cleCacheFiches, []);
      const fichesSecoursRaw = lireStorageSecurise(cleSecoursFichesEnt, []);
      const fichesLoc =
        Array.isArray(fichesLocRaw) && fichesLocRaw.length > 0 ? fichesLocRaw : fichesSecoursRaw;

      const lignesLoc =
        localSync?.recupererDonneesLocales?.(cleCacheLignesFiches) ??
        lireStorageSecurise(cleCacheLignesFiches, {});
      const lignesProdLocRaw =
        localSync?.recupererDonneesLocales?.(cleCacheLignesParProduit) ??
        lireStorageSecurise(cleCacheLignesParProduit, {});
      const lignesProdSecoursRaw = lireStorageSecurise(cleSecoursLignesProdEnt, {});

      const histLoc =
        localSync?.recupererDonneesLocales?.(cleCacheHistoriqueProd) ??
        lireStorageSecurise(cleCacheHistoriqueProd, []);
      const rolesLoc =
        localSync?.recupererDonneesLocales?.(cleCacheRolesArticles) ??
        lireStorageSecurise(cleCacheRolesArticles, {});

      const lignesLocalesObj = lignesLoc && typeof lignesLoc === 'object' ? lignesLoc : {};
      const lignesProdLocalesObj = {
        ...(lignesProdSecoursRaw && typeof lignesProdSecoursRaw === 'object'
          ? lignesProdSecoursRaw
          : {}),
        ...(lignesProdLocRaw && typeof lignesProdLocRaw === 'object' ? lignesProdLocRaw : {}),
      };

      if (Array.isArray(artLoc)) setArticles(artLoc);
      if (Array.isArray(depLoc)) setDepots(depLoc);
      if (Array.isArray(famLoc)) setFamilles(famLoc);
      if (Array.isArray(mouvLoc)) setMouvements(mouvLoc);

      const pendingObj = lirePendingNomenclatures();
      const fichesPending = Object.values(pendingObj)
        .map((p) => p?.fiche)
        .filter(Boolean);
      const fichesInitiales = [
        ...(Array.isArray(fichesLoc) ? fichesLoc : []),
        ...fichesPending,
      ];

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

      const results = await Promise.allSettled([
        fetchAllSupabaseRows(() =>
          supabase.from('articles_stock').select('*').ilike('id_entreprise', entrepriseNorm)
        ),
        fetchAllSupabaseRows(() =>
          supabase.from('depots_stock').select('*').ilike('id_entreprise', entrepriseNorm)
        ),
        fetchAllSupabaseRows(() =>
          supabase.from('familles_articles').select('*').ilike('id_entreprise', entrepriseNorm)
        ),
        fetchAllSupabaseRows(() =>
          supabase
            .from('mouvements_stock')
            .select('*')
            .ilike('id_entreprise', entrepriseNorm)
            .order('created_at', { ascending: false })
        ),
        fetchAllSupabaseRows(() =>
          supabase
            .from('fiches_production')
            .select('*')
            .ilike('id_entreprise', entrepriseNorm)
            .order('created_at', { ascending: false })
        ),
        fetchAllSupabaseRows(() =>
          supabase
            .from('productions')
            .select('*')
            .ilike('id_entreprise', entrepriseNorm)
            .order('created_at', { ascending: false })
        ),
      ]);

      const extraireRes = (res, fallback) => {
        if (res.status === 'fulfilled' && !res.value?.error && Array.isArray(res.value?.data)) {
          return { data: res.value.data, ok: true, error: null };
        }
        return {
          data: fallback,
          ok: false,
          error: res.status === 'rejected' ? res.reason : res.value?.error || null,
        };
      };

      const rArt = extraireRes(results[0], Array.isArray(artLoc) ? artLoc : []);
      const rDep = extraireRes(results[1], Array.isArray(depLoc) ? depLoc : []);
      const rFam = extraireRes(results[2], Array.isArray(famLoc) ? famLoc : []);
      const rMouv = extraireRes(results[3], Array.isArray(mouvLoc) ? mouvLoc : []);
      const rFiches = extraireRes(results[4], []);
      const rProd = extraireRes(results[5], []);

      if (!rFiches.ok && rFiches.error) {
        setFeedback({
          type: 'erreur',
          texte: `Lecture fiches impossible : ${rFiches.error?.message || rFiches.error}`,
        });
      }

      const fichesDbFiltrees = rFiches.ok
        ? rFiches.data.filter(
            (f) => !f?.module || String(f.module).trim().toUpperCase() === moduleActuel
          )
        : [];

      let fichesBrutes = fichesDbFiltrees.length > 0 ? fichesDbFiltrees : fichesInitiales;
      if (rFiches.ok && fichesDbFiltrees.length > 0 && fichesPending.length > 0) {
        const mapParProd = new Map();
        for (const f of fichesDbFiltrees) {
          const k = normaliserCleArticle(f?.id_article_produit);
          if (k) mapParProd.set(k, f);
        }
        for (const f of fichesPending) {
          const k = normaliserCleArticle(f?.id_article_produit);
          if (k && !mapParProd.has(k)) mapParProd.set(k, f);
        }
        fichesBrutes = Array.from(mapParProd.values());
      }

      const prodList =
        rProd.ok && rProd.data.length > 0
          ? rProd.data
          : Array.isArray(histLoc)
            ? histLoc
            : [];

      setArticles(rArt.data);
      setDepots(rDep.data);
      setFamilles(rFam.data);
      setMouvements(rMouv.data);
      setProductionsHist(prodList);

      const rolesHydrates = { ...(rolesLoc && typeof rolesLoc === 'object' ? rolesLoc : {}) };
      for (const a of rArt.data) {
        const id = getIdArticle(a);
        const roleDb = a?.role_production || a?.type_article_production || a?.categorie_production;
        if (roleDb) rolesHydrates[id] = String(roleDb).toUpperCase();
      }
      setRolesArticlesMap(rolesHydrates);
      ecrireStorageSecurise(cleCacheRolesArticles, rolesHydrates);
      localSync?.sauvegarderDonneesLocales?.(cleCacheRolesArticles, rolesHydrates);

      for (const [cle, val] of [
        [cleCacheArticles, rArt.data],
        [cleCacheDepots, rDep.data],
        [cleCacheFamilles, rFam.data],
        [cleCacheMouvements, rMouv.data],
        [cleCacheHistoriqueProd, prodList],
      ]) {
        ecrireStorageSecurise(cle, val);
        localSync?.sauvegarderDonneesLocales?.(cle, val);
      }

      const depotMP = rDep.data.find(
        (d) =>
          getNomDepot(d).toUpperCase().includes('MATIERE') ||
          getNomDepot(d).toUpperCase().includes('MATIÈRE')
      );
      const depotPrincipal = rDep.data.find((d) => String(d.id) !== String(depotMP?.id)) || rDep.data[0];
      const mpId = depotMP ? String(depotMP.id) : '';
      const destId = depotPrincipal ? String(depotPrincipal.id) : '';
      if (depotMP) setDepotMatieresPremieresId((prev) => prev || mpId);
      if (depotPrincipal) setDepotDestinationId((prev) => prev || destId);

      setSnapshotProductionInitial((prev) => {
        try {
          const parsed = JSON.parse(prev);
          return JSON.stringify({
            ...parsed,
            depotMP: parsed.depotMP || mpId,
            depotDest: parsed.depotDest || destId,
          });
        } catch {
          return prev;
        }
      });

      const lignesFusionnees = rFiches.ok ? {} : { ...lignesLocalesObj };
      const lignesProdFusionnees = rFiches.ok ? {} : { ...lignesProdLocalesObj };
      for (const prodKey of Object.keys(pendingObj)) {
        const item = pendingObj[prodKey];
        if (item?.lignes?.length) {
          lignesProdFusionnees[normaliserCleArticle(prodKey)] = item.lignes;
          if (item?.fiche?.id) lignesFusionnees[String(item.fiche.id)] = item.lignes;
        }
      }

      const tousIdsFiches = Array.from(
        new Set(
          [
            ...fichesDbFiltrees.map((f) => f?.id),
            ...fichesBrutes.map((f) => f?.id),
          ].filter(Boolean)
        )
      );

      if (tousIdsFiches.length > 0) {
        const lignesData = [];
        let errLignes = null;

        for (let i = 0; i < tousIdsFiches.length; i += TAILLE_LOT_IN) {
          const chunkIds = tousIdsFiches.slice(i, i + TAILLE_LOT_IN);
          const resChunk = await fetchAllSupabaseRows(() =>
            supabase.from('lignes_fiche_production').select('*').in('id_fiche', chunkIds)
          );
          if (resChunk.error) {
            errLignes = resChunk.error;
            break;
          }
          lignesData.push(...resChunk.data);
        }

        if (errLignes) {
          setFeedback({
            type: 'erreur',
            texte: `Lecture lignes fiches impossible : ${errLignes?.message || errLignes}`,
          });
        } else if (Array.isArray(lignesData) && lignesData.length > 0) {
          const remoteByFiche = {};
          for (const l of lignesData) {
            const key = String(l.id_fiche);
            (remoteByFiche[key] ||= []).push({
              ...l,
              id_article_ingredient: normaliserCleArticle(l.id_article_ingredient),
            });
          }
          for (const key of Object.keys(remoteByFiche)) {
            if (remoteByFiche[key].length > 0) {
              lignesFusionnees[key] = remoteByFiche[key];
              const ficheCorrespondante = fichesBrutes.find(
                (f) => String(f.id) === String(key)
              );
              const prodKey = normaliserCleArticle(ficheCorrespondante?.id_article_produit);
              if (prodKey) lignesProdFusionnees[prodKey] = remoteByFiche[key];
            }
          }
        }
      }

      const { fichesUniques, lignesNettoyees, lignesParProduitNettoyees } =
        deduplicaterFichesParProduit(fichesBrutes, lignesFusionnees, lignesProdFusionnees);

      sauvegarderNomenclaturesFiges(fichesUniques, lignesNettoyees, lignesParProduitNettoyees);
    } finally {
      setChargement(false);
    }
  }, [
    estBoutique,
    entrepriseNorm,
    moduleActuel,
    rejouerFileAttente,
    cleCacheArticles,
    cleCacheDepots,
    cleCacheFamilles,
    cleCacheMouvements,
    cleCacheFiches,
    cleCacheLignesFiches,
    cleCacheLignesParProduit,
    cleCacheHistoriqueProd,
    cleCacheRolesArticles,
    cleSecoursFichesEnt,
    cleSecoursLignesProdEnt,
    lirePendingNomenclatures,
    deduplicaterFichesParProduit,
    sauvegarderNomenclaturesFiges,
  ]);

  useEffect(() => {
    chargerTout();
  }, [chargerTout]);

  useEffect(() => {
    if (!estBoutique || typeof window === 'undefined') return;
    const onOnline = () => chargerTout();
    window.addEventListener('online', onOnline);
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') chargerTout();
    });
    return () => {
      window.removeEventListener('online', onOnline);
      authListener?.subscription?.unsubscribe?.();
    };
  }, [estBoutique, chargerTout]);

  useEffect(() => {
    if (!estBoutique || !entrepriseNorm) return;
    const nomCanal = `prod-realtime-${entrepriseNorm}-${moduleActuel}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    const canal = supabase
      .channel(nomCanal)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'mouvements_stock',
        },
        async () => {
          try {
            const { data, error } = await fetchAllSupabaseRows(() =>
              supabase
                .from('mouvements_stock')
                .select('*')
                .ilike('id_entreprise', entrepriseNorm)
                .order('created_at', { ascending: false })
            );
            if (!error && Array.isArray(data)) {
              const filtres = data.filter(
                (m) => !m?.module || String(m.module).trim().toUpperCase() === moduleActuel
              );
              setMouvements(filtres);
              ecrireStorageSecurise(cleCacheMouvements, filtres);
              localSync?.sauvegarderDonneesLocales?.(cleCacheMouvements, filtres);
            }
          } catch {}
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'fiches_production',
        },
        () => {
          chargerTout();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'lignes_fiche_production',
        },
        () => {
          chargerTout();
        }
      )
      .subscribe();
    return () => {
      try {
        supabase.removeChannel(canal);
      } catch {}
    };
  }, [estBoutique, entrepriseNorm, moduleActuel, cleCacheMouvements, chargerTout]);

  const libelleRole = (role) => {
    if (role === 'PRODUCTION') return 'Produits';
    if (role === 'INGREDIENT') return 'Ingrédients';
    if (role === 'MIXTE') return 'Mix';
    return 'Négoce';
  };

  const definirRoleArticle = async (article, nouveauRole) => {
    if (!peutModifier) return;
    const id = getIdArticle(article);
    const roleActuel = getRoleArticle(article);
    if (roleActuel === nouveauRole) return;

    const maj = { ...rolesArticlesMap, [id]: nouveauRole };
    setRolesArticlesMap(maj);
    ecrireStorageSecurise(cleCacheRolesArticles, maj);
    localSync?.sauvegarderDonneesLocales?.(cleCacheRolesArticles, maj);
    if (!estArticleProductible(nouveauRole) && String(articleOuvertId) === id) {
      setArticleOuvertId(null);
    }
    let erreurDb = null;
    try {
      const { error } = await supabase
        .from('articles_stock')
        .update({ role_production: nouveauRole })
        .ilike('id_entreprise', entrepriseNorm)
        .or(`id.eq.${id},id_article.eq.${id}`);
      if (error) erreurDb = error;
    } catch (err) {
      erreurDb = err;
    }
    setFeedback({
      type: erreurDb ? 'info' : 'succes',
      texte: erreurDb ? 'Rôle enregistré en local.' : 'Rôle mis à jour.',
    });
  };

  const chargerFicheDansFormulaire = (fiche, lignesFicheCourante) => {
    if (!peutModifier) return;
    const lignesSource =
      Array.isArray(lignesFicheCourante) && lignesFicheCourante.length > 0
        ? lignesFicheCourante
        : getLignesPourFiche(fiche);
    const prodKey = normaliserCleArticle(fiche.id_article_produit);
    const baseVal = Number(fiche.quantite_base || 1);
    const chargesVal = Number(fiche.charges_additionnelles || 0);
    const lignesMappees = lignesSource.map((l) => {
      const idIng = normaliserCleArticle(l.id_article_ingredient);
      const aIng = articles.find((x) => getIdArticle(x) === idIng);
      return {
        id_article_ingredient: idIng,
        designation: aIng ? getDesignation(aIng) : l.designation || `#${idIng}`,
        quantite_ingredient: Number(l.quantite_ingredient || 0),
        unite: l.unite || 'UNITE',
        prix_achat: aIng ? getPrixAchat(aIng) : Number(l.prix_achat || 0),
      };
    });

    setFicheEnEditionId(fiche.id);
    setProduitFicheId(prodKey);
    setQuantiteBaseFiche(baseVal);
    setChargesAdditionnellesFiche(chargesVal);
    setIngredientsFiche(lignesMappees);
    setIngredientEnEditionCle(null);
    setIngredientSelectionneId('');
    setQuantiteIngredientSaisie(1);
    setUniteIngredientSaisie('UNITE');
    setSnapshotNomenclatureInitial(
      JSON.stringify({
        ficheEnEditionId: String(fiche.id),
        produitFicheId: prodKey,
        quantiteBaseFiche: baseVal,
        chargesAdditionnellesFiche: chargesVal,
        ingredientsSnapshot: serialiserIngredientsSnapshot(lignesMappees),
      })
    );
    setFicheActionModaleId(null);
    setAfficherDetailsDansModale(false);
    setOnglet('FICHES');
    setVueNomenclature('NOUVEAU');
    setModaleNomenclatureOuverte(true);
  };

  const chargerLigneIngredientDansZoneSaisie = (ing) => {
    const idIng = normaliserCleArticle(ing.id_article_ingredient);
    setIngredientEnEditionCle(idIng);
    setIngredientSelectionneId(idIng);
    setQuantiteIngredientSaisie(Number(ing.quantite_ingredient || 1));
    setUniteIngredientSaisie(ing.unite || 'UNITE');
    setFeedback(null);
  };

  const estModifieFormulaireNomenclature = useMemo(() => {
    if (!normaliserCleArticle(produitFicheId) || ingredientsFiche.length === 0) return false;
    const courant = JSON.stringify({
      ficheEnEditionId: ficheEnEditionId ? String(ficheEnEditionId) : null,
      produitFicheId: normaliserCleArticle(produitFicheId),
      quantiteBaseFiche: Number(quantiteBaseFiche || 1),
      chargesAdditionnellesFiche: Number(chargesAdditionnellesFiche || 0),
      ingredientsSnapshot: serialiserIngredientsSnapshot(ingredientsFiche),
    });
    return courant !== snapshotNomenclatureInitial;
  }, [
    ficheEnEditionId,
    produitFicheId,
    quantiteBaseFiche,
    chargesAdditionnellesFiche,
    ingredientsFiche,
    snapshotNomenclatureInitial,
  ]);

  const supprimerNomenclature = async (fiche) => {
    if (!fiche || !peutSupprimer) return;
    setEnCours(true);
    setFeedback(null);
    try {
      const prodKey = normaliserCleArticle(fiche.id_article_produit);
      await supabase.from('lignes_fiche_production').delete().eq('id_fiche', fiche.id);
      await supabase
        .from('fiches_production')
        .delete()
        .ilike('id_entreprise', entrepriseNorm)
        .eq('id_article_produit', prodKey);

      const pending = lirePendingNomenclatures();
      delete pending[prodKey];
      ecrirePendingNomenclatures(pending);

      const fichesMaj = fiches.filter(
        (f) => normaliserCleArticle(f.id_article_produit) !== prodKey
      );
      const lignesMaj = { ...lignesFichesMap };
      for (const f of fiches) {
        if (normaliserCleArticle(f.id_article_produit) === prodKey) delete lignesMaj[String(f.id)];
      }
      const lignesProdMaj = { ...lignesParProduitMap };
      delete lignesProdMaj[prodKey];

      sauvegarderNomenclaturesFiges(fichesMaj, lignesMaj, lignesProdMaj);
      if (String(ficheChoisieId) === String(fiche.id)) setFicheChoisieId('');
      if (String(ficheEnEditionId) === String(fiche.id)) {
        setFicheEnEditionId(null);
        setProduitFicheId('');
        setIngredientsFiche([]);
        setIngredientEnEditionCle(null);
      }
      setFicheActionModaleId(null);
      setAfficherDetailsDansModale(false);
      setFeedback({ type: 'succes', texte: 'Nomenclature supprimée.' });
    } catch (err) {
      setFeedback({ type: 'erreur', texte: err.message });
    } finally {
      setEnCours(false);
    }
  };

  const resumeFicheSaisie = useMemo(() => {
    const totalIng = ingredientsFiche.reduce((acc, ing) => {
      const art = articles.find(
        (a) => getIdArticle(a) === normaliserCleArticle(ing.id_article_ingredient)
      );
      const pu = art ? getPrixAchat(art) : Number(ing.prix_achat || 0);
      return acc + Number(ing.quantite_ingredient || 0) * pu;
    }, 0);
    const coutTotal = totalIng + Number(chargesAdditionnellesFiche || 0);
    const base = Math.max(1, Number(quantiteBaseFiche || 1));
    return { coutTotal, coutUnitaire: coutTotal / base };
  }, [ingredientsFiche, chargesAdditionnellesFiche, quantiteBaseFiche, articles]);

  const ajouterIngredientALaFiche = () => {
    if (!peutCreer && !peutModifier) return;
    const idIng = normaliserCleArticle(ingredientSelectionneId);
    if (!idIng) {
      setFeedback({ type: 'erreur', texte: 'Sélectionnez un ingrédient.' });
      return;
    }
    if (produitFicheId && idIng === normaliserCleArticle(produitFicheId)) {
      setFeedback({ type: 'erreur', texte: 'Article et ingrédient identiques.' });
      return;
    }
    const qte = Number(quantiteIngredientSaisie);
    if (Number.isNaN(qte) || qte <= 0) {
      setFeedback({ type: 'erreur', texte: 'Quantité invalide.' });
      return;
    }
    const art = articles.find((a) => getIdArticle(a) === idIng);
    if (!art) return;

    setFeedback(null);
    setIngredientsFiche((prev) => {
      if (ingredientEnEditionCle) {
        const idxEdition = prev.findIndex(
          (x) => normaliserCleArticle(x.id_article_ingredient) === ingredientEnEditionCle
        );
        if (idxEdition !== -1) {
          const copy = [...prev];
          const ligneRemplacee = {
            ...copy[idxEdition],
            id_article_ingredient: idIng,
            designation: getDesignation(art),
            quantite_ingredient: qte,
            unite: uniteIngredientSaisie,
            prix_achat: getPrixAchat(art),
          };
          copy[idxEdition] = ligneRemplacee;
          if (ingredientEnEditionCle !== idIng) {
            return copy.filter(
              (x, i) =>
                i === idxEdition || normaliserCleArticle(x.id_article_ingredient) !== idIng
            );
          }
          return copy;
        }
      }

      const idx = prev.findIndex((x) => normaliserCleArticle(x.id_article_ingredient) === idIng);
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
          id_article_ingredient: idIng,
          designation: getDesignation(art),
          quantite_ingredient: qte,
          unite: uniteIngredientSaisie,
          prix_achat: getPrixAchat(art),
        },
      ];
    });
    setIngredientEnEditionCle(null);
    setQuantiteIngredientSaisie(1);
  };

  const enregistrerFicheProduction = async (e) => {
    e.preventDefault();
    const autoriseSave = ficheEnEditionId ? peutModifier : peutCreer;
    if (!autoriseSave || !estModifieFormulaireNomenclature) return;
    const prodKey = normaliserCleArticle(produitFicheId);
    if (!prodKey) {
      setFeedback({ type: 'erreur', texte: 'Choisissez un article à produire.' });
      return;
    }
    if (!ingredientsFiche.length) {
      setFeedback({ type: 'erreur', texte: 'Ajoutez au moins un ingrédient.' });
      return;
    }

    setEnCours(true);
    setFeedback(null);
    try {
      const maintenantIso = new Date().toISOString();
      const existantes = fiches.filter(
        (f) => normaliserCleArticle(f.id_article_produit) === prodKey
      );
      const ficheCible =
        fiches.find((f) => String(f.id) === String(ficheEnEditionId)) || existantes[0] || null;

      const ficheCandidate = {
        id: ficheCible?.id || `FICHE-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
        id_entreprise: entrepriseNorm,
        module: moduleActuel,
        id_article_produit: prodKey,
        quantite_base: Number(quantiteBaseFiche || 1),
        charges_additionnelles: Number(chargesAdditionnellesFiche || 0),
        cout_total_estime: resumeFicheSaisie.coutTotal,
        cout_unitaire_estime: resumeFicheSaisie.coutUnitaire,
        created_at: ficheCible?.created_at || maintenantIso,
        updated_at: maintenantIso,
      };

      const lignesNormalisees = ingredientsFiche.map((l, idx) => ({
        id: `${ficheCandidate.id}-L${idx + 1}`,
        id_fiche: ficheCandidate.id,
        id_article_ingredient: normaliserCleArticle(l.id_article_ingredient),
        designation: l.designation,
        quantite_ingredient: Number(l.quantite_ingredient),
        unite: l.unite || 'UNITE',
        prix_achat: Number(l.prix_achat || 0),
      }));

      let ficheId = ficheCandidate.id;
      let lignesPayload = lignesNormalisees;
      let sauvegardeDistanteOk = false;
      let messageErreurDistante = '';

      try {
        const resSync = await persisterFicheEtLignesSupabase({
          fiche: ficheCandidate,
          lignes: lignesNormalisees,
        });
        ficheId = resSync.ficheId;
        lignesPayload = resSync.lignesPersistees;
        sauvegardeDistanteOk = !resSync.tableAbsente;
        const pending = lirePendingNomenclatures();
        delete pending[prodKey];
        ecrirePendingNomenclatures(pending);
      } catch (errSync) {
        messageErreurDistante = errSync?.message || 'Erreur distante';
        const pending = lirePendingNomenclatures();
        pending[prodKey] = { fiche: ficheCandidate, lignes: lignesNormalisees };
        ecrirePendingNomenclatures(pending);
      }

      const ficheEnregistree = { ...ficheCandidate, id: ficheId };
      const fichesSansDoublons = [
        ficheEnregistree,
        ...fiches.filter((f) => normaliserCleArticle(f.id_article_produit) !== prodKey),
      ];
      const lignesMaj = { ...lignesFichesMap };
      for (const f of existantes) delete lignesMaj[String(f.id)];
      lignesMaj[String(ficheId)] = lignesPayload;
      const lignesProdMaj = { ...lignesParProduitMap, [prodKey]: lignesPayload };

      sauvegarderNomenclaturesFiges(fichesSansDoublons, lignesMaj, lignesProdMaj);

      const rolesMaj = {
        ...rolesArticlesMap,
        [prodKey]:
          rolesArticlesMap[prodKey] === 'INGREDIENT'
            ? 'MIXTE'
            : rolesArticlesMap[prodKey] || 'PRODUCTION',
      };
      setRolesArticlesMap(rolesMaj);
      ecrireStorageSecurise(cleCacheRolesArticles, rolesMaj);
      localSync?.sauvegarderDonneesLocales?.(cleCacheRolesArticles, rolesMaj);

      setFicheChoisieId(String(ficheId));
      setFicheEnEditionId(null);
      setProduitFicheId('');
      setQuantiteBaseFiche(1);
      setChargesAdditionnellesFiche(0);
      setIngredientsFiche([]);
      setIngredientEnEditionCle(null);
      setSnapshotNomenclatureInitial(null);
      setModaleNomenclatureOuverte(false);
      setVueNomenclature('LISTE');

      setFeedback({
        type: sauvegardeDistanteOk ? 'succes' : 'info',
        texte: sauvegardeDistanteOk
          ? 'Nomenclature enregistrée et synchronisée.'
          : `Nomenclature figée en local (${messageErreurDistante || 'synchro en attente'}).`,
      });
    } catch (err) {
      setFeedback({ type: 'erreur', texte: err.message });
    } finally {
      setEnCours(false);
    }
  };

  const simulationProduction = useMemo(() => {
    const fiche = fiches.find((f) => String(f.id) === String(ficheChoisieId));
    if (!fiche) {
      return { fiche: null, ratio: 0, lignes: [], coutTotal: 0, coutUnitaire: 0, manqueStock: false };
    }
    const qteProd = Math.max(0, Number(quantiteAProduire || 0));
    const ratio = qteProd / Math.max(1, Number(fiche.quantite_base || 1));
    let manqueStock = false;
    let totalIngredients = 0;

    const lignesSimulees = getLignesPourFiche(fiche).map((l) => {
      const idIng = normaliserCleArticle(l.id_article_ingredient);
      const artIng = articles.find((a) => getIdArticle(a) === idIng);
      const pu = artIng ? getPrixAchat(artIng) : Number(l.prix_achat || 0);
      const qteNecessaire = Number((Number(l.quantite_ingredient || 0) * ratio).toFixed(4));
      const stockDispoMP = calculerStockDansDepot(idIng, depotMatieresPremieresId);
      const stockApresDestockage = Number((stockDispoMP - qteNecessaire).toFixed(4));
      const suffisant = stockDispoMP >= qteNecessaire;
      if (!suffisant) manqueStock = true;
      const coutLigne = qteNecessaire * pu;
      totalIngredients += coutLigne;
      return {
        id_article_ingredient: idIng,
        designation: artIng ? getDesignation(artIng) : l.designation || `#${idIng}`,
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

    const coutTotal = totalIngredients + Number(fiche.charges_additionnelles || 0) * ratio;
    return {
      fiche,
      ratio,
      lignes: lignesSimulees,
      coutTotal,
      coutUnitaire: qteProd > 0 ? coutTotal / qteProd : 0,
      manqueStock,
    };
  }, [
    ficheChoisieId,
    quantiteAProduire,
    fiches,
    getLignesPourFiche,
    articles,
    depotMatieresPremieresId,
    calculerStockDansDepot,
  ]);

  const estModifieProduction = useMemo(() => {
    const courant = JSON.stringify({
      ficheId: String(ficheChoisieId || ''),
      depotMP: String(depotMatieresPremieresId || ''),
      depotDest: String(depotDestinationId || ''),
      qte: Number(quantiteAProduire || 0),
      date: String(dateProduction || ''),
      motif: String(motifProduction || '').trim(),
    });
    return courant !== snapshotProductionInitial;
  }, [
    ficheChoisieId,
    depotMatieresPremieresId,
    depotDestinationId,
    quantiteAProduire,
    dateProduction,
    motifProduction,
    snapshotProductionInitial,
  ]);

  const executerProduction = async (e) => {
    e.preventDefault();
    if (!peutCreer || enCours || !simulationProduction.fiche || !estModifieProduction) return;
    if (!depotMatieresPremieresId || !depotDestinationId) {
      setFeedback({ type: 'erreur', texte: 'Sélectionnez les deux dépôts.' });
      return;
    }
    const qteProd = Number(quantiteAProduire);
    if (Number.isNaN(qteProd) || qteProd <= 0 || simulationProduction.manqueStock) {
      setFeedback({ type: 'erreur', texte: 'Stock ou quantité invalide.' });
      return;
    }

    setEnCours(true);
    setFeedback(null);
    try {
      const operateur = obtenirOperateur();
      const numeroProd = `PRD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
      const idProduit = normaliserCleArticle(simulationProduction.fiche.id_article_produit);
      const artProduit = articles.find((a) => getIdArticle(a) === idProduit);
      const refDoc = (motifProduction || `PROD - ${artProduit ? getDesignation(artProduit) : idProduit}`)
        .trim()
        .toUpperCase();
      const dateIso = dateProduction
        ? `${dateProduction}T${new Date().toTimeString().slice(0, 8)}.000Z`
        : new Date().toISOString();

      const mouvementsADeposer = simulationProduction.lignes
        .filter((ing) => ing.qteNecessaire > 0)
        .map((ing) => ({
          id_entreprise: entrepriseNorm,
          module: moduleActuel,
          type_mouvement: 'SORTIE',
          id_depot_source: Number.isNaN(Number(depotMatieresPremieresId))
            ? depotMatieresPremieresId
            : parseInt(depotMatieresPremieresId, 10),
          id_depot_destination: null,
          id_article: Number.isNaN(Number(ing.id_article_ingredient))
            ? ing.id_article_ingredient
            : parseInt(ing.id_article_ingredient, 10),
          quantite: formaterQuantiteMouvement(ing.qteNecessaire),
          motif_remarque: numeroProd,
          reference: refDoc,
          operateur,
          created_at: dateIso,
        }));

      mouvementsADeposer.push({
        id_entreprise: entrepriseNorm,
        module: moduleActuel,
        type_mouvement: 'ENTREE_STOCK',
        id_depot_source: null,
        id_depot_destination: Number.isNaN(Number(depotDestinationId))
          ? depotDestinationId
          : parseInt(depotDestinationId, 10),
        id_article: Number.isNaN(Number(idProduit)) ? idProduit : parseInt(idProduit, 10),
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
      ecrireStorageSecurise(cleCacheMouvements, mouvementsMisAJour);
      localSync?.sauvegarderDonneesLocales?.(cleCacheMouvements, mouvementsMisAJour);

      const coutUnitaireArrondi = Math.round(simulationProduction.coutUnitaire);
      const articlesMisAJour = articles.map((a) => {
        const aid = getIdArticle(a);
        if (simulationProduction.lignes.some((l) => normaliserCleArticle(l.id_article_ingredient) === aid)) {
          const s = calculerStockGlobal(aid, mouvementsMisAJour);
          return { ...a, Quantite_Stock: s, quantite_stock: s };
        }
        if (aid === idProduit) {
          const s = calculerStockGlobal(idProduit, mouvementsMisAJour);
          return { ...a, Quantite_Stock: s, quantite_stock: s, Prix_Achat: coutUnitaireArrondi, prix_achat: coutUnitaireArrondi };
        }
        return a;
      });
      setArticles(articlesMisAJour);
      ecrireStorageSecurise(cleCacheArticles, articlesMisAJour);
      localSync?.sauvegarderDonneesLocales?.(cleCacheArticles, articlesMisAJour);

      const nouvelleProd = {
        id: `PRD-LOCAL-${Date.now()}`,
        id_entreprise: entrepriseNorm,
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
      const { data: prodIns } = await supabase.from('productions').insert([nouvelleProd]).select().single();
      const histMaj = [prodIns || nouvelleProd, ...productionsHist];
      setProductionsHist(histMaj);
      ecrireStorageSecurise(cleCacheHistoriqueProd, histMaj);
      localSync?.sauvegarderDonneesLocales?.(cleCacheHistoriqueProd, histMaj);

      const todayIso = new Date().toISOString().split('T')[0];
      setFicheChoisieId('');
      setQuantiteAProduire(1);
      setMotifProduction('');
      setSnapshotProductionInitial(
        JSON.stringify({
          ficheId: '',
          depotMP: String(depotMatieresPremieresId || ''),
          depotDest: String(depotDestinationId || ''),
          qte: 1,
          date: todayIso,
          motif: '',
        })
      );
      setFeedback({ type: 'succes', texte: `Production ${numeroProd} validée.` });
    } catch (err) {
      setFeedback({ type: 'erreur', texte: err.message });
    } finally {
      setEnCours(false);
    }
  };

  if (!autoriserLecture) {
    return (
      <div className="bg-rose-50 border border-rose-300 text-rose-950 p-3 rounded-xl text-xs font-bold">
        Accès refusé au module Production.
      </div>
    );
  }

  if (!estBoutique) {
    return (
      <div className="bg-amber-50 border border-amber-300 text-amber-950 p-3 rounded-xl text-xs font-bold">
        Module BOUTIQUE requis.
      </div>
    );
  }

  const articlesFiltresRoles = articles.filter((a) => {
    const role = getRoleArticle(a);
    if (filtreRoleVue !== 'TOUS' && role !== filtreRoleVue) return false;
    if (!rechercheArticleRole.trim()) return true;
    return getDesignation(a).toLowerCase().includes(rechercheArticleRole.trim().toLowerCase());
  });

  const afficherColonneActionArticles = filtreRoleVue === 'TOUS';

  const ficheChoisieObj = fiches.find((f) => String(f.id) === String(ficheChoisieId));
  const produitFicheChoisieObj = ficheChoisieObj
    ? articles.find((a) => getIdArticle(a) === normaliserCleArticle(ficheChoisieObj.id_article_produit))
    : null;
  const depotMPObj = depots.find((d) => String(d.id) === String(depotMatieresPremieresId));
  const depotDestObj = depots.find((d) => String(d.id) === String(depotDestinationId));
  const produitFicheSaisieObj = articles.find(
    (a) => getIdArticle(a) === normaliserCleArticle(produitFicheId)
  );
  const ingredientSaisieObj = articles.find(
    (a) => getIdArticle(a) === normaliserCleArticle(ingredientSelectionneId)
  );

  const ficheActionObj = ficheActionModaleId
    ? fiches.find((f) => String(f.id) === String(ficheActionModaleId))
    : null;
  const ficheActionArt = ficheActionObj
    ? articles.find((a) => getIdArticle(a) === normaliserCleArticle(ficheActionObj.id_article_produit))
    : null;
  const ficheActionLignes = ficheActionObj ? getLignesPourFiche(ficheActionObj) : [];
  const rechercheNorm = rechercheModale.trim().toLowerCase();

  const libelleArticleChoisie = ficheChoisieObj
    ? produitFicheChoisieObj
      ? getDesignation(produitFicheChoisieObj)
      : `#${ficheChoisieObj.id_article_produit}`
    : 'Choisir';
  const libelleDepotSource = depotMPObj ? getNomDepot(depotMPObj) : 'Choisir';
  const libelleDepotDest = depotDestObj ? getNomDepot(depotDestObj) : 'Choisir';

  const autoriseSaveNomenclature = ficheEnEditionId ? peutModifier : peutCreer;

  return (
    <div ref={conteneurRef} className="space-y-2.5 text-xs text-slate-900 w-full max-w-6xl mx-auto px-1.5 py-2 sm:p-4">
      <header className="bg-slate-950 text-white p-2.5 sm:px-4 sm:py-3 rounded-2xl border border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm sm:text-base shrink-0">🏭</span>
            <h1 className="font-black uppercase tracking-tight text-xs sm:text-sm truncate">
              Production
            </h1>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 text-[9px] sm:text-[10px] font-bold shrink-0">
            {moduleActuel}
          </span>
        </div>

        <nav className="grid grid-cols-4 gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => setOnglet('LANCER')}
            className={`px-1.5 py-1.5 sm:px-3 sm:py-2 rounded-xl font-black text-[9px] sm:text-[11px] uppercase text-center truncate cursor-pointer transition ${
              onglet === 'LANCER'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            Lancer
          </button>

          <button
            type="button"
            onClick={ouvrirListeNomenclatures}
            className={`px-1.5 py-1.5 sm:px-3 sm:py-2 rounded-xl font-black text-[9px] sm:text-[11px] uppercase text-center truncate cursor-pointer transition ${
              onglet === 'FICHES'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            Nomenclatures
          </button>

          <button
            type="button"
            onClick={() => setOnglet('ROLES_ARTICLES')}
            className={`px-1.5 py-1.5 sm:px-3 sm:py-2 rounded-xl font-black text-[9px] sm:text-[11px] uppercase text-center truncate cursor-pointer transition ${
              onglet === 'ROLES_ARTICLES'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            Articles
          </button>

          <button
            type="button"
            onClick={() => setOnglet('HISTORIQUE')}
            className={`px-1.5 py-1.5 sm:px-3 sm:py-2 rounded-xl font-black text-[9px] sm:text-[11px] uppercase text-center truncate cursor-pointer transition ${
              onglet === 'HISTORIQUE'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            Historique
          </button>
        </nav>
      </header>

      {estLectureSeule && (
        <div className="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 font-bold text-[11px]">
          🔒 Licence expirée : consultation active, création, modification et suppression désactivées.
        </div>
      )}

      {feedback && (
        <div
          className={`px-3 py-2 rounded-xl border font-semibold flex items-center justify-between gap-2 text-[11px] ${
            feedback.type === 'succes'
              ? 'bg-emerald-50 text-emerald-950 border-emerald-200'
              : feedback.type === 'info'
                ? 'bg-sky-50 text-sky-950 border-sky-200'
                : 'bg-rose-50 text-rose-950 border-rose-200'
          }`}
        >
          <span className="truncate">{feedback.texte}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-black px-1.5 py-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {chargement && articles.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 text-center font-semibold text-slate-600">
          Chargement…
        </div>
      )}

      {onglet === 'LANCER' && (
        <form
          onSubmit={executerProduction}
          className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 space-y-3 shadow-xs"
        >
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
            <div className="min-w-0">
              <label className="block text-[8px] sm:text-[10px] font-black uppercase text-slate-500 mb-1 truncate">
                Date
              </label>
              <input
                type="date"
                disabled={!peutCreer}
                value={dateProduction}
                onFocus={selectionnerToutAuClic}
                onChange={(e) => setDateProduction(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 sm:px-3 py-2 font-semibold text-slate-900 text-[10px] sm:text-xs disabled:opacity-60"
              />
            </div>
            <FieldButton
              label="Article"
              value={libelleArticleChoisie}
              onClick={() => ouvrirModale('FICHE_PROD')}
              compact
            />
            <div className="min-w-0">
              <label className="block text-[8px] sm:text-[10px] font-black uppercase text-slate-500 mb-1 truncate">
                Quantité
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                disabled={!peutCreer}
                value={quantiteAProduire}
                onFocus={selectionnerToutAuClic}
                onChange={(e) => setQuantiteAProduire(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 sm:px-3 py-2 font-black text-slate-900 text-[10px] sm:text-xs disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
            <FieldButton
              label="Dépôt source"
              value={libelleDepotSource}
              onClick={() => ouvrirModale('DEPOT_MP')}
              tone="orange"
              compact
            />
            <FieldButton
              label="Dépôt destination"
              value={libelleDepotDest}
              onClick={() => ouvrirModale('DEPOT_DEST')}
              tone="emerald"
              compact
            />
            <div className="min-w-0">
              <label className="block text-[8px] sm:text-[10px] font-black uppercase text-slate-500 mb-1 truncate">
                Référence
              </label>
              <input
                type="text"
                disabled={!peutCreer}
                value={motifProduction}
                onFocus={selectionnerToutAuClic}
                onChange={(e) => setMotifProduction(e.target.value)}
                placeholder="Optionnel"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 sm:px-3 py-2 font-semibold uppercase text-slate-900 text-[10px] sm:text-xs disabled:opacity-60"
              />
            </div>
          </div>

          {simulationProduction.fiche ? (
            <>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-white text-[10px] uppercase">
                    <tr>
                      <th className="px-2.5 py-2">Ingrédient</th>
                      <th className="px-2.5 py-2 text-right">Requis</th>
                      <th className="px-2.5 py-2 text-right">Stock</th>
                      <th className="px-2.5 py-2 text-right">Reste</th>
                      <th className="px-2.5 py-2 text-right">Coût</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold">
                    {simulationProduction.lignes.map((l) => (
                      <tr key={l.id_article_ingredient}>
                        <td className="px-2.5 py-2 uppercase whitespace-nowrap">{l.designation}</td>
                        <td className="px-2.5 py-2 text-right font-mono text-orange-700">
                          {l.qteNecessaire} {l.unite}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono ${
                            l.suffisant ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {l.stockDispoMP}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">{l.stockApresDestockage}</td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          {Math.round(l.coutLigne).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3">
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-bold text-[11px]">
                  <span>
                    Total :{' '}
                    <strong className="font-mono">
                      {Math.round(simulationProduction.coutTotal).toLocaleString()} FCFA
                    </strong>
                  </span>
                  <span>
                    Unitaire :{' '}
                    <strong className="font-mono text-emerald-700">
                      {Math.round(simulationProduction.coutUnitaire).toLocaleString()} FCFA
                    </strong>
                  </span>
                </div>
                {peutCreer && (
                  <button
                    type="submit"
                    disabled={
                      enCours ||
                      simulationProduction.manqueStock ||
                      simulationProduction.lignes.length === 0 ||
                      !estModifieProduction
                    }
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-black px-5 py-2.5 rounded-xl uppercase cursor-pointer whitespace-nowrap"
                  >
                    {enCours ? 'Validation…' : 'Valider'}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="border border-dashed border-slate-200 rounded-xl py-8 text-center text-slate-500 font-semibold">
              Sélectionnez une nomenclature pour lancer la production.
            </div>
          )}
        </form>
      )}

      {onglet === 'FICHES' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-black uppercase text-[11px] sm:text-sm text-slate-900 truncate">
              Nomenclatures enregistrées
            </h2>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={ouvrirListeNomenclatures}
                className={`px-2.5 py-1.5 rounded-xl text-[10px] sm:text-[11px] font-black uppercase cursor-pointer transition ${
                  vueNomenclature === 'LISTE'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Liste
              </button>
              {peutCreer && (
                <button
                  type="button"
                  onClick={ouvrirModaleNouvelleNomenclature}
                  className="px-3 py-1.5 rounded-xl text-[10px] sm:text-[11px] font-black uppercase cursor-pointer bg-orange-600 hover:bg-orange-700 text-white transition whitespace-nowrap"
                >
                  + Nouveau
                </button>
              )}
            </div>
          </div>

          {fiches.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-xl py-8 px-3 text-center text-slate-400 italic text-[11px] sm:text-xs">
              Aucune nomenclature.{peutCreer ? ' Cliquez sur + Nouveau pour en créer une.' : ''}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-2 sm:hidden">
                {fiches.map((f) => {
                  const art = articles.find(
                    (a) => getIdArticle(a) === normaliserCleArticle(f.id_article_produit)
                  );
                  const nbIng = getLignesPourFiche(f).length;
                  return (
                    <div
                      key={f.id}
                      onClick={() => {
                        setFicheActionModaleId(f.id);
                        setAfficherDetailsDansModale(false);
                      }}
                      className="border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2 active:bg-slate-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-black uppercase text-slate-900 truncate text-[11px]">
                          {art ? getDesignation(art) : `#${f.id_article_produit}`}
                        </div>
                        <div className="text-[10px] text-slate-500 font-semibold mt-0.5 truncate">
                          Base {f.quantite_base} · {nbIng} ing. ·{' '}
                          <span className="font-mono text-emerald-700 font-bold">
                            {Math.round(Number(f.cout_unitaire_estime || 0)).toLocaleString()} FCFA
                          </span>
                        </div>
                      </div>
                      <span className="text-slate-400 text-xs font-black shrink-0">›</span>
                    </div>
                  );
                })}
              </div>

              <div className="hidden sm:block overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-white text-[10px] uppercase">
                    <tr>
                      <th className="px-3.5 py-2.5">Article</th>
                      <th className="px-3.5 py-2.5 text-center">Base</th>
                      <th className="px-3.5 py-2.5 text-center">Ingrédients</th>
                      <th className="px-3.5 py-2.5 text-right">Coût U.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold">
                    {fiches.map((f) => {
                      const art = articles.find(
                        (a) => getIdArticle(a) === normaliserCleArticle(f.id_article_produit)
                      );
                      const nbIng = getLignesPourFiche(f).length;
                      return (
                        <tr
                          key={f.id}
                          onClick={() => {
                            setFicheActionModaleId(f.id);
                            setAfficherDetailsDansModale(false);
                          }}
                          className="hover:bg-slate-50 cursor-pointer transition"
                        >
                          <td className="px-3.5 py-2.5 font-black uppercase text-slate-900 whitespace-nowrap">
                            {art ? getDesignation(art) : `#${f.id_article_produit}`}
                          </td>
                          <td className="px-3.5 py-2.5 text-center font-mono">{f.quantite_base}</td>
                          <td className="px-3.5 py-2.5 text-center font-mono">{nbIng}</td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-emerald-700 font-bold whitespace-nowrap">
                            {Math.round(Number(f.cout_unitaire_estime || 0)).toLocaleString()} FCFA
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {onglet === 'ROLES_ARTICLES' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 space-y-2.5 shadow-xs">
          <div className="grid grid-cols-5 gap-1 sm:gap-1.5">
            {[
              { key: 'TOUS', label: 'Tous' },
              { key: 'PRODUCTION', label: 'Produits' },
              { key: 'INGREDIENT', label: 'Ingrédients' },
              { key: 'MIXTE', label: 'Mix' },
              { key: 'NEGOCE', label: 'Négoce' },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFiltreRoleVue(f.key)}
                className={`px-1 py-1.5 sm:px-2.5 sm:py-2 rounded-xl text-[9px] sm:text-[10px] font-black uppercase text-center truncate cursor-pointer transition ${
                  filtreRoleVue === f.key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={rechercheArticleRole}
            onFocus={selectionnerToutAuClic}
            onChange={(e) => setRechercheArticleRole(e.target.value)}
            placeholder="Rechercher…"
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-semibold text-xs"
          />

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-[11px] sm:text-xs">
              <thead className="bg-slate-900 text-white text-[9px] sm:text-[10px] uppercase">
                <tr>
                  <th className="px-2.5 py-2">Article</th>
                  <th className="px-2 py-2 text-center">Stock</th>
                  <th className="px-2 py-2 text-center">Rôle</th>
                  {afficherColonneActionArticles && (
                    <th className="px-2.5 py-2 text-right">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-semibold">
                {articlesFiltresRoles.map((art) => {
                  const id = getIdArticle(art);
                  const role = getRoleArticle(art);
                  const stockReel = calculerStockGlobal(id);
                  const peutAfficher = estArticleProductible(role);
                  const ficheLiee = peutAfficher
                    ? fiches.find((f) => normaliserCleArticle(f.id_article_produit) === id)
                    : null;
                  const lignesLiees = ficheLiee
                    ? getLignesPourFiche(ficheLiee)
                    : lignesParProduitMap[id] || [];
                  const estOuvert = peutAfficher && String(articleOuvertId) === id;

                  return (
                    <ArticleRoleRow
                      key={id}
                      art={art}
                      role={role}
                      disabledAction={!peutModifier}
                      peutCreerFiche={peutCreer}
                      peutModifierFiche={peutModifier}
                      afficherAction={afficherColonneActionArticles}
                      peutAfficherIngredients={peutAfficher}
                      stockReel={stockReel}
                      ficheLiee={ficheLiee}
                      lignesLiees={lignesLiees}
                      articles={articles}
                      getIdArticle={getIdArticle}
                      getDesignation={getDesignation}
                      libelleRole={libelleRole}
                      estOuvert={estOuvert}
                      onToggleOuvert={() => peutAfficher && setArticleOuvertId(estOuvert ? null : id)}
                      onDefinirRole={(r) => definirRoleArticle(art, r)}
                      onOuvrirFiche={() => {
                        if (ficheLiee) {
                          if (!peutModifier) return;
                          chargerFicheDansFormulaire(ficheLiee, lignesLiees);
                        } else {
                          if (!peutCreer) return;
                          setFicheEnEditionId(null);
                          setProduitFicheId(id);
                          setIngredientsFiche([]);
                          setIngredientEnEditionCle(null);
                          setSnapshotNomenclatureInitial(
                            JSON.stringify({
                              ficheEnEditionId: null,
                              produitFicheId: id,
                              quantiteBaseFiche: 1,
                              chargesAdditionnellesFiche: 0,
                              ingredientsSnapshot: '[]',
                            })
                          );
                          setOnglet('FICHES');
                          setVueNomenclature('NOUVEAU');
                          setModaleNomenclatureOuverte(true);
                        }
                      }}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {onglet === 'HISTORIQUE' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 overflow-x-auto shadow-xs">
          <table className="w-full text-left text-[11px] sm:text-xs">
            <thead className="bg-slate-900 text-white text-[9px] sm:text-[10px] uppercase">
              <tr>
                <th className="px-2.5 py-2">N°</th>
                <th className="px-2.5 py-2">Date</th>
                <th className="px-2.5 py-2">Article</th>
                <th className="px-2.5 py-2 text-right">Qté</th>
                <th className="px-2.5 py-2 text-right">Coût U.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-semibold">
              {productionsHist.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400 italic">
                    Aucune production.
                  </td>
                </tr>
              ) : (
                productionsHist.map((p) => {
                  const art = articles.find(
                    (a) => getIdArticle(a) === normaliserCleArticle(p.id_article_produit)
                  );
                  return (
                    <tr key={p.id}>
                      <td className="px-2.5 py-2 font-mono text-orange-700 whitespace-nowrap">{p.numero_prod}</td>
                      <td className="px-2.5 py-2 font-mono whitespace-nowrap">
                        {p.date_production
                          ? new Date(p.date_production).toLocaleDateString('fr-FR')
                          : '-'}
                      </td>
                      <td className="px-2.5 py-2 uppercase whitespace-nowrap">
                        {art ? getDesignation(art) : `#${p.id_article_produit}`}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono text-emerald-700 whitespace-nowrap">
                        +{p.quantite_produite}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono whitespace-nowrap">
                        {Math.round(Number(p.cout_unitaire_reel || 0)).toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {modaleNomenclatureOuverte && (
        <div className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center z-50 p-2.5 sm:p-4">
          <form
            onSubmit={enregistrerFicheProduction}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl p-3.5 sm:p-5 space-y-3 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <h3 className="font-black uppercase text-xs sm:text-sm text-slate-900">
                {ficheEnEditionId ? 'Modifier la nomenclature' : 'Nouvelle nomenclature'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModaleNomenclatureOuverte(false);
                  setVueNomenclature('LISTE');
                  setIngredientEnEditionCle(null);
                }}
                className="text-slate-400 hover:text-slate-900 font-black px-2 py-1 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
              <FieldButton
                label="Article *"
                value={produitFicheSaisieObj ? getDesignation(produitFicheSaisieObj) : 'Choisir'}
                onClick={() => ouvrirModale('PRODUIT_FICHE')}
                compact
              />
              <div className="min-w-0">
                <label className="block text-[8px] sm:text-[10px] font-black uppercase text-slate-500 mb-1 truncate">
                  Base *
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  disabled={!autoriseSaveNomenclature}
                  value={quantiteBaseFiche}
                  onFocus={selectionnerToutAuClic}
                  onChange={(e) => setQuantiteBaseFiche(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 sm:px-3 py-2 font-black text-slate-900 text-[10px] sm:text-xs"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[8px] sm:text-[10px] font-black uppercase text-slate-500 mb-1 truncate">
                  Charges (FCFA)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  disabled={!autoriseSaveNomenclature}
                  value={chargesAdditionnellesFiche}
                  onFocus={selectionnerToutAuClic}
                  onChange={(e) => setChargesAdditionnellesFiche(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 sm:px-3 py-2 font-black text-slate-900 text-[10px] sm:text-xs"
                />
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2 sm:p-3 space-y-2">
              <div className="grid grid-cols-[minmax(0,1fr)_64px_84px] sm:grid-cols-[minmax(0,1fr)_88px_124px] gap-1.5 sm:gap-2 items-end min-w-0">
                <FieldButton
                  label="Ingrédient"
                  value={
                    ingredientSaisieObj
                      ? `${getDesignation(ingredientSaisieObj)} · ${getPrixAchat(
                          ingredientSaisieObj
                        ).toLocaleString()}`
                      : 'Choisir'
                  }
                  onClick={() => ouvrirModale('INGREDIENT_FICHE')}
                  surface="white"
                  compact
                />
                <div className="min-w-0">
                  <label className="block text-[8px] sm:text-[10px] font-black uppercase text-slate-500 mb-1 truncate">
                    Qté
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    disabled={!autoriseSaveNomenclature}
                    value={quantiteIngredientSaisie}
                    onFocus={selectionnerToutAuClic}
                    onChange={(e) => setQuantiteIngredientSaisie(e.target.value)}
                    className="w-full min-w-0 bg-white border border-slate-200 rounded-xl px-1.5 sm:px-2 py-2 font-black text-center text-[10px] sm:text-xs"
                  />
                </div>
                <FieldButton
                  label="Unité"
                  value={uniteIngredientSaisie}
                  onClick={() => ouvrirModale('UNITE_FICHE')}
                  surface="white"
                  compact
                />
              </div>

              {autoriseSaveNomenclature && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={ajouterIngredientALaFiche}
                    className="w-[84px] sm:w-[124px] bg-slate-900 hover:bg-slate-800 text-white font-black py-2 px-2.5 rounded-xl uppercase cursor-pointer whitespace-nowrap text-[10px] sm:text-xs text-center"
                  >
                    + Ajouter
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-white text-[10px] uppercase">
                  <tr>
                    <th className="px-2.5 py-2 w-8 text-center">#</th>
                    <th className="px-2.5 py-2">Ingrédient</th>
                    <th className="px-2.5 py-2 text-center">Qté</th>
                    <th className="px-2.5 py-2 text-center">Unité</th>
                    <th className="px-2.5 py-2 text-right">PA</th>
                    <th className="px-2.5 py-2 text-right">Total</th>
                    <th className="px-2.5 py-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-semibold">
                  {ingredientsFiche.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-slate-400 italic">
                        Aucun ingrédient ajouté.
                      </td>
                    </tr>
                  ) : (
                    ingredientsFiche.map((ing, idx) => {
                      const cleIng = normaliserCleArticle(ing.id_article_ingredient);
                      const art = articles.find((a) => getIdArticle(a) === cleIng);
                      const pu = art ? getPrixAchat(art) : Number(ing.prix_achat || 0);
                      const estLigneSelectionnee = ingredientEnEditionCle === cleIng;
                      return (
                        <tr
                          key={cleIng}
                          onClick={() => chargerLigneIngredientDansZoneSaisie(ing)}
                          className={`cursor-pointer transition ${
                            estLigneSelectionnee
                              ? 'bg-orange-50/90 ring-1 ring-inset ring-orange-200'
                              : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td className="px-2.5 py-2 text-center text-slate-400">{idx + 1}</td>
                          <td className="px-2.5 py-2 uppercase whitespace-nowrap">{ing.designation}</td>
                          <td className="px-2.5 py-2 text-center font-mono">{ing.quantite_ingredient}</td>
                          <td className="px-2.5 py-2 text-center text-slate-500">{ing.unite}</td>
                          <td className="px-2.5 py-2 text-right font-mono">{pu.toLocaleString()}</td>
                          <td className="px-2.5 py-2 text-right font-mono">
                            {Math.round(Number(ing.quantite_ingredient || 0) * pu).toLocaleString()}
                          </td>
                          <td
                            className="px-2.5 py-2 text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {autoriseSaveNomenclature && (
                              <button
                                type="button"
                                onClick={() => {
                                  setIngredientsFiche((prev) =>
                                    prev.filter(
                                      (x) => normaliserCleArticle(x.id_article_ingredient) !== cleIng
                                    )
                                  );
                                  if (ingredientEnEditionCle === cleIng) {
                                    setIngredientEnEditionCle(null);
                                  }
                                }}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                aria-label="Retirer"
                              >
                                ✕
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="font-bold text-slate-700 text-[11px] sm:text-xs">
                Coût / unité ({quantiteBaseFiche || 1}) :{' '}
                <span className="font-mono text-emerald-700 font-black">
                  {Math.round(resumeFicheSaisie.coutUnitaire).toLocaleString()} FCFA
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModaleNomenclatureOuverte(false);
                    setVueNomenclature('LISTE');
                    setIngredientEnEditionCle(null);
                  }}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-black px-4 py-2.5 rounded-xl uppercase cursor-pointer"
                >
                  Fermer
                </button>
                {autoriseSaveNomenclature && (
                  <button
                    type="submit"
                    disabled={enCours || !estModifieFormulaireNomenclature}
                    className="bg-orange-600 hover:bg-orange-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-black px-5 py-2.5 rounded-xl uppercase cursor-pointer whitespace-nowrap"
                  >
                    {enCours ? 'Enregistrement…' : 'Enregistrer'}
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {ficheActionObj && (
        <div className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center z-50 p-3">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-4 sm:p-5 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-black uppercase text-sm text-slate-900 truncate">
                  {ficheActionArt ? getDesignation(ficheActionArt) : `#${ficheActionObj.id_article_produit}`}
                </h3>
                <p className="text-[11px] text-slate-500 font-semibold">
                  Base {ficheActionObj.quantite_base} · {ficheActionLignes.length} ing. ·{' '}
                  <span className="font-mono text-emerald-700 font-bold">
                    {Math.round(Number(ficheActionObj.cout_unitaire_estime || 0)).toLocaleString()} FCFA
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFicheActionModaleId(null);
                  setAfficherDetailsDansModale(false);
                }}
                className="text-slate-400 hover:text-slate-900 font-black px-2 py-1 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {peutCreer && (
                <button
                  type="button"
                  onClick={() => {
                    const idStr = String(ficheActionObj.id);
                    const todayIso = new Date().toISOString().split('T')[0];
                    setFicheChoisieId(idStr);
                    setSnapshotProductionInitial(
                      JSON.stringify({
                        ficheId: idStr,
                        depotMP: String(depotMatieresPremieresId || ''),
                        depotDest: String(depotDestinationId || ''),
                        qte: Number(quantiteAProduire || 1),
                        date: String(dateProduction || todayIso),
                        motif: String(motifProduction || '').trim(),
                      })
                    );
                    setFicheActionModaleId(null);
                    setAfficherDetailsDansModale(false);
                    setOnglet('LANCER');
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-black py-2.5 rounded-xl uppercase cursor-pointer"
                >
                  Produire
                </button>
              )}
              {peutModifier && (
                <button
                  type="button"
                  onClick={() => chargerFicheDansFormulaire(ficheActionObj, ficheActionLignes)}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-black py-2.5 rounded-xl uppercase cursor-pointer"
                >
                  Modifier
                </button>
              )}
              <button
                type="button"
                onClick={() => setAfficherDetailsDansModale((prev) => !prev)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-900 font-black py-2.5 rounded-xl uppercase cursor-pointer"
              >
                {afficherDetailsDansModale ? 'Masquer' : 'Voir'}
              </button>
              {peutSupprimer && (
                <button
                  type="button"
                  disabled={enCours}
                  onClick={() => supprimerNomenclature(ficheActionObj)}
                  className="bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-black py-2.5 rounded-xl uppercase cursor-pointer"
                >
                  Supprimer
                </button>
              )}
            </div>

            {afficherDetailsDansModale && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 text-[10px] uppercase">
                    <tr>
                      <th className="px-3 py-2">Ingrédient</th>
                      <th className="px-3 py-2 text-right">Qté</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold">
                    {ficheActionLignes.map((l, idx) => {
                      const idIng = normaliserCleArticle(l.id_article_ingredient);
                      const ing = articles.find((a) => getIdArticle(a) === idIng);
                      return (
                        <tr key={l.id || idx}>
                          <td className="px-3 py-2 uppercase">
                            {ing ? getDesignation(ing) : l.designation || `#${idIng}`}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">
                            {l.quantite_ingredient} {l.unite || 'UNITE'}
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

      {modaleSelection && (
        <div className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs flex items-start justify-center z-60 p-3 pt-12">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black uppercase text-xs text-slate-900">Sélection</h3>
              <button
                type="button"
                onClick={fermerModale}
                className="text-slate-400 hover:text-slate-900 font-black px-2 py-1 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {modaleSelection !== 'UNITE_FICHE' && (
              <input
                type="text"
                value={rechercheModale}
                onFocus={selectionnerToutAuClic}
                onChange={(e) => setRechercheModale(e.target.value)}
                placeholder="Rechercher…"
                autoFocus
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-semibold"
              />
            )}

            <div className="max-h-72 overflow-y-auto space-y-1">
              {modaleSelection === 'FICHE_PROD' &&
                fiches
                  .filter((f) => {
                    const art = articles.find(
                      (a) => getIdArticle(a) === normaliserCleArticle(f.id_article_produit)
                    );
                    return (art ? getDesignation(art) : '').toLowerCase().includes(rechercheNorm);
                  })
                  .map((f) => {
                    const art = articles.find(
                      (a) => getIdArticle(a) === normaliserCleArticle(f.id_article_produit)
                    );
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setFicheChoisieId(String(f.id));
                          fermerModale();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-left hover:bg-slate-100 flex justify-between font-bold cursor-pointer"
                      >
                        <span className="uppercase truncate">
                          {art ? getDesignation(art) : `#${f.id_article_produit}`}
                        </span>
                        <span className="font-mono text-slate-400">×{f.quantite_base}</span>
                      </button>
                    );
                  })}

              {(modaleSelection === 'DEPOT_MP' || modaleSelection === 'DEPOT_DEST') &&
                depots
                  .filter((d) => getNomDepot(d).toLowerCase().includes(rechercheNorm))
                  .map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        if (modaleSelection === 'DEPOT_MP') setDepotMatieresPremieresId(String(d.id));
                        else setDepotDestinationId(String(d.id));
                        fermerModale();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl text-left hover:bg-slate-100 font-bold uppercase cursor-pointer"
                    >
                      {getNomDepot(d)}
                    </button>
                  ))}

              {modaleSelection === 'PRODUIT_FICHE' &&
                articlesProduitsFinis
                  .filter((a) => getDesignation(a).toLowerCase().includes(rechercheNorm))
                  .map((art) => {
                    const aid = getIdArticle(art);
                    return (
                      <button
                        key={aid}
                        type="button"
                        onClick={() => {
                          setProduitFicheId(aid);
                          fermerModale();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-left hover:bg-slate-100 flex justify-between font-bold cursor-pointer"
                      >
                        <span className="uppercase truncate">{getDesignation(art)}</span>
                        <span className="font-mono text-slate-400">{calculerStockGlobal(aid)}</span>
                      </button>
                    );
                  })}

              {modaleSelection === 'INGREDIENT_FICHE' &&
                articlesIngredients
                  .filter((a) => getDesignation(a).toLowerCase().includes(rechercheNorm))
                  .map((ing) => {
                    const iid = getIdArticle(ing);
                    return (
                      <button
                        key={iid}
                        type="button"
                        onClick={() => {
                          setIngredientSelectionneId(iid);
                          fermerModale();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-left hover:bg-slate-100 flex justify-between font-bold cursor-pointer"
                      >
                        <span className="uppercase truncate">{getDesignation(ing)}</span>
                        <span className="font-mono text-slate-500">
                          {getPrixAchat(ing).toLocaleString()}
                        </span>
                      </button>
                    );
                  })}

              {modaleSelection === 'UNITE_FICHE' &&
                UNITES_DISPONIBLES.map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => {
                      setUniteIngredientSaisie(u);
                      fermerModale();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left hover:bg-slate-100 font-bold cursor-pointer"
                  >
                    {u}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FieldButton({ label, value, onClick, tone = 'default', surface = 'slate', compact = false }) {
  const toneClass =
    tone === 'orange'
      ? 'border-orange-200 bg-orange-50/50 text-orange-950'
      : tone === 'emerald'
        ? 'border-emerald-200 bg-emerald-50/50 text-emerald-950'
        : surface === 'white'
          ? 'border-slate-200 bg-white text-slate-900'
          : 'border-slate-200 bg-slate-50 text-slate-900';

  return (
    <div className="w-full min-w-0">
      <span
        className={`block font-black uppercase text-slate-500 mb-1 truncate ${
          compact ? 'text-[8px] sm:text-[10px]' : 'text-[10px]'
        }`}
      >
        {label}
      </span>
      <button
        type="button"
        onClick={onClick}
        className={`w-full border rounded-xl font-bold text-left flex items-center justify-between gap-1 cursor-pointer hover:brightness-98 ${
          compact ? 'px-2 sm:px-3 py-2 text-[10px] sm:text-xs' : 'px-3 py-2 text-xs'
        } ${toneClass}`}
      >
        <span className="truncate">{value}</span>
        <span className="text-slate-400 text-[10px] shrink-0">▾</span>
      </button>
    </div>
  );
}

function ArticleRoleRow({
  art,
  role,
  disabledAction = false,
  peutCreerFiche = false,
  peutModifierFiche = false,
  afficherAction,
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
  const colSpanTotal = afficherAction ? 4 : 3;
  const peutActionFiche = ficheLiee ? peutModifierFiche : peutCreerFiche;

  return (
    <>
      <tr className="hover:bg-slate-50/70">
        <td
          onClick={onToggleOuvert}
          className={`px-2.5 py-2 uppercase font-bold whitespace-nowrap ${
            peutAfficherIngredients ? 'cursor-pointer' : ''
          }`}
        >
          {peutAfficherIngredients && (
            <span className="text-slate-400 mr-1 text-[10px]">{estOuvert ? '▾' : '▸'}</span>
          )}
          {getDesignation(art)}
        </td>
        <td className="px-2.5 py-2 text-center font-mono text-emerald-700">{stockReel}</td>
        <td className="px-2.5 py-2 text-center whitespace-nowrap">
          <span className="px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black uppercase bg-slate-100 text-slate-800">
            {libelleRole(role)}
          </span>
        </td>
        {afficherAction && (
          <td className="px-2.5 py-2 text-right whitespace-nowrap">
            <div className="inline-flex items-center gap-1">
              {['PRODUCTION', 'INGREDIENT', 'MIXTE', 'NEGOCE'].map((r) => {
                const estActif = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    disabled={disabledAction || estActif}
                    onClick={() => onDefinirRole(r)}
                    className={`px-2 py-1 rounded-lg text-[9px] sm:text-[10px] font-black transition ${
                      estActif
                        ? 'bg-slate-900 text-white opacity-75 cursor-not-allowed'
                        : disabledAction
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer'
                    }`}
                  >
                    {libelleRole(r)}
                  </button>
                );
              })}
            </div>
          </td>
        )}
      </tr>
      {estOuvert && (
        <tr className="bg-slate-50/80">
          <td colSpan={colSpanTotal} className="px-3.5 py-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-black uppercase text-slate-700">
                Ingrédients ({lignesLiees.length})
              </span>
              {peutActionFiche && (
                <button
                  type="button"
                  onClick={onOuvrirFiche}
                  className="px-2.5 py-1 rounded-lg bg-orange-600 text-white text-[10px] font-black uppercase cursor-pointer"
                >
                  {ficheLiee ? 'Modifier' : 'Rattacher'}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {lignesLiees.map((l) => {
                const idIng = normaliserCleArticle(l.id_article_ingredient);
                const ingObj = articles.find((x) => getIdArticle(x) === idIng);
                return (
                  <span
                    key={l.id || idIng}
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold"
                  >
                    {ingObj ? getDesignation(ingObj) : l.designation || `#${idIng}`} ·{' '}
                    <span className="font-mono text-orange-700">
                      {l.quantite_ingredient} {l.unite || 'UNITE'}
                    </span>
                  </span>
                );
              })}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}