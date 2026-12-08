'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

export default function GestionProduction({ entrepriseId = '4TS-290136' }) {
  const obtenirModuleActuel = () => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('module_actif') || localStorage.getItem('moduleActif') || 'BOUTIQUE').toUpperCase();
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
  const cleCacheHistoriqueProd = `productions_${entrepriseId}_${moduleActuel}`;
  const cleCacheRolesArticles = `roles_articles_prod_${entrepriseId}_${moduleActuel}`;

  const obtenirOperateur = () => {
    if (typeof window === 'undefined') return 'DC KTS';
    try {
      const raw = localStorage.getItem('utilisateur_connecte') || localStorage.getItem('utilisateurConnecte');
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
  const [lignesFichesMap, setLignesFichesMap] = useState({}); // { [id_fiche]: [...] }
  const [productionsHist, setProductionsHist] = useState([]);

  // Qualification explicite : { [id_article]: 'PRODUCTION' | 'INGREDIENT' | 'MIXTE' | 'NEGOCE' }
  const [rolesArticlesMap, setRolesArticlesMap] = useState({});
  const [filtreRoleVue, setFiltreRoleVue] = useState('TOUS'); // 'TOUS' | 'PRODUCTION' | 'INGREDIENT' | 'MIXTE' | 'NEGOCE'
  const [rechercheArticleRole, setRechercheArticleRole] = useState('');
  const [articleOuvertId, setArticleOuvertId] = useState(null);
  const [ficheInspecteeId, setFicheInspecteeId] = useState(null);

  const [chargement, setChargement] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'succes'|'erreur', texte: '' }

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

  const getIdArticle = (a) => String(a?.id_article ?? a?.id ?? '');
  const getDesignation = (a) => a?.Designation || a?.designation || `Article #${getIdArticle(a)}`;
  const getPrixAchat = (a) => Number(a?.Prix_Achat ?? a?.prix_achat ?? 0);
  const getNomDepot = (d) => d?.nom_depot || d?.Nom_Depot || d?.nom || `Dépôt #${d?.id}`;

  // Détermination du rôle ('PRODUCTION' | 'INGREDIENT' | 'MIXTE' | 'NEGOCE')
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

  // Uniquement les articles à produire ('PRODUCTION') ou mixtes ('MIXTE') ont des ingrédients rattachés
  const estArticleProductible = (role) => role === 'PRODUCTION' || role === 'MIXTE';

  // Articles à produire (exclut NEGOCE et INGREDIENT pur)
  const articlesProduitsFinis = useMemo(() => {
    return articles.filter((a) => estArticleProductible(getRoleArticle(a)));
  }, [articles, getRoleArticle]);

  // Articles matières premières / ingrédients (exclut NEGOCE, PRODUCTION pur et le produit fini en cours d'édition)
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
      return Math.max(0, stock);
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
      return Math.max(0, stock);
    },
    [mouvements]
  );

  const chargerTout = useCallback(async () => {
    if (!estBoutique) return;
    setChargement(true);
    try {
      const artLoc = localSync?.recupererDonneesLocales?.(cleCacheArticles);
      const depLoc = localSync?.recupererDonneesLocales?.(cleCacheDepots);
      const famLoc = localSync?.recupererDonneesLocales?.(cleCacheFamilles);
      const mouvLoc = localSync?.recupererDonneesLocales?.(cleCacheMouvements);
      const fichesLoc = localSync?.recupererDonneesLocales?.(cleCacheFiches);
      const histLoc = localSync?.recupererDonneesLocales?.(cleCacheHistoriqueProd);
      const rolesLoc = localSync?.recupererDonneesLocales?.(cleCacheRolesArticles);

      if (Array.isArray(artLoc)) setArticles(artLoc);
      if (Array.isArray(depLoc)) setDepots(depLoc);
      if (Array.isArray(famLoc)) setFamilles(famLoc);
      if (Array.isArray(mouvLoc)) setMouvements(mouvLoc);
      if (Array.isArray(fichesLoc)) setFiches(fichesLoc);
      if (Array.isArray(histLoc)) setProductionsHist(histLoc);
      if (rolesLoc && typeof rolesLoc === 'object') setRolesArticlesMap(rolesLoc);

      const [resArt, resDep, resFam, resMouv, resFiches, resProd] = await Promise.all([
        supabase.from('articles_stock').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
        supabase.from('depots_stock').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
        supabase.from('familles_articles').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel),
        supabase.from('mouvements_stock').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel).order('created_at', { ascending: false }),
        supabase.from('fiches_production').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel).order('created_at', { ascending: false }),
        supabase.from('productions').select('*').eq('id_entreprise', entrepriseId).eq('module', moduleActuel).order('created_at', { ascending: false }),
      ]);

      const artList = resArt.data || [];
      const depList = resDep.data || [];
      const famList = resFam.data || [];
      const mouvList = resMouv.data || [];
      const fichesList = resFiches.data || [];
      const prodList = resProd.data || [];

      setArticles(artList);
      setDepots(depList);
      setFamilles(famList);
      setMouvements(mouvList);
      setFiches(fichesList);
      setProductionsHist(prodList);

      const rolesHydrates = { ...(rolesLoc && typeof rolesLoc === 'object' ? rolesLoc : {}) };
      for (const a of artList) {
        const id = getIdArticle(a);
        const roleDb = a?.role_production || a?.type_article_production || a?.categorie_production;
        if (roleDb) {
          rolesHydrates[id] = String(roleDb).toUpperCase();
        }
      }
      setRolesArticlesMap(rolesHydrates);
      localSync?.sauvegarderDonneesLocales?.(cleCacheRolesArticles, rolesHydrates);

      localSync?.sauvegarderDonneesLocales?.(cleCacheArticles, artList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheDepots, depList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheFamilles, famList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheMouvements, mouvList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheFiches, fichesList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheHistoriqueProd, prodList);

      const depotMP = depList.find(
        (d) => getNomDepot(d).toUpperCase().includes('MATIERE') || getNomDepot(d).toUpperCase().includes('MATIÈRE')
      );
      const depotPrincipal = depList.find((d) => String(d.id) !== String(depotMP?.id)) || depList[0];

      if (depotMP && !depotMatieresPremieresId) setDepotMatieresPremieresId(String(depotMP.id));
      if (depotPrincipal && !depotDestinationId) setDepotDestinationId(String(depotPrincipal.id));

      if (fichesList.length > 0) {
        const ficheIds = fichesList.map((f) => f.id);
        const { data: lignesData } = await supabase
          .from('lignes_fiche_production')
          .select('*')
          .in('id_fiche', ficheIds);

        const groupMap = {};
        for (const l of lignesData || []) {
          const key = String(l.id_fiche);
          if (!groupMap[key]) groupMap[key] = [];
          groupMap[key].push(l);
        }
        setLignesFichesMap(groupMap);
      } else {
        setLignesFichesMap({});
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
    cleCacheHistoriqueProd,
    cleCacheRolesArticles,
    depotMatieresPremieresId,
    depotDestinationId,
  ]);

  useEffect(() => {
    chargerTout();
  }, [chargerTout]);

  // Suivi en temps réel des mouvements de stock : .on(...) AVANT .subscribe()
  useEffect(() => {
    if (!estBoutique || !entrepriseId) return;

    const nomCanal = `prod-realtime-stock-${entrepriseId}-${moduleActuel}-${Math.random().toString(36).slice(2, 8)}`;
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

    // Si l'article passe en Ingrédient ou Achat / Revente, fermer son tiroir d'ingrédients rattachés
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
    setFicheEnEditionId(fiche.id);
    setProduitFicheId(String(fiche.id_article_produit));
    setQuantiteBaseFiche(fiche.quantite_base || 1);
    setChargesAdditionnellesFiche(fiche.charges_additionnelles || 0);
    const lignes = (lignesFicheCourante || []).map((l) => {
      const aIng = articles.find((x) => getIdArticle(x) === String(l.id_article_ingredient));
      return {
        id_article_ingredient: String(l.id_article_ingredient),
        designation: aIng ? getDesignation(aIng) : `Ingrédient #${l.id_article_ingredient}`,
        quantite_ingredient: l.quantite_ingredient,
        unite: l.unite || 'UNITE',
        prix_achat: aIng ? getPrixAchat(aIng) : 0,
      };
    });
    setIngredientsFiche(lignes);
    setOnglet('FICHES');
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
      const idx = prev.findIndex((x) => String(x.id_article_ingredient) === String(ingredientSelectionneId));
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = {
          ...copy[idx],
          quantite_ingredient: Number(copy[idx].quantite_ingredient) + qte,
          unite: uniteIngredientSaisie,
          prix_achat: getPrixAchat(art),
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
      setFeedback({ type: 'erreur', texte: 'Sélectionnez l’article à produire (ex. plat, gâteau, produit fini).' });
      return;
    }
    if (ingredientsFiche.length === 0) {
      setFeedback({ type: 'erreur', texte: 'Ajoutez au moins un ingrédient / matière première dans la nomenclature.' });
      return;
    }

    setEnCours(true);
    setFeedback(null);
    try {
      const payloadFiche = {
        id_entreprise: entrepriseId,
        module: moduleActuel,
        id_article_produit: String(produitFicheId),
        quantite_base: Number(quantiteBaseFiche || 1),
        charges_additionnelles: Number(chargesAdditionnellesFiche || 0),
        cout_total_estime: resumeFicheSaisie.coutTotal,
        cout_unitaire_estime: resumeFicheSaisie.coutUnitaire,
        updated_at: new Date().toISOString(),
      };

      let ficheId = ficheEnEditionId;
      if (ficheEnEditionId) {
        const { error } = await supabase
          .from('fiches_production')
          .update(payloadFiche)
          .eq('id', ficheEnEditionId);
        if (error) throw error;

        await supabase.from('lignes_fiche_production').delete().eq('id_fiche', ficheEnEditionId);
      } else {
        const { data: inserted, error } = await supabase
          .from('fiches_production')
          .insert([payloadFiche])
          .select()
          .single();
        if (error) throw error;
        ficheId = inserted.id;
      }

      const lignesPayload = ingredientsFiche.map((l) => ({
        id_fiche: ficheId,
        id_article_ingredient: String(l.id_article_ingredient),
        quantite_ingredient: Number(l.quantite_ingredient),
        unite: l.unite || 'UNITE',
      }));

      const { error: errLignes } = await supabase.from('lignes_fiche_production').insert(lignesPayload);
      if (errLignes) throw errLignes;

      const rolesMaj = {
        ...rolesArticlesMap,
        [String(produitFicheId)]:
          rolesArticlesMap[String(produitFicheId)] === 'INGREDIENT' ? 'MIXTE' : rolesArticlesMap[String(produitFicheId)] || 'PRODUCTION',
      };
      setRolesArticlesMap(rolesMaj);
      localSync?.sauvegarderDonneesLocales?.(cleCacheRolesArticles, rolesMaj);

      setFicheEnEditionId(null);
      setProduitFicheId('');
      setQuantiteBaseFiche(1);
      setChargesAdditionnellesFiche(0);
      setIngredientsFiche([]);
      await chargerTout();
      setFeedback({
        type: 'succes',
        texte: 'Nomenclature figée et enregistrée. Elle sera appliquée automatiquement au lancement de la production.',
      });
    } catch (err) {
      setFeedback({ type: 'erreur', texte: 'Erreur nomenclature : ' + err.message });
    } finally {
      setEnCours(false);
    }
  };

  const simulationProduction = useMemo(() => {
    const fiche = fiches.find((f) => String(f.id) === String(ficheChoisieId));
    if (!fiche) return { fiche: null, ratio: 0, lignes: [], coutTotal: 0, coutUnitaire: 0, manqueStock: false };

    const qteProd = Math.max(0, Number(quantiteAProduire || 0));
    const base = Math.max(1, Number(fiche.quantite_base || 1));
    const ratio = qteProd / base;
    const rawLignes = lignesFichesMap[String(fiche.id)] || [];

    let manqueStock = false;
    let totalIngredients = 0;

    const lignesSimulees = rawLignes.map((l) => {
      const artIng = articles.find((a) => getIdArticle(a) === String(l.id_article_ingredient));
      const pu = artIng ? getPrixAchat(artIng) : 0;
      const qteNecessaire = Number(l.quantite_ingredient || 0) * ratio;
      const stockDispoMP = calculerStockDansDepot(l.id_article_ingredient, depotMatieresPremieresId);
      const stockApresDestockage = stockDispoMP - qteNecessaire;
      const suffisant = stockDispoMP >= qteNecessaire;
      if (!suffisant) manqueStock = true;
      const coutLigne = qteNecessaire * pu;
      totalIngredients += coutLigne;

      return {
        id_article_ingredient: String(l.id_article_ingredient),
        designation: artIng ? getDesignation(artIng) : `Ingrédient #${l.id_article_ingredient}`,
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
  }, [ficheChoisieId, quantiteAProduire, fiches, lignesFichesMap, articles, depotMatieresPremieresId, calculerStockDansDepot]);

  const executerProduction = async (e) => {
    e.preventDefault();
    if (!simulationProduction.fiche) {
      setFeedback({ type: 'erreur', texte: 'Sélectionnez l’article à produire (sa nomenclature figée).' });
      return;
    }
    if (!depotMatieresPremieresId) {
      setFeedback({ type: 'erreur', texte: 'Sélectionnez le dépôt / sous-dépôt des matières premières pour le déstockage.' });
      return;
    }
    if (!depotDestinationId) {
      setFeedback({ type: 'erreur', texte: 'Sélectionnez le dépôt destination pour l’entrée du produit fini.' });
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
        texte: 'Stock insuffisant dans le dépôt matières premières pour un ou plusieurs ingrédients de la nomenclature.',
      });
      return;
    }

    setEnCours(true);
    setFeedback(null);
    try {
      const operateur = obtenirOperateur();
      const numeroProd = `PRD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
      const idProduit = String(simulationProduction.fiche.id_article_produit);
      const artProduit = articles.find((a) => getIdArticle(a) === idProduit);
      const refDoc = (motifProduction || `PROD - ${artProduit ? getDesignation(artProduit) : idProduit}`).trim().toUpperCase();
      const dateIso = dateProduction ? `${dateProduction}T${new Date().toTimeString().slice(0, 8)}.000Z` : new Date().toISOString();

      const mouvementsADeposer = [];
      for (const ing of simulationProduction.lignes) {
        if (ing.qteNecessaire > 0) {
          mouvementsADeposer.push({
            id_entreprise: entrepriseId,
            module: moduleActuel,
            type_mouvement: 'SORTIE',
            id_depot_source: isNaN(depotMatieresPremieresId) ? depotMatieresPremieresId : parseInt(depotMatieresPremieresId, 10),
            id_depot_destination: null,
            id_article: isNaN(ing.id_article_ingredient) ? ing.id_article_ingredient : parseInt(ing.id_article_ingredient, 10),
            quantite: ing.qteNecessaire,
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
        id_depot_destination: isNaN(depotDestinationId) ? depotDestinationId : parseInt(depotDestinationId, 10),
        id_article: isNaN(idProduit) ? idProduit : parseInt(idProduit, 10),
        quantite: qteProd,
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

      const { error: errProd } = await supabase.from('productions').insert([
        {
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
        },
      ]);
      if (errProd) throw errProd;

      setQuantiteAProduire(1);
      setMotifProduction('');
      await chargerTout();
      setFeedback({
        type: 'succes',
        texte: `Production ${numeroProd} validée : matières premières déstockées selon la nomenclature, +${qteProd} ajouté au stock (PU : ${coutUnitaireArrondi.toLocaleString()} FCFA).`,
      });
    } catch (err) {
      setFeedback({ type: 'erreur', texte: 'Erreur validation production : ' + err.message });
    } finally {
      setEnCours(false);
    }
  };

  if (!estBoutique) {
    return (
      <div className="bg-amber-50 border border-amber-200 text-amber-950 p-4 rounded-xl text-xs font-bold">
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

  return (
    <div className="space-y-2.5 font-sans text-xs p-2 text-slate-900">
      <div className="bg-slate-900 text-white px-3 py-2 rounded-xl flex flex-wrap justify-between items-center gap-2">
        <span className="font-black uppercase text-white whitespace-nowrap">🏭 GESTION DE LA PRODUCTION [{moduleActuel}]</span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setOnglet('LANCER')}
            className={`px-3 py-1 rounded-lg font-black text-[11px] uppercase cursor-pointer whitespace-nowrap ${
              onglet === 'LANCER' ? 'bg-orange-600 text-white' : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            🚀 Lancer Production
          </button>
          <button
            type="button"
            onClick={() => setOnglet('FICHES')}
            className={`px-3 py-1 rounded-lg font-black text-[11px] uppercase cursor-pointer whitespace-nowrap ${
              onglet === 'FICHES' ? 'bg-orange-600 text-white' : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            📋 Nomenclatures ({fiches.length})
          </button>
          <button
            type="button"
            onClick={() => setOnglet('ROLES_ARTICLES')}
            className={`px-3 py-1 rounded-lg font-black text-[11px] uppercase cursor-pointer whitespace-nowrap ${
              onglet === 'ROLES_ARTICLES' ? 'bg-orange-600 text-white' : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            🏷️ Articles & Ingrédients
          </button>
          <button
            type="button"
            onClick={() => setOnglet('HISTORIQUE')}
            className={`px-3 py-1 rounded-lg font-black text-[11px] uppercase cursor-pointer whitespace-nowrap ${
              onglet === 'HISTORIQUE' ? 'bg-orange-600 text-white' : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            📜 Historique ({productionsHist.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-2.5 rounded-xl font-bold border ${
            feedback.type === 'succes'
              ? 'bg-emerald-50 text-emerald-950 border-emerald-300'
              : 'bg-rose-50 text-rose-950 border-rose-300'
          }`}
        >
          {feedback.texte}
        </div>
      )}

      {chargement && articles.length === 0 && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 text-slate-700 font-bold">
          Chargement des données de production...
        </div>
      )}

      {/* ONGLET 1 : LANCER UNE PRODUCTION */}
      {onglet === 'LANCER' && (
        <form onSubmit={executerProduction} className="bg-white text-slate-900 p-3.5 rounded-xl border border-slate-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                Article à produire (Nomenclature figée) *
              </label>
              <select
                value={ficheChoisieId}
                onChange={(e) => setFicheChoisieId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900"
              >
                <option value="">-- Choisir un article à produire --</option>
                {fiches.map((f) => {
                  const art = articles.find((a) => getIdArticle(a) === String(f.id_article_produit));
                  return (
                    <option key={f.id} value={f.id}>
                      {art ? getDesignation(art) : `Produit #${f.id_article_produit}`} (Base: {f.quantite_base})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block font-black text-[10px] uppercase text-orange-800 mb-1">
                Dépôt Matières Premières (Déstockage) *
              </label>
              <select
                value={depotMatieresPremieresId}
                onChange={(e) => setDepotMatieresPremieresId(e.target.value)}
                className="w-full bg-orange-50 border border-orange-300 rounded-xl p-2 font-bold text-slate-900"
              >
                <option value="">-- Choisir dépôt MP --</option>
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {getNomDepot(d)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-black text-[10px] uppercase text-emerald-800 mb-1">
                Dépôt Destination (Entrée produit fini) *
              </label>
              <select
                value={depotDestinationId}
                onChange={(e) => setDepotDestinationId(e.target.value)}
                className="w-full bg-emerald-50 border border-emerald-300 rounded-xl p-2 font-bold text-slate-900"
              >
                <option value="">-- Choisir dépôt arrivée --</option>
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {getNomDepot(d)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">Quantité à produire *</label>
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
              <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">Date de production</label>
              <input
                type="date"
                value={dateProduction}
                onChange={(e) => setDateProduction(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">Motif / Référence</label>
              <input
                type="text"
                value={motifProduction}
                onChange={(e) => setMotifProduction(e.target.value)}
                placeholder="Ex: FOURNÉE MATIN / COMMANDE"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold uppercase text-slate-900 placeholder:text-slate-400"
              />
            </div>
          </div>

          {simulationProduction.fiche && (
            <>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs bg-white text-slate-900">
                  <thead className="bg-slate-900 text-white uppercase text-[10px]">
                    <tr>
                      <th className="p-2 text-white whitespace-nowrap">Ingrédient / Matière première</th>
                      <th className="p-2 text-center text-white whitespace-nowrap">Nomenclature (Base)</th>
                      <th className="p-2 text-center text-white whitespace-nowrap">À Déstocker</th>
                      <th className="p-2 text-center text-white whitespace-nowrap">Stock Actuel MP</th>
                      <th className="p-2 text-center text-white whitespace-nowrap">Reste Après</th>
                      <th className="p-2 text-right text-white whitespace-nowrap">Coût U.</th>
                      <th className="p-2 text-right text-white whitespace-nowrap">Coût Ligne</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-bold bg-white text-slate-900">
                    {simulationProduction.lignes.map((l) => (
                      <tr key={l.id_article_ingredient} className="hover:bg-slate-50">
                        <td className="p-2 uppercase text-slate-900 whitespace-nowrap">{l.designation}</td>
                        <td className="p-2 text-center text-slate-800 whitespace-nowrap">
                          {l.qteFiche} {l.unite}
                        </td>
                        <td className="p-2 text-center text-orange-700 font-black whitespace-nowrap">-{l.qteNecessaire}</td>
                        <td className={`p-2 text-center font-black whitespace-nowrap ${l.suffisant ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {l.stockDispoMP} {l.suffisant ? '✓' : '⚠️'}
                        </td>
                        <td className={`p-2 text-center font-mono whitespace-nowrap ${l.stockApresDestockage >= 0 ? 'text-slate-900' : 'text-rose-700'}`}>
                          {l.stockApresDestockage}
                        </td>
                        <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">{l.pu.toLocaleString()}</td>
                        <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">{Math.round(l.coutLigne).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl flex flex-wrap justify-between items-center gap-3 text-slate-900">
                <div className="space-y-0.5">
                  <div>
                    Coût total de production :{' '}
                    <strong className="font-mono text-slate-900">{Math.round(simulationProduction.coutTotal).toLocaleString()} FCFA</strong>
                  </div>
                  <div>
                    Coût unitaire de revient :{' '}
                    <strong className="font-mono text-emerald-700">{Math.round(simulationProduction.coutUnitaire).toLocaleString()} FCFA</strong>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={enCours || simulationProduction.manqueStock}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-600 text-white font-black px-4 py-2.5 rounded-xl uppercase cursor-pointer whitespace-nowrap"
                >
                  {enCours ? 'Déstockage & Validation...' : '✅ Lancer & Déstocker'}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {/* ONGLET 2 : NOMENCLATURES FIGÉES DES ARTICLES À PRODUIRE */}
      {onglet === 'FICHES' && (
        <div className="space-y-3">
          <form onSubmit={enregistrerFicheProduction} className="bg-white text-slate-900 p-3.5 rounded-xl border border-slate-200 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-200 pb-2">
              <h3 className="font-black uppercase text-slate-900">
                {ficheEnEditionId ? '✏️ Modifier la nomenclature figée' : '➕ Configurer une nomenclature (Article à produire)'}
              </h3>
              {ficheEnEditionId && (
                <button
                  type="button"
                  onClick={() => {
                    setFicheEnEditionId(null);
                    setProduitFicheId('');
                    setQuantiteBaseFiche(1);
                    setChargesAdditionnellesFiche(0);
                    setIngredientsFiche([]);
                  }}
                  className="text-xs font-bold text-slate-700 underline cursor-pointer whitespace-nowrap"
                >
                  Annuler édition
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">
                  Article à produire (Plat / Gâteau / Produit fini) *
                </label>
                <select
                  value={produitFicheId}
                  onChange={(e) => setProduitFicheId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900"
                >
                  <option value="">-- Choisir un article à produire --</option>
                  {articlesProduitsFinis.map((art) => (
                    <option key={getIdArticle(art)} value={getIdArticle(art)}>
                      {getDesignation(art)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">Quantité de base *</label>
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
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">Charges additionnelles (FCFA)</label>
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
                <select
                  value={ingredientSelectionneId}
                  onChange={(e) => setIngredientSelectionneId(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl p-2 font-bold text-slate-900"
                >
                  <option value="">-- Choisir ingrédient / matière première --</option>
                  {articlesIngredients.map((ing) => (
                    <option key={getIdArticle(ing)} value={getIdArticle(ing)}>
                      {getDesignation(ing)} (PA: {getPrixAchat(ing).toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">Quantité nécessaire</label>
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
                <label className="block font-black text-[10px] uppercase text-slate-800 mb-1">Unité</label>
                <select
                  value={uniteIngredientSaisie}
                  onChange={(e) => setUniteIngredientSaisie(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl p-2 font-bold text-slate-900"
                >
                  <option value="UNITE">UNITE</option>
                  <option value="KG">KG</option>
                  <option value="G">G</option>
                  <option value="L">L</option>
                </select>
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
                      const art = articles.find((a) => getIdArticle(a) === String(ing.id_article_ingredient));
                      const pu = art ? getPrixAchat(art) : Number(ing.prix_achat || 0);
                      const coutLigne = Number(ing.quantite_ingredient || 0) * pu;
                      return (
                        <tr key={ing.id_article_ingredient} className="hover:bg-slate-50">
                          <td className="p-2 text-center text-slate-700 whitespace-nowrap">{idx + 1}</td>
                          <td className="p-2 uppercase text-slate-900 whitespace-nowrap">{ing.designation}</td>
                          <td className="p-2 text-center text-slate-900 whitespace-nowrap">{ing.quantite_ingredient}</td>
                          <td className="p-2 text-center text-slate-800 whitespace-nowrap">{ing.unite}</td>
                          <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">{pu.toLocaleString()}</td>
                          <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">{Math.round(coutLigne).toLocaleString()}</td>
                          <td className="p-2 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                setIngredientsFiche((prev) =>
                                  prev.filter((x) => String(x.id_article_ingredient) !== String(ing.id_article_ingredient))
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

            <div className="flex flex-wrap justify-between items-center gap-3 pt-1">
              <div className="font-black text-slate-900">
                Coût estimé / unité ({quantiteBaseFiche || 1}) :{' '}
                <span className="text-emerald-700 font-mono">{Math.round(resumeFicheSaisie.coutUnitaire).toLocaleString()} FCFA</span>
              </div>
              <button
                type="submit"
                disabled={enCours}
                className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-2 rounded-xl uppercase cursor-pointer whitespace-nowrap"
              >
                {enCours ? 'Enregistrement...' : '🔒 Figer et enregistrer la nomenclature'}
              </button>
            </div>
          </form>

          <div className="bg-white text-slate-900 p-3.5 rounded-xl border border-slate-200 space-y-2">
            <h4 className="font-black uppercase text-slate-900">Nomenclatures enregistrées</h4>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs bg-white text-slate-900">
                <thead className="bg-slate-200 text-slate-900 uppercase text-[10px]">
                  <tr>
                    <th className="p-2 text-slate-900 whitespace-nowrap">Article à produire</th>
                    <th className="p-2 text-center text-slate-900 whitespace-nowrap">Base</th>
                    <th className="p-2 text-center text-slate-900 whitespace-nowrap">Nb Ingrédients</th>
                    <th className="p-2 text-right text-slate-900 whitespace-nowrap">Coût U. Estimé</th>
                    <th className="p-2 text-center text-slate-900 whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-bold bg-white text-slate-900">
                  {fiches.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-5 text-center text-slate-600 italic">
                        Aucune nomenclature enregistrée pour le moment.
                      </td>
                    </tr>
                  ) : (
                    fiches.map((f) => {
                      const art = articles.find((a) => getIdArticle(a) === String(f.id_article_produit));
                      const lignesFicheCourante = lignesFichesMap[String(f.id)] || [];
                      const estOuverte = String(ficheInspecteeId) === String(f.id);
                      return (
                        <FragmentRow
                          key={f.id}
                          fiche={f}
                          art={art}
                          lignes={lignesFicheCourante}
                          articles={articles}
                          getIdArticle={getIdArticle}
                          getDesignation={getDesignation}
                          estOuverte={estOuverte}
                          onToggleDetails={() => setFicheInspecteeId(estOuverte ? null : f.id)}
                          onEdit={() => chargerFicheDansFormulaire(f, lignesFicheCourante)}
                        />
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
        <div className="bg-white text-slate-900 p-3.5 rounded-xl border border-slate-200 space-y-3">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <div>
              <h3 className="font-black uppercase text-slate-900">
                Qualification des articles : Production, Ingrédients ou Achat / Revente
              </h3>
              <p className="text-[11px] text-slate-700 font-semibold">
                Cliquez sur un article « À produire » ou « Mixte » pour voir et rattacher ses ingrédients.
              </p>
            </div>
            <input
              type="text"
              value={rechercheArticleRole}
              onChange={(e) => setRechercheArticleRole(e.target.value)}
              placeholder="Rechercher un article..."
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 font-bold text-slate-900 placeholder:text-slate-500"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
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
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer whitespace-nowrap border ${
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
                    const lignesLiees = ficheLiee ? lignesFichesMap[String(ficheLiee.id)] || [] : [];
                    const estOuvert = peutAfficherIngredients && String(articleOuvertId) === id;

                    return (
                      <ArticleRoleRow
                        key={id}
                        art={art}
                        id={id}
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
        <div className="bg-white text-slate-900 p-3.5 rounded-xl border border-slate-200 overflow-x-auto">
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
                  const art = articles.find((a) => getIdArticle(a) === String(p.id_article_produit));
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="p-2 font-mono font-black text-orange-700 whitespace-nowrap">{p.numero_prod}</td>
                      <td className="p-2 font-mono text-slate-900 whitespace-nowrap">
                        {p.date_production ? new Date(p.date_production).toLocaleDateString('fr-FR') : '-'}
                      </td>
                      <td className="p-2 uppercase text-slate-900 whitespace-nowrap">{art ? getDesignation(art) : `Produit #${p.id_article_produit}`}</td>
                      <td className="p-2 text-center text-emerald-700 font-black whitespace-nowrap">+{p.quantite_produite}</td>
                      <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">{Math.round(Number(p.cout_total_production || 0)).toLocaleString()}</td>
                      <td className="p-2 text-right font-mono text-slate-900 whitespace-nowrap">{Math.round(Number(p.cout_unitaire_reel || 0)).toLocaleString()}</td>
                      <td className="p-2 uppercase text-slate-900 whitespace-nowrap">{p.operateur || '-'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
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
          title={peutAfficherIngredients ? 'Cliquer pour voir et rattacher les ingrédients' : undefined}
          className={`p-2 uppercase text-slate-900 whitespace-nowrap select-none ${
            peutAfficherIngredients ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {peutAfficherIngredients && (
              <span className="text-[10px] text-slate-500">{estOuvert ? '▼' : '▶'}</span>
            )}
            <span className={peutAfficherIngredients ? 'underline decoration-slate-300 underline-offset-2' : ''}>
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
                ? 'bg-orange-100 text-orange-900 border-orange-300'
                : role === 'INGREDIENT'
                ? 'bg-sky-100 text-sky-900 border-sky-300'
                : role === 'MIXTE'
                ? 'bg-purple-100 text-purple-900 border-purple-300'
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
            <span className="text-slate-400 font-bold">—</span>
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
                Aucun ingrédient rattaché à cet article pour le moment. Cliquez sur « Rattacher des ingrédients » pour composer sa nomenclature.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {lignesLiees.map((l) => {
                  const ingObj = articles.find((x) => getIdArticle(x) === String(l.id_article_ingredient));
                  return (
                    <span
                      key={l.id || `${l.id_fiche}-${l.id_article_ingredient}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-900 font-bold text-[11px] whitespace-nowrap"
                    >
                      <span className="uppercase">{ingObj ? getDesignation(ingObj) : `Ingrédient #${l.id_article_ingredient}`}</span>
                      <span className="font-mono text-orange-700">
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

function FragmentRow({
  fiche,
  art,
  lignes,
  articles,
  getIdArticle,
  getDesignation,
  estOuverte,
  onToggleDetails,
  onEdit,
}) {
  return (
    <>
      <tr className="hover:bg-slate-50">
        <td className="p-2 uppercase text-slate-900 whitespace-nowrap">{art ? getDesignation(art) : `Produit #${fiche.id_article_produit}`}</td>
        <td className="p-2 text-center text-slate-900 whitespace-nowrap">{fiche.quantite_base}</td>
        <td className="p-2 text-center text-slate-900 whitespace-nowrap">{lignes.length}</td>
        <td className="p-2 text-right font-mono text-emerald-700 whitespace-nowrap">
          {Math.round(Number(fiche.cout_unitaire_estime || 0)).toLocaleString()} FCFA
        </td>
        <td className="p-2 text-center space-x-1.5 whitespace-nowrap">
          <button
            type="button"
            onClick={onToggleDetails}
            className="bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer whitespace-nowrap"
          >
            {estOuverte ? 'Masquer' : 'Ingrédients'}
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="bg-slate-200 hover:bg-slate-300 text-slate-900 border border-slate-300 px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer whitespace-nowrap"
          >
            Modifier
          </button>
        </td>
      </tr>
      {estOuverte && (
        <tr className="bg-slate-50 text-slate-900">
          <td colSpan={5} className="p-2.5 text-[11px]">
            <div className="font-black uppercase text-slate-900 mb-1">Ingrédients rattachés à cette nomenclature :</div>
            {lignes.length === 0 ? (
              <span className="text-slate-600 italic">Aucun ingrédient</span>
            ) : (
              <ul className="list-disc pl-5 space-y-0.5 text-slate-900">
                {lignes.map((l) => {
                  const ing = articles.find((x) => getIdArticle(x) === String(l.id_article_ingredient));
                  return (
                    <li key={l.id || `${l.id_fiche}-${l.id_article_ingredient}`}>
                      <strong className="uppercase text-slate-900">
                        {ing ? getDesignation(ing) : `Ingrédient #${l.id_article_ingredient}`}
                      </strong>{' '}
                      : {l.quantite_ingredient} {l.unite || 'UNITE'}
                    </li>
                  );
                })}
              </ul>
            )}
          </td>
        </tr>
      )}
    </>
  );
}