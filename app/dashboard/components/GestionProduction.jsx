'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { localSync } from '../../lib/localSync';

export default function GestionProduction({ entrepriseId = '4TS-290136' }) {
  const obtenirModuleActuel = () => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('module_actif') || 'BOUTIQUE').toUpperCase();
    }
    return 'BOUTIQUE';
  };

  const moduleActuel = obtenirModuleActuel();

  const cleCacheArticles = `articles_${entrepriseId}_${moduleActuel}`;
  const cleCacheDepots = `depots_${entrepriseId}_${moduleActuel}`;
  const cleCacheFamilles = `cache_familles_${entrepriseId}_${moduleActuel}`;
  const cleCacheMouvements = `mouvements_stock_${entrepriseId}_${moduleActuel}`;
  const cleCacheFiches = `fiches_production_${entrepriseId}_${moduleActuel}`;
  const cleCacheHistoriqueProd = `productions_${entrepriseId}_${moduleActuel}`;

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

  const [onglet, setOnglet] = useState('LANCER'); // 'LANCER' | 'FICHES' | 'HISTORIQUE'
  const [articles, setArticles] = useState([]);
  const [depots, setDepots] = useState([]);
  const [familles, setFamilles] = useState([]);
  const [mouvements, setMouvements] = useState([]);
  const [fiches, setFiches] = useState([]);
  const [lignesFichesMap, setLignesFichesMap] = useState({}); // { [id_fiche]: [...] }
  const [productionsHist, setProductionsHist] = useState([]);

  const [chargement, setChargement] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'succes'|'erreur', texte: '' }

  // --- État onglet FICHES (création / édition d'une fiche de production) ---
  const [ficheEnEditionId, setFicheEnEditionId] = useState(null);
  const [produitFicheId, setProduitFicheId] = useState('');
  const [quantiteBaseFiche, setQuantiteBaseFiche] = useState(1);
  const [chargesAdditionnellesFiche, setChargesAdditionnellesFiche] = useState(0);
  const [ingredientSelectionneId, setIngredientSelectionneId] = useState('');
  const [quantiteIngredientSaisie, setQuantiteIngredientSaisie] = useState(1);
  const [uniteIngredientSaisie, setUniteIngredientSaisie] = useState('UNITE');
  const [ingredientsFiche, setIngredientsFiche] = useState([]); // [{ id_article_ingredient, designation, quantite_ingredient, unite, prix_achat }]

  // --- État onglet LANCER (exécution d'une production) ---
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

  // Détection automatique de la famille "MATIÈRES PREMIÈRES"
  const idsFamillesMatieresPremieres = useMemo(() => {
    return new Set(
      familles
        .filter((f) => {
          const nom = String(f.nom_famille || f.Nom_Famille || '').toUpperCase();
          return nom.includes('MATIERE') || nom.includes('MATIÈRE') || nom.includes('INGREDIENT') || nom.includes('INGRÉDIENT');
        })
        .map((f) => String(f.id))
    );
  }, [familles]);

  const articlesIngredients = useMemo(() => {
    if (idsFamillesMatieresPremieres.size === 0) return articles;
    const filtres = articles.filter((a) => idsFamillesMatieresPremieres.has(String(a.Famille ?? a.famille ?? '')));
    return filtres.length > 0 ? filtres : articles;
  }, [articles, idsFamillesMatieresPremieres]);

  const articlesProduitsFinis = useMemo(() => {
    if (idsFamillesMatieresPremieres.size === 0) return articles;
    const filtres = articles.filter((a) => !idsFamillesMatieresPremieres.has(String(a.Famille ?? a.famille ?? '')));
    return filtres.length > 0 ? filtres : articles;
  }, [articles, idsFamillesMatieresPremieres]);

  // Stock d'un article dans un dépôt donné (basé sur mouvements_stock)
  const calculerStockDansDepot = (articleId, depotId) => {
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
    const flux = mouvements
      .filter((m) => String(m.id_article) === String(articleId))
      .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));

    for (const m of flux) {
      const qte = Number(m.quantite || 0);
      const type = String(m.type_mouvement || '').toUpperCase();
      const estSource = matchDepot(m.id_depot_source);
      const estDest = matchDepot(m.id_depot_destination);

      if (type === 'INVENTAIRE' && estSource) {
        stock = qte;
      } else if (type === 'TRANSFERT') {
        if (estSource) stock -= qte;
        if (estDest) stock += qte;
      } else if (type === 'ENTREE_STOCK' || type === 'ENTREE' || type === 'APPROVISIONNEMENT') {
        if (estSource || estDest) stock += qte;
      } else if (type === 'SORTIE' || type === 'AVARIES') {
        if (estSource) stock -= qte;
      }
    }
    return Math.max(0, stock);
  };

  const chargerTout = async () => {
    setChargement(true);
    try {
      const artLoc = localSync?.recupererDonneesLocales?.(cleCacheArticles);
      const depLoc = localSync?.recupererDonneesLocales?.(cleCacheDepots);
      const famLoc = localSync?.recupererDonneesLocales?.(cleCacheFamilles);
      const mouvLoc = localSync?.recupererDonneesLocales?.(cleCacheMouvements);
      const fichesLoc = localSync?.recupererDonneesLocales?.(cleCacheFiches);
      const histLoc = localSync?.recupererDonneesLocales?.(cleCacheHistoriqueProd);

      if (Array.isArray(artLoc)) setArticles(artLoc);
      if (Array.isArray(depLoc)) setDepots(depLoc);
      if (Array.isArray(famLoc)) setFamilles(famLoc);
      if (Array.isArray(mouvLoc)) setMouvements(mouvLoc);
      if (Array.isArray(fichesLoc)) setFiches(fichesLoc);
      if (Array.isArray(histLoc)) setProductionsHist(histLoc);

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

      localSync?.sauvegarderDonneesLocales?.(cleCacheArticles, artList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheDepots, depList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheFamilles, famList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheMouvements, mouvList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheFiches, fichesList);
      localSync?.sauvegarderDonneesLocales?.(cleCacheHistoriqueProd, prodList);

      // Pré-sélection intelligente du sous-dépôt matières premières si présent
      const depotMP = depList.find((d) => getNomDepot(d).toUpperCase().includes('MATIERE') || getNomDepot(d).toUpperCase().includes('MATIÈRE'));
      const depotPrincipal = depList.find((d) => String(d.id) !== String(depotMP?.id)) || depList[0];

      if (depotMP && !depotMatieresPremieresId) setDepotMatieresPremieresId(String(depotMP.id));
      if (depotPrincipal && !depotDestinationId) setDepotDestinationId(String(depotPrincipal.id));

      // Chargement des lignes de toutes les fiches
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
      }
    } catch (err) {
      setFeedback({ type: 'erreur', texte: 'Erreur chargement : ' + err.message });
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => {
    chargerTout();
  }, [entrepriseId, moduleActuel]);

  // --- Calcul du coût de la fiche en cours de saisie ---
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
      setFeedback({ type: 'erreur', texte: 'Sélectionnez l’élément à produire (ex. un repas).' });
      return;
    }
    if (ingredientsFiche.length === 0) {
      setFeedback({ type: 'erreur', texte: 'Ajoutez au moins un ingrédient dans le tableau de la fiche.' });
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

      setFicheEnEditionId(null);
      setProduitFicheId('');
      setQuantiteBaseFiche(1);
      setChargesAdditionnellesFiche(0);
      setIngredientsFiche([]);
      await chargerTout();
      setFeedback({ type: 'succes', texte: 'Fiche de production enregistrée avec succès.' });
    } catch (err) {
      setFeedback({ type: 'erreur', texte: 'Erreur fiche : ' + err.message });
    } finally {
      setEnCours(false);
    }
  };

  // --- Calcul dynamique de l'ordre de production en cours ---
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
        suffisant,
        pu,
        coutLigne,
      };
    });

    const fraisRatio = Number(fiche.charges_additionnelles || 0) * ratio;
    const coutTotal = totalIngredients + fraisRatio;
    const coutUnitaire = qteProd > 0 ? coutTotal / qteProd : 0;

    return { fiche, ratio, lignes: lignesSimulees, coutTotal, coutUnitaire, manqueStock };
  }, [ficheChoisieId, quantiteAProduire, fiches, lignesFichesMap, articles, mouvements, depotMatieresPremieresId]);

  const executerProduction = async (e) => {
    e.preventDefault();
    if (!simulationProduction.fiche) {
      setFeedback({ type: 'erreur', texte: 'Sélectionnez une fiche de production.' });
      return;
    }
    if (!depotMatieresPremieresId) {
      setFeedback({ type: 'erreur', texte: 'Sélectionnez le sous-dépôt matières premières pour le déstockage.' });
      return;
    }
    if (!depotDestinationId) {
      setFeedback({ type: 'erreur', texte: 'Sélectionnez le dépôt destination pour le produit fini.' });
      return;
    }
    const qteProd = Number(quantiteAProduire);
    if (isNaN(qteProd) || qteProd <= 0) {
      setFeedback({ type: 'erreur', texte: 'Saisissez une quantité à produire valide (> 0).' });
      return;
    }
    if (simulationProduction.manqueStock) {
      setFeedback({ type: 'erreur', texte: 'Stock insuffisant dans le sous-dépôt matières premières pour un ou plusieurs ingrédients.' });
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

      // 1. Déstockage de chaque matière première dans le sous-dépôt matières premières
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

      // 2. Entrée du produit fini / repas dans le dépôt destination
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

      // 3. Mise à jour directe de la table articles_stock (stock ingrédients + stock & coût produit fini)
      const mouvementsMisAJour = [...mouvementsADeposer, ...mouvements];
      const sommeFluxGlobal = (artId) => {
        let total = 0;
        for (const m of mouvementsMisAJour) {
          if (String(m.id_article) !== String(artId)) continue;
          const q = Number(m.quantite || 0);
          const t = String(m.type_mouvement || '').toUpperCase();
          if (t === 'INVENTAIRE') {
            total = q;
            break;
          }
          if (t === 'TRANSFERT') continue;
          if (t === 'SORTIE' || t === 'AVARIES') total -= q;
          else total += q;
        }
        return Math.max(0, total);
      };

      for (const ing of simulationProduction.lignes) {
        const nouveauStockIng = sommeFluxGlobal(ing.id_article_ingredient);
        await supabase
          .from('articles_stock')
          .update({ Quantite_Stock: nouveauStockIng, quantite_stock: nouveauStockIng })
          .eq('id_entreprise', entrepriseId)
          .eq('module', moduleActuel)
          .or(`id.eq.${ing.id_article_ingredient},id_article.eq.${ing.id_article_ingredient}`);
      }

      const nouveauStockProduit = sommeFluxGlobal(idProduit);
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

      // 4. Enregistrement de l'ordre dans `productions`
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
        texte: `Production ${numeroProd} validée : +${qteProd} ajouté au stock, coût unitaire ${coutUnitaireArrondi.toLocaleString()} FCFA.`,
      });
    } catch (err) {
      setFeedback({ type: 'erreur', texte: 'Erreur validation production : ' + err.message });
    } finally {
      setEnCours(false);
    }
  };

  return (
    <div className="space-y-2.5 font-sans text-xs p-2">
      <div className="bg-slate-900 text-white px-3 py-2 rounded-xl flex flex-wrap justify-between items-center gap-2">
        <span className="font-black uppercase">🏭 GESTION DE LA PRODUCTION [{moduleActuel}]</span>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setOnglet('LANCER')}
            className={`px-3 py-1 rounded-lg font-black text-[11px] uppercase cursor-pointer ${
              onglet === 'LANCER' ? 'bg-orange-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            🚀 Lancer Production
          </button>
          <button
            type="button"
            onClick={() => setOnglet('FICHES')}
            className={`px-3 py-1 rounded-lg font-black text-[11px] uppercase cursor-pointer ${
              onglet === 'FICHES' ? 'bg-orange-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            📋 Fiches ({fiches.length})
          </button>
          <button
            type="button"
            onClick={() => setOnglet('HISTORIQUE')}
            className={`px-3 py-1 rounded-lg font-black text-[11px] uppercase cursor-pointer ${
              onglet === 'HISTORIQUE' ? 'bg-orange-600 text-white' : 'bg-slate-800 text-slate-300'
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
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {feedback.texte}
        </div>
      )}

      {chargement && articles.length === 0 && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 text-slate-500 font-bold">
          Chargement des données de production...
        </div>
      )}

      {/* ONGLET 1 : LANCER UNE PRODUCTION */}
      {onglet === 'LANCER' && (
        <form onSubmit={executerProduction} className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-black text-[10px] uppercase text-slate-700 mb-1">Fiche de production *</label>
              <select
                value={ficheChoisieId}
                onChange={(e) => setFicheChoisieId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900"
              >
                <option value="">-- Choisir une fiche --</option>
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
              <label className="block font-black text-[10px] uppercase text-orange-700 mb-1">
                Sous-dépôt Matières Premières (Déstockage) *
              </label>
              <select
                value={depotMatieresPremieresId}
                onChange={(e) => setDepotMatieresPremieresId(e.target.value)}
                className="w-full bg-orange-50/40 border border-orange-300 rounded-xl p-2 font-bold text-slate-900"
              >
                <option value="">-- Choisir sous-dépôt MP --</option>
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {getNomDepot(d)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-black text-[10px] uppercase text-emerald-700 mb-1">
                Dépôt Destination (Entrée produit) *
              </label>
              <select
                value={depotDestinationId}
                onChange={(e) => setDepotDestinationId(e.target.value)}
                className="w-full bg-emerald-50/40 border border-emerald-300 rounded-xl p-2 font-bold text-slate-900"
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
              <label className="block font-black text-[10px] uppercase text-slate-700 mb-1">Quantité à produire *</label>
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
              <label className="block font-black text-[10px] uppercase text-slate-700 mb-1">Date de production</label>
              <input
                type="date"
                value={dateProduction}
                onChange={(e) => setDateProduction(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block font-black text-[10px] uppercase text-slate-700 mb-1">Motif / Référence</label>
              <input
                type="text"
                value={motifProduction}
                onChange={(e) => setMotifProduction(e.target.value)}
                placeholder="Ex: PRODUCTION MIDI"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold uppercase text-slate-900"
              />
            </div>
          </div>

          {simulationProduction.fiche && (
            <>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-white uppercase text-[10px]">
                    <tr>
                      <th className="p-2">Ingrédient</th>
                      <th className="p-2 text-center">Qté Fiche</th>
                      <th className="p-2 text-center">À Déstocker</th>
                      <th className="p-2 text-center">Stock Sous-Dépôt MP</th>
                      <th className="p-2 text-right">Coût U.</th>
                      <th className="p-2 text-right">Coût Ligne</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-bold">
                    {simulationProduction.lignes.map((l) => (
                      <tr key={l.id_article_ingredient}>
                        <td className="p-2 uppercase">{l.designation}</td>
                        <td className="p-2 text-center">{l.qteFiche} {l.unite}</td>
                        <td className="p-2 text-center text-orange-700 font-black">-{l.qteNecessaire}</td>
                        <td className={`p-2 text-center font-black ${l.suffisant ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {l.stockDispoMP} {l.suffisant ? '✓' : '⚠️'}
                        </td>
                        <td className="p-2 text-right font-mono">{l.pu.toLocaleString()}</td>
                        <td className="p-2 text-right font-mono">{Math.round(l.coutLigne).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl flex flex-wrap justify-between items-center gap-3">
                <div className="space-y-0.5">
                  <div>Coût total de production : <strong className="font-mono text-slate-900">{Math.round(simulationProduction.coutTotal).toLocaleString()} FCFA</strong></div>
                  <div>Coût unitaire de revient : <strong className="font-mono text-emerald-700">{Math.round(simulationProduction.coutUnitaire).toLocaleString()} FCFA</strong></div>
                </div>
                <button
                  type="submit"
                  disabled={enCours || simulationProduction.manqueStock}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-black px-4 py-2.5 rounded-xl uppercase cursor-pointer"
                >
                  {enCours ? 'Validation...' : '✅ Valider la Production'}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {/* ONGLET 2 : TABLEAU DE FICHE DE PRODUCTION */}
      {onglet === 'FICHES' && (
        <div className="space-y-3">
          <form onSubmit={enregistrerFicheProduction} className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h3 className="font-black uppercase text-slate-900">
                {ficheEnEditionId ? '✏️ Modifier une fiche de production' : '➕ Nouvelle fiche de production'}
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
                  className="text-xs font-bold text-slate-600 underline cursor-pointer"
                >
                  Annuler édition
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-black text-[10px] uppercase text-slate-700 mb-1">Élément à produire (Repas / Produit) *</label>
                <select
                  value={produitFicheId}
                  onChange={(e) => setProduitFicheId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900"
                >
                  <option value="">-- Choisir un article --</option>
                  {articlesProduitsFinis.map((art) => (
                    <option key={getIdArticle(art)} value={getIdArticle(art)}>
                      {getDesignation(art)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-black text-[10px] uppercase text-slate-700 mb-1">Quantité de base *</label>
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
                <label className="block font-black text-[10px] uppercase text-slate-700 mb-1">Charges additionnelles (FCFA)</label>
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

            {/* Ligne de saisie d'un ingrédient dans le tableau */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <div className="sm:col-span-5">
                <label className="block font-black text-[10px] uppercase text-slate-700 mb-1">Ingrédient (Matière première)</label>
                <select
                  value={ingredientSelectionneId}
                  onChange={(e) => setIngredientSelectionneId(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl p-2 font-bold text-slate-900"
                >
                  <option value="">-- Choisir matière première --</option>
                  {articlesIngredients.map((ing) => (
                    <option key={getIdArticle(ing)} value={getIdArticle(ing)}>
                      {getDesignation(ing)} (PA: {getPrixAchat(ing).toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label className="block font-black text-[10px] uppercase text-slate-700 mb-1">Quantité</label>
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
                <label className="block font-black text-[10px] uppercase text-slate-700 mb-1">Unité</label>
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
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-2 px-3 rounded-xl uppercase cursor-pointer"
                >
                  + Ajouter
                </button>
              </div>
            </div>

            {/* Tableau des ingrédients définis */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-white uppercase text-[10px]">
                  <tr>
                    <th className="p-2 w-10 text-center">#</th>
                    <th className="p-2">Ingrédient</th>
                    <th className="p-2 text-center">Quantité</th>
                    <th className="p-2 text-center">Unité</th>
                    <th className="p-2 text-right">PA Unitaire</th>
                    <th className="p-2 text-right">Coût Ligne</th>
                    <th className="p-2 w-14 text-center">Act</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-bold">
                  {ingredientsFiche.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400 italic">
                        Aucun ingrédient ajouté à la fiche.
                      </td>
                    </tr>
                  ) : (
                    ingredientsFiche.map((ing, idx) => {
                      const art = articles.find((a) => getIdArticle(a) === String(ing.id_article_ingredient));
                      const pu = art ? getPrixAchat(art) : Number(ing.prix_achat || 0);
                      const coutLigne = Number(ing.quantite_ingredient || 0) * pu;
                      return (
                        <tr key={ing.id_article_ingredient}>
                          <td className="p-2 text-center text-slate-500">{idx + 1}</td>
                          <td className="p-2 uppercase">{ing.designation}</td>
                          <td className="p-2 text-center">{ing.quantite_ingredient}</td>
                          <td className="p-2 text-center">{ing.unite}</td>
                          <td className="p-2 text-right font-mono">{pu.toLocaleString()}</td>
                          <td className="p-2 text-right font-mono">{Math.round(coutLigne).toLocaleString()}</td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setIngredientsFiche((prev) =>
                                  prev.filter((x) => String(x.id_article_ingredient) !== String(ing.id_article_ingredient))
                                )
                              }
                              className="text-rose-600 font-black cursor-pointer"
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
              <div className="font-black text-slate-800">
                Coût estimé / unité ({quantiteBaseFiche || 1}) :{' '}
                <span className="text-emerald-700 font-mono">{Math.round(resumeFicheSaisie.coutUnitaire).toLocaleString()} FCFA</span>
              </div>
              <button
                type="submit"
                disabled={enCours}
                className="bg-orange-600 hover:bg-orange-700 text-white font-black px-4 py-2 rounded-xl uppercase cursor-pointer"
              >
                {enCours ? 'Enregistrement...' : '💾 Enregistrer la fiche'}
              </button>
            </div>
          </form>

          {/* Liste des fiches existantes */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2">
            <h4 className="font-black uppercase text-slate-900">Fiches enregistrées</h4>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 uppercase text-[10px]">
                  <tr>
                    <th className="p-2">Produit</th>
                    <th className="p-2 text-center">Base</th>
                    <th className="p-2 text-center">Ingrédients</th>
                    <th className="p-2 text-right">Coût U. Estimé</th>
                    <th className="p-2 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-bold">
                  {fiches.map((f) => {
                    const art = articles.find((a) => getIdArticle(a) === String(f.id_article_produit));
                    const nbIng = (lignesFichesMap[String(f.id)] || []).length;
                    return (
                      <tr key={f.id}>
                        <td className="p-2 uppercase">{art ? getDesignation(art) : `Produit #${f.id_article_produit}`}</td>
                        <td className="p-2 text-center">{f.quantite_base}</td>
                        <td className="p-2 text-center">{nbIng}</td>
                        <td className="p-2 text-right font-mono text-emerald-700">
                          {Math.round(Number(f.cout_unitaire_estime || 0)).toLocaleString()} FCFA
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setFicheEnEditionId(f.id);
                              setProduitFicheId(String(f.id_article_produit));
                              setQuantiteBaseFiche(f.quantite_base || 1);
                              setChargesAdditionnellesFiche(f.charges_additionnelles || 0);
                              const lignes = (lignesFichesMap[String(f.id)] || []).map((l) => {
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
                            }}
                            className="bg-slate-200 hover:bg-slate-300 px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer"
                          >
                            Modifier
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 3 : HISTORIQUE DES PRODUCTIONS */}
      {onglet === 'HISTORIQUE' && (
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-white uppercase text-[10px]">
              <tr>
                <th className="p-2">N° Prod</th>
                <th className="p-2">Date</th>
                <th className="p-2">Produit</th>
                <th className="p-2 text-center">Qté Produite</th>
                <th className="p-2 text-right">Coût Total</th>
                <th className="p-2 text-right">Coût U.</th>
                <th className="p-2">Opérateur</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-bold">
              {productionsHist.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-400 italic">
                    Aucune production enregistrée.
                  </td>
                </tr>
              ) : (
                productionsHist.map((p) => {
                  const art = articles.find((a) => getIdArticle(a) === String(p.id_article_produit));
                  return (
                    <tr key={p.id}>
                      <td className="p-2 font-mono font-black text-orange-600">{p.numero_prod}</td>
                      <td className="p-2 font-mono">
                        {p.date_production ? new Date(p.date_production).toLocaleDateString('fr-FR') : '-'}
                      </td>
                      <td className="p-2 uppercase">{art ? getDesignation(art) : `Produit #${p.id_article_produit}`}</td>
                      <td className="p-2 text-center text-emerald-700 font-black">+{p.quantite_produite}</td>
                      <td className="p-2 text-right font-mono">{Math.round(Number(p.cout_total_production || 0)).toLocaleString()}</td>
                      <td className="p-2 text-right font-mono">{Math.round(Number(p.cout_unitaire_reel || 0)).toLocaleString()}</td>
                      <td className="p-2 uppercase">{p.operateur || '-'}</td>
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